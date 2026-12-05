import { useEffect, useRef, useState } from 'react'
import { acknowledge, defaultTiming, escalationPending, noticesCrossed, openIncident, reserveEscalations, simulatedChannels, simulatedIncidentId, simulationDrills, type Ack, type Channels, type Ledger, type Notice } from './notifications'
import type { CareEvent, Scenario } from './rules'

const STORAGE_KEY = 'carecircle.notifications.v1'
export type DeliveryMode = 'simulation' | 'live' | 'off'

interface Snapshot {
  timing: typeof defaultTiming
  channels: Channels
  liveAvailable: boolean
  caregiverPhone: string
  incidents: Ledger
}

function readSimulation(): Ledger {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') ?? {}
  } catch {
    return {}
  }
}

export function useNotifications(scenario: Scenario) {
  const [simulation, setSimulation] = useState(readSimulation)
  const local = useRef(simulation)
  const [live, setLive] = useState<Snapshot>()
  const [liveError, setLiveError] = useState('')
  const [prompt, setPrompt] = useState<{ id: string; notice: Notice; live: boolean; hasSavedDelivery: boolean }>()
  const [now, setNow] = useState(Date.now)
  const sentLive = useRef(new Set<string>())
  const queue = useRef(Promise.resolve())
  const nextRequest = useRef(0)
  const latestResponse = useRef(0)
  const timing = live?.timing ?? defaultTiming

  function changeSimulation(change: (ledger: Ledger) => boolean) {
    const next = structuredClone(local.current)
    if (!change(next)) return
    local.current = next
    setSimulation(next)
    try {
      if (Object.keys(next).length) localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
      else localStorage.removeItem(STORAGE_KEY)
    } catch {
      // This session can continue with its in-memory ledger.
    }
  }

  function accept(snapshot: Snapshot, request: number) {
    if (request < latestResponse.current) return
    latestResponse.current = request
    setLive(snapshot)
  }

  useEffect(() => {
    const controller = new AbortController()
    let timer: ReturnType<typeof setInterval> | undefined
    async function refresh() {
      const request = ++nextRequest.current
      try {
        const response = await fetch('/api/alerts', { signal: controller.signal, cache: 'no-store' })
        if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) return
        const snapshot: Snapshot = await response.json()
        accept(snapshot, request)
        if (snapshot.liveAvailable && !timer && !controller.signal.aborted) timer = setInterval(() => void refresh(), 1200)
      } catch {
        // Static deployments use the browser simulation.
      }
    }
    void refresh()
    return () => {
      controller.abort()
      if (timer) clearInterval(timer)
    }
  }, [])

  useEffect(() => {
    const timer = setInterval(() => {
      const time = Date.now()
      setNow(time)
      if (Object.values(local.current).some((entry) => entry.escalateAt !== undefined && entry.escalateAt <= time
        && !entry.acknowledgment && entry.recoveredAt === undefined && !entry.deliveries.some(({ stage }) => stage === 'Backup'))) {
        changeSimulation((ledger) => reserveEscalations(ledger, time, simulatedChannels, true).length > 0)
      }
    }, 350)
    return () => clearInterval(timer)
  }, [])

  function actLive(action: 'open' | 'recover' | 'acknowledge', id: string) {
    queue.current = queue.current.then(async () => {
      const request = ++nextRequest.current
      try {
        const response = await fetch('/api/alerts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action, id }),
        })
        if (!response.ok) throw new Error()
        accept(await response.json(), request)
        setLiveError('')
      } catch {
        if (action === 'open') sentLive.current.delete(id)
        setLiveError('The local alert server could not update delivery. Check the server and try again.')
      }
    })
  }

  function open(notice: Notice, mode: Exclude<DeliveryMode, 'off'>) {
    const hasSavedDelivery = mode === 'simulation' && Boolean(local.current[notice.id])
    if (mode === 'live') {
      if (live?.incidents[notice.id] || sentLive.current.has(notice.id)) return
      sentLive.current.add(notice.id)
      actLive('open', notice.id)
    } else if (!hasSavedDelivery) {
      changeSimulation((ledger) => Boolean(openIncident(ledger, notice, Date.now(), timing.escalationSeconds, simulatedChannels, true)))
    }
    setPrompt({ id: notice.id, notice, live: mode === 'live', hasSavedDelivery })
  }

  function recoverObserved(events: CareEvent[], isLive: boolean) {
    for (const event of events) {
      const recoveredAt = event.recoveredAt
      if (recoveredAt === undefined) continue
      if (isLive) {
        const incident = live?.incidents[event.id]
        if ((incident || sentLive.current.has(event.id)) && incident?.recoveredAt === undefined) actLive('recover', event.id)
      } else {
        changeSimulation((ledger) => {
          const incident = ledger[event.id]
          if (!incident || incident.recoveredAt !== undefined) return false
          incident.recoveredAt = recoveredAt
          return true
        })
      }
    }
  }

  function advance(events: CareEvent[], before: number, time: number, mode: DeliveryMode) {
    if (mode === 'off' || time <= before) return
    for (const notice of noticesCrossed(events, before, time, scenario.room, scenario.home, timing.verificationSeconds)) {
      open(notice, mode)
    }
  }

  function ack(id: string, source: Ack['source'], isLive: boolean) {
    if (isLive) {
      actLive('acknowledge', id)
    } else {
      changeSimulation((ledger) => {
        if (!ledger[id] || ledger[id].acknowledgment) return false
        acknowledge(ledger[id], { at: Date.now(), source })
        return true
      })
    }
  }

  function simulateUnresolved() {
    const drills = simulationDrills(local.current)
    if (drills.some(escalationPending)) return
    const run = drills.length + 1
    const id = run === 1 ? simulatedIncidentId : `${simulatedIncidentId}-${run}`
    open({
      id, title: `Unresolved unattended incident (drill${run === 1 ? '' : ` ${run}`})`,
      reason: 'This practice alert stays open so you can test backup notification.',
      room: scenario.room, home: scenario.home, time: 15, notifyAt: 15, severity: 'Urgent',
      nextAction: 'Choose I’m checking to cancel the backup alert, or wait for the countdown.',
    }, 'simulation')
    return id
  }

  function reset() {
    changeSimulation((ledger) => {
      for (const id of Object.keys(ledger)) delete ledger[id]
      return true
    })
    setPrompt(undefined)
  }

  return { simulation, live, liveError, timing, now, prompt, dismiss: () => setPrompt(undefined), advance, recoverObserved, ack, simulateUnresolved, reset }
}
