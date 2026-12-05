# CareCircle

CareCircle is a browser-based prototype that helps families check whether a scheduled caregiver is present and review events that need attention. The one-minute demo follows a fictional shift at Maple House using simulated footage and sensor data.

## Feature summary

| Feature | What you can do |
| --- | --- |
| Caregiver presence | See four states with plain-language explanations, a shift schedule, a synchronized clock, and camera, Bluetooth, door, and break evidence. |
| Interactive footage | Play, pause, replay, scrub through the 60-second clip, or jump directly to any scenario. |
| Alerts and sound | See unattended-resident and unexpected-visitor alerts, plus a camera obstruction advisory. Toggle audio or use **Test sound**. |
| Family review | Open timeline entries, replay sample evidence, acknowledge events, and add caregiver notes. Reviews persist in the same browser and site. |
| Notification and daily check-in | Explore the simulated Telegram preview and a sample diary with pain, sleep, appetite, medication, and mood. |

## Main USPs

- **Two signals support verified presence.** A healthy camera observing the caregiver and nearby caregiver Bluetooth must agree. A covered camera or conflicting signals result in **Cannot verify**.
- **The rules account for the shift and the break.** A possible unattended-resident alert requires five continuous demo seconds of eligible absence during the scheduled shift. An approved break suppresses that alert.
- **Families can see why an event fired.** Each incident records its timestamp, severity, and supporting observations. An incident can recover while it still awaits family acknowledgment.
- **The demo is reproducible.** The video playhead rebuilds the same incident timeline when viewers seek or replay. The fictional readings, generated video, and audible notifications run in the browser without external services.

## Project structure

The dashboard uses React, TypeScript, and Vite. It stores review actions in browser local storage and generates alert sounds through Web Audio.

```text
DeepBlue---Mr.M/
├── index.html
├── package.json
├── package-lock.json
├── tsconfig.json
├── public/
│   └── demo/
│       ├── scenario.json       # Timestamped sensor inputs and shift schedule
│       ├── care-room.webm      # Bundled 60-second sample footage
│       └── care-room.webp      # Video poster
├── scripts/
│   └── generate_video.py       # Regenerates the sample video and poster
├── src/
│   ├── main.tsx                # Dashboard and video controls
│   ├── rules.ts                # Presence, incidents, and recovery rules
│   ├── review.tsx              # Timeline, notifications, and review actions
│   ├── chime.ts                # Attention and advisory tones
│   ├── icons.tsx                # UI icons and card headings
│   └── style.css                # Responsive light theme
└── tests/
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

Click **Start demo** and let the scene play, or use the **Jump to** buttons to cue the scenarios.

| Video time | What to show |
| --- | --- |
| **0:00** | The camera and nearby Bluetooth support **Verified present**. |
| **0:10–0:20** | The caregiver leaves. The five-second countdown starts, **Resident may be unattended** appears at **0:15**, and the caregiver’s return at **0:20** records the recovery. |
| **0:26–0:36** | **Approved break** suppresses the absence alert. The caregiver returns at **0:36** and a meal check-in appears. |
| **0:42–0:50** | The footage darkens and **Cannot verify** appears. Visual readings are unavailable until the camera recovers. |
| **0:54** | **Unexpected visitor** appears when three people are observed and two were expected. The caregiver remains verified. |

Select a timeline entry, then try **Replay evidence**, **Acknowledge**, and **Add caregiver note**. **Reset demo** clears the saved reviews for this site and rewinds the clip.

Unattended and visitor alerts use a three-note alarm. Camera obstruction uses a lower advisory chime. An unacknowledged alert sounds when you enter its active interval during playback, a seek, or a replay. The approved break and meal check-in stay quiet.

## Data and prototype scope

[The scenario JSON](public/demo/scenario.json) provides the fictional schedule, camera observations, Bluetooth readings, door events, and task taps. Each observation applies from its timestamp up to the next observation. [The rules](src/rules.ts) evaluate those inputs at the video’s current position and derive the status and incident history.

The footage, sensor readings, and daily diary are simulated. Telegram delivery is an in-app preview. Hindi, Marathi, and English are listed as planned call languages. The prototype runs without a live camera, recognition service, external messaging, API keys, database, or backend.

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

## Deploy to Vercel

Import the repository and use these build settings.

| Setting | Value |
| --- | --- |
| Framework preset | Vite |
| Root directory | Repository root |
| Build command | `npm run build` |
| Output directory | `dist` |

The deployed site serves the sample media and data as static assets. Acknowledgments and caregiver notes are stored separately for each site and browser.
