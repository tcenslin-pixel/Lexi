export function floatTo16BitPCM(float32) {
  const buffer = new ArrayBuffer(float32.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < float32.length; i += 1) {
    const sample = Math.max(-1, Math.min(1, float32[i]));
    view.setInt16(i * 2, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
  }
  return buffer;
}

export function bufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function base64ToFloat32(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer);
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i += 1) {
    float32[i] = int16[i] / 0x8000;
  }
  return float32;
}

export function parsePcmRate(mimeType) {
  const match = /rate=(\d+)/.exec(mimeType || '');
  return match ? Number(match[1]) : 24000;
}

export class MicCapture {
  constructor({ onAudio, onActivity }) {
    this.onAudio = onAudio;
    this.onActivity = onActivity;
    this.stream = null;
    this.context = null;
    this.processor = null;
    this.source = null;
    this.muteGain = null;
    this.active = false;
  }

  async start() {
    if (this.active) return;
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    this.context = new AudioContext({ sampleRate: 16000 });
    this.source = this.context.createMediaStreamSource(this.stream);
    this.processor = this.context.createScriptProcessor(4096, 1, 1);
    this.muteGain = this.context.createGain();
    this.muteGain.gain.value = 0;
    this.processor.onaudioprocess = (event) => {
      const input = event.inputBuffer.getChannelData(0);
      let sum = 0;
      for (let i = 0; i < input.length; i += 1) {
        sum += input[i] * input[i];
      }
      const rms = Math.sqrt(sum / input.length);
      if (this.onActivity) this.onActivity(rms);
      const pcm = floatTo16BitPCM(input);
      if (this.onAudio) this.onAudio(bufferToBase64(pcm));
    };
    this.source.connect(this.processor);
    this.processor.connect(this.muteGain);
    this.muteGain.connect(this.context.destination);
    this.active = true;
    if (this.context.state === 'suspended') {
      await this.context.resume().catch(() => {});
    }
  }

  async resume() {
    if (this.context && this.context.state === 'suspended') {
      await this.context.resume().catch(() => {});
    }
  }

  stop() {
    this.active = false;
    if (this.processor) this.processor.onaudioprocess = null;
    if (this.source) this.source.disconnect();
    if (this.processor) this.processor.disconnect();
    if (this.muteGain) this.muteGain.disconnect();
    if (this.stream) {
      for (const track of this.stream.getTracks()) track.stop();
    }
    if (this.context) this.context.close().catch(() => {});
    this.stream = null;
    this.context = null;
    this.processor = null;
    this.source = null;
    this.muteGain = null;
  }
}

export class AudioPlayer {
  constructor() {
    this.context = null;
    this.gain = null;
    this.rate = 0;
    this.nextTime = 0;
    this.sources = new Set();
    this.volume = 0.9;
    this.onStateChange = null;
  }

  ensureContext(rate) {
    if (this.context && this.rate === rate && this.context.state !== 'closed') return;
    if (this.context) this.context.close().catch(() => {});
    this.context = new AudioContext({ sampleRate: rate });
    this.rate = rate;
    this.gain = this.context.createGain();
    this.gain.gain.value = this.volume;
    this.gain.connect(this.context.destination);
    this.nextTime = 0;
  }

  get playing() {
    return this.sources.size > 0;
  }

  play(base64, mimeType) {
    const rate = parsePcmRate(mimeType);
    this.ensureContext(rate);
    if (this.context.state === 'suspended') this.context.resume().catch(() => {});
    const float32 = base64ToFloat32(base64);
    const buffer = this.context.createBuffer(1, float32.length, rate);
    buffer.copyToChannel(float32, 0);
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.connect(this.gain);
    const startAt = Math.max(this.context.currentTime, this.nextTime);
    source.start(startAt);
    this.nextTime = startAt + buffer.duration;
    this.sources.add(source);
    if (this.onStateChange) this.onStateChange(true);
    source.onended = () => {
      this.sources.delete(source);
      if (this.sources.size === 0) {
        this.nextTime = 0;
        if (this.onStateChange) this.onStateChange(false);
      }
    };
  }

  stop() {
    for (const source of this.sources) {
      source.onended = null;
      try {
        source.stop();
      } catch {}
      source.disconnect();
    }
    this.sources.clear();
    this.nextTime = 0;
    if (this.onStateChange) this.onStateChange(false);
  }

  setVolume(volume) {
    this.volume = volume;
    if (this.gain) this.gain.gain.value = volume;
  }

  async resume() {
    if (this.context && this.context.state === 'suspended') {
      await this.context.resume().catch(() => {});
    }
  }
}
