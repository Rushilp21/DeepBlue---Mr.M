# CareCircle

CareCircle is a browser-based prototype that helps families check whether a scheduled caregiver is present and review events that need attention. The one-minute demo follows a fictional shift at Maple House using simulated footage and sensor data.

## Feature summary

| Feature | What you can do |
| --- | --- |
| Caregiver presence | See four states with plain-language explanations, a shift schedule, a synchronized clock, and camera, Bluetooth, door, and break evidence. |
| Interactive footage | Play, pause, replay, scrub through the 60-second clip, or jump directly to any scenario. |
| Alerts and sound | See an urgent unattended-resident alert and separate camera and visitor advisories. Toggle the urgent chime or use **Test sound**. |
| Family review | Replay evidence, choose **I’m checking**, and add caregiver notes. CareCircle records the acknowledgment source and time separately from recovery. |
| Phone notifications | See individual Telegram and SMS receipts, try backup delivery, and use the caregiver call prompt. Credential-free mode simulates all three channels. |
| Daily check-in | Explore a sample diary with pain, sleep, appetite, medication, and mood. |

## Main USPs

- **Two signals support verified presence.** A healthy camera observing the caregiver and nearby caregiver Bluetooth must agree. A covered camera or conflicting signals result in **Cannot verify**.
- **The rules account for the shift and the break.** A possible unattended-resident alert requires five continuous demo seconds of eligible absence during the scheduled shift. An approved break suppresses that alert.
- **Families can see why an event fired.** Each incident records its timestamp, severity, and supporting observations. An incident can recover while it still awaits family acknowledgment.
- **The demo is reproducible.** Seeking or replaying rebuilds the timeline without sending historical messages. The standard demo runs in the browser without credentials. The optional local adapter sends phone notifications only during explicitly armed live playback.

## Project structure

The dashboard uses React, TypeScript, and Vite. It stores review actions in browser local storage and generates alert sounds through Web Audio.

```text
DeepBlue---Mr.M/
├── index.html
├── package.json
├── package-lock.json
├── tsconfig.json
├── vite.config.mjs             # Local alert API for dev and preview
├── .env.example                # Optional provider settings
├── public/
│   └── demo/
│       ├── scenario.json       # Timestamped sensor inputs and shift schedule
│       ├── care-room.webm      # Bundled 60-second sample footage
│       └── care-room.webp      # Video poster
├── scripts/
│   └── generate_video.py       # Regenerates the sample video and poster
├── server/
│   ├── alert-adapter.mjs        # Durable delivery ledger, escalation, and callback polling
│   └── providers.mjs            # Telegram and Twilio API adapters
├── src/
│   ├── main.tsx                # Dashboard and video controls
│   ├── rules.ts                # Presence, incidents, and recovery rules
│   ├── notifications.ts        # Notification eligibility and delivery ledger
│   ├── use-notifications.ts     # Playback delivery and simulation
│   ├── notification-panel.tsx   # Phone receipts, acknowledgments, and call prompt
│   ├── review.tsx              # Timeline, notifications, and review actions
│   ├── chime.ts                # Attention and advisory tones
│   ├── icons.tsx                # UI icons and card headings
│   └── style.css                # Responsive light theme
└── tests/
    ├── notifications.test.mjs   # Escalation, deduplication, and mock provider checks
    ├── rules.test.mjs           # Rule-engine tests
    └── browser.mjs              # Chrome end-to-end checks
```

## Run locally

Use Node.js 22.14 or later and npm. Run these commands from the folder containing `package.json`.

```sh
npm ci
npm run dev
```

Open [the local dashboard](http://127.0.0.1:5173/).

## One-minute demo

1. Click **Caregiver leaves**. After the five-second grace period, the urgent chime plays, the panel shows **Message sent (simulated)** and **SMS sent (simulated)**, and a caregiver call prompt appears. Click **Call caregiver** to see the simulated call.
2. Watch **Caregiver detected again** at **0:20**. Try **Replay evidence** and show that it adds no delivery receipts.
3. Click **Simulate unresolved incident**. Wait eight seconds for the backup Telegram and SMS receipts. Run the drill again and choose **I’m checking** before the deadline to cancel backup delivery.
4. Use **Camera covered** and **Visitor enters** to show the quiet advisories. The camera reports **Cannot verify** immediately and sends its advisory only if the issue persists for three demo seconds.

You can also click **Start demo** to play the whole clip in order.

| Video time | What to show |
| --- | --- |
| **0:00** | The camera and nearby Bluetooth support **Verified present**. |
| **0:10–0:20** | The caregiver leaves. The five-second countdown starts, **Resident may be unattended** appears at **0:15**, and the caregiver’s return at **0:20** records the recovery. |
| **0:26–0:36** | **Approved break** suppresses the absence alert. The caregiver returns at **0:36** and a meal check-in appears. |
| **0:42–0:50** | The footage darkens and **Cannot verify** appears. The advisory is eligible at **0:45**. Visual readings are unavailable until the camera recovers. |
| **0:54** | **Unexpected visitor** appears when three people are observed and two were expected. The caregiver remains verified. |

Select a timeline entry to inspect the evidence or add a caregiver note. **Reset demo** clears the browser’s simulated receipts and saved reviews and rewinds the clip. Live delivery history stays on the local server to prevent duplicate sends.

Use **Start demo** or **Caregiver leaves** to see the alert and call prompt again after a previous run or refresh. CareCircle shows any saved delivery receipts with the preview. **Replay** and **Replay evidence** review the footage without opening new alerts.

## Data and prototype scope

[The scenario JSON](public/demo/scenario.json) provides the fictional schedule, camera observations, Bluetooth readings, door events, and task taps. Each observation applies from its timestamp up to the next observation. [The rules](src/rules.ts) evaluate those inputs at the video’s current position and derive the status and incident history.

The footage, sensor readings, and daily diary are simulated. Hindi, Marathi, and English are listed as planned call languages. Standard browser mode needs no live camera, API keys, database, or backend. The optional local adapter uses the same fictional inputs when sending to configured demo recipients.

To regenerate the footage, install Pillow and run the generator. It writes a VP8 WebM and a WebP poster to `public/demo/`.

```sh
python -m pip install Pillow
python scripts/generate_video.py
```

## Test and build

| Command | Purpose |
| --- | --- |
| `npm test` | Runs the rule-engine tests for alert timing, approved breaks, camera obstruction, conflicting signals, visitor alerts, and deterministic replay. |
| `npm run build` | Type-checks the app and builds the static site into `dist/`. |
| `npm run test:browser` | Exercises the demo and review flows in Google Chrome. Run it with the dev server already running. |
| `npm run preview` | Serves the production build locally at `http://127.0.0.1:4173/`. |

To run the browser checks against the production bundle, start the preview server and set the `CARECIRCLE_URL` environment variable to `http://127.0.0.1:4173/` before running `npm run test:browser`.

## Configure live Telegram and SMS

1. Copy [`.env.example`](.env.example) to `.env.local`. Keep that file local.
2. For Telegram, create a bot with **@BotFather**. Have the primary and optional backup recipient each open the bot’s private chat and send `/start`. With the local server stopped, look up the corresponding private chat IDs in the bot’s `getUpdates` response. Set `TELEGRAM_BOT_TOKEN`, `TELEGRAM_FAMILY_CHAT_ID`, and optionally `TELEGRAM_BACKUP_CHAT_ID`. Use one running CareCircle server per bot for callback polling. [Telegram Bot API](https://core.telegram.org/bots/api#getupdates)
3. For SMS, supply a Twilio account SID, auth token, SMS-capable sender, and primary and optional backup numbers using the variables in `.env.example`. Use E.164 numbers and verify recipients in Twilio if your account is in trial mode. A queued SMS shows **Accepted by SMS provider** and changes to **SMS sent** after Twilio confirms the send. [Twilio Messages API](https://www.twilio.com/docs/messaging/api/message-resource)
4. To open the device dialer from the live call prompt, set `CARECIRCLE_CAREGIVER_PHONE` in E.164 format. The standard demo shows a simulated call.
5. Run `npm run dev` or build and run `npm run preview`. Use **Start live demo** to arm phone delivery during forward playback. **Start demo**, scenario jumps, and evidence replay do not send live messages. **Live history** displays recorded receipts and phone acknowledgments without arming playback.

The local server stores incident and delivery history in the ignored `.carecircle/` folder. `CARECIRCLE_VERIFY_SECONDS` defaults to 3 and `CARECIRCLE_ESCALATION_SECONDS` defaults to 8. An urgent incident escalates once if it stays open and unacknowledged. The backup drill always uses simulated delivery. Delivery failures remain visible in the panel.

## Deploy to Vercel

Import the repository and use these build settings.

| Setting | Value |
| --- | --- |
| Framework preset | Vite |
| Root directory | Repository root |
| Build command | `npm run build` |
| Output directory | `dist` |

The deployed static site supports the credential-free simulation. Use the local adapter for live phone delivery and Telegram polling. Acknowledgments and caregiver notes in simulated mode are stored separately for each site and browser.
