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

## Quick start — no server needed

The app can connect **directly from your browser** to the Gemini Live API. Your API key is entered
once in the app's **Settings → Direct connection** and stored only in your browser on your device —
it is never written into the app code and never touches another server.

1. Open the app (a phone-friendly address: see **GitHub Pages** below).
2. Open **Settings** (gear icon) → under **Direct connection**, paste your API key →
   **Save key & connect**.
3. Allow the microphone when asked → start talking.

If you prefer a backend (short-lived tokens, key held only on the server), use the local or Render
setup below instead — leave the direct key empty and the app uses the server automatically.

**Gemini Live security:** the Gemini Live connection type always uses the backend. Your API key
stays in the server's `.env`; the browser only receives short-lived ephemeral tokens
(`access_token`) minted by the backend through Google's `/v1beta/auth_tokens` endpoint. Static
hosting (GitHub Pages / CDN links) therefore only works for the other connection types, not for
Gemini Live.

### OpenRouter free models mode

1. Create a free API key at [openrouter.ai/keys](https://openrouter.ai/keys) (free models need no
   credit card).
2. In the app: **Settings → Connection type → OpenRouter**, paste the key → **Save key & connect**.
3. Default model is `meta-llama/llama-3.3-70b-instruct:free`. Browse
   [openrouter.ai/models](https://openrouter.ai/models) for other free models (names ending in
   `:free`) and paste one into the Model field.
4. Voice uses your phone's built-in speech recognition and synthesis (free — use Chrome).

### Groq Cloud free API mode

1. Create a free API key at [console.groq.com](https://console.groq.com) (free tier, no credit
   card required).
2. In the app: **Settings → Connection type → Groq Cloud**, paste the key → **Save key & connect**.
3. Default model is `llama-3.3-70b-versatile`; adjust the Model field if you prefer a different one.
4. Voice uses your phone's built-in speech recognition and synthesis (free — use Chrome).

### Grok free API mode (recommended for zero cost)

1. Create a free API key at [console.x.ai](https://console.x.ai) — new accounts receive free trial
   credits, no credit card required for the trial.
2. In the app: **Settings → Connection type → Grok**, paste the key → **Save key & connect**.
3. Default model is `grok-3-mini`. If your account lists different models, type one in the Model
   field.
4. Voice uses your phone's built-in speech recognition and speech synthesis (free — use Chrome on
   Android). Tap anywhere while LEXI is speaking to interrupt her.

### Gemini standard mode

Choose **Gemini standard** under Connection type to use your existing Gemini key with Gemini's
regular chat API instead of the Live API. Same free phone-voice setup.

## Hosting on GitHub Pages (free, no server)

1. On GitHub, open your repo → **Settings** → **Pages**.
2. Under **Build and deployment** → **Source**, choose **Deploy from a branch**.
3. Branch: **main**, folder: **/(root)** → **Save**.
4. After about a minute, the app is live at `https://<your-username>.github.io/<repo>/` — open it on
   your phone, paste your API key in Settings, and allow the microphone.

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
GEMINI_LIVE_MODEL=gemini-4-live
```

`gemini-4-live` is the default. According to Google's documentation it is Stable/GA, released on
`v1beta`, supports the `BidiGenerateContent` WebSocket API, and is available on both Free and Paid
tiers. The app cannot verify your account's actual access — if Google rejects the connection, the
exact error is shown in the app. The app never triggers billing or a paid plan.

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

## Deploying to your phone (Render)

The easiest way to use LEXI-AI on Android is to deploy this repo to
[Render](https://render.com) (free tier), which gives you an HTTPS address — required for the
microphone to work on your phone.

1. Push this repo to your GitHub account (already done for `tcenslin-pixel/Lexi`).
2. Sign up at [render.com](https://render.com) with GitHub and grant access to the repo.
3. New → **Web Service** → select `Lexi`. Render reads `render.yaml` automatically.
4. Add an environment variable **GEMINI_API_KEY** with your API key (it is never committed to the
   repo — Render injects it at runtime).
5. Deploy. You get an address like `https://lexi-ai.onrender.com`.
6. Open that address in Chrome on your Android phone → **Enable microphone & start** → allow the
   microphone.

Notes:

- Render's free tier spins down after ~15 minutes of inactivity; the first message after that can
  take up to a minute while the server wakes up.
- If your model name differs, change `GEMINI_LIVE_MODEL` in the Render dashboard environment
  variables (or `render.yaml`) and redeploy.
- Test on your computer first (`npm start` → localhost:3000) to confirm your API key and model work
  before deploying.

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
- Gemini Live API keys are never stored in the browser or frontend code. The backend mints
  short-lived ephemeral tokens via Google's `/v1beta/auth_tokens` endpoint, and the browser
  connects with those tokens only.
- If the connection fails, Settings shows the status and a **Reconnect** button. Missing API key
  configuration is reported there and in the chat as a system message — responses are never
  simulated.
