/* ---------- player: the audio clock drives the picture ---------- */
(() => {
  const $ = id => document.getElementById(id), cv = $('cv'), ctx = cv.getContext('2d', { alpha: false }), stage = $('stage');
  let mode = 'poster', g0 = 0, plays = 0, ac, buf, src, t0 = 0, vis = 0, last = 0, wall = 0, ended = false, lm = 0, lt = 0;
  const bytes = u => Uint8Array.from(atob(u.slice(u.indexOf(',') + 1)), ch => ch.charCodeAt(0)).buffer;
  const load = (n, u) => new Promise((ok, no) => { const i = new Image(); i.onload = () => { IMG[n] = i; ok(); }; i.onerror = no; i.src = u; });

  function size() {
    const r = stage.getBoundingClientRect(), w = Math.round(min(1920, max(640, r.width * min(devicePixelRatio || 1, 2))));
    if (abs(cv.width - w) > 1) { cv.width = w; cv.height = Math.round(w * 9 / 16); }
  }
  function render(t, g, o) { ctx.setTransform(cv.width / W, 0, 0, cv.width / W, 0, 0); draw(ctx, t, g, o); }

  function clock(now) {              // audio time, smoothed; plain timer if there is no audio
    const dt = min(.1, (now - last) / 1000); last = now;
    if (!src) return vis = wall ? (now - wall) / 1000 : 0;
    const m = ac.currentTime - t0 - (ac.outputLatency || 0);
    if (m !== lm) { lm = m; lt = now; } else if (ac.state === 'running' && now - lt > 900) { src = null; wall = now - vis * 1000; return vis; }   // audio device stalled: keep the film going
    vis += ac.state === 'running' ? dt : 0; vis = abs(m - vis) > .12 ? m : vis + (m - vis) * .08; return vis;
  }
  function frame(now) {
    requestAnimationFrame(frame); if (mode === 'load') return;
    if (mode === 'poster') return render(0, now / 1000, { poster: 1 });
    const t = max(0, clock(now)); render(t, t + g0, { dip: plays > 1 });
    if (t >= END && !ended) { ended = true; const e = $('end'); e.hidden = false; void e.offsetWidth; e.classList.remove('off'); $('again').focus({ preventScroll: true }); }
  }
  async function play() {
    $('start').classList.add('off'); setTimeout(() => $('start').hidden = true, 500);
    const e = $('end'); e.classList.add('off'); e.hidden = true; $('plot').hidden = true; $('plotBtn').setAttribute('aria-expanded', 'false');
    g0 = plays++ ? 0 : performance.now() / 1000; ended = false; vis = 0; if (src) { try { src.stop(); } catch (_) { } src = null; } wall = 0; mode = 'play';
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state !== 'running') await Promise.race([ac.resume(), new Promise(r => setTimeout(r, 1500))]); if (ac.state !== 'running') throw new Error(ac.state);
      buf = buf || await ac.decodeAudioData(bytes(DATA.audio)); src = ac.createBufferSource(); src.buffer = buf; src.connect(ac.destination); t0 = ac.currentTime + .06; src.start(t0);
    } catch (err) { console.warn('sound unavailable', err); src = null; wall = performance.now(); }
    last = lt = performance.now();
  }
  $('play').onclick = $('again').onclick = play;
  $('plotBtn').onclick = () => { const p = $('plot'); p.hidden = !p.hidden; $('plotBtn').setAttribute('aria-expanded', String(!p.hidden)); };
  document.addEventListener('visibilitychange', () => { if (ac && mode === 'play') document.hidden ? ac.suspend() : ac.resume(); });
  addEventListener('resize', size);

  mode = 'load'; size();
  Promise.all(['night', 'spring', 'beach'].map(n => load(n, DATA[n]))).then(() => {
    const b = document.createElement('canvas'); b.width = 192; b.height = 108; const x = b.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(IMG.night, 0, 0, 192, 108); IMG.nightB = b;
    mode = 'poster'; $('play').disabled = false; requestAnimationFrame(frame);
  });
  window.__film = { render: t => { mode = 'load'; render(t, t); }, state: () => ({ mode, t: vis, ac: ac && ac.state, ended }), tap: () => { const a = ac.createAnalyser(); a.fftSize = 2048; src.connect(a); return a; } };
})();
