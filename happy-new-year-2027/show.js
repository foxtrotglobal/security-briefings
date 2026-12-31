(() => {
  const canvas = document.getElementById("sky");
  const ctx = canvas.getContext("2d", { alpha: true });
  const stage = document.getElementById("stage");
  const flash = document.getElementById("flash");
  const year = document.getElementById("year");
  const intro = document.getElementById("intro");
  const startBtn = document.getElementById("start");
  const muteBtn = document.getElementById("mute");
  const muteIcon = muteBtn.querySelector(".mute-icon");

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const COLORS = [
    { name: "gold", rgb: [255, 206, 84] },
    { name: "red", rgb: [255, 72, 78] },
    { name: "blue", rgb: [86, 156, 255] },
    { name: "green", rgb: [72, 230, 140] },
    { name: "purple", rgb: [196, 112, 255] },
    { name: "white", rgb: [255, 248, 236] },
  ];

  const state = {
    running: false,
    muted: false,
    width: 0,
    height: 0,
    dpr: 1,
    last: 0,
    spawnAt: 0,
    finaleAt: 0,
    particles: [],
    rockets: [],
    stars: [],
    raf: 0,
  };

  const audio = createAudio();

  function cap() {
    return reducedMotion ? 160 : 560;
  }

  function rocketCap() {
    return reducedMotion ? 3 : 10;
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = window.innerWidth;
    const height = window.innerHeight;
    state.dpr = dpr;
    state.width = width;
    state.height = height;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = width + "px";
    canvas.style.height = height + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    seedStars();
  }

  function seedStars() {
    const count = reducedMotion ? 40 : 90;
    state.stars = [];
    for (let i = 0; i < count; i++) {
      state.stars.push({
        x: Math.random() * state.width,
        y: Math.random() * state.height * 0.78,
        r: Math.random() * 1.2 + 0.2,
        a: 0.25 + Math.random() * 0.7,
        tw: Math.random() * Math.PI * 2,
      });
    }
  }

  function pickColor() {
    return COLORS[(Math.random() * COLORS.length) | 0];
  }

  function rgba(rgb, a) {
    return "rgba(" + rgb[0] + "," + rgb[1] + "," + rgb[2] + "," + a + ")";
  }

  function addParticle(p) {
    if (state.particles.length >= cap()) state.particles.shift();
    state.particles.push(p);
  }

  function launchRocket(opts) {
    if (state.rockets.length >= rocketCap()) return;
    const color = (opts && opts.color) || pickColor();
    const x = (opts && opts.x) || state.width * (0.12 + Math.random() * 0.76);
    const targetY = (opts && opts.targetY) || state.height * (0.12 + Math.random() * 0.28);
    const rocket = {
      x,
      y: state.height + 8,
      vx: (Math.random() - 0.5) * (reducedMotion ? 18 : 42),
      vy: -(reducedMotion ? 280 : 420 + Math.random() * 160),
      targetY,
      color,
      trail: [],
      big: !!(opts && opts.big),
    };
    state.rockets.push(rocket);
    if (!reducedMotion) audio.launch();
  }

  function explode(x, y, color, big) {
    const count = reducedMotion ? 22 : big ? 110 : 72 + ((Math.random() * 18) | 0);
    const speed = reducedMotion ? 80 : big ? 250 : 185;
    const willow = !reducedMotion && Math.random() > 0.72;
    addParticle({
      x,
      y,
      px: x,
      py: y,
      vx: 0,
      vy: 0,
      life: 1,
      decay: 3.4,
      size: big ? 18 : 12,
      color,
      spark: false,
      gravity: 0,
      flash: true,
      trail: [],
    });
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.12;
      const mag = speed * (0.42 + Math.random() * 0.7);
      addParticle({
        x,
        y,
        px: x,
        py: y,
        vx: Math.cos(angle) * mag,
        vy: Math.sin(angle) * mag - (willow ? 20 : 0),
        life: 1,
        decay: (reducedMotion ? 0.5 : willow ? 0.28 : 0.34) + Math.random() * 0.18,
        size: big ? 2.6 : 2.1,
        color: Math.random() > 0.84 ? COLORS[5] : color,
        spark: Math.random() > 0.62,
        gravity: reducedMotion ? 26 : willow ? 62 : 38,
        trail: [],
      });
    }

    if (!reducedMotion) {
      const crackles = big ? 16 : 8;
      for (let i = 0; i < crackles; i++) {
        const delay = 80 + Math.random() * 420;
        window.setTimeout(() => {
          if (!state.running || document.hidden) return;
          addParticle({
            x: x + (Math.random() - 0.5) * 46,
            y: y + (Math.random() - 0.5) * 46,
            px: x,
            py: y,
            vx: (Math.random() - 0.5) * 55,
            vy: (Math.random() - 0.5) * 55,
            life: 1,
            decay: 1.8,
            size: 1.5,
            color: COLORS[5],
            spark: true,
            gravity: 12,
            trail: [],
          });
        }, delay);
      }
    }

    pulseYear(color);
    audio.boom(big);
    if (!reducedMotion) audio.crackle(big ? 1.3 : 1);

    if (big && !reducedMotion) {
      stage.classList.remove("shake");
      flash.classList.remove("on");
      void stage.offsetWidth;
      stage.classList.add("shake");
      flash.classList.add("on");
      window.setTimeout(() => {
        stage.classList.remove("shake");
        flash.classList.remove("on");
      }, 300);
      if (typeof navigator.vibrate === "function") {
        try {
          navigator.vibrate(big ? [30, 40, 70] : 24);
        } catch (_) {}
      }
    }
  }

  function pulseYear(color) {
    const [r, g, b] = color.rgb;
    year.style.color = "rgb(" + r + "," + g + "," + b + ")";
    year.style.textShadow =
      "0 0 22px rgba(" + r + "," + g + "," + b + ",0.85), 0 0 64px rgba(" + r + "," + g + "," + b + ",0.4)";
    year.classList.remove("hit");
    void year.offsetWidth;
    year.classList.add("hit");
  }

  function burstAt(x, y) {
    const color = pickColor();
    explode(x, y, color, false);
  }

  function openingVolley() {
    const shots = reducedMotion ? 3 : 9;
    for (let i = 0; i < shots; i++) {
      window.setTimeout(() => {
        if (!state.running) return;
        launchRocket({
          x: state.width * (0.1 + (i / Math.max(1, shots - 1)) * 0.8),
          targetY: state.height * (0.14 + (i % 3) * 0.06),
          big: i % 3 === 0,
          color: COLORS[i % COLORS.length],
        });
      }, i * (reducedMotion ? 280 : 110));
    }
    window.setTimeout(() => {
      if (!state.running) return;
      explode(state.width * 0.5, state.height * 0.28, COLORS[0], true);
      explode(state.width * 0.28, state.height * 0.34, COLORS[2], true);
      explode(state.width * 0.72, state.height * 0.32, COLORS[4], true);
    }, reducedMotion ? 700 : 620);
  }

  function finale() {
    const n = reducedMotion ? 2 : 6;
    for (let i = 0; i < n; i++) {
      window.setTimeout(() => {
        if (!state.running) return;
        launchRocket({
          big: true,
          x: state.width * (0.16 + Math.random() * 0.68),
          targetY: state.height * (0.12 + Math.random() * 0.16),
        });
      }, i * 90);
    }
    window.setTimeout(() => {
      if (!state.running) return;
      explode(state.width * 0.5, state.height * 0.24, COLORS[0], true);
    }, reducedMotion ? 500 : 540);
  }

  function update(dt) {
    for (let i = state.rockets.length - 1; i >= 0; i--) {
      const r = state.rockets[i];
      r.trail.push({ x: r.x, y: r.y });
      if (r.trail.length > (reducedMotion ? 6 : 12)) r.trail.shift();
      r.x += r.vx * dt;
      r.y += r.vy * dt;
      r.vy += 180 * dt;
      if (r.y <= r.targetY || r.vy >= -20) {
        explode(r.x, r.y, r.color, r.big);
        state.rockets.splice(i, 1);
      }
    }

    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.px = p.x;
      p.py = p.y;
      if (!p.flash) {
        if (!p.trail) p.trail = [];
        p.trail.push({ x: p.x, y: p.y });
        if (p.trail.length > (reducedMotion ? 3 : 6)) p.trail.shift();
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += p.gravity * dt;
        p.vx *= 0.982;
        p.vy *= 0.982;
      }
      p.life -= p.decay * dt;
      if (p.life <= 0) state.particles.splice(i, 1);
    }
  }

  function draw(now) {
    ctx.clearRect(0, 0, state.width, state.height);

    for (let i = 0; i < state.stars.length; i++) {
      const s = state.stars[i];
      const tw = reducedMotion ? 1 : 0.65 + 0.35 * Math.sin(now * 0.002 + s.tw);
      ctx.fillStyle = "rgba(230, 236, 255," + s.a * tw + ")";
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.globalCompositeOperation = "lighter";

    for (let i = 0; i < state.rockets.length; i++) {
      const r = state.rockets[i];
      ctx.strokeStyle = rgba(r.color.rgb, 0.55);
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let t = 0; t < r.trail.length; t++) {
        const pt = r.trail[t];
        if (t === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      }
      ctx.stroke();
      ctx.fillStyle = rgba(r.color.rgb, 0.95);
      ctx.beginPath();
      ctx.arc(r.x, r.y, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    for (let i = 0; i < state.particles.length; i++) {
      const p = state.particles[i];
      const a = Math.max(0, p.life);
      if (p.flash) {
        ctx.fillStyle = rgba(p.color.rgb, a * 0.28);
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (1.4 - a * 0.4), 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "rgba(255,248,236," + a * 0.7 + ")";
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * 0.28, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      if (p.trail && p.trail.length > 1) {
        ctx.strokeStyle = rgba(p.color.rgb, a * 0.7);
        ctx.lineWidth = p.size;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(p.trail[0].x, p.trail[0].y);
        for (let t = 1; t < p.trail.length; t++) ctx.lineTo(p.trail[t].x, p.trail[t].y);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
      }
      ctx.fillStyle = rgba(p.color.rgb, a);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.spark ? p.size * 0.75 : p.size * 0.9, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.globalCompositeOperation = "source-over";
  }

  function frame(now) {
    if (!state.running || document.hidden) {
      state.raf = 0;
      return;
    }
    const dt = Math.min(0.033, (now - state.last) / 1000 || 0.016);
    state.last = now;

    if (now >= state.spawnAt) {
      launchRocket({ big: Math.random() > 0.78 });
      state.spawnAt = now + (reducedMotion ? 1400 : 420 + Math.random() * 520);
    }
    if (now >= state.finaleAt) {
      finale();
      state.finaleAt = now + (reducedMotion ? 9000 : 7000 + Math.random() * 2500);
    }

    update(dt);
    draw(now);
    state.raf = requestAnimationFrame(frame);
  }

  function startLoop() {
    if (state.raf || document.hidden || !state.running) return;
    state.last = performance.now();
    state.raf = requestAnimationFrame(frame);
  }

  function stopLoop() {
    if (state.raf) cancelAnimationFrame(state.raf);
    state.raf = 0;
  }

  const exitLink = document.getElementById("exit");
  let exitTimer = null;

  function scheduleExit() {
    if (exitTimer !== null) return;
    exitTimer = window.setTimeout(() => {
      exitLink.classList.add("visible");
    }, 4000);
  }

  ["pointerdown", "click"].forEach((type) => {
    exitLink.addEventListener(type, (event) => {
      event.stopPropagation();
    });
  });

  async function lightUp() {
    if (state.running) return;
    scheduleExit();
    await audio.unlock();
    audio.setMuted(false);
    state.muted = false;
    state.running = true;
    document.body.classList.add("lit");
    intro.classList.add("gone");
    muteBtn.hidden = false;
    muteBtn.setAttribute("aria-pressed", "false");
    muteIcon.textContent = "🔊";
    const now = performance.now();
    state.spawnAt = now + 1800;
    state.finaleAt = now + 6500;
    openingVolley();
    startLoop();
  }

  function createAudio() {
    let ctxAudio = null;
    let master = null;
    let noise = null;
    let muted = false;

    function ready() {
      return ctxAudio && !muted && ctxAudio.state === "running";
    }

    function makeNoise() {
      const rate = ctxAudio.sampleRate;
      const buf = ctxAudio.createBuffer(1, rate * 2, rate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      return buf;
    }

    function noiseSource() {
      const src = ctxAudio.createBufferSource();
      src.buffer = noise;
      src.loop = true;
      return src;
    }

    return {
      async unlock() {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        if (!ctxAudio) {
          ctxAudio = new AC();
          master = ctxAudio.createGain();
          master.gain.value = 0.95;
          const comp = ctxAudio.createDynamicsCompressor();
          comp.threshold.value = -16;
          comp.knee.value = 10;
          comp.ratio.value = 3.5;
          comp.attack.value = 0.003;
          comp.release.value = 0.16;
          master.connect(comp);
          comp.connect(ctxAudio.destination);
          noise = makeNoise();
        }
        if (ctxAudio.state !== "running") {
          try {
            await ctxAudio.resume();
          } catch (_) {}
        }
        const tick = ctxAudio.createBuffer(1, 1, 22050);
        const src = ctxAudio.createBufferSource();
        src.buffer = tick;
        src.connect(master);
        src.start(0);
      },
      setMuted(value) {
        muted = value;
        if (master && ctxAudio) {
          master.gain.setTargetAtTime(value ? 0 : 0.95, ctxAudio.currentTime, 0.02);
        }
      },
      suspend() {
        if (ctxAudio && ctxAudio.state === "running") ctxAudio.suspend().catch(() => {});
      },
      resume() {
        if (ctxAudio && !muted && ctxAudio.state !== "running") ctxAudio.resume().catch(() => {});
      },
      launch() {
        if (!ready()) return;
        const t = ctxAudio.currentTime;
        const dur = 0.5 + Math.random() * 0.35;

        const thump = ctxAudio.createOscillator();
        const tg = ctxAudio.createGain();
        thump.type = "sine";
        thump.frequency.setValueAtTime(95, t);
        thump.frequency.exponentialRampToValueAtTime(42, t + 0.12);
        tg.gain.setValueAtTime(0.32, t);
        tg.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
        thump.connect(tg);
        tg.connect(master);
        thump.start(t);
        thump.stop(t + 0.18);

        const osc = ctxAudio.createOscillator();
        const og = ctxAudio.createGain();
        const filt = ctxAudio.createBiquadFilter();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(430 + Math.random() * 70, t);
        osc.frequency.exponentialRampToValueAtTime(1500 + Math.random() * 380, t + dur);
        filt.type = "bandpass";
        filt.Q.value = 7;
        filt.frequency.setValueAtTime(900, t);
        filt.frequency.exponentialRampToValueAtTime(2300, t + dur);
        og.gain.setValueAtTime(0.0001, t);
        og.gain.exponentialRampToValueAtTime(0.07, t + 0.08);
        og.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        osc.connect(filt);
        filt.connect(og);
        og.connect(master);
        osc.start(t);
        osc.stop(t + dur + 0.02);

        const n = noiseSource();
        const nf = ctxAudio.createBiquadFilter();
        const ng = ctxAudio.createGain();
        nf.type = "bandpass";
        nf.Q.value = 1.1;
        nf.frequency.setValueAtTime(620, t);
        nf.frequency.exponentialRampToValueAtTime(2500, t + dur);
        ng.gain.setValueAtTime(0.0001, t);
        ng.gain.exponentialRampToValueAtTime(0.14, t + 0.1);
        ng.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        n.connect(nf);
        nf.connect(ng);
        ng.connect(master);
        n.start(t);
        n.stop(t + dur + 0.02);
      },
      boom(big) {
        if (!ready()) return;
        const t = ctxAudio.currentTime;
        const power = big ? 1.25 : 0.9;

        const sub = ctxAudio.createOscillator();
        const sg = ctxAudio.createGain();
        sub.type = "sine";
        sub.frequency.setValueAtTime(big ? 68 : 88, t);
        sub.frequency.exponentialRampToValueAtTime(26, t + 0.48);
        sg.gain.setValueAtTime(0.0001, t);
        sg.gain.exponentialRampToValueAtTime(0.95 * power, t + 0.012);
        sg.gain.exponentialRampToValueAtTime(0.001, t + (big ? 0.85 : 0.52));
        sub.connect(sg);
        sg.connect(master);
        sub.start(t);
        sub.stop(t + 0.95);

        const body = ctxAudio.createOscillator();
        const bg = ctxAudio.createGain();
        body.type = "triangle";
        body.frequency.setValueAtTime(150, t);
        body.frequency.exponentialRampToValueAtTime(48, t + 0.24);
        bg.gain.setValueAtTime(0.3 * power, t);
        bg.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
        body.connect(bg);
        bg.connect(master);
        body.start(t);
        body.stop(t + 0.32);

        const n = noiseSource();
        const lp = ctxAudio.createBiquadFilter();
        const ng = ctxAudio.createGain();
        lp.type = "lowpass";
        lp.frequency.setValueAtTime(big ? 1900 : 1250, t);
        lp.frequency.exponentialRampToValueAtTime(170, t + 0.42);
        ng.gain.setValueAtTime(0.0001, t);
        ng.gain.exponentialRampToValueAtTime(0.72 * power, t + 0.008);
        ng.gain.exponentialRampToValueAtTime(0.001, t + (big ? 0.68 : 0.4));
        n.connect(lp);
        lp.connect(ng);
        ng.connect(master);
        n.start(t);
        n.stop(t + 0.75);

        const crack = noiseSource();
        const hp = ctxAudio.createBiquadFilter();
        const cg = ctxAudio.createGain();
        hp.type = "highpass";
        hp.frequency.value = 1700;
        cg.gain.setValueAtTime(0.38 * power, t);
        cg.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
        crack.connect(hp);
        hp.connect(cg);
        cg.connect(master);
        crack.start(t);
        crack.stop(t + 0.1);
      },
      crackle(intensity) {
        if (!ready()) return;
        const t0 = ctxAudio.currentTime + 0.04;
        const count = Math.min(22, Math.floor((9 + Math.random() * 10) * intensity));
        for (let i = 0; i < count; i++) {
          const t = t0 + Math.random() * 0.85;
          const n = noiseSource();
          const bp = ctxAudio.createBiquadFilter();
          const g = ctxAudio.createGain();
          bp.type = "bandpass";
          bp.frequency.value = 1800 + Math.random() * 5200;
          bp.Q.value = 2.2;
          const amp = 0.05 + Math.random() * 0.11;
          g.gain.setValueAtTime(amp, t);
          g.gain.exponentialRampToValueAtTime(0.001, t + 0.035);
          n.connect(bp);
          bp.connect(g);
          g.connect(master);
          n.start(t);
          n.stop(t + 0.08);
        }
      },
    };
  }

  startBtn.addEventListener("click", (event) => {
    event.preventDefault();
    lightUp();
  });
  intro.addEventListener("click", (event) => {
    if (event.target === startBtn) return;
    lightUp();
  });

  muteBtn.addEventListener("click", (event) => {
    event.stopPropagation();
    state.muted = !state.muted;
    audio.setMuted(state.muted);
    muteBtn.setAttribute("aria-pressed", state.muted ? "true" : "false");
    muteBtn.setAttribute("aria-label", state.muted ? "Unmute fireworks" : "Mute fireworks");
    muteIcon.textContent = state.muted ? "🔇" : "🔊";
  });

  stage.addEventListener("pointerdown", (event) => {
    if (!state.running) return;
    if (event.target.closest("a, button")) return;
    burstAt(event.clientX, event.clientY);
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      stopLoop();
      audio.suspend();
    } else if (state.running) {
      audio.resume();
      startLoop();
    }
  });

  window.addEventListener("resize", resize);
  resize();
  draw(0);
})();
