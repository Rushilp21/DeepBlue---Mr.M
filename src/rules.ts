export interface Observation {
  time: number
  cameraHealth: 'healthy' | 'blocked' | 'offline'
  residentVisible: boolean | null
  caregiverVisible: boolean | null
  bluetooth: 'nearby' | 'away'
  doorEvent: 'opened' | null
  peopleCount: number | null
  expectedPeopleCount: number
  scheduledShift: boolean
  approvedBreak: boolean
  taskTap: string | null
}

export interface Scenario {
  home: string
  room: string
  resident: string
  caregiver: string
  family: string
  duration: number
  absenceThreshold: number
  shift: { start: string; end: string }
  break: { start: number; end: number }
  observations: Observation[]
}

type PresenceState = 'Verified present' | 'Not detected' | 'Approved break' | 'Cannot verify'
export type EventKind = 'unattended' | 'visitor' | 'camera' | 'conflict' | 'task'

export interface CareEvent {
  id: string
  kind: EventKind
  time: number
  title: string
  reason: string
  evidence: string[]
  severity: 'Attention' | 'Advisory' | 'Information'
  recoveredAt?: number
}

export interface Review {
  acknowledged?: boolean
  acknowledgment?: { at: number; source: 'Dashboard' | 'Telegram' | 'Phone preview' }
  notes?: string[]
}

export function demoClock(seconds: number) {
  const wholeSeconds = Math.floor(seconds)
  const minute = String(Math.floor(wholeSeconds / 60)).padStart(2, '0')
  const second = String(wholeSeconds % 60).padStart(2, '0')
  return `10:${minute}:${second} AM`
}

export function videoTime(seconds: number) {
  const wholeSeconds = Math.floor(seconds)
  return `${Math.floor(wholeSeconds / 60)}:${String(wholeSeconds % 60).padStart(2, '0')}`
}

function presence(row: Observation): PresenceState {
  if (row.cameraHealth !== 'healthy' || row.caregiverVisible === null) return 'Cannot verify'
  if (row.caregiverVisible !== (row.bluetooth === 'nearby')) return 'Cannot verify'
  if (row.approvedBreak) return 'Approved break'
  return row.caregiverVisible ? 'Verified present' : 'Not detected'
}

function absenceEligible(row: Observation) {
  return presence(row) === 'Not detected' && row.scheduledShift && row.residentVisible === true
}

export function evaluate(scenario: Scenario, videoSeconds: number) {
  const time = Math.max(0, Math.min(videoSeconds, scenario.duration))
  const events: CareEvent[] = []
  let current = scenario.observations[0]
  let absenceStart: number | undefined
  let unattended: CareEvent | undefined
  let visitor: CareEvent | undefined
  let verification: CareEvent | undefined

  function record(kind: EventKind, at: number, details: Omit<CareEvent, 'id' | 'kind' | 'time'>) {
    const event = { id: `${kind}-${at}`, kind, time: at, ...details }
    events.push(event)
    return event
  }

  function recordAbsence(through: number, includeBoundary: boolean) {
    if (absenceStart === undefined || unattended) return
    const at = absenceStart + scenario.absenceThreshold
    if (at > through || (at === through && !includeBoundary)) return
    unattended = record('unattended', at, {
      title: 'Resident may be unattended',
      reason: `The resident is visible. The caregiver has been out of view for ${scenario.absenceThreshold} seconds, Bluetooth is away, and no break is active.`,
      evidence: ['Camera healthy · resident visible · caregiver out of view', 'Caregiver Bluetooth away', 'Scheduled shift active · no approved break'],
      severity: 'Attention',
    })
  }

  for (const row of scenario.observations) {
    if (row.time > time) break
    recordAbsence(row.time, false)
    current = row
    absenceStart = absenceEligible(row) ? (absenceStart ?? row.time) : undefined
    if (presence(row) === 'Verified present' && unattended) {
      unattended.recoveredAt = row.time
      unattended = undefined
    }
    recordAbsence(row.time, true)

    const verificationIssue = verificationEvidence(row)
    if (verification && verification.title !== verificationIssue?.title) {
      verification.recoveredAt = row.time
      verification = undefined
    }
    if (verificationIssue && !verification) {
      verification = record(verificationIssue.kind, row.time, verificationIssue)
    }

    if (row.cameraHealth === 'healthy' && row.peopleCount !== null) {
      if (row.peopleCount <= row.expectedPeopleCount && visitor) {
        visitor.recoveredAt = row.time
        visitor = undefined
      }
      if (row.peopleCount > row.expectedPeopleCount && row.doorEvent === 'opened' && !visitor) {
        visitor = record('visitor', row.time, {
          title: 'Unexpected visitor',
          reason: `${row.peopleCount} people were observed and ${row.expectedPeopleCount} were expected. The visitor’s identity is unknown.`,
          evidence: [`Camera observed ${row.peopleCount} people · ${row.expectedPeopleCount} expected`, 'Door opened'],
          severity: 'Advisory',
        })
      }
    }

    if (row.taskTap) {
      record('task', row.time, {
        title: row.taskTap,
        reason: 'The caregiver recorded a meal check-in during the scheduled shift.',
        evidence: ['Caregiver task tap · meal check-in'],
        severity: 'Information',
      })
    }
  }
  recordAbsence(time, true)
  const state = presence(current)
  const remaining = absenceStart === undefined ? 0 : Math.max(0, Math.ceil(absenceStart + scenario.absenceThreshold - time))
  const reasons = {
    'Verified present': 'The caregiver is visible on the camera and their Bluetooth signal is nearby.',
    'Not detected': 'The caregiver is out of view and their Bluetooth signal is away.',
    'Approved break': `The caregiver is on an approved break until ${demoClock(scenario.break.end)}.`,
    'Cannot verify': verificationEvidence(current)?.reason ?? 'Caregiver observations are unavailable.',
  }
  return { state, remaining, reason: reasons[state], observation: current, events }
}

function verificationEvidence(row: Observation): (Pick<CareEvent, 'title' | 'reason' | 'evidence' | 'severity'> & { kind: 'camera' | 'conflict' }) | undefined {
  if (presence(row) !== 'Cannot verify') return
  const title = row.cameraHealth === 'blocked' ? 'Camera feed obstructed'
    : row.cameraHealth === 'offline' ? 'Camera offline'
      : row.caregiverVisible === null ? 'Camera observation unavailable'
        : 'Caregiver signals disagree'
  return {
    kind: row.cameraHealth === 'healthy' && row.caregiverVisible !== null ? 'conflict' : 'camera',
    title,
    reason: title === 'Caregiver signals disagree'
      ? 'The camera and caregiver Bluetooth signals do not agree.'
      : `${title}. Visual observations are unavailable.`,
    evidence: [title, `Caregiver Bluetooth ${row.bluetooth}`],
    severity: 'Advisory',
  }
}
