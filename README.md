# LEXI-AI

A personal AI voice assistant. Dark navy and violet interface, animated energy orb, and natural
speech-to-speech conversation powered by the Google Gemini Live API.

## Features

- **Animated splash screen** — glowing orb, rotating purple energy rings, particles and energy
  waves, with an automatic fade transition into the assistant.
- **Voice-first conversation** — real-time speech-to-speech through the Gemini Live API, with
  automatic listening, barge-in interruption, and multilingual support.
- **LEXI personality engine** — her personality lives in
  `public/config/lexi-personality.json` and can be edited without rebuilding the app.
- **Private local memory** — conversation history and preferences are stored in your browser's
  IndexedDB on this device only. Clearing history or resetting memory is available in Settings.
- **Settings** — voice selection, volume, automatic listening, microphone and connection status,
  reconnect, history management.
- **Secure API handling** — your Gemini API key never reaches the browser. The backend exchanges
  it for a short-lived session token.
- **Installable on Android** — serves as a PWA; works on mobile browsers and desktop.

## Setup

### 1. Get a Gemini API key

Create a key in [Google AI Studio](https://aistudio.google.com/apikey) and enable access to the
Gemini Live API for your project.

### 2. Configure the server

```bash
cp .env.example .env
```

Edit `.env`:

```
GEMINI_API_KEY=your_actual_key_here
GEMINI_LIVE_MODEL=gemini-2.5-flash-native-audio-preview
```

Set `GEMINI_LIVE_MODEL` to a Live-capable model available on your account (for example
`gemini-2.5-flash-native-audio-preview` or `gemini-2.0-flash-live-001`). The app cannot verify
which models your account offers — if you get a model error, try another Live model name.

Optional settings:

| Variable | Default | Purpose |
|---|---|---|
| `GEMINI_RESPONSE_MODALITIES` | `AUDIO,TEXT` | Use `AUDIO` only if your model rejects text output |
| `GEMINI_VOICE` | `Kore` | Default voice (changeable in Settings) |
| `PORT` | `3000` | Server port |

### 3. Start

```bash
npm start
```

No dependencies to install — the server uses only Node.js built-ins (Node 18+).

Open **http://localhost:3000**.

## Using it on your phone

Microphone access requires a **secure context**: `localhost` or HTTPS.

- On the same computer: open `http://localhost:3000` — microphone works.
- On your Android phone: you need to serve the app over HTTPS (for example, deploy the folder to
  any HTTPS host together with the Node server, or put it behind an HTTPS reverse proxy with a
  certificate). Then open `https://your-domain` in Chrome and grant microphone permission.

On first open, tap **Enable microphone & start** if automatic listening does not begin. The orb
shows her state: idle, listening, thinking, speaking, and interrupted when you talk over her.

## Project structure

```
server/index.js                  Backend: static hosting, session token broker, personality API
public/index.html                App shell (splash, main, settings)
public/css/styles.css            Visual identity and animations
public/js/app.js                 Application controller and voice state machine
public/js/live.js                Gemini Live API websocket client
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
- If the connection fails, Settings shows the status and a **Reconnect** button. Missing API key
  configuration is reported there and in the chat as a system message — responses are never
  simulated.
