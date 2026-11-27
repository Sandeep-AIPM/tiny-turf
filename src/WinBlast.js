// The win celebration's cannons (visual only; it never touches the game). When the player wins,
// a cannon at each side of the screen fires a fan of confetti, circles and stars up and inward,
// plus long wavy streamers, with a bright flash and a shockwave ring at each muzzle, a short screen
// shake and a pop-and-sparkle sound. The first burst is the biggest, then three smaller ones follow
// 120 ms apart. All particles come from ONE pool of images made when the blast fires (nothing is
// allocated per frame) and removed again when it is over. It draws in front of everything on the
// result card. If a frame ever takes over 100 ms it quietly thins itself out.
// (The ribbons falling from the top of the screen are separate: see GameScene.confetti.)
// Every number is in SETTINGS.fixPass3.blast.
import Phaser from 'phaser';
import { SETTINGS } from './settings.js';
import { makeCanvasTexture } from './art.js';
import { sound } from './audio.js';
import { VIEW } from './view.js';

const TAU = Math.PI * 2;
const rnd = (a, b) => a + Math.random() * (b - a);

// the small white shapes (tinted per particle), the glow and the streamer: made once, shared
function ensureTextures(scene) {
  const B = SETTINGS.fixPass3.blast;
  const tex = (key, w, h, draw) => { if (!scene.textures.exists(key)) makeCanvasTexture(scene, key, w, h, draw, 3); };
  tex('wb-confetti', 12, 8, (c) => { c.fillStyle = '#fff'; c.beginPath(); c.roundRect(1, 1, 10, 6, 1.5); c.fill(); });
  tex('wb-circle', 16, 16, (c) => { c.fillStyle = '#fff'; c.beginPath(); c.arc(8, 8, 7, 0, TAU); c.fill(); });
  tex('wb-star', 20, 20, (c) => {
    c.fillStyle = '#fff';
    c.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU - Math.PI / 2;
      const r = i % 2 ? 4.2 : 9.5;
      if (i) c.lineTo(10 + Math.cos(a) * r, 10 + Math.sin(a) * r);
      else c.moveTo(10 + Math.cos(a) * r, 10 + Math.sin(a) * r);
    }
    c.closePath();
    c.fill();
  });
  const S = B.streamers;
  tex('wb-streamer', S.widthPx + 2, S.lengthPx + 2, (c) => { c.fillStyle = '#fff'; c.beginPath(); c.roundRect(1, 1, S.widthPx, S.lengthPx, S.widthPx / 2); c.fill(); });
  tex('wb-glow', 128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 62);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,236,160,0.85)');
    g.addColorStop(1, 'rgba(255,216,74,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  });
}

export default class WinBlast {
  constructor(scene, depth) {
    this.scene = scene;
    this.depth = depth;
    this.W = SETTINGS.canvas.width;
    this.H = SETTINGS.canvas.height;
    this.cfg = SETTINGS.fixPass3.blast;
    this.pool = [];
    this.pending = []; // bursts still to fire: { at (s), count }
    this.keepClear = [];
    this.t = 0;
    this.reduced = false;
    this.dead = false;
    this.extras = []; // the flash, rings and sparkles (few, made by tweens)
  }

  // winnerIdx: the winning player (their colour is the most common); keepClear: optional rectangles
  fire(keepClear = [], winnerIdx = 0) {
    const C = this.cfg;
    if (!C.sideBlasts) return;
    this.keepClear = C.keepClearOfButtons ? keepClear : [];
    const players = SETTINGS.colors.players;
    this.palette = { winner: players[winnerIdx] ?? players[0], rest: [C.gold, 0xffffff, ...players.filter((_, i) => i !== winnerIdx)] };
    ensureTextures(this.scene);
    const shapes = ['wb-confetti', 'wb-circle', 'wb-star'];
    for (let i = 0; i < C.poolSize; i++) {
      const img = this.scene.add.image(-100, -100, shapes[0]).setDepth(this.depth).setVisible(false).setActive(false);
      this.pool.push({ img, on: false, streamer: false, x: 0, y: 0, vx: 0, vy: 0, age: 0, life: 1, spin: 0, phase: 0, sx: 1, sy: 1, flat: false, hide: 0 });
    }
    // (the cannons stand at the edges of the whole screen, not of the 720 px design area)
    this.cannons = ['left', 'right'].map((side) => ({ side, x: side === 'left' ? VIEW.left : VIEW.right, y: this.H * C.cannonHeight }));
    this.cannons.forEach((c) => this.muzzle(c));
    this.burst(C.firstBurst, true);
    for (let i = 1; i <= C.laterBursts; i++) this.pending.push({ at: (i * C.burstGapMs) / 1000, count: C.laterCount });
    // a very short shake on the first burst (not with reduce-motion)
    let calm = false;
    try { calm = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { /* ignore */ }
    if (!calm) this.scene.cameras.main.shake(C.shake.ms, C.shake.px / this.W);
    sound.blast(2); // the pop and the sparkle, once
    this.running = true;
  }

  pickColor() {
    return Math.random() < this.cfg.winnerShare ? this.palette.winner : this.palette.rest[(Math.random() * this.palette.rest.length) | 0];
  }

  // one launch direction for a cannon: the fan, folded back inward so nothing flies off the screen
  launch(c, speedMul = 1) {
    const C = this.cfg;
    let a = rnd(C.angleDegrees[0], C.angleDegrees[1]);
    if (C.foldOutward && a > 90) a = 180 - a;
    a = (a * Math.PI) / 180;
    const sp = rnd(C.speed[0], C.speed[1]) * (this.H / 1400) * speedMul;
    return { vx: Math.cos(a) * sp * (c.side === 'left' ? 1 : -1), vy: -Math.sin(a) * sp };
  }

  take() {
    return this.pool.find((q) => !q.on);
  }

  burst(count, first = false) {
    const C = this.cfg;
    const n = this.reduced ? Math.ceil(count / 2) : count;
    this.cannons.forEach((c) => {
      for (let i = 0; i < n; i++) {
        const p = this.take();
        if (!p) return; // the pool is full: the cap holds
        const r = Math.random();
        const shape = r < C.shapes.confetti ? 'wb-confetti' : r < C.shapes.confetti + C.shapes.circle ? 'wb-circle' : 'wb-star';
        const v = this.launch(c);
        const s = rnd(C.sizePx[0], C.sizePx[1]);
        p.on = true;
        p.streamer = false;
        p.flat = shape === 'wb-confetti';
        p.x = c.x;
        p.y = c.y + rnd(-14, 14);
        p.vx = v.vx;
        p.vy = v.vy;
        p.age = 0;
        p.life = rnd(C.lifeSeconds[0], C.lifeSeconds[1]);
        p.spin = rnd(-C.spinPerSecond, C.spinPerSecond);
        p.phase = rnd(0, TAU);
        p.hide = 0;
        p.img.setTexture(shape).setActive(true).setVisible(true).setTint(this.pickColor()).setAlpha(1).setRotation(rnd(0, TAU));
        const k = (shape === 'wb-confetti' ? s : s * 1.1) / p.img.width;
        p.sx = k;
        p.sy = shape === 'wb-confetti' ? k * 0.9 : k;
        p.img.setScale(p.sx, p.sy);
      }
      if (first) {
        // the long thin ribbons that trail behind and wave
        const S = C.streamers;
        for (let i = 0; i < S.perCannon; i++) {
          const p = this.take();
          if (!p) break;
          const v = this.launch(c, 0.7);
          p.on = true;
          p.streamer = true;
          p.flat = false;
          p.x = c.x;
          p.y = c.y + rnd(-10, 10);
          p.vx = v.vx;
          p.vy = v.vy;
          p.age = 0;
          p.life = rnd(C.lifeSeconds[0], C.lifeSeconds[1]);
          p.spin = 0;
          p.phase = rnd(0, TAU);
          p.hide = 0;
          p.img.setTexture('wb-streamer').setActive(true).setVisible(true).setTint(this.pickColor()).setAlpha(1).setScale(1);
          p.sx = 1;
          p.sy = 1;
        }
      }
    });
  }

  // a bright flash and a shockwave ring at a cannon's mouth
  muzzle(c) {
    const sc = this.scene;
    const C = this.cfg;
    const dir = c.side === 'left' ? 1 : -1;
    const add = (o) => { this.extras.push(o); return o; };
    const glow = add(sc.add.image(c.x + dir * 12, c.y, 'wb-glow').setDepth(this.depth + 0.2).setTint(C.flash.color).setBlendMode(Phaser.BlendModes.ADD));
    const g0 = C.flash.sizePx / glow.width;
    glow.setScale(g0 * C.flash.scaleFrom);
    sc.tweens.add({ targets: glow, scale: g0 * C.flash.scaleTo, alpha: 0, duration: C.flash.ms, ease: 'Quad.Out', onComplete: () => glow.destroy() });
    const R = C.ring;
    const ring = add(sc.add.circle(c.x + dir * 8, c.y, R.radiusPx).setStrokeStyle(5, 0xffffff, R.alphaFrom).setDepth(this.depth + 0.2).setAlpha(R.alphaFrom).setScale(0.4));
    sc.tweens.add({ targets: ring, scale: R.scaleTo, alpha: 0, duration: R.seconds * 1000, ease: 'Quad.Out', onComplete: () => ring.destroy() });
  }

  // A bot won, or it is a draw: no blast, just a few slow soft sparkles drifting up in the
  // winner's colour (colours cycle through the tied ones for a draw).
  softSparkles(colors) {
    const sc = this.scene;
    const n = this.cfg.softSparkles;
    for (let i = 0; i < n; i++) {
      const x = rnd(60, this.W - 60);
      const y = rnd(this.H * 0.18, this.H * 0.85);
      const col = colors[i % colors.length];
      const size = rnd(26, 44) / (48 * 3);
      const s = sc.add.image(x, y, 'sparkle').setDepth(this.depth).setTint(col).setScale(0).setAlpha(0.85).setRotation(rnd(0, 1.2));
      this.extras.push(s);
      sc.tweens.add({ targets: s, y: y - rnd(50, 110), rotation: s.rotation + rnd(-0.8, 0.8), duration: 2600, delay: i * 180, ease: 'Sine.Out' });
      sc.tweens.add({
        targets: s, scale: size, duration: 700, delay: i * 180, ease: 'Sine.Out',
        onComplete: () => sc.tweens.add({ targets: s, scale: 0, alpha: 0, duration: 1700, ease: 'Sine.In', onComplete: () => s.destroy() }),
      });
    }
  }

  // every frame; `dtMs` is the real frame time
  update(dtMs) {
    if (this.dead || !this.running) return;
    const C = this.cfg;
    if (dtMs > C.slowFrameMs && !this.reduced) {
      // a slow frame: thin everything out (every second particle), and halve what is still to come
      this.reduced = true;
      let k = 0;
      for (const p of this.pool) if (p.on && !p.streamer && (k++ & 1)) this.kill(p);
    }
    const dt = Math.min(dtMs, 50) / 1000;
    this.t += dt;
    for (let i = this.pending.length - 1; i >= 0; i--) {
      if (this.t >= this.pending[i].at) {
        this.burst(this.pending[i].count);
        this.pending.splice(i, 1);
      }
    }
    const air = Math.exp(-C.drag * dt);
    const S = C.streamers;
    let live = 0;
    for (const p of this.pool) {
      if (!p.on) continue;
      p.age += dt;
      if (p.age >= p.life || p.y > VIEW.bottom + 80) { this.kill(p); continue; }
      p.vx *= air;
      p.vy = p.vy * air + C.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const k = p.age / p.life;
      p.img.setPosition(p.x, p.y);
      if (p.streamer) {
        // the long axis follows the flight, with a sine wobble so it waves
        p.img.setRotation(Math.atan2(p.vy, p.vx) - Math.PI / 2 + Math.sin(p.age * TAU * S.wobbleHz + p.phase) * S.wobbleRad);
      } else {
        p.img.setRotation(p.img.rotation + p.spin * dt);
        if (p.flat) p.img.setScale(p.sx, p.sy * (0.3 + 0.7 * Math.abs(Math.cos(p.phase + p.age * 8)))); // confetti flutters
      }
      // fade out only in the last part of the life
      let a = k < 1 - C.fadeLast ? 1 : (1 - k) / C.fadeLast;
      if (this.keepClear.length) {
        let over = false;
        for (const r of this.keepClear) if (p.x > r[0] && p.x < r[0] + r[2] && p.y > r[1] && p.y < r[1] + r[3]) { over = true; break; }
        p.hide = over ? Math.min(1, p.hide + 14 * dt) : Math.max(0, p.hide - 14 * dt);
        a *= 1 - p.hide;
      }
      p.img.setAlpha(a);
      live++;
    }
    if (!live && !this.pending.length) {
      // done: nothing left to move. Remove the pool and stop updating (it runs once).
      this.pool.forEach((p) => p.img.destroy());
      this.pool = [];
      this.running = false;
    }
  }

  kill(p) {
    p.on = false;
    p.img.setVisible(false).setActive(false);
  }

  // stop at once and remove everything (a new match started, or the scene is closing)
  destroy() {
    this.dead = true;
    this.running = false;
    this.scene.tweens.killTweensOf(this.extras);
    this.extras.forEach((o) => { if (o && o.scene) o.destroy(); });
    this.pool.forEach((p) => p.img.destroy());
    this.pool = [];
    this.pending = [];
  }
}
