import type { CareEvent, Review } from './rules.ts'

export const defaultTiming = { verificationSeconds: 3, escalationSeconds: 8 }
export const simulatedIncidentId = 'simulation-unresolved'
export type Channel = 'Telegram' | 'SMS'
export type Stage = 'Primary' | 'Backup'
export type Ack = NonNullable<Review['acknowledgment']>
export type DeliveryStatus = 'pending' | 'simulated' | 'sent' | 'submitted' | 'failed' | 'unconfigured'

export interface Notice {
  id: string
  title: string
  reason: string
  room: string
  home: string
  time: number
  notifyAt: number
  severity: 'Urgent' | 'Advisory'
  nextAction: string
}

export interface Delivery {
  channel: Channel
  stage: Stage
  status: DeliveryStatus
  at: number
}

export interface Incident {
  notice: Notice
  openedAt: number
  escalateAt?: number
  recoveredAt?: number
  acknowledgment?: Ack
  deliveries: Delivery[]
}

export type Ledger = Record<string, Incident>
export type Channels = Record<Stage, Record<Channel, boolean>>
export const simulatedChannels: Channels = {
  Primary: { Telegram: true, SMS: true },
  Backup: { Telegram: true, SMS: true },
}

export function simulationDrills(ledger: Ledger) {
  return Object.values(ledger).filter(({ notice }) => notice.id === simulatedIncidentId || notice.id.startsWith(`${simulatedIncidentId}-`))
}

export function escalationPending(incident: Incident | undefined) {
  return incident?.escalateAt !== undefined && !incident.acknowledgment && incident.recoveredAt === undefined
    && !incident.deliveries.some(({ stage }) => stage === 'Backup')
}

export function noticeFor(event: CareEvent, room: string, home: string, verificationSeconds: number): Notice | undefined {
  if (event.kind === 'task') return
  const notifyAt = event.time + (event.kind === 'camera' || event.kind === 'conflict' ? verificationSeconds : 0)
  if (event.recoveredAt !== undefined && event.recoveredAt <= notifyAt) return
  return {
    id: event.id,
    title: event.title,
    reason: event.reason,
    room,
    home,
    time: event.time,
    notifyAt,
    severity: event.kind === 'unattended' ? 'Urgent' : 'Advisory',
    nextAction: event.kind === 'visitor' ? 'Ask the caregiver who is visiting.'
      : event.kind === 'unattended' ? 'Check on the resident or call the caregiver.'
        : 'Ask the caregiver to check the camera and phone signal.',
  }
}

export function noticesCrossed(events: CareEvent[], before: number, now: number, room: string, home: string, verificationSeconds: number) {
  if (now <= before) return []
  return events.flatMap((event) => {
    const notice = noticeFor(event, room, home, verificationSeconds)
    return notice && notice.notifyAt > before && notice.notifyAt <= now ? [notice] : []
  })
}

export function reserveStage(incident: Incident, stage: Stage, now: number, channels: Channels, simulated = false) {
  if (incident.deliveries.some((delivery) => delivery.stage === stage)) return []
  const deliveries: Delivery[] = (['Telegram', 'SMS'] as const).map((channel) => ({
    channel, stage, at: now,
    status: channels[stage][channel] ? (simulated ? 'simulated' : 'pending') : 'unconfigured',
  }))
  incident.deliveries.push(...deliveries)
  return deliveries
}

export function openIncident(ledger: Ledger, notice: Notice, now: number, escalationSeconds: number, channels: Channels, simulated = false) {
  if (ledger[notice.id]) return
  const incident: Incident = { notice, openedAt: now, deliveries: [] }
  if (notice.severity === 'Urgent') incident.escalateAt = now + escalationSeconds * 1000
  ledger[notice.id] = incident
  reserveStage(incident, 'Primary', now, channels, simulated)
  return incident
}

export function acknowledge(incident: Incident | undefined, acknowledgment: Ack) {
  if (incident) incident.acknowledgment ??= acknowledgment
}

export function reserveEscalations(ledger: Ledger, now: number, channels: Channels, simulated = false) {
  return Object.values(ledger).flatMap((incident) => {
    if (incident.escalateAt === undefined || incident.escalateAt > now || incident.recoveredAt !== undefined || incident.acknowledgment) return []
    return reserveStage(incident, 'Backup', now, channels, simulated).map((delivery) => ({ incident, delivery }))
  })
}
