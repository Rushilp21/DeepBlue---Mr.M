import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { acknowledge, defaultTiming, noticeFor, openIncident, reserveEscalations } from '../src/notifications.ts'
import { demoClock, evaluate } from '../src/rules.ts'
import { createProviders } from './providers.mjs'

function seconds(value, fallback) {
  const number = Number(value)
  return Number.isInteger(number) && number > 0 && number <= 300 ? number : fallback
}

export function createAlertAdapter({ env, scenario, file = resolve('.carecircle/alerts.json'), providers = createProviders(env), now = Date.now }) {
  const timing = {
    verificationSeconds: seconds(env.CARECIRCLE_VERIFY_SECONDS, defaultTiming.verificationSeconds),
    escalationSeconds: seconds(env.CARECIRCLE_ESCALATION_SECONDS, defaultTiming.escalationSeconds),
  }
  const catalogue = new Map(evaluate(scenario, scenario.duration).events.flatMap((event) => {
    const notice = noticeFor(event, scenario.room, scenario.home, timing.verificationSeconds)
    return notice && notice.notifyAt < scenario.duration ? [[notice.id, { notice, recoveredAt: event.recoveredAt }]] : []
  }))
  const state = existsSync(file)
    ? JSON.parse(readFileSync(file, 'utf8'))
    : { incidents: {}, receipts: {}, offset: 0 }
  const { incidents, receipts } = state
  const channels = providers.channels
  const liveAvailable = Object.values(channels.Primary).some(Boolean)
  const controller = new AbortController()
  let timer
  let checkingSms = false

  function persist() {
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(`${file}.tmp`, JSON.stringify(state), { mode: 0o600 })
    renameSync(`${file}.tmp`, file)
  }

  let interrupted = false
  for (const incident of Object.values(incidents)) {
    for (const delivery of incident.deliveries) {
      if (delivery.status !== 'pending') continue
      delivery.status = 'failed'
      interrupted = true
    }
  }
  if (interrupted) persist()

  const keyFor = (id, delivery) => `${id}:${delivery.stage}:${delivery.channel}`
  const snapshot = () => ({ timing, channels, liveAvailable, caregiverPhone: providers.caregiverPhone, incidents })

  async function deliver(incident, delivery) {
    if (delivery.status !== 'pending') return
    const { notice } = incident
    const text = [
      `CareCircle · ${delivery.stage === 'Backup' ? 'Backup check' : notice.severity === 'Urgent' ? 'Please check' : 'Advisory'}`,
      `${notice.room} · ${demoClock(notice.time)} · ${notice.home} (demo)`,
      notice.title, notice.reason, notice.nextAction,
    ].join('\n')
    try {
      const result = await providers.send(delivery.channel, delivery.stage, text, notice.id)
      delivery.status = result.status
      receipts[keyFor(notice.id, delivery)] = result.receipt
    } catch {
      delivery.status = 'failed'
    }
    persist()
  }

  async function refreshSms() {
    if (checkingSms) return
    checkingSms = true
    try {
      for (const incident of Object.values(incidents)) {
        for (const delivery of incident.deliveries) {
          const sid = receipts[keyFor(incident.notice.id, delivery)]?.sid
          if (delivery.status !== 'submitted' || !sid) continue
          const status = await providers.getSmsStatus(sid).catch(() => 'submitted')
          if (status !== delivery.status) {
            delivery.status = status
            persist()
          }
        }
      }
    } finally {
      checkingSms = false
    }
  }

  function tick() {
    const reserved = reserveEscalations(incidents, now(), channels)
    if (reserved.length) persist()
    return Promise.all(reserved.map(({ incident, delivery }) => deliver(incident, delivery)))
  }

  function act(action, id) {
    const known = catalogue.get(id)
    if (!known || !liveAvailable) return false
    if (action === 'open') {
      const incident = openIncident(incidents, known.notice, now(), timing.escalationSeconds, channels)
      if (incident) {
        persist()
        for (const delivery of incident.deliveries) void deliver(incident, delivery).catch(() => {})
      }
    } else if (action === 'acknowledge' && incidents[id]) {
      acknowledge(incidents[id], { at: now(), source: 'Dashboard' })
      persist()
    } else if (action === 'recover' && incidents[id] && known.recoveredAt !== undefined) {
      incidents[id].recoveredAt ??= known.recoveredAt
      persist()
    } else {
      return false
    }
    return true
  }

  function callback(query) {
    const id = typeof query.data === 'string' && query.data.startsWith('care:') ? query.data.slice(5) : ''
    const incident = Object.hasOwn(incidents, id) ? incidents[id] : undefined
    const chat = String(query.message?.chat?.id ?? '')
    if (!incident || query.message?.chat?.type !== 'private' || !providers.authorizedChat(chat) || String(query.from?.id) !== chat) return false
    const confirmed = incident.deliveries.some((delivery) => {
      const receipt = receipts[keyFor(id, delivery)]
      return delivery.channel === 'Telegram' && delivery.status === 'sent' && receipt?.chat === chat && receipt?.message === query.message.message_id
    })
    if (!confirmed) return false
    acknowledge(incident, { at: now(), source: 'Telegram' })
    persist()
    return true
  }

  async function pollTelegram() {
    while (!controller.signal.aborted) {
      try {
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(25000)])
        const updates = await providers.telegram('getUpdates', {
          offset: state.offset, timeout: 15, allowed_updates: ['callback_query'],
        }, signal)
        for (const update of updates) {
          const query = update.callback_query
          if (query) {
            const accepted = callback(query)
            await providers.telegram('answerCallbackQuery', {
              callback_query_id: query.id,
              text: accepted ? 'CareCircle recorded your acknowledgment.' : 'This alert is unavailable.',
            }, signal).catch(() => {})
          }
          state.offset = Math.max(state.offset, update.update_id + 1)
        }
        if (updates.length) persist()
      } catch {
        if (!controller.signal.aborted) await new Promise((resume) => setTimeout(resume, 3000))
      }
    }
  }

  function start() {
    if (timer || !liveAvailable) return
    timer = setInterval(() => {
      void tick().catch(() => {})
      void refreshSms().catch(() => {})
    }, 2000)
    timer.unref()
    if (providers.canPoll) void pollTelegram()
  }

  function close() {
    clearInterval(timer)
    controller.abort()
  }

  async function middleware(req, res, next) {
    if (req.url?.split('?')[0] !== '/api/alerts') return next()
    res.setHeader('Content-Type', 'application/json')
    res.setHeader('Cache-Control', 'no-store')
    const respond = (status, data) => {
      res.statusCode = status
      res.end(JSON.stringify(data))
    }
    const host = req.headers.host ?? ''
    const loopback = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host)
    const origin = req.headers.origin
    const localClient = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)
    if (!localClient || !loopback || (origin && origin !== `http://${host}`) || req.headers['sec-fetch-site'] === 'cross-site') {
      return respond(403, { error: 'Use the local CareCircle server.' })
    }
    if (req.method === 'GET') return respond(200, snapshot())
    if (req.method !== 'POST') return respond(405, { error: 'Unsupported method.' })
    if (!req.headers['content-type']?.startsWith('application/json')) return respond(415, { error: 'Expected JSON.' })
    try {
      let body = ''
      for await (const chunk of req) {
        body += chunk
        if (body.length > 4096) return respond(413, { error: 'Request too large.' })
      }
      const { action, id } = JSON.parse(body)
      if (typeof id !== 'string' || !act(action, id)) return respond(400, { error: 'Alert action unavailable.' })
      return respond(200, snapshot())
    } catch {
      return respond(500, { error: 'Could not update alert delivery.' })
    }
  }

  return { act, callback, close, middleware, snapshot, start, tick }
}
