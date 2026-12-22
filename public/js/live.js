export class LiveClient {
  constructor(handlers) {
    this.handlers = handlers;
    this.ws = null;
    this.model = '';
    this.modalities = ['AUDIO', 'TEXT'];
    this.voice = 'Kore';
    this.connected = false;
  }

  async connect() {
    this.disconnect();
    this.handlers.onStatus('connecting');
    const [personalityResponse, sessionResponse] = await Promise.all([
      fetch('/api/personality'),
      fetch('/api/session', { method: 'POST' }),
    ]);
    const session = await sessionResponse.json();
    if (!sessionResponse.ok || session.error) {
      throw new Error(session.error || 'Could not create a voice session.');
    }
    const personality = await personalityResponse.json();
    this.model = session.model;
    this.modalities = session.responseModalities || ['AUDIO', 'TEXT'];
    const socket = new WebSocket(`${session.websocketUrl}?key=${encodeURIComponent(session.token)}`);
    this.ws = socket;

    socket.onopen = () => {
      socket.send(
        JSON.stringify({
          setup: {
            model: `models/${this.model}`,
            generationConfig: {
              responseModalities: this.modalities,
              speechConfig: {
                voiceConfig: { prebuiltVoiceConfig: { voiceName: this.voice } },
              },
            },
            systemInstruction: { parts: [{ text: personality.systemInstruction }] },
            realtimeInputConfig: { automaticActivityDetection: {} },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
          },
        })
      );
    };

    socket.onmessage = (event) => {
      let message;
      try {
        message = JSON.parse(event.data);
      } catch {
        return;
      }
      this.handleMessage(message);
    };

    socket.onclose = () => {
      this.connected = false;
      this.handlers.onStatus('disconnected');
    };

    socket.onerror = () => {
      this.handlers.onStatus('error');
    };
  }

  handleMessage(message) {
    if (message.setupComplete) {
      this.connected = true;
      this.handlers.onReady();
      return;
    }
    if (message.message && message.message.content && message.message.content.parts) {
      this.handleParts(message.message.content.parts);
    }
    const serverContent = message.serverContent;
    if (serverContent) {
      if (serverContent.modelTurn && serverContent.modelTurn.parts) {
        this.handleParts(serverContent.modelTurn.parts);
      }
      if (serverContent.inputTranscription && serverContent.inputTranscription.text) {
        this.handlers.onUserTranscript(serverContent.inputTranscription.text);
      }
      if (serverContent.outputTranscription && serverContent.outputTranscription.text) {
        this.handlers.onLexiText(serverContent.outputTranscription.text, true);
      }
      if (serverContent.turnComplete) {
        this.handlers.onTurnComplete();
      }
    }
  }

  handleParts(parts) {
    for (const part of parts) {
      if (part.text) {
        this.handlers.onLexiText(part.text, false);
      }
      if (part.inlineData && part.inlineData.data) {
        this.handlers.onAudio(part.inlineData.data, part.inlineData.mimeType);
      }
    }
  }

  setVoice(voice) {
    this.voice = voice;
  }

  sendAudio(base64) {
    if (!this.connected || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(
      JSON.stringify({
        realtimeInput: {
          mediaChunks: [{ data: base64, mimeType: 'audio/pcm;rate=16000' }],
        },
      })
    );
  }

  sendText(text) {
    if (!this.connected || !this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.ws.send(
      JSON.stringify({
        clientContent: {
          turns: [{ role: 'user', parts: [{ text }] }],
          turnComplete: true,
        },
      })
    );
    return true;
  }

  disconnect() {
    if (this.ws) {
      this.ws.onclose = null;
      this.ws.onerror = null;
      try {
        this.ws.close();
      } catch {}
      this.ws = null;
    }
    this.connected = false;
  }
}
