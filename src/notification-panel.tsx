import { useState } from 'react'
import { CardHeading, Icon } from './icons'
import { escalationPending, simulationDrills, type Ack, type Delivery, type Incident, type Ledger, type Notice } from './notifications'
import { demoClock } from './rules'

function deliveryText(delivery: Delivery) {
  switch (delivery.status) {
    case 'simulated': return delivery.channel === 'Telegram' ? 'Message sent (simulated)' : 'SMS sent (simulated)'
    case 'sent': return delivery.channel === 'Telegram' ? 'Sent to Telegram' : 'SMS sent'
    case 'submitted': return 'Accepted by SMS provider'
    case 'failed': return 'Delivery failed'
    case 'pending': return 'Sending…'
    case 'unconfigured': return delivery.stage === 'Backup' ? 'Backup contact not configured' : 'Channel not configured'
  }
}

export function ackText(acknowledgment: Ack) {
  const at = new Date(acknowledgment.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })
  return `I’m checking · ${acknowledgment.source} · ${at}`
}

export function NotificationPanel({ incidents, live, liveError, selectedId, displayNotice, now, escalationSeconds, hasBackup, soundEnabled, onTestSound, onAck, onDrill }: {
  incidents: Ledger; live: boolean; liveError: string; selectedId?: string; displayNotice?: Notice
  now: number; escalationSeconds: number; hasBackup: boolean; soundEnabled: boolean
  onTestSound: () => void; onAck: (id: string, source: Ack['source']) => void; onDrill: () => string | undefined
}) {
  const [chosen, setChosen] = useState<string>()
  const history = Object.values(incidents)
  const incident = (chosen ? incidents[chosen] : undefined) ?? (selectedId ? incidents[selectedId] : undefined) ?? history.at(-1)
  const notice = incident?.notice ?? displayNotice
  const waiting = escalationPending(incident)
  return <section className="card notification-card" aria-labelledby="notification-title">
    <div className="card-heading">
      <CardHeading icon="send" title="Family notification" id="notification-title" subtitle={live ? 'Live phone delivery' : 'Simulated delivery · Telegram and SMS'} />
      <button className="button secondary test-sound" disabled={!soundEnabled} onClick={onTestSound}><Icon name="bell" size={15} /> Test sound</button>
    </div>
    {live && liveError && <p className="notification-empty warn-text" role="alert">{liveError}</p>}
    {live && !hasBackup && <p className="notification-empty">Backup contact not configured.</p>}
    {history.length > 1 && <div className="delivery-picker">
      <label htmlFor="delivery-incident">Notification history</label>
      <select id="delivery-incident" value={incident?.notice.id ?? ''} onChange={(event) => setChosen(event.target.value)}>
        {history.map(({ notice: entry }) => <option key={entry.id} value={entry.id}>{demoClock(entry.time)} · {entry.title}</option>)}
      </select>
    </div>}
    {notice ? <div className={`message-bubble ${notice.severity === 'Urgent' ? 'urgent-message' : ''}`}>
      <span>CareCircle · {notice.severity === 'Urgent' ? 'Please check' : 'Advisory'}</span>
      <strong>{notice.title}</strong>
      <p>{notice.room} · {demoClock(notice.time)} · {notice.home}</p>
      <p>{notice.reason}</p>
      <p><b>Next action</b> · {notice.nextAction}</p>
      {incident ? <>
        <ul className="delivery-list" aria-label="Delivery status">
          {incident.deliveries.map((delivery) => <li key={`${delivery.stage}-${delivery.channel}`}>
            <span><Icon name={delivery.channel === 'Telegram' ? 'send' : 'message'} size={15} /> {delivery.stage} {delivery.channel}</span>
            <strong className={delivery.status === 'failed' ? 'warn-text' : ''}>{deliveryText(delivery)}</strong>
          </li>)}
        </ul>
        {waiting && (hasBackup
          ? <p>Backup notification in {Math.max(0, Math.ceil(((incident.escalateAt ?? now) - now) / 1000))} s if still unresolved.</p>
          : <p>Backup notification unavailable.</p>)}
        {incident.recoveredAt !== undefined && <p className="good-text">{notice.severity === 'Urgent' ? 'Caregiver detected again' : 'Condition recovered'} · {demoClock(incident.recoveredAt)}</p>}
        {incident.acknowledgment
          ? <p className="good-text">{ackText(incident.acknowledgment)}</p>
          : <button className="button confirm" onClick={() => onAck(notice.id, live ? 'Dashboard' : 'Phone preview')}>I’m checking</button>}
      </> : <p>Playback preview · No message sent.</p>}
    </div> : <p className="notification-empty">Telegram and SMS updates will appear here when an alert is raised.</p>}
    {!live && <div className="drill-controls">
      <button className="button secondary" disabled={simulationDrills(incidents).some(escalationPending)} onClick={() => {
        const id = onDrill()
        if (id) setChosen(id)
      }}>Simulate unresolved incident</button>
      <p>Practice backup delivery after {escalationSeconds} s or acknowledge before the countdown ends.</p>
    </div>}
  </section>
}

export function CaregiverPrompt({ notice, incident, caregiver, phone, hasSavedDelivery, onDismiss, onAck }: {
  notice: Notice; incident?: Incident; caregiver: string; phone: string; hasSavedDelivery: boolean; onDismiss: () => void; onAck: () => void
}) {
  const [called, setCalled] = useState(false)
  return <aside className={`caregiver-prompt ${notice.severity === 'Urgent' ? 'urgent' : ''}`} aria-label="Caregiver call prompt">
    <div className="prompt-heading"><strong>{notice.severity} · {notice.title}</strong><button className="button secondary" onClick={onDismiss} aria-label="Dismiss call prompt">×</button></div>
    <p>{notice.nextAction} Caregiver on shift · {caregiver}</p>
    {hasSavedDelivery && <p>Demo preview · Showing saved delivery receipts.</p>}
    {incident && <ul className="prompt-receipts" aria-label="Primary delivery">
      {incident.deliveries.filter(({ stage }) => stage === 'Primary').map((delivery) => (
        <li key={delivery.channel}><Icon name={delivery.channel === 'Telegram' ? 'send' : 'message'} size={14} />
          <strong>{delivery.channel}</strong> {deliveryText(delivery)}
        </li>
      ))}
    </ul>}
    <div className="prompt-actions">
      {phone
        ? <a className="button primary" href={`tel:${phone}`}><Icon name="phone" size={16} /> Call caregiver</a>
        : <button className="button primary" onClick={() => setCalled(true)}><Icon name="phone" size={16} /> Call caregiver</button>}
      <button className="button confirm" onClick={onAck}>I’m checking</button>
    </div>
    {called && <p className="good-text" role="status">Simulated call to {caregiver}.</p>}
  </aside>
}
