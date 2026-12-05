import { createRoot } from 'react-dom/client'
import { useEffect, useRef, useState } from 'react'
import { playChime } from './chime'
import { CardHeading, Icon } from './icons'
import { CaregiverPrompt, NotificationPanel } from './notification-panel'
import { noticeFor, type Ack } from './notifications'
import { ReviewPanel } from './review'
import { demoClock, evaluate, videoTime, type Review, type Scenario } from './rules'
import { useNotifications, type DeliveryMode } from './use-notifications'
import './style.css'

const STORAGE_KEY = 'carecircle.reviews.v1'
const jumps = [
  { name: 'Caregiver leaves', time: 8, icon: 'door' },
  { name: 'Approved break', time: 24, icon: 'coffee' },
  { name: 'Camera covered', time: 40, icon: 'camera' },
  { name: 'Visitor enters', time: 52, icon: 'people' },
] as const

const stateStyle = {
  'Verified present': { tone: 'good', icon: 'check' },
  'Not detected': { tone: 'warn', icon: 'alert' },
  'Approved break': { tone: 'info', icon: 'coffee' },
  'Cannot verify': { tone: 'warn', icon: 'scan' },
} as const

function loadReviews(): Record<string, Review> {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')
  } catch {
    return {}
  }
}

function App({ scenario }: { scenario: Scenario }) {
  const player = useRef<HTMLVideoElement>(null)
  const audio = useRef<{ context: AudioContext; output: GainNode }>(null)
  const deliveryPath = useRef<DeliveryMode>('simulation')
  const lastProgress = useRef(0)
  const [viewLive, setViewLive] = useState(false)
  const [armed, setArmed] = useState(false)
  const [time, setTime] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [sound, setSound] = useState(true)
  const [soundReady, setSoundReady] = useState(false)
  const [soundUnavailable, setSoundUnavailable] = useState(false)
  const [selectedId, setSelectedId] = useState<string>()
  const [reviews, setReviews] = useState(loadReviews)
  const [mediaError, setMediaError] = useState('')
  const [replaying, setReplaying] = useState(false)
  const notifications = useNotifications(scenario)
  const soundedPrompt = useRef(notifications.prompt)
  const { observation, events, state, reason, remaining } = evaluate(scenario, time)
  const { tone, icon } = stateStyle[state]
  const cameraAvailable = observation.cameraHealth === 'healthy'
  const incidents = viewLive ? (notifications.live?.incidents ?? {}) : notifications.simulation
  const combinedReviews = { ...reviews }
  for (const incident of Object.values(incidents)) {
    combinedReviews[incident.notice.id] = {
      ...reviews[incident.notice.id],
      acknowledged: Boolean(incident.acknowledgment),
      acknowledgment: incident.acknowledgment,
    }
  }
  const previewEvent = events.find(({ id }) => id === selectedId) ?? [...events].reverse().find(({ severity }) => severity !== 'Information')
  const prompt = notifications.prompt
  const promptIncident = prompt ? (prompt.live ? notifications.live?.incidents : notifications.simulation)?.[prompt.id] : undefined
  const activeAlerts = events.filter((event) => event.severity !== 'Information' && event.recoveredAt === undefined
    && (!combinedReviews[event.id]?.acknowledged || (prompt?.hasSavedDelivery && prompt.id === event.id)))
  const showPrompt = prompt && (prompt.hasSavedDelivery
    ? activeAlerts.some(({ id }) => id === prompt.id)
    : !promptIncident?.acknowledgment && promptIncident?.recoveredAt === undefined)

  useEffect(() => {
    try {
      if (Object.keys(reviews).length) localStorage.setItem(STORAGE_KEY, JSON.stringify(reviews))
      else localStorage.removeItem(STORAGE_KEY)
    } catch {
      // The review remains available for the current session if storage is disabled.
    }
  }, [reviews])

  useEffect(() => () => {
    if (audio.current) {
      const { context } = audio.current
      context.onstatechange = null
      void context.close().catch(() => {})
      audio.current = null
    }
  }, [])

  useEffect(() => {
    const channel = audio.current
    if (!sound || !soundReady || channel?.context.state !== 'running') return
    if (!showPrompt || !prompt || prompt.notice.severity !== 'Urgent' || soundedPrompt.current === prompt) return
    playChime(channel.context, channel.output, 'Attention')
    soundedPrompt.current = prompt
  }, [prompt, showPrompt, sound, soundReady])

  async function unlockSound() {
    try {
      if (!audio.current) {
        const context = new AudioContext()
        const output = context.createGain()
        output.connect(context.destination)
        audio.current = { context, output }
        context.onstatechange = () => setSoundReady(context.state === 'running')
      }
      const channel = audio.current
      channel.output.gain.value = 1
      await channel.context.resume()
      setSoundReady(true)
      setSoundUnavailable(false)
      return channel
    } catch {
      setSoundUnavailable(true)
    }
  }

  function syncPlayer(video: HTMLVideoElement) {
    setTime(video.currentTime)
    setPlaying(!video.paused && !video.ended)
  }

  function trackPlayback(video: HTMLVideoElement) {
    const before = lastProgress.current
    const current = video.currentTime
    lastProgress.current = current
    if (!video.seeking && current > before) {
      const recent = evaluate(scenario, current).events
      notifications.advance(recent, before, current, deliveryPath.current)
      const recovered = recent.filter((event) => event.recoveredAt !== undefined && event.recoveredAt > before)
      notifications.recoverObserved(recovered, viewLive)
    }
    if (video.ended) setArmed(false)
    syncPlayer(video)
  }

  function syncSeek(video: HTMLVideoElement) {
    lastProgress.current = video.currentTime
    syncPlayer(video)
  }

  async function play() {
    if (sound) void unlockSound()
    try {
      await player.current?.play()
      setMediaError('')
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        setMediaError('Playback could not start. Press Play to try again.')
      }
    }
  }

  function seek(at: number) {
    const video = player.current
    if (video) {
      if (at > video.currentTime) notifications.recoverObserved(evaluate(scenario, at).events, viewLive)
      video.currentTime = at
      syncSeek(video)
    }
  }

  function startAt(at: number, mode: DeliveryMode = 'simulation', focusEvidence = false) {
    notifications.dismiss()
    deliveryPath.current = mode
    setArmed(mode === 'live')
    if (mode !== 'off') setViewLive(mode === 'live')
    setReplaying(mode === 'off')
    seek(at)
    void play()
    if (focusEvidence) player.current?.scrollIntoView({ block: 'nearest' })
  }

  function reset() {
    player.current?.pause()
    seek(0)
    setSelectedId(undefined)
    setReviews({})
    notifications.reset()
    deliveryPath.current = 'simulation'
    setArmed(false)
    setViewLive(false)
    setReplaying(false)
    setMediaError('')
  }

  function updateReview(id: string, update: (review: Review) => Review) {
    setReviews((current) => ({ ...current, [id]: update(current[id] ?? {}) }))
  }

  function acknowledgeAlert(id: string, source: Ack['source'], isLive = viewLive) {
    const serverIncident = isLive && (Boolean(notifications.live?.incidents[id]) || prompt?.id === id)
    notifications.ack(id, source, serverIncident)
    if (!serverIncident) {
      updateReview(id, (review) => ({
        ...review, acknowledged: true, acknowledgment: review.acknowledgment ?? { at: Date.now(), source },
      }))
    }
  }

  function togglePlayback() {
    if (player.current?.paused) void play()
    else player.current?.pause()
  }

  return <>
    <header className="app-header">
      <div className="container app-bar">
        <div className="identity">
          <span className="brand-mark"><Icon name="heart" size={22} /></span>
          <span className="brand-name">CareCircle</span>
          <span className="brand-divider" />
          <span className="home-name"><Icon name="home" size={16} /> {scenario.home}</span>
        </div>
        <div className="header-right">
          <span className="simulation"><span /> Simulated footage and sensor data</span>
          <span className="avatar" title={scenario.family} aria-label={scenario.family}>{scenario.family.split(' ').map((name) => name[0]).join('')}</span>
        </div>
      </div>
    </header>
    <main className="container dashboard">
      <section className="page-heading">
        <div>
          <h1>Family dashboard</h1>
          <p>Care at {scenario.home} <span>·</span> {scenario.resident}’s scheduled shift</p>
        </div>
        <div className="heading-actions">
          <button className="button sound-button" aria-label="Alert sound" aria-pressed={sound} onClick={() => {
            if (!sound) void unlockSound()
            else if (audio.current) audio.current.output.gain.value = 0
            setSound(!sound)
          }}><Icon name={sound && !soundUnavailable ? 'bell' : 'muted'} size={17} /> <span>{soundUnavailable && sound ? 'Sound unavailable' : sound ? 'Sound on' : 'Enable sound'}</span></button>
          <button className="button secondary" onClick={reset}><Icon name="replay" size={16} /> Reset demo</button>
          <button className="button primary" onClick={() => startAt(0)}><Icon name="play" size={17} /> Start demo</button>
        </div>
      </section>

      <div className="delivery-mode">
        <span>{armed ? 'Live phone delivery armed' : viewLive ? 'Live delivery history · Playback delivery paused' : replaying ? 'Playback review · No new messages' : 'Simulated delivery · Telegram and SMS'}</span>
        {notifications.live?.liveAvailable && <div className="delivery-actions">
          {!viewLive && <button className="button secondary" onClick={() => {
            deliveryPath.current = 'off'
            setViewLive(true)
            notifications.dismiss()
          }}>Live history</button>}
          <button className="button secondary" onClick={() => startAt(0, 'live')}><Icon name="send" size={16} /> Start live demo</button>
        </div>}
      </div>
      <div className="monitor-grid">
        <section className="card room-card" aria-labelledby="room-title">
          <div className="card-heading room-heading">
            <CardHeading icon="camera" title="Care room" id="room-title" subtitle="Sample footage" />
            <span className={`camera-label ${cameraAvailable ? '' : 'obstructed'}`}><span className={cameraAvailable ? 'dot good' : 'dot warn'} /> {cameraAvailable ? 'Camera available' : observation.cameraHealth === 'offline' ? 'Camera offline' : 'Camera obstructed'}</span>
          </div>
          <div className="video-wrap">
            <video
              ref={player}
              aria-label="Simulated elder-care room video"
              src="/demo/care-room.webm"
              poster="/demo/care-room.webp"
              preload="auto"
              muted
              playsInline
              onTimeUpdate={(event) => trackPlayback(event.currentTarget)}
              onSeeking={(event) => syncSeek(event.currentTarget)}
              onSeeked={(event) => trackPlayback(event.currentTarget)}
              onPlay={(event) => syncPlayer(event.currentTarget)}
              onPause={(event) => trackPlayback(event.currentTarget)}
              onEnded={(event) => trackPlayback(event.currentTarget)}
              onError={() => setMediaError('The local sample video could not be loaded.')}
            />
            <button className="video-hitbox" aria-label={playing ? 'Pause sample footage' : 'Play sample footage'} onClick={togglePlayback}><span><Icon name={playing ? 'pause' : 'play'} size={24} /></span></button>
            {replaying && <span className="replay-label">Sample footage replay</span>}
            {mediaError && <p className="media-error" role="alert">{mediaError}</p>}
          </div>
          <div className="player-controls">
            <button className="button primary playback-button" onClick={togglePlayback}><Icon name={playing ? 'pause' : 'play'} size={17} /> {playing ? 'Pause' : 'Play'}</button>
            <button className="button secondary playback-button" onClick={() => startAt(0, 'off')}><Icon name="replay" size={17} /> Replay</button>
            <span className="timecode">{videoTime(time)}</span>
            <input className="seek" type="range" aria-label="Seek video" aria-valuetext={`${videoTime(time)} of ${videoTime(scenario.duration)}`} min="0" max={scenario.duration} step="0.1" value={time} onChange={(event) => {
              if (deliveryPath.current === 'live') {
                deliveryPath.current = 'off'
                setArmed(false)
              }
              notifications.dismiss()
              seek(event.currentTarget.valueAsNumber)
            }} />
            <span className="timecode muted">{videoTime(scenario.duration)}</span>
          </div>
          <div className="jump-bar">
            <span className="small-label">Jump to</span>
            <div className="jump-buttons">{jumps.map((jump, index) => (
              <button className="jump" key={jump.name} aria-current={time >= jump.time && time < (jumps[index + 1]?.time ?? scenario.duration + 1) ? 'true' : undefined} onClick={() => startAt(jump.time)}><Icon name={jump.icon} size={16} /> {jump.name}</button>
            ))}</div>
          </div>
        </section>

        <div className="status-column">
          <section className="card status-card" aria-labelledby="status-title">
            <div className="card-heading">
              <CardHeading icon="heart" title="Is the caregiver present?" id="status-title" subtitle={`${scenario.caregiver} · Scheduled caregiver`} />
            </div>
            <div className={`state-panel ${tone}`} aria-live="polite">
              <span className="state-icon"><Icon name={icon} size={23} /></span>
              <div><h3>{state}</h3><p>{reason}</p>
                {remaining > 0 && <strong className="countdown">Checking presence · {remaining} s remaining</strong>}
              </div>
            </div>
            <div className="shift-row">
              <div><span>Scheduled shift</span><strong>{scenario.shift.start} – {scenario.shift.end}</strong></div>
              <div><span>Demo clock</span><strong data-testid="demo-clock">{demoClock(time)}</strong></div>
            </div>
          </section>
          {activeAlerts.length > 0 && <div className="active-alerts" aria-live="polite">
            {activeAlerts.map((alert) => <button key={alert.id} className={`attention-banner ${alert.severity === 'Advisory' ? 'advisory' : ''}`} onClick={() => {
              setSelectedId(alert.id)
              document.getElementById('timeline-title')?.scrollIntoView({ block: 'center' })
            }}>
              <Icon name={alert.severity === 'Advisory' ? 'camera' : 'alert'} size={18} />
              <span><strong>{alert.title}</strong><small>{demoClock(alert.time)} · {alert.severity === 'Attention' ? 'Urgent' : 'Advisory'} · Review event</small></span>
              <Icon name="arrow" size={16} />
            </button>)}
          </div>}
          <section className="card evidence-card" aria-labelledby="evidence-title">
            <div className="card-heading">
              <CardHeading icon="scan" title="Sensor evidence" id="evidence-title" subtitle={`${scenario.absenceThreshold}-second demo absence threshold`} />
            </div>
            <dl className="signals">
              <div><dt><Icon name="camera" size={16} /> Camera health</dt><dd className={cameraAvailable ? 'good-text' : 'warn-text'}>{cameraAvailable ? 'Healthy' : observation.cameraHealth === 'offline' ? 'Offline' : 'Obstructed'}</dd></div>
              <div><dt><Icon name="people" size={16} /> People in view</dt><dd>{observation.peopleCount === null ? 'Unavailable' : `${observation.peopleCount} observed / ${observation.expectedPeopleCount} expected`}</dd></div>
              <div><dt><Icon name="bluetooth" size={16} /> Caregiver Bluetooth</dt><dd className={observation.bluetooth === 'nearby' ? 'good-text' : ''}>{observation.bluetooth === 'nearby' ? 'Nearby' : 'Away'}</dd></div>
              <div><dt><Icon name="door" size={16} /> Door activity</dt><dd>{observation.doorEvent === 'opened' ? 'Door opened' : 'No recent activity'}</dd></div>
              <div><dt><Icon name="coffee" size={16} /> Break status</dt><dd>{observation.approvedBreak ? `Approved until ${demoClock(scenario.break.end)}` : 'No active break'}</dd></div>
            </dl>
          </section>
        </div>
      </div>

      <ReviewPanel scenario={scenario} events={events} selectedId={selectedId} reviews={combinedReviews} onSelect={setSelectedId} onReplay={(at) => startAt(at, 'off', true)} onReview={updateReview} onAcknowledge={(id) => acknowledgeAlert(id, 'Dashboard')} notificationPanel={
        <NotificationPanel incidents={incidents} live={viewLive} liveError={notifications.liveError} selectedId={selectedId}
          displayNotice={previewEvent ? noticeFor(previewEvent, scenario.room, scenario.home, notifications.timing.verificationSeconds) : undefined}
          now={notifications.now} escalationSeconds={notifications.timing.escalationSeconds}
          hasBackup={!viewLive || Boolean(notifications.live?.channels.Backup.Telegram || notifications.live?.channels.Backup.SMS)}
          soundEnabled={sound}
          onTestSound={async () => {
            const channel = await unlockSound()
            if (channel?.output.gain.value) playChime(channel.context, channel.output, 'Attention')
          }}
          onAck={(id, source) => acknowledgeAlert(id, source)}
          onDrill={() => {
            player.current?.pause()
            if (sound) void unlockSound()
            return notifications.simulateUnresolved()
          }}
        />
      } />
    </main>
    {showPrompt && prompt && <CaregiverPrompt key={prompt.id} notice={prompt.notice} incident={promptIncident} caregiver={scenario.caregiver} hasSavedDelivery={prompt.hasSavedDelivery}
      phone={prompt.live ? notifications.live?.caregiverPhone ?? '' : ''}
      onDismiss={notifications.dismiss} onAck={() => {
        acknowledgeAlert(prompt.id, 'Dashboard', prompt.live)
        if (!prompt.live) notifications.dismiss()
      }} />}
  </>
}

const root = createRoot(document.getElementById('root')!)
fetch('/demo/scenario.json')
  .then((response) => {
    if (!response.ok) throw new Error('Scenario data unavailable')
    return response.json() as Promise<Scenario>
  })
  .then((scenario) => root.render(<App scenario={scenario} />))
  .catch(() => root.render(<main className="container dashboard"><h1>CareCircle</h1><p role="alert">The local scenario data could not be loaded. Reload the dashboard to try again.</p></main>))
