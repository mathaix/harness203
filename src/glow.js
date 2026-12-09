// Physics-driven light engine shared by the panel and the page layer:
//   1. Momentum + drag orbit (`move`) for the perimeter light on `.glow` surfaces
//   2. Spring-damped specular light (`spring`) for cursor-reactive Zap reflections
//      and subtle edge sheen on `.sheen` cards/inputs
const IDLE = { push: 0.05, glow: 0.4 }; // laps a second it settles at, and how bright
const WORK = { push: 0.55, glow: 1 };
const DRAG = 1.6; // how quickly speed follows the push; higher is snappier

// One step of the orbit motion. `at` is laps travelled, `speed` laps a second, `glow` 0 to 1.
export function move(light, working, dt) {
  const to = working ? WORK : IDLE;
  const k = 1 - Math.exp(-DRAG * dt);
  const speed = light.speed + (to.push - light.speed) * k;
  return { at: (light.at + speed * dt) % 1, speed, glow: light.glow + (to.glow - light.glow) * k };
}

// One step of a damped harmonic spring. `s` is `{ v, vel }`.
export function spring(s, target, dt, stiffness = 110, damping = 16) {
  const step = Math.min(dt, 0.05);
  const acc = (target - s.v) * stiffness - s.vel * damping;
  const vel = s.vel + acc * step;
  return { v: s.v + vel * step, vel };
}

// Where a point `laps` of the way round a w by h box is, clockwise from the top left.
export function along(w, h, laps) {
  let d = (((laps % 1) + 1) % 1) * 2 * (w + h);
  if (d < w) return [d, 0];
  if ((d -= w) < h) return [w, d];
  if ((d -= h) < w) return [w - d, h];
  return [0, h - (d - w)];
}

// Non-inheriting custom properties keep per-frame updates from recalculating styles across the whole panel.
const PROPS = ['--glow-x', '--glow-y', '--tail-x', '--tail-y', '--glow-size', '--sheen-x', '--sheen-y']
  .map((n) => `@property ${n} { syntax: '<length>'; inherits: false; initial-value: 0px; }`)
  .concat(['--glow-on', '--tail-on', '--sheen-on'].map((n) => `@property ${n} { syntax: '<percentage>'; inherits: false; initial-value: 0%; }`))
  .join('\n');

const tint = (name) => `color-mix(in oklab, var(--glow-color, var(--accent, #f59e0b)) var(${name}, 0%), transparent)`;
export const GLOW_CSS = `${PROPS}
  :where(.glow, .sheen) { position: relative; }
  .glow::after { content: ''; position: absolute; inset: 0; z-index: 2; border-radius: inherit; padding: 2px; pointer-events: none;
    background:
      radial-gradient(circle var(--glow-size, 0px) at var(--glow-x, 0px) var(--glow-y, 0px), ${tint('--glow-on')}, transparent),
      radial-gradient(circle var(--glow-size, 0px) at var(--tail-x, 0px) var(--tail-y, 0px), ${tint('--tail-on')}, transparent),
      color-mix(in oklab, var(--glow-color, var(--accent, #f59e0b)) 12%, transparent);
    -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor; mask-composite: exclude; }
  .sheen::before { content: ''; position: absolute; inset: 0; z-index: 1; border-radius: inherit; padding: 1.5px; pointer-events: none;
    background: radial-gradient(circle 130px at var(--sheen-x, 0px) var(--sheen-y, 0px), ${tint('--sheen-on')}, transparent 72%);
    -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor; mask-composite: exclude; }`;

// Light every `.glow`, `.sheen`, and `.zap-sheen` element under root.
// `working` reports whether the model is currently running. Reduced motion disables animation.
export function glow(root, working = () => false) {
  if (root.glowing) return;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  root.glowing = true;
  const doc = root.ownerDocument || root;
  const liveCollections = typeof root.getElementsByClassName === 'function';
  const liveGlows = liveCollections ? root.getElementsByClassName('glow') : null;
  const liveSheens = liveCollections ? root.getElementsByClassName('sheen') : null;
  const liveZaps = liveCollections ? root.getElementsByClassName('zap-sheen') : null;
  const liveHeats = liveCollections ? root.getElementsByClassName('zap-heat') : null;
  const liveTips = liveCollections ? root.getElementsByClassName('zap-tip') : null;
  const hasTargets = () =>
    (liveGlows ?? root.querySelectorAll('.glow')).length > 0 ||
    (liveSheens ?? root.querySelectorAll('.sheen')).length > 0 ||
    (liveZaps ?? root.querySelectorAll('.zap-sheen')).length > 0;
  let light = { at: 0, speed: IDLE.push, glow: IDLE.glow };
  let last = performance.now();
  let raf = 0;
  let active = false;
  // With nothing happening for 15 seconds the light holds still, and is looked in on twice a second.
  const REST_AFTER = 15000;
  let rest = 0;
  let wokeAt = last;
  const run = () => {
    clearTimeout(rest);
    rest = 0;
    if (raf || !active) return;
    last = wokeAt = performance.now();
    raf = requestAnimationFrame(frame);
  };
  const wake = () => {
    rest = 0;
    if (!active || doc.hidden) return;
    if (!hasTargets()) return stop();
    if (working()) run();
    else rest = setTimeout(wake, 500);
  };

  // Pointer state + damped spring channels for specular reflections.
  const ptr = { x: 0, y: 0, nx: 0, ny: 0, active: false, lastAt: 0, dirtyRects: true };
  let spNx = { v: 0, vel: 0 };
  let spNy = { v: 0, vel: 0 };
  let spPx = { v: 0, vel: 0 };
  let spPy = { v: 0, vel: 0 };
  let spPresence = { v: 0, vel: 0 };
  // Disciplined glint sweep: runs while busy or when the user interacts with the brand mark, quiet while idle.
  let glintT = -1;
  let glintClock = 0;
  let heatPhase = 0;

  const triggerGlint = () => {
    if (glintT >= 0 && glintT < 0.7) return;
    glintT = 0;
    glintClock = 0;
    ptr.lastAt = performance.now();
    if (rest) run();
  };
  const onBrandTrigger = (e) => {
    if (e.target?.closest?.('.brand, .zap-mark')) triggerGlint();
  };

  const onMove = (e) => {
    const vw = Math.max(1, window.innerWidth || 1);
    const vh = Math.max(1, window.innerHeight || 1);
    ptr.x = e.clientX;
    ptr.y = e.clientY;
    ptr.nx = (e.clientX / vw) * 2 - 1;
    ptr.ny = (e.clientY / vh) * 2 - 1;
    if (!ptr.active) {
      spPx = { v: ptr.x, vel: 0 };
      spPy = { v: ptr.y, vel: 0 };
    }
    ptr.active = true;
    ptr.lastAt = performance.now();
    if (rest) run();
  };
  const onLeave = () => {
    ptr.active = false;
  };
  const onResizeOrScroll = () => {
    ptr.dirtyRects = true;
  };

  // Track box sizes outside the animation loop to avoid per-frame layout thrashing.
  const sizes = new WeakMap();
  const rects = new WeakMap();
  const ro =
    typeof ResizeObserver === 'function'
      ? new ResizeObserver((entries) => {
          for (const e of entries) sizes.set(e.target, [e.target.offsetWidth, e.target.offsetHeight]);
          ptr.dirtyRects = true;
        })
      : null;

  const pause = () => {
    active = false;
    cancelAnimationFrame(raf);
    raf = 0;
    clearTimeout(rest);
    rest = 0;
    ro?.disconnect();
    doc.removeEventListener('visibilitychange', onVis);
    doc.removeEventListener('pointermove', onMove);
    doc.removeEventListener('pointerleave', onLeave);
    doc.removeEventListener('pointerover', onBrandTrigger);
    doc.removeEventListener('click', onBrandTrigger);
    doc.removeEventListener('scroll', onResizeOrScroll, true);
    window.removeEventListener('resize', onResizeOrScroll);
  };
  const stop = () => {
    pause();
    reducedMotion.removeEventListener('change', onMotionChange);
    root.glowing = false;
  };
  const start = () => {
    if (active || reducedMotion.matches) return;
    if (!hasTargets()) return stop();
    active = true;
    ptr.dirtyRects = true;
    doc.addEventListener('visibilitychange', onVis);
    doc.addEventListener('pointermove', onMove, { passive: true });
    doc.addEventListener('pointerleave', onLeave, { passive: true });
    doc.addEventListener('pointerover', onBrandTrigger, { passive: true });
    doc.addEventListener('click', onBrandTrigger);
    doc.addEventListener('scroll', onResizeOrScroll, { capture: true, passive: true });
    window.addEventListener('resize', onResizeOrScroll, { passive: true });
    run();
  };
  const onMotionChange = (e) => {
    if (e.matches) pause();
    else start();
  };

  const frame = (now) => {
    raf = 0;
    if (doc.hidden) return;
    const els = liveGlows ?? root.querySelectorAll('.glow');
    const sheens = liveSheens ?? root.querySelectorAll('.sheen');
    const zaps = liveZaps ?? root.querySelectorAll('.zap-sheen');
    if (!els.length && !sheens.length && !zaps.length) return stop();

    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    const busy = !!working();
    light = move(light, busy, dt);

    // Blend pointer angle with ambient orbit: pointer leads when active & recent; orbit takes over when idle or working.
    const pointerFresh = ptr.active && now - ptr.lastAt < 2600;
    const ambientX = Math.sin(light.at * Math.PI * 4) * 0.9;
    const ambientY = Math.cos(light.at * Math.PI * 2) * 0.35;
    const targetNx = busy ? -1.1 + ((light.at * 2.5) % 1) * 2.2 : pointerFresh ? ptr.nx : ambientX;
    const targetNy = busy ? -0.25 : pointerFresh ? ptr.ny : ambientY;
    spNx = spring(spNx, targetNx, dt, busy ? 140 : 95, busy ? 18 : 14);
    spNy = spring(spNy, targetNy, dt, 85, 14);
    spPx = spring(spPx, ptr.x, dt, 150, 20);
    spPy = spring(spPy, ptr.y, dt, 150, 20);
    spPresence = spring(spPresence, ptr.active ? 1 : 0, dt, 70, 14);

    // Batch ALL geometry reads before ANY SVG or CSS style writes so layout is never thrashed.
    const measured = [];
    for (const el of els) {
      let box = sizes.get(el);
      if (!box) {
        box = [el.offsetWidth, el.offsetHeight];
        sizes.set(el, box);
        ro?.observe(el);
      }
      measured.push([el, box[0], box[1]]);
    }

    const sheenPresence = Math.max(0, Math.min(1, spPresence.v));
    const sheenRects = [];
    if (sheens.length && (sheenPresence > 0.01 || ptr.dirtyRects)) {
      for (const el of sheens) {
        let r = rects.get(el);
        if (!r || ptr.dirtyRects) {
          r = el.getBoundingClientRect();
          rects.set(el, r);
        }
        sheenRects.push([el, r]);
      }
      ptr.dirtyRects = false;
    }

    // 1. Unboxed Forged Bolt: subtle heat drift while working, glint sweep on busy or explicit brand interaction.
    if (zaps.length) {
      if (busy) {
        heatPhase += dt * 1.65;
        const heats = liveHeats ?? root.querySelectorAll('.zap-heat');
        if (heats.length) {
          const sx = Math.sin(heatPhase) * 32;
          const cy = 0.5 + 0.5 * Math.cos(heatPhase * 0.72);
          const mid1 = (28 + Math.sin(heatPhase * 1.15) * 10).toFixed(1);
          const mid2 = (60 + Math.cos(heatPhase * 0.85) * 13).toFixed(1);
          for (const h of heats) {
            h.setAttribute('x1', `${(22 + sx).toFixed(1)}%`);
            h.setAttribute('y1', `${(cy * 16).toFixed(1)}%`);
            h.setAttribute('x2', `${(78 - sx).toFixed(1)}%`);
            h.setAttribute('y2', `${(100 - (1 - cy) * 14).toFixed(1)}%`);
            if (h.children[1]) h.children[1].setAttribute('offset', `${mid1}%`);
            if (h.children[2]) h.children[2].setAttribute('offset', `${mid2}%`);
          }
        }
      }

      const cadence = 1.85;
      const dur = busy ? 0.8 : 0.92;
      if (glintT < 0) {
        if (busy) {
          glintClock += dt;
          if (glintClock >= cadence) {
            glintT = 0;
            glintClock = 0;
          }
        }
      } else {
        glintT += dt / dur;
        if (glintT >= 1) glintT = -1;
      }

      // Narrow razor of white-gold light glides along the bolt's spine only during active sweeps.
      const sweepActive = glintT >= 0 && glintT <= 0.72;
      const p = sweepActive ? glintT / 0.72 : 0;
      const eased = p * p * (3 - 2 * p);
      const cx = 72 - eased * 49;
      const cy = -12 + eased * 120;
      const sheenOpacity = sweepActive ? (Math.sin(p * Math.PI) * 0.94).toFixed(2) : '0';
      for (const g of zaps) {
        if (sweepActive) {
          g.setAttribute('x1', `${(cx + 4.8).toFixed(1)}%`);
          g.setAttribute('y1', `${(cy - 11.5).toFixed(1)}%`);
          g.setAttribute('x2', `${(cx - 4.8).toFixed(1)}%`);
          g.setAttribute('y2', `${(cy + 11.5).toFixed(1)}%`);
        }
        if (g.children[1]) g.children[1].setAttribute('stop-opacity', sheenOpacity);
      }

      const tips = liveTips ?? root.querySelectorAll('.zap-tip');
      if (tips.length) {
        const tipActive = glintT >= 0.62 && glintT <= 1;
        const tp = tipActive ? (glintT - 0.62) / 0.38 : 0;
        const flash = tipActive ? Math.sin(tp * Math.PI) : 0;
        const scale = (0.25 + flash * 0.82).toFixed(3);
        const rot = (tp * 12).toFixed(1);
        const transform = `translate(11.6 30.2) rotate(${rot}) scale(${scale}) translate(-11.6 -30.2)`;
        for (const tip of tips) {
          tip.setAttribute('opacity', (flash * 0.98).toFixed(2));
          if (tipActive) tip.setAttribute('transform', transform);
        }
      }
    }

    // 2. Perimeter orbit light on `.glow` elements.
    const baseSize = 60 + 260 * light.speed;
    const on = `${100 * light.glow}%`;
    const tailOn = `${55 * light.glow}%`;
    for (const [el, w, h] of measured) {
      const perim = 2 * (w + h);
      if (!perim) continue;
      const [x, y] = along(w, h, light.at);
      // The tail is where the light was a moment ago, so it stretches as the light speeds up.
      const [tx, ty] = along(w, h, light.at - light.speed * 0.12);
      // Cap the spot size on small boxes so the travelling spark stays crisp instead of washing out the whole border.
      const size = Math.min(baseSize, Math.max(48, perim * 0.22));
      const set = (name, value) => el.style.setProperty(name, value);
      set('--glow-x', `${x}px`), set('--glow-y', `${y}px`), set('--tail-x', `${tx}px`), set('--tail-y', `${ty}px`);
      set('--glow-size', `${size}px`), set('--glow-on', on), set('--tail-on', tailOn);
    }

    // 3. Cursor-tracked specular edge highlight on `.sheen` elements.
    for (const [el, r] of sheenRects) {
      if (!r.width || !r.height) continue;
      const dx = Math.max(r.left - spPx.v, 0, spPx.v - r.right);
      const dy = Math.max(r.top - spPy.v, 0, spPy.v - r.bottom);
      const dist = Math.hypot(dx, dy);
      const proximity = Math.max(0, 1 - dist / 140);
      const strength = Math.round(proximity * sheenPresence * 72);
      el.style.setProperty('--sheen-x', `${(spPx.v - r.left).toFixed(1)}px`);
      el.style.setProperty('--sheen-y', `${(spPy.v - r.top).toFixed(1)}px`);
      el.style.setProperty('--sheen-on', `${strength}%`);
    }

    if (busy || now - Math.max(ptr.lastAt, wokeAt) < REST_AFTER) raf = requestAnimationFrame(frame);
    else rest = setTimeout(wake, 500);
  };

  const onVis = () => {
    if (!doc.hidden && active && !raf) {
      ptr.dirtyRects = true;
      run();
    }
  };
  reducedMotion.addEventListener('change', onMotionChange);
  start();
}
