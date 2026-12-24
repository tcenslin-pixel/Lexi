# LEXI-AI

[![Deploy to Render](https://render.com/images/deploy/deploy-button.svg)](https://render.com/deploy?repo=tcenslin-pixel/Lexi)

A personal AI voice assistant. Dark navy and violet interface, animated energy orb, and natural
speech-to-speech conversation.

## Features

- **Animated splash screen** — glowing orb, rotating purple energy rings, particles and energy
  waves, with an automatic fade transition into the assistant.
- **One-button calls** — a single call button starts the voice call; tap again to end it. The orb
  shows her states: idle, listening, thinking, speaking, and interrupted when you talk over her.
- **Automatic voice start** — after the splash, LEXI attempts to start automatically. If microphone
  permission is needed, a visible button lets you allow access and start safely. A first tap can also
  unlock audio when the browser blocks automatic playback.
- **Fish AI voice agent (default)** — connects to your Fish Audio public agent with just the agent
  ID. No API key or backend needed.
- **Gemini Live option** — speech-to-speech through the Gemini Live API (`gemini-4-live`),
  `BidiGenerateContent` WebSocket, with safe auto-reconnect.
- **LEXI personality engine** — her personality lives in `public/config/lexi-personality.json`.
- **Private local memory** — conversation history and preferences are stored in your browser's
  IndexedDB on this device only.
- **Image Studio** — the **+** button opens local rotate/filter/download tools and optional AI
  image creation/editing through the secure backend. Local edits stay on your device.
- **Local attachments** — the **+** button lets you pick images, videos and documents; they appear
  as chips you can preview and remove. Files stay on your device and are not sent to the agent.
- **Voice-only settings** — choose a Gemini voice or paste a Fish voice ID. Nothing else.

## Fish AI voice agent (default)

1. In the Fish console, **publish** your agent and enable **Public access** on its Deploy page.
2. Open the app; LEXI starts automatically after the splash, or use the **call button** if your browser requires permission.
3. **Hannah** is the default Fish voice. To use another voice, open **Settings → Fish voice** and pick one
   (for example *Lexi*). *Agent default* uses the agent's configured voice. Additional voices can be added by
   their voice ID from your Fish console Voice Library.

The app loads the Fish Web SDK from a CDN and connects with the agent ID only. Orb states and chat
transcripts are driven by Fish SDK events. If you see `agent_not_public`, complete step 1 first.

Official voice presets include Delia, Sheila, E-girl, and Hannah (female), plus Adrian, Energetic Male, and Energetic Young (male). The Fish browser SDK does not expose pitch or speaking-speed controls. Speaking speed is an agent-level `voice.speed` setting in the Fish console/API and requires publishing to affect live sessions.

## Realistic full-body avatar (HeyGen LiveAvatar)

The **Image Studio → Realistic avatar** tab uses HeyGen LiveAvatar for a full-body avatar with voice and conversation. When an avatar is open, it replaces the orb and Fish call; **Back to orb** returns to the previous chat interface.

1. Create a LiveAvatar API key from the **app.liveavatar.com developers** page. A regular HeyGen dashboard key may not work with `api.liveavatar.com`.
2. Copy `.env.example` to `.env`, add `LIVEAVATAR_API_KEY`, and optionally set `LIVEAVATAR_VOICE_ID` or `LIVEAVATAR_CONTEXT_ID`.
3. Start the Node server with `npm start` and open `http://localhost:3000`.
4. Choose a JPEG/PNG photo with an **exact 9:16 or 16:9 ratio**, a short side of at least **1080px**, and clear head-to-feet full-body framing. Only use photos with the person's permission.
5. Choose an emotion and select **Create realistic avatar**. The photo is sent to HeyGen; custom avatar creation is a paid add-on and may require an avatar slot. Do not upload without approval.

The server creates the LEXI context, selects a female public voice when no voice ID is supplied, trains the avatar, sets its default voice, and creates the embed. The embed is saved in browser storage so it is not recreated on every visit. LiveAvatar API behavior, microphone access, and animation still need testing with your account and a compliant photo.

## Gemini Live (server mode)

Gemini Live uses your backend. Your API key stays in the server's `.env`; the backend mints
short-lived ephemeral tokens via Google's `/v1beta/auth_tokens` endpoint and the browser connects
with those tokens only (`access_token`). No API keys are stored in frontend code for server mode.

```bash
cp .env.example .env
# add GEMINI_API_KEY
npm start
```

Open **http://localhost:3000**. `gemini-4-live` is the default model — according to Google's
documentation it is Stable/GA on `v1beta`, supports `BidiGenerateContent`, and is available on Free
and Paid tiers. The app cannot verify your account's actual access; if Google rejects the
connection, the exact error is shown in the app. The app never triggers billing.

`.env` variables:

| Variable | Default | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | required | Your Gemini API key — server-side only |
| `GEMINI_LIVE_MODEL` | `gemini-4-live` | Live model used for sessions |
| `GEMINI_RESPONSE_MODALITIES` | `AUDIO` | `gemini-4-live` accepts audio output only; bubbles use transcriptions |
| `GEMINI_VOICE` | `Kore` | Default Gemini voice |
| `IMAGE_API_KEY` | optional | Separate server-side key for AI image creation/editing |
| `IMAGE_MODEL` | `gemini-nano-banana-3` | Gemini image model; your account must have access |
| `LIVEAVATAR_API_KEY` | optional | Server-side HeyGen LiveAvatar key for realistic avatar setup |
| `LIVEAVATAR_VOICE_ID` | optional | LiveAvatar voice ID; otherwise a female public voice is selected |
| `LIVEAVATAR_CONTEXT_ID` | optional | Reuse an existing LiveAvatar context instead of creating one |
| `PORT` | `3000` | Server port |

## Using it on your phone

Microphone access requires a **secure context**: `localhost` or HTTPS.

- Fish mode works as a static page (GitHub Pages or a CDN link serves the `public` folder).
- Gemini server mode requires the backend — deploy it to a Node host (see the Render button above)
  or put it behind an HTTPS reverse proxy, then open the HTTPS address in Chrome.

## Project structure

```
server/index.js                  Backend: static hosting, ephemeral token broker, config API
server/avatar.js                 HeyGen LiveAvatar validation and setup
public/index.html                App shell (splash, main with call button, voice-only settings)
public/css/styles.css            Visual identity and animations
public/js/app.js                 Application controller, call button, attachments, voice state
public/js/live.js                Gemini Live API websocket client
public/js/fish.js                Fish Audio agent client (Web SDK via CDN)
public/js/audio.js               Microphone capture and audio playback
public/js/image-studio.js        Local image editing and AI image requests
public/js/avatar.js              Realistic avatar upload, setup, and embed controls
public/js/orb.js                 Orb and particle animations
public/js/storage.js             IndexedDB local storage
public/js/settings.js            Voice-only settings logic
public/config/lexi-personality.json  LEXI personality (edit me)
```

## Notes

- This is a personal, single-user app: no accounts, logins, or user management by design.
- The chat starts empty each time the app opens (previous messages are cleared). Conversation data
  and attachments stay in your browser. The only third parties contacted are
  Google's Gemini Live API, Fish Audio, and HeyGen LiveAvatar when avatar setup is used, which receive
  audio or avatar photos to generate responses.
- If a connection fails, the exact error is shown in the chat — responses are never simulated.
- Microphone and live audio behavior can only be fully verified on a real device with your keys.
- AI image generation is optional and uses a separate server-side `IMAGE_API_KEY`. Keep the backend private or add authentication before public deployment.
