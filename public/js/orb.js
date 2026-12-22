export class OrbImage {
  constructor(img) {
    this.img = img;
    this.state = img.dataset.state || 'idle';
  }

  setState(state) {
    if (this.state !== state) {
      this.state = state;
      this.img.dataset.state = state;
    }
  }

  pulse() {
    this.img.classList.remove('pulse');
    void this.img.offsetWidth;
    this.img.classList.add('pulse');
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
