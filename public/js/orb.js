const STATE_COLORS = {
  idle: { inner: '#e9d5ff', mid: '#a855f7', outer: '#4c1d95' },
  listening: { inner: '#dbeafe', mid: '#818cf8', outer: '#4c1d95' },
  thinking: { inner: '#f3e8ff', mid: '#c084fc', outer: '#6d28d9' },
  speaking: { inner: '#ffffff', mid: '#c084fc', outer: '#7c3aed' },
  interrupted: { inner: '#dbeafe', mid: '#818cf8', outer: '#4c1d95' },
};

export class Orb {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.state = 'idle';
    this.energy = 0;
    this.phase = Math.random() * Math.PI * 2;
    this.lastFrame = performance.now();
    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.animate = this.animate.bind(this);
    requestAnimationFrame(this.animate);
  }

  resize() {
    const ratio = window.devicePixelRatio || 1;
    const size = this.canvas.clientWidth || 200;
    this.canvas.width = size * ratio;
    this.canvas.height = size * ratio;
    this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.size = size;
  }

  setState(state) {
    if (this.state !== state) {
      this.state = state;
      this.phase = 0;
    }
  }

  pulse(amount = 0.4) {
    this.energy = Math.min(1, this.energy + amount);
  }

  animate(now) {
    const delta = Math.min(0.05, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    this.phase += delta;
    this.energy = Math.max(0, this.energy - delta * 1.6);
    this.draw();
    requestAnimationFrame(this.animate);
  }

  draw() {
    const { ctx, size } = this;
    const center = size / 2;
    const colors = STATE_COLORS[this.state] || STATE_COLORS.idle;
    const t = this.phase;

    let breathe = 1 + Math.sin(t * 1.6) * 0.05;
    let glowRadius = size * 0.46;
    let spinSpeed = 0.6;

    if (this.state === 'listening') {
      breathe = 1 + Math.sin(t * 3.2) * 0.09;
      glowRadius = size * (0.46 + Math.sin(t * 3.2) * 0.03);
      spinSpeed = 1.4;
    } else if (this.state === 'thinking') {
      breathe = 1 + Math.sin(t * 5) * 0.07;
      glowRadius = size * 0.5;
      spinSpeed = 2.6;
    } else if (this.state === 'speaking') {
      breathe = 1 + this.energy * 0.22 + Math.sin(t * 9) * 0.03 * this.energy;
      glowRadius = size * (0.46 + this.energy * 0.1);
      spinSpeed = 3.4;
    } else if (this.state === 'interrupted') {
      breathe = 1.12;
      spinSpeed = 4;
    }

    ctx.clearRect(0, 0, size, size);

    const glow = ctx.createRadialGradient(center, center, 0, center, center, glowRadius * breathe);
    glow.addColorStop(0, colors.mid + 'cc');
    glow.addColorStop(0.45, colors.outer + '55');
    glow.addColorStop(1, 'transparent');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(center, center, glowRadius * breathe, 0, Math.PI * 2);
    ctx.fill();

    const coreRadius = size * 0.21 * breathe;
    const core = ctx.createRadialGradient(center, center - coreRadius * 0.25, 0, center, center, coreRadius);
    core.addColorStop(0, colors.inner);
    core.addColorStop(0.55, colors.mid);
    core.addColorStop(1, colors.outer);
    ctx.fillStyle = core;
    ctx.shadowColor = colors.mid;
    ctx.shadowBlur = 30 + this.energy * 30;
    ctx.beginPath();
    ctx.arc(center, center, coreRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;

    const sparkCount = this.state === 'idle' ? 3 : 5;
    for (let i = 0; i < sparkCount; i += 1) {
      const angle = t * spinSpeed + (i * Math.PI * 2) / sparkCount;
      const orbit = size * (0.32 + Math.sin(t * 2 + i) * 0.02);
      const x = center + Math.cos(angle) * orbit;
      const y = center + Math.sin(angle) * orbit * 0.85;
      const spark = ctx.createRadialGradient(x, y, 0, x, y, 6);
      spark.addColorStop(0, colors.inner);
      spark.addColorStop(1, 'transparent');
      ctx.fillStyle = spark;
      ctx.beginPath();
      ctx.arc(x, y, 6, 0, Math.PI * 2);
      ctx.fill();
    }

    if (this.state === 'listening' || this.state === 'interrupted') {
      const ringPhase = (t * 0.7) % 1;
      ctx.strokeStyle = `rgba(129, 140, 248, ${0.5 * (1 - ringPhase)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(center, center, size * (0.3 + ringPhase * 0.18), 0, Math.PI * 2);
      ctx.stroke();
    }

    if (this.state === 'thinking') {
      for (let i = 0; i < 2; i += 1) {
        const start = t * (i === 0 ? 3 : -2.4);
        ctx.strokeStyle = i === 0 ? 'rgba(192, 132, 252, 0.65)' : 'rgba(129, 140, 248, 0.55)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(center, center, size * 0.36, start, start + Math.PI * 0.7);
        ctx.stroke();
      }
    }
  }
}

export function initParticles(canvas) {
  const ctx = canvas.getContext('2d');
  let width = 0;
  let height = 0;
  const particles = [];

  function resize() {
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  function spawn() {
    return {
      x: Math.random() * width,
      y: height + 10,
      radius: Math.random() * 1.8 + 0.4,
      speed: Math.random() * 0.25 + 0.08,
      drift: Math.random() * 0.3 - 0.15,
      alpha: Math.random() * 0.45 + 0.1,
      hue: Math.random() > 0.5 ? '168, 85, 247' : '129, 140, 248',
    };
  }

  resize();
  window.addEventListener('resize', resize);
  for (let i = 0; i < 45; i += 1) {
    const particle = spawn();
    particle.y = Math.random() * height;
    particles.push(particle);
  }

  function frame() {
    ctx.clearRect(0, 0, width, height);
    for (let i = 0; i < particles.length; i += 1) {
      const p = particles[i];
      p.y -= p.speed;
      p.x += p.drift;
      if (p.y < -10) particles[i] = spawn();
      ctx.fillStyle = `rgba(${p.hue}, ${p.alpha})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
