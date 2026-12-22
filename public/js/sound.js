let ctx = null;
let activeNodes = [];
let startupActive = false;

function ensureContext() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  return ctx;
}

function playChime() {
  if (!startupActive || !ctx || ctx.state !== 'running') return;
  const now = ctx.currentTime;
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.0001, now);
  master.gain.exponentialRampToValueAtTime(0.9, now + 0.8);
  master.gain.setValueAtTime(0.9, now + 2.2);
  master.gain.exponentialRampToValueAtTime(0.0001, now + 3.4);
  master.connect(ctx.destination);
  activeNodes.push(master);
  const notes = [
    { freq: 261.63, gain: 0.05 },
    { freq: 523.25, gain: 0.045 },
    { freq: 659.25, gain: 0.035 },
    { freq: 783.99, gain: 0.03 },
  ];
  for (const note of notes) {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = note.freq;
    const gain = ctx.createGain();
    gain.gain.value = note.gain;
    osc.connect(gain);
    gain.connect(master);
    osc.start(now);
    osc.stop(now + 3.5);
    activeNodes.push(osc);
  }
}

export function playStartupChime() {
  startupActive = true;
  const context = ensureContext();
  if (!context) return;
  if (context.state === 'suspended') {
    context.resume().then(playChime).catch(() => {
      const unlock = () => {
        if (!startupActive) return;
        context.resume().then(playChime).catch(() => {});
      };
      window.addEventListener('pointerdown', unlock, { once: true });
    });
  } else {
    playChime();
  }
}

export function stopStartupChime() {
  startupActive = false;
  if (!ctx) return;
  const now = ctx.currentTime;
  for (const node of activeNodes) {
    try {
      if (node.gain) {
        node.gain.cancelScheduledValues(now);
        node.gain.setValueAtTime(Math.max(0.0001, node.gain.value), now);
        node.gain.exponentialRampToValueAtTime(0.0001, now + 0.4);
      }
      if (node.stop) node.stop(now + 0.45);
    } catch {}
  }
  activeNodes = [];
}
