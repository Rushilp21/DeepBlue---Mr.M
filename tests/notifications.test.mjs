import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createAlertAdapter } from '../server/alert-adapter.mjs'
import { createProviders } from '../server/providers.mjs'
import { noticesCrossed, noticeFor, openIncident, reserveEscalations, simulatedChannels } from '../src/notifications.ts'
import { evaluate } from '../src/rules.ts'

const scenario = JSON.parse(readFileSync(new URL('../public/demo/scenario.json', import.meta.url), 'utf8'))
const crossed = (before, now, input = scenario) =>
  noticesCrossed(evaluate(input, now).events, before, now, input.room, input.home, 3)
const urgent = crossed(14, 15)[0]

test('forward playback consumes the existing urgent event and delivers on both channels exactly once', () => {
  assert.deepEqual(crossed(9, 14.99), [])
  assert.deepEqual(crossed(25, 36), [])
  assert.equal(urgent.id, 'unattended-15')
  assert.equal(urgent.severity, 'Urgent')
  assert.deepEqual(crossed(16, 15), [])
  const ledger = {}
  const incident = openIncident(ledger, urgent, 1000, 8, simulatedChannels, true)
  assert.deepEqual(incident.deliveries.map(({ channel, status }) => [channel, status]), [['Telegram', 'simulated'], ['SMS', 'simulated']])
  assert.equal(openIncident(ledger, urgent, 2000, 8, simulatedChannels, true), undefined)
})

test('a brief outage stays on the dashboard and sustained verification issues produce specific advisories', () => {
  const covered = scenario.observations.find((row) => row.time === 42)
  const healthy = scenario.observations.find((row) => row.time === 50)
  const brief = { ...scenario, observations: [scenario.observations[0], covered, { ...healthy, time: 44 }] }
  assert.equal(evaluate(brief, 42).state, 'Cannot verify')
  assert.deepEqual(crossed(41, 48, brief), [])
  assert.deepEqual(crossed(41, 44.99), [])
  assert.equal(crossed(44, 45)[0].title, 'Camera feed obstructed')
  assert.equal(crossed(53, 54)[0].severity, 'Advisory')
  for (const row of [{ ...healthy, cameraHealth: 'offline' }, { ...healthy, bluetooth: 'away' }]) {
    const input = { ...scenario, observations: [{ ...row, time: 0 }] }
    const [event] = evaluate(input, 4).events
    assert.equal(noticeFor(event, input.room, input.home, 3).notifyAt, 3)
    assert.match(event.title, /offline|disagree/)
  }
})

test('a simulated unresolved incident notifies each backup channel once', () => {
  const ledger = {}
  openIncident(ledger, urgent, 1000, 8, simulatedChannels, true)
  assert.equal(reserveEscalations(ledger, 8999, simulatedChannels, true).length, 0)
  assert.equal(reserveEscalations(ledger, 9000, simulatedChannels, true).length, 2)
  assert.equal(reserveEscalations(ledger, 10000, simulatedChannels, true).length, 0)
})

for (const outcome of ['acknowledged by Telegram', 'acknowledged on dashboard', 'recovered', 'unresolved']) {
  test(`live adapter deduplicates across refresh and restart when ${outcome}`, async () => {
    const folder = mkdtempSync(join(tmpdir(), 'carecircle-test-'))
    try {
      let time = 1000
      const calls = []
      const providers = {
        channels: simulatedChannels,
        authorizedChat: (chat) => chat === '123',
        async send(channel, stage, text) {
          calls.push({ channel, stage, text })
          return { status: 'sent', receipt: channel === 'Telegram' ? { chat: '123', message: 42 } : { sid: 'SMS-test' } }
        },
      }
      const settings = { env: {}, scenario, file: join(folder, 'state.json'), providers, now: () => time }
      const adapter = createAlertAdapter(settings)
      assert.equal(adapter.act('open', 'task-36'), false)
      assert.equal(adapter.act('open', urgent.id), true)
      assert.equal(adapter.act('open', urgent.id), true)
      await new Promise(setImmediate)
      assert.equal(calls.length, 2)
      assert.match(calls[0].text, /Living room · 10:00:15 AM/)
      const callback = { data: `care:${urgent.id}`, from: { id: 123 }, message: { chat: { id: 123, type: 'private' }, message_id: 42 } }
      assert.equal(adapter.callback({ ...callback, from: { id: 456 } }), false)
      assert.equal(adapter.callback({ ...callback, message: { ...callback.message, message_id: 43 } }), false)
      if (outcome === 'acknowledged by Telegram') {
        assert.equal(adapter.callback(callback), true)
        time += 100
        assert.equal(adapter.callback(callback), true)
        assert.deepEqual(adapter.snapshot().incidents[urgent.id].acknowledgment, { at: 1000, source: 'Telegram' })
      } else if (outcome === 'acknowledged on dashboard') {
        assert.equal(adapter.act('acknowledge', urgent.id), true)
      } else if (outcome === 'recovered') {
        assert.equal(adapter.act('recover', urgent.id), true)
        assert.equal(adapter.snapshot().incidents[urgent.id].recoveredAt, 20)
      }
      const restored = createAlertAdapter(settings)
      for (let attempt = 0; attempt < 2; attempt++) {
        assert.equal(restored.act('open', urgent.id), true)
        assert.equal(restored.snapshot().incidents[urgent.id].notice.id, urgent.id)
      }
      time = 12000
      await restored.tick()
      await restored.tick()
      assert.equal(calls.length, outcome === 'unresolved' ? 4 : 2)
      if (outcome === 'unresolved') assert.deepEqual(calls.slice(2).map(({ stage }) => stage), ['Backup', 'Backup'])
    } finally {
      rmSync(folder, { recursive: true, force: true })
    }
  })
}

test('providers bind Telegram buttons and distinguish SMS submission from confirmed sending', async () => {
  const calls = []
  const providers = createProviders({
    TELEGRAM_BOT_TOKEN: '123:test', TELEGRAM_FAMILY_CHAT_ID: '123',
    TWILIO_ACCOUNT_SID: `AC${'1'.repeat(32)}`, TWILIO_AUTH_TOKEN: 'test-secret',
    TWILIO_FROM_NUMBER: '+15550100100', TWILIO_FAMILY_PHONE_NUMBER: '+15550100200',
  }, async (url, options) => {
    calls.push({ url, options })
    if (url.endsWith('sendMessage')) return Response.json({ ok: true, result: { message_id: 9 } })
    return Response.json({ sid: `SM${'1'.repeat(32)}`, status: options.method === 'POST' ? 'queued' : 'sent' })
  })
  assert.equal((await providers.send('Telegram', 'Primary', 'Example', urgent.id)).status, 'sent')
  assert.equal(JSON.parse(calls[0].options.body).reply_markup.inline_keyboard[0][0].callback_data, 'care:unattended-15')
  const sms = await providers.send('SMS', 'Primary', 'Example', urgent.id)
  assert.equal(sms.status, 'submitted')
  assert.equal(await providers.getSmsStatus(sms.receipt.sid), 'sent')
  assert.deepEqual(providers.channels.Backup, { Telegram: false, SMS: false })
  const failed = createProviders({ TELEGRAM_BOT_TOKEN: '123:test', TELEGRAM_FAMILY_CHAT_ID: '123' }, async () =>
    Response.json({ ok: false }, { status: 400 }))
  await assert.rejects(failed.send('Telegram', 'Primary', 'Example', urgent.id), /Telegram request failed/)
})
