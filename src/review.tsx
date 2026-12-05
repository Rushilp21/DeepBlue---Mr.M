import { useState, type FormEvent } from 'react'
import { CardHeading, Icon } from './icons'
import { demoClock, type CareEvent, type Review, type Scenario } from './rules'

const eventIcons = { unattended: 'alert', visitor: 'people', camera: 'camera', task: 'check' } as const

interface ReviewProps {
  scenario: Scenario
  events: CareEvent[]
  selectedId?: string
  reviews: Record<string, Review>
  onSelect: (id: string) => void
  onReplay: (at: number) => void
  onReview: (id: string, update: (review: Review) => Review) => void
  soundEnabled: boolean
  onTestSound: () => void
}

export function ReviewPanel({ scenario, events, selectedId, reviews, onSelect, onReplay, onReview, soundEnabled, onTestSound }: ReviewProps) {
  const selected = events.find(({ id }) => id === selectedId) ?? events.at(-1)
  const alert = selected && selected.severity !== 'Information' ? selected : [...events].reverse().find(({ severity }) => severity !== 'Information')
  const openAlerts = events.filter(({ severity, id }) => severity !== 'Information' && !reviews[id]?.acknowledged).length
  return <div className="review-grid">
    <section className="card timeline-card" aria-labelledby="timeline-title">
      <div className="card-heading">
        <CardHeading icon="list" title="Event timeline" id="timeline-title" subtitle="Events observed up to the current playback time" />
        <span className="review-count">{openAlerts} to review</span>
      </div>
      {events.length ? <ol className="event-list">{events.map((event) => (
        <li key={event.id}>
          <button className={`event-button ${selected?.id === event.id ? 'selected' : ''}`} aria-pressed={selected?.id === event.id} onClick={() => onSelect(event.id)}>
            <span className={`event-icon ${event.severity === 'Attention' ? 'warn-text' : 'good-text'}`}><Icon name={eventIcons[event.kind]} size={17} /></span>
            <span className="event-name"><strong>{event.title}</strong><small>{demoClock(event.time)} · {event.severity}</small></span>
            <span className="event-meta">{reviews[event.id]?.acknowledged ? 'Acknowledged' : event.recoveredAt !== undefined ? 'Recovered' : event.severity !== 'Information' ? 'Needs review' : ''}</span>
            <Icon name="arrow" size={15} />
          </button>
        </li>
      ))}</ol> : <div className="empty"><Icon name="clock" size={21} /><p>Events will appear here as the demo plays.</p></div>}
      {selected && <EventDetails
        key={selected.id}
        event={selected}
        review={reviews[selected.id] ?? {}}
        onReplay={() => {
          onSelect(selected.id)
          onReplay(Math.max(0, selected.time - 3))
        }}
        onAcknowledge={() => onReview(selected.id, (review) => ({ ...review, acknowledged: true }))}
        onNote={(note) => onReview(selected.id, (review) => ({ ...review, notes: [...(review.notes ?? []), note] }))}
        caregiver={scenario.caregiver}
      />}
    </section>
    <div className="status-column">
      <section className="card notification-card" aria-labelledby="notification-title">
        <div className="card-heading">
          <CardHeading icon="send" title="Family notification" id="notification-title" subtitle="Telegram preview · Simulated delivery" />
          <button className="button secondary test-sound" disabled={!soundEnabled} onClick={onTestSound}><Icon name="bell" size={15} /> Test sound</button>
        </div>
        {alert ? <div className="message-bubble">
          <span>CareCircle · {scenario.home}</span>
          <strong>{alert.title}</strong>
          <p>{alert.reason}</p>
          <time>{demoClock(alert.time)}</time>
        </div> : <p className="notification-empty">The first family alert will appear here.</p>}
      </section>
      <section className="card diary-card" aria-labelledby="diary-title">
        <div className="card-heading"><CardHeading icon="note" title="Daily check-in" id="diary-title" subtitle={`Sample diary · ${scenario.resident}`} /></div>
        <dl className="diary-grid">
          <div><dt>Pain</dt><dd>Mild knee stiffness</dd></div>
          <div><dt>Sleep</dt><dd>7 hours</dd></div>
          <div><dt>Appetite</dt><dd>Normal</dd></div>
          <div><dt>Medication</dt><dd>Morning dose recorded</dd></div>
          <div><dt>Mood</dt><dd>Content</dd></div>
        </dl>
        <p className="diary-footer">Planned call languages · Hindi, Marathi, and English</p>
      </section>
    </div>
  </div>
}

function EventDetails({ event, review, onReplay, onAcknowledge, onNote, caregiver }: {
  event: CareEvent
  review: Review
  onReplay: () => void
  onAcknowledge: () => void
  onNote: (note: string) => void
  caregiver: string
}) {
  const [addingNote, setAddingNote] = useState(false)
  const [draft, setDraft] = useState('')

  function saveNote(submission: FormEvent<HTMLFormElement>) {
    submission.preventDefault()
    const note = draft.trim()
    if (!note) return
    onNote(note)
    setDraft('')
    setAddingNote(false)
  }

  return <div className="event-details">
    <div className="detail-heading"><h3>{event.title}</h3><span className="timecode">{demoClock(event.time)}</span></div>
    <p>{event.reason}</p>
    <ul className="detail-evidence">{event.evidence.map((item) => <li key={item}>{item}</li>)}</ul>
    <div className="incident-status">
      {event.recoveredAt !== undefined && <span className="good-text">Condition recovered · {demoClock(event.recoveredAt)}</span>}
      <span>{review.acknowledged ? 'Family acknowledged' : 'Awaiting acknowledgment'}</span>
    </div>
    {review.notes?.map((note, index) => <div className="saved-note" key={index}><strong>{caregiver} · Caregiver note</strong><p>{note}</p></div>)}
    <div className="detail-actions">
      <button className="button secondary" onClick={onReplay} title="Replay the sample footage"><Icon name="replay" size={15} /> Replay evidence</button>
      <button className="button confirm" disabled={review.acknowledged} onClick={onAcknowledge}><Icon name="check" size={16} /> {review.acknowledged ? 'Acknowledged' : 'Acknowledge'}</button>
      <button className="button secondary" aria-expanded={addingNote} onClick={() => setAddingNote(!addingNote)}><Icon name="plus" size={16} /> Add caregiver note</button>
    </div>
    {addingNote && <form className="note-form" onSubmit={saveNote}>
      <label htmlFor="caregiver-note">Caregiver note</label>
      <textarea id="caregiver-note" autoFocus value={draft} maxLength={500} rows={3} placeholder="I stepped out to collect supplies." onChange={(event) => setDraft(event.currentTarget.value)} />
      <button className="button primary" type="submit" disabled={!draft.trim()}>Save note</button>
    </form>}
  </div>
}
