const PROVIDER_DEFAULTS = {
  'gemini-standard': 'gemini-2.0-flash',
  grok: 'grok-3-mini',
  groq: 'llama-3.3-70b-versatile',
  openrouter: 'meta-llama/llama-3.3-70b-instruct:free',
};

const OPENAI_PROVIDERS = {
  grok: 'https://api.x.ai/v1/chat/completions',
  groq: 'https://api.groq.com/openai/v1/chat/completions',
  openrouter: 'https://openrouter.ai/api/v1/chat/completions',
};

export class StandardVoiceClient {
  constructor(handlers) {
    this.handlers = handlers;
    this.active = false;
    this.busy = false;
    this.state = 'idle';
    this.history = [];
    this.volume = 0.9;
    this.provider = 'grok';
    this.model = '';
    this.apiKey = '';
  }

  get speaking() {
    return this.state === 'speaking';
  }

  async connect({ apiKey, model, provider, volume }) {
    this.stop();
    this.apiKey = apiKey;
    this.provider = provider || 'grok';
    this.model = model || PROVIDER_DEFAULTS[this.provider] || 'meta-llama/llama-3.3-70b-instruct:free';
    if (volume !== undefined) this.volume = volume;
    const response = await fetch('config/lexi-personality.json');
    this.personality = await response.json();
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) {
      throw new Error('Speech recognition is not supported in this browser. Please use Chrome.');
    }
    if (!('speechSynthesis' in window)) {
      throw new Error('Speech synthesis is not supported in this browser. Please use Chrome.');
    }
    this.Recognition = Recognition;
    this.history = [];
    this.active = true;
    this.handlers.onStatus('connected');
    this.handlers.onReady();
    this.startListening();
  }

  setVolume(volume) {
    this.volume = volume;
  }

  setState(state) {
    this.state = state;
    if (this.handlers.onStatus) this.handlers.onStatus(state);
  }

  startListening() {
    if (!this.active || this.busy) return;
    this.setState('listening');
    const recognition = new this.Recognition();
    recognition.lang = navigator.language || 'en-US';
    recognition.interimResults = false;
    recognition.continuous = false;
    recognition.onresult = (event) => this.handleResult(event);
    recognition.onerror = (event) => this.handleRecognitionError(event);
    recognition.onend = () => {
      if (this.active && !this.busy && this.state === 'listening') {
        this.startListening();
      }
    };
    this.recognition = recognition;
    try {
      recognition.start();
    } catch {}
  }

  handleResult(event) {
    const text = Array.from(event.results)
      .filter((result) => result.isFinal)
      .map((result) => result[0].transcript)
      .join('')
      .trim();
    if (!text) return;
    if (this.recognition) this.recognition.abort();
    this.handleUserText(text);
  }

  handleRecognitionError(event) {
    if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
      this.fail('Microphone access was blocked. Allow it in your browser settings and reconnect.');
    } else if (event.error === 'audio-capture') {
      this.fail('No microphone was found on this device.');
    }
  }

  async handleUserText(text) {
    if (this.busy || !this.active) return;
    this.busy = true;
    this.handlers.onUserTranscript(text);
    await this.respond(text);
  }

  async ask(text) {
    if (!this.active || this.busy) return;
    this.busy = true;
    if (this.recognition) this.recognition.abort();
    await this.respond(text);
  }

  async respond(text) {
    this.setState('thinking');
    try {
      const reply = await this.callBrain(text);
      this.handlers.onLexiText(reply);
      this.handlers.onTurnComplete();
      this.speak(reply);
    } catch (error) {
      this.fail(error.message || 'The AI request failed.');
    }
  }

  async callBrain(text) {
    if (this.provider === 'gemini-standard') return this.callGemini(text);
    return this.callOpenAI(text);
  }

  async callGemini(text) {
    const contents = this.history.map((entry) => ({
      role: entry.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: entry.text }],
    }));
    contents.push({ role: 'user', parts: [{ text }] });
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:generateContent?key=${encodeURIComponent(this.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: this.personality.systemInstruction }] },
          contents,
        }),
      }
    );
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data?.error?.message || `Gemini request failed with status ${response.status}`);
    }
    const reply = (data.candidates?.[0]?.content?.parts || [])
      .map((part) => part.text || '')
      .join('')
      .trim();
    if (!reply) throw new Error('Gemini returned an empty reply.');
    this.history.push({ role: 'user', text });
    this.history.push({ role: 'assistant', text: reply });
    this.trimHistory();
    return reply;
  }

  async callOpenAI(text) {
    const messages = [
      { role: 'system', content: this.personality.systemInstruction },
      ...this.history.map((entry) => ({ role: entry.role, content: entry.text })),
      { role: 'user', content: text },
    ];
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${this.apiKey}`,
    };
    if (this.provider === 'openrouter') {
      headers['X-Title'] = 'LEXI-AI';
    }
    const response = await fetch(OPENAI_PROVIDERS[this.provider], {
      method: 'POST',
      headers,
      body: JSON.stringify({ model: this.model, messages }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const apiError = data?.error;
      const message =
        (apiError && apiError.message) ||
        (typeof apiError === 'string' ? apiError : '') ||
        `AI request failed with status ${response.status}`;
      throw new Error(message);
    }
    const reply = (data.choices?.[0]?.message?.content || '').trim();
    if (!reply) throw new Error('The AI returned an empty reply.');
    this.history.push({ role: 'user', text });
    this.history.push({ role: 'assistant', text: reply });
    this.trimHistory();
    return reply;
  }

  trimHistory() {
    if (this.history.length > 40) {
      this.history = this.history.slice(-40);
    }
  }

  speak(text) {
    this.setState('speaking');
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.volume = this.volume;
    utterance.rate = 1;
    utterance.pitch = 1.05;
    utterance.onend = () => this.finishSpeaking();
    utterance.onerror = () => this.finishSpeaking();
    this.utterance = utterance;
    window.speechSynthesis.speak(utterance);
  }

  finishSpeaking() {
    if (this.state !== 'speaking') return;
    this.busy = false;
    this.startListening();
  }

  interrupt() {
    if (this.state !== 'speaking') return;
    window.speechSynthesis.cancel();
    this.busy = false;
    this.startListening();
  }

  fail(message) {
    this.active = false;
    this.busy = false;
    if (this.recognition) this.recognition.abort();
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    this.setState('error');
    if (this.handlers.onError) this.handlers.onError(message);
  }

  stop() {
    this.active = false;
    this.busy = false;
    if (this.recognition) {
      this.recognition.onend = null;
      this.recognition.abort();
      this.recognition = null;
    }
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    this.state = 'idle';
  }
}
