import { mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const url = process.env.CARECIRCLE_URL ?? 'http://127.0.0.1:5173/'
const browser = await chromium.launch({ channel: 'chrome' })
const localLedger = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('carecircle.notifications.v1') ?? '{}'))

async function seek(page, second) {
  await page.getByRole('slider', { name: 'Seek video' }).fill(String(second))
  await page.waitForFunction((target) => {
    const video = document.querySelector('video')
    return !video.seeking && Math.abs(video.currentTime - target) < 0.15
  }, second)
}

async function speedUp(page) {
  await page.locator('video').evaluate((video) => { video.playbackRate = 2 })
}

try {
  await mkdir('.tmp', { recursive: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript(() => {
    window.testTones = 0
    const start = OscillatorNode.prototype.start
    OscillatorNode.prototype.start = function (...args) {
      if (this.context.state === 'running') window.testTones += 1
      return start.apply(this, args)
    }
  })
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  const status = (name) => page.getByRole('heading', { name, exact: true })
  const notice = page.getByRole('region', { name: 'Family notification' })
  const prompt = page.getByRole('complementary', { name: 'Caregiver call prompt' })
  const timeline = page.getByRole('region', { name: 'Event timeline' })
  const dismiss = () => prompt.getByRole('button', { name: 'Dismiss call prompt' }).click()
  const event = (title) => timeline.getByRole('button', { name: title })

  await page.goto(url)
  await page.waitForFunction(() => document.querySelector('video')?.readyState >= 2)
  assert.equal(await page.locator('video').evaluate((video) => video.duration), 60)
  await speedUp(page)

  await click('Approved break')
  await status('Approved break').waitFor()
  assert.deepEqual(await localLedger(page), {})
  await click('Caregiver leaves')
  await status('Not detected').waitFor()
  assert.deepEqual(await localLedger(page), {})
  await notice.getByText('Message sent (simulated)', { exact: true }).waitFor()
  await notice.getByText('SMS sent (simulated)', { exact: true }).waitFor()
  await prompt.getByRole('button', { name: 'Call caregiver' }).click()
  await prompt.getByRole('status').getByText('Simulated call to Maya Singh.').waitFor()
  await page.screenshot({ path: '.tmp/alert-notifications.png' })
  await page.waitForFunction(() => window.testTones === 3)
  await notice.getByText('Caregiver detected again · 10:00:20 AM', { exact: true }).waitFor()
  assert.equal((await localLedger(page))['unattended-15'].deliveries.length, 2)

  await click('Camera covered')
  await status('Cannot verify').waitFor()
  assert.equal((await localLedger(page))['camera-42'], undefined)
  const camera = event(/Camera feed obstructed/)
  await camera.waitFor()
  await prompt.getByText(/Advisory · Camera feed obstructed/).waitFor()
  assert.equal((await localLedger(page))['camera-42'].deliveries.length, 2)
  assert.equal(await page.evaluate(() => window.testTones), 3)
  await click('Visitor enters')
  await prompt.getByText(/Advisory · Unexpected visitor/).waitFor()
  await status('Verified present').waitFor()
  assert.equal((await localLedger(page))['visitor-54'].deliveries.length, 2)
  await click('Pause')
  await dismiss()
  await event(/Resident may be unattended/).click()
  await timeline.getByRole('button', { name: 'I’m checking' }).click()
  await timeline.getByText(/I’m checking · Dashboard/).waitFor()
  await timeline.getByRole('button', { name: 'Add caregiver note' }).click()
  await timeline.getByRole('textbox', { name: 'Caregiver note' }).fill('I stepped out to collect supplies.')
  await timeline.getByRole('button', { name: 'Save note' }).click()
  await timeline.getByRole('button', { name: 'Replay evidence' }).click()
  await page.getByText('Sample footage replay').waitFor()
  await event(/Resident may be unattended/).waitFor()
  assert.equal((await localLedger(page))['unattended-15'].deliveries.length, 2)

  await page.reload()
  await seek(page, 56)
  await event(/Resident may be unattended/).click()
  await timeline.getByText('I stepped out to collect supplies.', { exact: true }).waitFor()
  await timeline.getByText(/I’m checking · Dashboard/).waitFor()
  assert.equal(Object.keys(await localLedger(page)).length, 3)
  assert.equal(await prompt.count(), 0)
  const savedAlert = (await localLedger(page))['unattended-15']
  await speedUp(page)
  await click('Caregiver leaves')
  await prompt.getByText('Demo preview · Showing saved delivery receipts.').waitFor()
  await page.waitForFunction(() => window.testTones === 3)
  await prompt.getByRole('button', { name: 'I’m checking' }).click()
  await prompt.waitFor({ state: 'hidden' })
  assert.deepEqual((await localLedger(page))['unattended-15'], savedAlert)

  await click('Reset demo')
  await click('Simulate unresolved incident')
  await prompt.getByText(/Unresolved unattended incident/).waitFor()
  await dismiss()
  await notice.getByRole('button', { name: 'I’m checking' }).click()
  await notice.getByText(/I’m checking · Phone preview/).waitFor()
  const acknowledgedDrill = (await localLedger(page))['simulation-unresolved']
  assert.equal(acknowledgedDrill.deliveries.length, 2)

  await page.getByRole('button', { name: 'Alert sound' }).click()
  await click('Simulate unresolved incident')
  await notice.getByText('Backup Telegram', { exact: true }).waitFor({ timeout: 15000 })
  await notice.getByText('Backup SMS', { exact: true }).waitFor()
  const ledger = await localLedger(page)
  assert.deepEqual(ledger['simulation-unresolved'], acknowledgedDrill)
  assert.equal(ledger['simulation-unresolved-2'].deliveries.length, 4)
  await dismiss()
  await page.setViewportSize({ width: 390, height: 844 })
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390)
  assert.deepEqual(errors, [])

  const live = await browser.newPage()
  const actions = []
  const fakeSnapshot = {
    liveAvailable: true, caregiverPhone: '',
    timing: { verificationSeconds: 3, escalationSeconds: 8 },
    channels: { Primary: { Telegram: true, SMS: true }, Backup: { Telegram: false, SMS: false } }, incidents: {},
  }
  await live.route('**/api/alerts', async (route) => {
    if (route.request().method() === 'POST') actions.push(route.request().postDataJSON())
    await route.fulfill({ json: fakeSnapshot })
  })
  await live.goto(url)
  const startLive = live.getByRole('button', { name: 'Start live demo' })
  await startLive.waitFor()
  await speedUp(live)
  await startLive.click()
  await seek(live, 57)
  await live.getByRole('button', { name: 'Pause', exact: true }).click()
  assert.deepEqual(actions, [])
  await startLive.click()
  await live.getByRole('complementary', { name: 'Caregiver call prompt' }).waitFor({ timeout: 12000 })
  await live.getByText('Live phone delivery armed', { exact: true }).waitFor()
  await live.getByRole('button', { name: 'Pause', exact: true }).click()
  assert.deepEqual(actions, [{ action: 'open', id: 'unattended-15' }])
  await live.getByRole('button', { name: /Resident may be unattended.*Urgent.*Needs review/ }).click()
  await live.getByRole('button', { name: 'Replay evidence' }).click()
  await live.getByRole('region', { name: 'Event timeline' }).getByRole('button', { name: /Resident may be unattended/ }).waitFor()
  assert.deepEqual(actions, [{ action: 'open', id: 'unattended-15' }])
  console.log('Chrome verified repeat-run alert prompts and sound after refresh, receipt deduplication, repeated backup drills, and explicit live playback with a mocked adapter.')
} finally {
  await browser.close()
}
