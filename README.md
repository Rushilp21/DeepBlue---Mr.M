# CareCircle

CareCircle is a local family-dashboard demo for a fictional elder-care shift at Maple House.

## Start

Use Node.js 22.14 or newer.

```sh
npm ci
npm run dev
```

Open [the local dashboard](http://127.0.0.1:5173/).

## One-minute demo

1. Click **Start demo**. At 0:00 the camera and nearby Bluetooth support **Verified present**.
2. At 0:10 the caregiver leaves and the five-second countdown starts. At 0:15 **Resident may be unattended** appears in the timeline and Telegram preview. At 0:20 the caregiver returns and the event records its recovery time.
3. At 0:26 the **Approved break** starts. At 0:36 the caregiver returns and a meal check-in appears in the timeline.
4. At 0:42 the sample footage goes dark. The dashboard shows **Cannot verify** and marks visual readings unavailable. The camera recovers at 0:50.
5. At 0:54 the **Unexpected visitor** alert appears while the caregiver remains verified. Click any event to inspect it, then try **Replay evidence**, **Acknowledge**, and **Add caregiver note**. The four **Jump to** buttons cue each scenario a couple of seconds before it starts. **Reset demo** clears review actions and rewinds the video.

## Data and scope

- [scenario.json](public/demo/scenario.json) supplies timestamped fictional sensor readings, the shift, the break, and the task tap. Each row applies from its timestamp up to the next row.
- [rules.ts](src/rules.ts) derives presence, incidents, and recovery from the video playhead and observations. Acknowledgments and notes are stored in this browser. Reload the same URL and seek back to an incident to see its saved review.
- The bundled room video, sensors, schedule, and diary are simulated. Telegram is an in-app preview. The app runs locally without a camera, live recognition, external messaging, API keys, or a backend.
- Use **Sound on/off** to control the local alarms and **Test sound** in the family notification panel to check the output. Unattended-resident and visitor alerts use a three-note alarm. Camera obstruction uses a lower advisory chime. An unacknowledged alert sounds when you reach its active interval, including by seeking or replay. The approved break and meal check-in remain quiet.

## Regenerate footage and verify

```sh
python -m pip install Pillow
python scripts/generate_video.py
npm test
npm run build
```

The generator reads the scenario JSON and writes the 60-second VP8 WebM and its poster to `public/demo/`. Pillow supplies the frame drawing and encoding.

With the dev server running and Google Chrome installed, run `npm run test:browser` for the browser checks. The test uses its own browser session. To verify the production bundle, run `npm run preview` after building and set `CARECIRCLE_URL` to `http://127.0.0.1:4173/` when invoking the browser test.
