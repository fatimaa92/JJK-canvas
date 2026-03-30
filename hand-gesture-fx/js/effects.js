/**
 * effects.js
 * Particle / visual effect system for Hand Gesture Canvas FX.
 *
 * Gesture → effect mapping:
 *   open   → particle burst  (gold)
 *   fist   → paint dot trail (green)
 *   one    → laser beam      (red)
 *   peace  → spiral vortex   (purple)
 *   three  → ripple wave     (blue)
 *
 * Exposes: EffectEngine.render(fxCtx, ovCtx, gesture, palm, frame, W, H)
 *          EffectEngine.clear(fxCtx, W, H)
 *          EffectEngine.getCount()
 */

const EffectEngine = (() => {

  // ── Colour & label maps (shared with app.js for badge updates) ────────
  const GESTURE_COLORS = {
    open:  '#f7c948',
    fist:  '#4af7a0',
    one:   '#f74a4a',
    peace: '#a04af7',
    three: '#4ab8f7',
    none:  '#333',
  };

  const GESTURE_NAMES = {
    open:  'Open hand — burst',
    fist:  'Fist — paint',
    one:   'One finger — laser',
    peace: 'Peace — spiral',
    three: 'Three — ripple',
    none:  'No gesture',
  };

  // ── Internal state ────────────────────────────────────────────────────
  let effects     = [];   // active effect objects
  let laserTrail  = [];   // {x, y, life} points for the continuous laser line
  let spiralAngle = 0;
  let lastBurst   = 0;
  let lastRipple  = 0;

  // ── Spawners ──────────────────────────────────────────────────────────

  function maybeSpawn(gesture, palm) {
    const now      = Date.now();
    const { x, y } = palm;

    // Open hand → burst of 20 particles
    if (gesture === 'open' && now - lastBurst > 120) {
      lastBurst = now;
      for (let i = 0; i < 20; i++) {
        const a = Math.random() * Math.PI * 2;
        const s = 3 + Math.random() * 7;
        effects.push({
          type:  'particle',
          x, y,
          vx:    Math.cos(a) * s,
          vy:    Math.sin(a) * s,
          life:  1,
          decay: 0.012 + Math.random() * 0.014,
          r:     5 + Math.random() * 8,
          hue:   35 + Math.random() * 30,   // warm gold
        });
      }
    }

    // Fist → continuous glowing dot trail
    if (gesture === 'fist') {
      effects.push({ type: 'dot', x, y, life: 1, decay: 0.005, r: 16 });
    }

    // Three fingers → ripple rings
    if (gesture === 'three' && now - lastRipple > 220) {
      lastRipple = now;
      effects.push({
        type: 'ripple',
        x, y,
        r:    4,
        maxR: 160,
        hue:  195 + Math.random() * 40,
      });
    }
  }

  // ── Per-effect tick + draw ────────────────────────────────────────────

  function tickEffect(e, ctx) {
    switch (e.type) {

      case 'particle':
        e.x  += e.vx;
        e.y  += e.vy;
        e.vy += 0.15;   // gravity
        e.vx *= 0.97;   // air drag
        e.life -= e.decay;
        if (e.life > 0) {
          ctx.globalAlpha = e.life;
          ctx.fillStyle   = `hsl(${e.hue}, 100%, 65%)`;
          ctx.beginPath();
          ctx.arc(e.x, e.y, e.r * e.life + 1, 0, Math.PI * 2);
          ctx.fill();
        }
        return e.life > 0;

      case 'dot':
        e.life -= e.decay;
        if (e.life > 0) {
          ctx.globalAlpha = e.life * 0.7;
          const g = ctx.createRadialGradient(e.x, e.y, 0, e.x, e.y, e.r);
          g.addColorStop(0, 'rgba(50, 255, 130, 1)');
          g.addColorStop(1, 'rgba(50, 255, 130, 0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
          ctx.fill();
        }
        return e.life > 0;

      case 'ripple':
        e.r   += 4;
        e.life = 1 - e.r / e.maxR;
        if (e.life > 0) {
          ctx.globalAlpha  = e.life * 0.7;
          ctx.strokeStyle  = `hsl(${e.hue}, 90%, 65%)`;
          ctx.lineWidth    = 2.5;
          ctx.beginPath();
          ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
          ctx.stroke();
        }
        return e.life > 0;

      default:
        return false;
    }
  }

  // ── Laser (index finger) ──────────────────────────────────────────────

  function renderLaser(ctx, gesture, palm) {
    if (gesture === 'one') {
      laserTrail.push({ x: palm.x, y: palm.y, life: 1 });
    }

    // Fade all trail points
    laserTrail = laserTrail.filter(p => { p.life -= 0.04; return p.life > 0; });

    if (laserTrail.length >= 2) {
      ctx.lineCap = 'round';
      ctx.shadowColor = '#ff2020';
      ctx.shadowBlur  = 16;
      for (let i = 1; i < laserTrail.length; i++) {
        const a = laserTrail[i - 1];
        const b = laserTrail[i];
        ctx.globalAlpha = b.life * 0.9;
        ctx.strokeStyle = '#ff4040';
        ctx.lineWidth   = 3 + b.life * 2;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      ctx.shadowBlur = 0;
    }

    // Clear trail when gesture ends
    if (gesture !== 'one') laserTrail = [];
  }

  // ── Spiral (peace sign) ───────────────────────────────────────────────

  function renderSpiral(ctx, gesture, palm, frame) {
    if (gesture !== 'peace') return;

    spiralAngle += 0.07;
    const { x, y } = palm;

    for (let arm = 0; arm < 5; arm++) {
      const off = (arm / 5) * Math.PI * 2;
      ctx.save();
      ctx.globalAlpha = 0.8;
      ctx.strokeStyle = `hsl(${270 + arm * 22 + frame}, 90%, 65%)`;
      ctx.lineWidth   = 2.5;
      ctx.beginPath();
      for (let t = 0; t <= 1; t += 0.016) {
        const angle = t * 3 * Math.PI * 2 + spiralAngle + off;
        const r     = t * 90;
        const px    = x + Math.cos(angle) * r;
        const py    = y + Math.sin(angle) * r;
        t === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.restore();
    }

    ctx.globalAlpha = 1;
  }

  // ── Public API ────────────────────────────────────────────────────────

  /**
   * Main render call — clears the FX canvas, ticks all effects, and draws
   * gesture-specific continuous effects (laser, spiral).
   * Returns { colors, names } so app.js can update the gesture badge.
   */
  function render(fxCtx, ovCtx, gesture, palm, frame, W, H) {
    fxCtx.clearRect(0, 0, W, H);

    maybeSpawn(gesture, palm);

    fxCtx.globalAlpha = 1;
    effects = effects.filter(e => tickEffect(e, fxCtx));
    fxCtx.globalAlpha = 1;

    renderLaser(fxCtx, gesture, palm);
    renderSpiral(fxCtx, gesture, palm, frame);

    return { colors: GESTURE_COLORS, names: GESTURE_NAMES };
  }

  /** Wipe all active effects and clear the canvas. */
  function clear(fxCtx, W, H) {
    effects    = [];
    laserTrail = [];
    fxCtx.clearRect(0, 0, W, H);
  }

  /** Number of currently active discrete effect objects (for debug panel). */
  function getCount() {
    return effects.length;
  }

  return { render, clear, getCount };

})();
