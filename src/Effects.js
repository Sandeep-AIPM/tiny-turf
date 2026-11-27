import Phaser from 'phaser';
import { SETTINGS } from './settings.js';
import { makeCanvasTexture, RENDER_SCALE } from './art.js';

// Power-up effects: the short flourishes that make a pickup feel used. (The text
// callout and the badge above the slime are separate and unchanged.)

const SPARK_COLORS = [0xffffff, 0x7ff5e2, 0xfff3a0];

export function createFxTextures(scene) {
  // four-point sparkle star with a soft glow
  makeCanvasTexture(scene, 'sparkle', 48, 48, (ctx) => {
    const g = ctx.createRadialGradient(24, 24, 0, 24, 24, 22);
    g.addColorStop(0, 'rgba(255,255,255,0.55)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 48, 48);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
      const r = i % 2 === 0 ? 22 : 5;
      const x = 24 + Math.cos(a) * r;
      const y = 24 + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
  });
  // speed streak: transparent tail on the left, solid head on the right
  makeCanvasTexture(scene, 'streak', 96, 10, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 96, 0);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.7, 'rgba(255,255,255,0.9)');
    g.addColorStop(1, 'rgba(255,255,255,1)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, 5);
    ctx.lineTo(80, 0.5);
    ctx.arc(80, 5, 4.5, -Math.PI / 2, Math.PI / 2);
    ctx.lineTo(0, 5);
    ctx.closePath();
    ctx.fill();
  });
}

export default class Effects {
  constructor(scene, L, splash) {
    this.scene = scene;
    this.L = L;
    this.splash = splash;
  }

  // a sparkle star that flies out (or stays), swells, then fades
  sparkle(x, y, tx, ty, color, size, ms, delay = 0) {
    const scene = this.scene;
    const base = size / (48 * RENDER_SCALE);
    const sp = scene.add.image(x, y, 'sparkle').setDepth(25).setTint(color).setScale(0).setRotation(Math.random() * 1.2);
    scene.tweens.add({ targets: sp, x: tx, y: ty, duration: ms, delay, ease: 'Cubic.Out' });
    scene.tweens.add({ targets: sp, rotation: sp.rotation + (Math.random() < 0.5 ? 1.4 : -1.4), duration: ms, delay });
    scene.tweens.add({
      targets: sp, scale: base, duration: ms * 0.35, delay, ease: 'Back.Out',
      onComplete: () => scene.tweens.add({ targets: sp, scale: 0, alpha: 0, duration: ms * 0.65, ease: 'Quad.In', onComplete: () => sp.destroy() }),
    });
  }

  // Every pickup: a short ring burst and a few sparkles, in the pickup's own colour.
  pickupBurst(x, y, color) {
    const scene = this.scene;
    const P = SETTINGS.artPass.pickups;
    const R = P.ringBurstRadiusTiles * this.L.tile;
    const ms = P.ringBurstSeconds * 1000;
    const ring = scene.add.circle(x, y, R * 0.3).setStrokeStyle(6, color, 0.95).setDepth(14).setAlpha(0.95);
    scene.tweens.add({ targets: ring, scale: 3.3, alpha: 0, duration: ms, ease: 'Cubic.Out', onComplete: () => ring.destroy() });
    const ring2 = scene.add.circle(x, y, R * 0.3).setStrokeStyle(3, 0xffffff, 0.9).setDepth(14).setAlpha(0.9);
    scene.tweens.add({ targets: ring2, scale: 2.4, alpha: 0, duration: ms * 0.8, ease: 'Quad.Out', onComplete: () => ring2.destroy() });
    const n = P.burstSparkles;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.4;
      const out = R * (0.6 + Math.random() * 0.5);
      this.sparkle(x, y, x + Math.cos(a) * out, y + Math.sin(a) * out, i % 2 ? color : 0xffffff, 16 + Math.random() * 12, 420 + Math.random() * 160, Math.random() * 40);
    }
  }

  // GROW: a ring with a circle of sparkles bursting out as the slime scales up
  growPop(slime) {
    const scene = this.scene;
    const x = slime.x;
    const y = slime.y;
    const r = slime.radius;
    const ring = scene.add.circle(x, y, r * 0.95).setStrokeStyle(7, 0x9ff7e8, 1).setDepth(14).setAlpha(0.95);
    scene.tweens.add({ targets: ring, scale: 2.1, alpha: 0, duration: 520, ease: 'Cubic.Out', onComplete: () => ring.destroy() });
    const ring2 = scene.add.circle(x, y, r * 0.9).setStrokeStyle(4, 0xffffff, 1).setDepth(14).setAlpha(0.9);
    scene.tweens.add({ targets: ring2, scale: 1.6, alpha: 0, duration: 380, ease: 'Quad.Out', onComplete: () => ring2.destroy() });
    const n = 14;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.25;
      const out = r * (1.55 + Math.random() * 0.55);
      this.sparkle(
        x + Math.cos(a) * r * 0.9, y + Math.sin(a) * r * 0.9, x + Math.cos(a) * out, y + Math.sin(a) * out,
        SPARK_COLORS[i % SPARK_COLORS.length], 20 + Math.random() * 16, 520 + Math.random() * 160, Math.random() * 60,
      );
    }
  }

  // SHIELD: a ripple and sparks where something bounced off the bubble
  shieldHit(x, y, awayAngle) {
    const scene = this.scene;
    const ripple = scene.add.circle(x, y, 8).setStrokeStyle(5, 0xffffff, 1).setDepth(26);
    scene.tweens.add({ targets: ripple, scale: 3.6, alpha: 0, duration: 320, ease: 'Quad.Out', onComplete: () => ripple.destroy() });
    for (let i = 0; i < 5; i++) {
      const a = awayAngle + (Math.random() - 0.5) * 2;
      const d = 26 + Math.random() * 26;
      this.sparkle(x, y, x + Math.cos(a) * d, y + Math.sin(a) * d, i % 2 ? 0xffffff : 0xbfefff, 18 + Math.random() * 12, 340);
    }
  }

  // SPEED: a burst of streaks behind the slime, and a short screen shake
  speedBurst(slime) {
    const scene = this.scene;
    const P = SETTINGS.powerUps;
    const v = slime.body.velocity;
    const heading = Math.hypot(v.x, v.y) > 1 ? Math.atan2(v.y, v.x) : Math.random() * Math.PI * 2;
    const r = slime.radius;
    const colors = [0xffffff, 0xffd447, 0xb9b2ff];
    const n = 11;
    for (let i = 0; i < n; i++) {
      const side = (i - (n - 1) / 2) / ((n - 1) / 2); // -1 .. 1 across the slime's width
      const nx = -Math.sin(heading);
      const ny = Math.cos(heading);
      const behind = r * 0.7 + Math.random() * r * 0.5;
      const ox = -Math.cos(heading) * behind + nx * side * r * 0.95; // offset from the slime
      const oy = -Math.sin(heading) * behind + ny * side * r * 0.95;
      const k = r / 28;
      const w0 = (0.2 + Math.random() * 0.15) * k;
      const w1 = (0.5 + Math.random() * 0.4) * k;
      const streak = scene.add
        .image(slime.x + ox, slime.y + oy, 'streak')
        .setOrigin(1, 0.5)
        .setDepth(9)
        .setTint(colors[i % colors.length])
        .setRotation(heading)
        .setScale(w0, (0.5 + Math.random() * 0.5) * k)
        .setAlpha(0.95);
      const run = 70 + Math.random() * 90;
      const st = { t: 0 };
      // the streaks ride along with the slime, trailing further back as they fade
      scene.tweens.add({
        targets: st,
        t: 1,
        duration: 330 + Math.random() * 160,
        ease: 'Quad.Out',
        onUpdate: () => {
          streak.setPosition(slime.x + ox - Math.cos(heading) * run * st.t, slime.y + oy - Math.sin(heading) * run * st.t);
          streak.setScale(w0 + (w1 - w0) * st.t, streak.scaleY);
          streak.setAlpha(0.95 * (1 - st.t));
        },
        onComplete: () => streak.destroy(),
      });
    }
    scene.cameras.main.shake(P.speedShakeMs, P.speedShakeIntensity);
  }

  // PAINT BUCKET: a ring of paint racing out to the splash radius, flinging droplets.
  // The scene paints the disc outward in step with the ring (see updateBlasts), so the
  // ring really is the leading edge of the paint. Returns a handle the scene drives.
  bucketRing(x, y, R, color) {
    const scene = this.scene;
    const g = scene.add.graphics().setDepth(7);
    const light = Phaser.Display.Color.ValueToColor(color).lighten(32).color;
    const n = 20;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.2;
      // lighter droplets, flung past the disc's edge so they land on bare ground
      this.splash.spray(x, y, i % 2 ? light : color, 1, a, 0.05, R * 1.08, R * 1.42, 1.9, 480);
    }
    return {
      // r = current radius, t = progress 0..1
      draw: (r, t) => {
        g.clear();
        const rr = Math.max(2, r);
        const w = 22 * (1 - t) + 6;
        const a = Math.min(1, 1.6 * (1 - t) + 0.15);
        g.lineStyle(w + 4, 0xffffff, a * 0.85); // white edge so it reads over any colour
        g.strokeCircle(x, y, rr);
        g.lineStyle(w, light, a);
        g.strokeCircle(x, y, rr);
      },
      destroy: () => g.destroy(),
    };
  }

  // ARROW: a bright flash at the pickup, flaring along the arrow's line
  arrowFlash(x, y, angle, color) {
    const scene = this.scene;
    const glow = scene.add.circle(x, y, 34, 0xffffff, 0.95).setDepth(26).setScale(0.3);
    scene.tweens.add({ targets: glow, scale: 1.9, alpha: 0, duration: 260, ease: 'Quad.Out', onComplete: () => glow.destroy() });
    const tint = scene.add.circle(x, y, 40, color, 0.6).setDepth(25).setScale(0.3);
    scene.tweens.add({ targets: tint, scale: 2.4, alpha: 0, duration: 340, ease: 'Quad.Out', onComplete: () => tint.destroy() });
    for (const flip of [0, Math.PI]) {
      const bar = scene.add
        .image(x, y, 'streak')
        .setOrigin(1, 0.5)
        .setDepth(26)
        .setTint(0xffffff)
        .setRotation(angle + flip)
        .setScale(0.5, 1.6);
      scene.tweens.add({ targets: bar, scaleX: 3.2, scaleY: 0.4, alpha: 0, duration: 300, ease: 'Cubic.Out', onComplete: () => bar.destroy() });
    }
    for (let i = 0; i < 7; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = 30 + Math.random() * 34;
      this.sparkle(x, y, x + Math.cos(a) * d, y + Math.sin(a) * d, i % 2 ? 0xffffff : color, 18 + Math.random() * 14, 420);
    }
  }
}

void Phaser;
