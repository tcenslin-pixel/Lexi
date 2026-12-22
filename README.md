# LEXI-AI

[![Deploy to Render](https://render.com/images/deploy/deploy-button.svg)](https://render.com/deploy?repo=tcenslin-pixel/Lexi)

A personal AI voice assistant. Dark navy and violet interface, animated energy orb, and natural
speech-to-speech conversation powered by the Google Gemini Live API (`gemini-4-live`).

## Features

- **Animated splash screen** — glowing orb, rotating purple energy rings, particles and energy
  waves, with an automatic fade transition into the assistant.
- **Voice-first conversation** — real-time speech-to-speech through the Gemini Live API
  (`BidiGenerateContent` WebSocket), with automatic listening, barge-in interruption, safe
  auto-reconnect, and multilingual support.
- **LEXI personality engine** — her personality lives in `public/config/lexi-personality.json` and
  can be edited without rebuilding the app.
- **Private local memory** — conversation history and preferences are stored in your browser's
  IndexedDB on this device only. Clearing history or resetting memory is available in Settings.
- **Settings** — voice selection, volume, automatic listening, microphone and connection status,
  reconnect, history management.
- **Secure API handling** — your Gemini API key exists only on the server. The browser never sees
  it: the backend mints short-lived ephemeral tokens and the browser connects with those tokens.
- **Direct connection option** — prefer no server? Enter your API key once in Settings and it is
  stored only in your browser on your device, connecting directly to Google.
- **Installable on Android** — serves as a PWA; works on mobile browsers and desktop.

## Requirements

- Node.js 18+ (no npm dependencies — the server uses only Node built-ins)
- A Gemini API key with access to `gemini-4-live`. According to Google's documentation this model
  is Stable/GA on `v1beta` and available on both Free and Paid tiers. The app cannot verify your
  account's actual access — if Google rejects the connection, the exact error is shown in the app.
  The app never triggers billing or a paid plan.

## Setup

```bash
cp .env.example .env
# edit .env and paste your Gemini API key
npm start
```

Open **http://localhost:3000**.

`.env` variables:

| Variable | Default | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | required | Your Gemini API key — server-side only, never sent to browsers |
| `GEMINI_LIVE_MODEL` | `gemini-4-live` | Live model used for sessions |
| `GEMINI_RESPONSE_MODALITIES` | `AUDIO` | `gemini-4-live` accepts audio output only; chat bubbles use the audio transcriptions |
| `GEMINI_VOICE` | `Kore` | Default voice (changeable in Settings) |
| `PORT` | `3000` | Server port |

### Fish AI voice agent

LEXI-AI can also connect to a [Fish Audio](https://fish.audio) voice agent as an alternative
connection type (public agent — no API key or backend needed):

1. In the Fish console, **publish** your agent and enable **Public access** on its Deploy page.
2. In the app: **Settings → Connection type → Fish AI voice agent**, then tap **Start Fish voice call**.
3. The app loads the Fish Web SDK from a CDN and connects with the agent ID only.

Orb states and chat transcripts are driven by Fish SDK events. If you see `agent_not_public`,
complete step 1 first.

## Direct connection (no server)

The fastest way to use LEXI-AI — no backend needed:

1. Open the app's static address (GitHub Pages or a CDN link serves the `public` folder).
2. Open **Settings → Direct connection**, paste your Gemini API key → **Save key & connect**.
3. Allow the microphone when asked.

In this mode your key is stored in your browser's local storage on your device only and is sent
directly from your browser to Google. To switch back to the secure server mode, use
**Remove saved key** and run the backend as described below.

## How security works (server mode)

1. The backend keeps `GEMINI_API_KEY` in `.env` (or environment variables / hosting dashboard).
2. When the app connects, the backend calls Google's `/v1beta/auth_tokens` endpoint with your key
   and receives a **short-lived ephemeral token**.
3. The backend passes only that token to the browser.
4. The browser connects to the `BidiGenerateContent` WebSocket using the token as an
   `access_token` query parameter.

No API keys are stored in frontend code, browser storage, or client-side logs.

## Using it on your phone

In **server mode** the app requires the backend — it cannot run as a static page. In **direct
connection mode** it works as a static page. Either way, microphone access requires a **secure
context**: `localhost` or HTTPS.

- On the same computer: open `http://localhost:3000` — microphone works.
- On your Android phone: serve the app over HTTPS (for example, deploy the backend to a Node
  hosting service such as Render and add `GEMINI_API_KEY` as an environment variable there, or put
  it behind an HTTPS reverse proxy with a certificate). Then open the HTTPS address in Chrome and
  grant microphone permission.

On first open, tap **Enable microphone & start** if automatic listening does not begin. The orb
shows her state: idle, listening, thinking, speaking, and interrupted when you talk over her.
If the connection drops, the app reconnects automatically (up to 5 attempts); you can also use
**Reconnect** in Settings.

## Project structure

```
server/index.js                  Backend: static hosting, ephemeral token broker, config API
public/index.html                App shell (splash, main, settings)
public/css/styles.css            Visual identity and animations
public/js/app.js                 Application controller, voice state machine, auto-reconnect
public/js/live.js                Gemini Live API websocket client (token-only auth)
public/js/audio.js               Microphone capture and audio playback
public/js/orb.js                 Orb and particle animations
public/js/storage.js             IndexedDB local storage
public/js/settings.js            Settings panel logic
public/config/lexi-personality.json  LEXI personality (edit me)
```

## Notes

- This is a personal, single-user app: no accounts, logins, or user management by design.
- Conversation data stays in your browser. The only third party contacted is Google's Gemini Live
  API, which receives audio to generate responses.
- If the connection fails, Settings shows the status and a **Reconnect** button. A missing API key
  or rejected model is reported as an exact error message in the chat — responses are never
  simulated.
