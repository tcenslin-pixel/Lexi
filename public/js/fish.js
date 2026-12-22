const FISH_AGENT_ID = '4b1a9a85c1374217b92c713dc7f910a2';
const SDK_URL = 'https://esm.sh/@fishaudio/agent-client';

const ERROR_MESSAGES = {
  agent_not_public:
    'This Fish agent is not public yet. In the Fish console, publish the agent and enable Public access on its Deploy page.',
  origin_forbidden: 'This page is not an allowed origin for the Fish agent.',
  insufficient_credit:
    'The Fish agent owner has no credit left. They need to top up their Fish account.',
  mic_permission_denied:
    'Microphone access was denied. Allow it in your browser settings and try again.',
};

export class FishClient {
  constructor(handlers) {
    this.handlers = handlers;
    this.session = null;
    this.active = false;
  }

  get speaking() {
    return Boolean(this.session && this.session.isSpeaking);
  }

  get connected() {
    return this.active && Boolean(this.session);
  }

  async connect(voiceId) {
    this.handlers.onStatus('connecting');
    const { AgentSession } = await import(SDK_URL);
    const options = { agentId: FISH_AGENT_ID };
    if (voiceId) options.overrides = { voice_id: voiceId };
    this.session = await AgentSession.start(options);
    this.active = true;
    this.session.on('modeChange', (mode) => this.handlers.onMode(mode));
    this.session.on('message', ({ role, text }) => this.handlers.onMessage(role, text));
    this.session.on('disconnect', () => {
      this.active = false;
      this.handlers.onStatus('disconnected');
    });
    this.session.on('error', (error) => this.handlers.onError(this.describeError(error)));
    this.handlers.onStatus('connected');
    this.handlers.onReady();
  }

  describeError(error) {
    const code = error && error.code;
    if (code && ERROR_MESSAGES[code]) return ERROR_MESSAGES[code];
    return (error && error.message) || 'Fish agent error';
  }

  sendText(text) {
    if (this.session) this.session.sendUserMessage(text, { audio: true });
  }

  interrupt() {
    if (this.session) this.session.interrupt();
  }

  setVolume(volume) {
    if (this.session) this.session.setOutputVolume(volume);
  }

  async startAudio() {
    if (this.session && typeof this.session.startAudio === 'function') {
      await this.session.startAudio();
    }
  }

  async disconnect() {
    this.active = false;
    if (this.session) {
      try {
        await this.session.end();
      } catch {}
      this.session = null;
    }
  }
}
