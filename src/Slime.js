import { SETTINGS } from './settings.js';
import { createSlimeTexture, createFaceTexture, createShadowTexture, slimeRadiusPx, RENDER_SCALE } from './art.js';
import { EXPRESSIONS } from './slimeFace.js';

const rand = (a, b) => a + Math.random() * (b - a);

// The body and face textures for one slime (the body with its accessory, and one face
// texture per expression). Made once and reused, so they can be built ahead of time during
// the start screen; returns the keys and the drawn size.
export function buildSlimeTextures(scene, index, color, radius) {
  const looks = SETTINGS.slimeLooks;
  const id = SETTINGS.colors.playerIds[index]; // textures are per palette colour (the colour in a slot can change between matches)
  const key = `slime-${id}`;
  const pad = Math.ceil(radius * 0.6);
  const visualSize = Math.ceil(radius * 2 + pad * 2);
  const faceKeys = {};
  for (const expr of EXPRESSIONS) faceKeys[expr] = `face-${id}-${expr}`;
  if (scene.textures.exists(key) && scene.textures.exists(faceKeys.neutral)) return { visualSize, faceKeys };
  const accessories = looks.accessoriesOn ? looks.accessories[index] || [] : [];
  createSlimeTexture(scene, key, color, radius, accessories, RENDER_SCALE, looks.accessoryScale[index] ?? 1);
  for (const expr of EXPRESSIONS) {
    createFaceTexture(scene, faceKeys[expr], color, radius, { expr, cheeks: looks.cheeks && (expr === 'happy' || expr === 'smug') });
  }
  return { visualSize, faceKeys };
}

// Corner order: bottom-left (you, green), top-right (purple), top-left (blue), bottom-right (orange)
const CORNERS = [
  { sx: -1, sy: 1 },
  { sx: 1, sy: -1 },
  { sx: -1, sy: -1 },
  { sx: 1, sy: 1 },
];

// One slime: an invisible circular physics body plus its drawn visuals
// (shadow + glossy body). The circle radius is exactly the visual radius, so the
// disc EDGE meets the rim, not its centre.
export default class Slime {
  constructor(scene, index, L, isBot = false) {
    const S = SETTINGS;
    this.scene = scene;
    this.index = index;
    this.isBot = isBot;
    this.color = S.colors.players[index];
    this.L = L;
    // whole pixels, so the collider's centre lands exactly on the drawn centre
    this.baseRadius = slimeRadiusPx(L);
    this.radius = this.baseRadius; // current radius (a grown slime is bigger)
    this.paintRadiusScale = 1; // a grown slime raises this to paint a wider trail
    this.visScale = 1; // drawn size multiplier (eases toward the real size when growing)
    this.active = []; // active power-ups, oldest first: { type, scale? }
    this.shielded = false;
    this.popT = 1; // squash-and-stretch pop progress (0..1, 1 = finished)
    this.popAmp = 0;
    this.bubbleT = 1; // shield bubble opening progress (0 = just collected)
    this.shieldFlash = 0; // 1 right after something bounces off the shield, fades to 0
    this.lastSyncT = 0;
    this.aim = null; // { angle, power 0..1 } locked in for the next launch
    this.prev = { x: 0, y: 0 };

    // Start on the exact CENTRE of a tile in this player's corner, never a seam.
    const c = CORNERS[index];
    const off = S.slime.startTileFromCorner + 0.5;
    this.home = {
      x: c.sx < 0 ? L.gridX + off * L.tile : L.gridX + L.gridW - off * L.tile,
      y: c.sy < 0 ? L.gridY + off * L.tile : L.gridY + L.gridH - off * L.tile,
    };

    // Looks: the body and its accessories are one texture; the face (eyes, mouth, cheeks)
    // is a separate layer with one texture per expression, swapped as things happen.
    const looks = S.slimeLooks;
    const key = `slime-${S.colors.playerIds[index]}`;
    const built = buildSlimeTextures(scene, index, this.color, this.radius); // (a no-op if made ahead of time)
    const visualSize = built.visualSize;
    this.faceKeys = built.faceKeys;
    this.sqT = 1; // squash/wobble progress (1 = none)
    this.sqAmp = 0;
    this.sqNx = 0;
    this.sqNy = 1;
    this.wasMoving = false;
    this.expr = 'neutral';
    this.until = { surprised: 0, dizzy: 0, happy: 0, blink: 0 }; // when each timed look ends (ms)
    this.finalExpr = null; // 'smug' | 'sad' at the end of a match
    this.nextBlink = scene.time.now + rand(looks.blinkMinSeconds, looks.blinkMaxSeconds) * 1000;
    if (!scene.textures.exists('shadow')) {
      this.shadowSize = createShadowTexture(scene, 'shadow', this.radius);
    } else {
      const w = this.radius * 2.8;
      this.shadowSize = { w, h: this.radius * 1.8 };
    }

    this.shadowImg = scene.add.image(0, 0, 'shadow').setDepth(5);
    this.shadowImg.setDisplaySize(this.shadowSize.w, this.shadowSize.h);
    this.img = scene.add.image(0, 0, key).setDepth(10);
    this.img.setDisplaySize(visualSize, visualSize);
    this.faceOld = scene.add.image(0, 0, this.faceKeys.neutral).setDepth(10.05).setAlpha(0);
    this.face = scene.add.image(0, 0, this.faceKeys.neutral).setDepth(10.1);
    this.baseScale = 1 / RENDER_SCALE;

    // power-up visuals: up to two small badges above the slime, and a shield bubble
    // (small glossy round chips in the slime's own colour, with a thin white outline)
    const chip = SETTINGS.colors.playerDark[index] ?? this.color; // the colour's darker shade
    const pk = SETTINGS.polishPass.pickupScale; // the chips grow with the pickups (looks only)
    this.badgeK = pk;
    this.badges = [0, 1].map(() => ({
      bg: scene.add.circle(0, 0, 17 * pk, chip, 0.96).setStrokeStyle(2.5 * pk, 0xffffff, 1).setDepth(15).setVisible(false),
      shine: scene.add.ellipse(0, 0, 15 * pk, 6.5 * pk, 0xffffff, 0.45).setRotation(-0.6).setDepth(15.5).setVisible(false),
      img: scene.add.image(0, 0, 'shadow').setDepth(16).setVisible(false),
    }));
    this.bubble = scene.add.graphics().setDepth(12);

    this.zone = scene.add.zone(this.home.x, this.home.y, this.baseRadius * 2, this.baseRadius * 2);
    scene.physics.add.existing(this.zone);
    const body = this.zone.body;
    body.setCircle(this.baseRadius);
    // Rim: the engine reflects losslessly (world bounce 1); the scene applies the
    // wall speed loss on each hit. Slime-vs-slime contact uses shoveBounce.
    body.setCollideWorldBounds(true, 1, 1, true);
    body.setBounce(S.slime.shoveBounce, S.slime.shoveBounce);
    body.mass = S.slime.mass;
    body.useDamping = true;
    body.setDrag(S.physics.friction, S.physics.friction);
  }

  get body() {
    return this.zone.body;
  }

  get x() {
    return this.zone.x;
  }

  get y() {
    return this.zone.y;
  }

  speed() {
    return Math.hypot(this.body.velocity.x, this.body.velocity.y);
  }

  resetToHome() {
    this.deactivateAll();
    this.body.setVelocity(0, 0);
    this.body.reset(this.home.x, this.home.y);
    this.aim = null;
    this.markPosition();
    this.until.surprised = this.until.dizzy = this.until.happy = 0;
    this.finalExpr = null;
    this.sqT = 1;
    this.wasMoving = false;
  }

  // A hit from the direction (nx, ny) (a unit vector pointing at this slime from whatever
  // hit it): squash against it, then wobble. `strength` 0..1 scales the squash. Visual only.
  hit(nx, ny, strength = 1) {
    this.sqNx = nx;
    this.sqNy = ny;
    this.sqAmp = SETTINGS.artPass.slimeLook.squashAmount * Math.max(0.2, Math.min(1, strength));
    this.sqT = 0;
  }

  // ── expressions (purely visual; driven by game events, see SlimeLooks.js) ───
  // after a bump: surprised for a moment, and dizzy after a hard one
  bumped(now, hard) {
    const L = SETTINGS.slimeLooks;
    this.until.surprised = now + L.surprisedSeconds * 1000;
    if (hard) this.until.dizzy = now + L.dizzySeconds * 1000;
  }

  // happy for a little while after painting something
  painted(now) {
    this.until.happy = now + SETTINGS.slimeLooks.happyHoldSeconds * 1000;
  }

  // 'smug' (winner), 'sad' (loser), or null to clear
  setFinal(expr) {
    this.finalExpr = expr;
  }

  desiredExpression(now) {
    if (this.finalExpr) return this.finalExpr;
    if (now < this.until.dizzy) return 'dizzy';
    if (now < this.until.surprised) return 'surprised';
    if (now < this.until.happy) return 'happy';
    const L = SETTINGS.slimeLooks;
    if (SETTINGS.phoneFix2.slimes.blink && now >= this.nextBlink) {
      this.until.blink = now + L.blinkSeconds * 1000;
      this.nextBlink = now + rand(L.blinkMinSeconds, L.blinkMaxSeconds) * 1000;
    }
    return now < this.until.blink ? 'blink' : 'neutral';
  }

  // Switch the face, fading the old one out and the new one in over blendSeconds.
  updateExpression(now) {
    const want = this.desiredExpression(now);
    if (want === this.expr) return;
    const blend = SETTINGS.slimeLooks.blendSeconds * 1000;
    const tw = this.scene.tweens;
    tw.killTweensOf([this.face, this.faceOld]);
    this.faceOld.setTexture(this.faceKeys[this.expr]).setAlpha(this.face.alpha);
    this.face.setTexture(this.faceKeys[want]).setAlpha(0);
    tw.add({ targets: this.face, alpha: 1, duration: blend });
    tw.add({ targets: this.faceOld, alpha: 0, duration: blend });
    this.expr = want;
  }

  // ── power-up effects ───────────────────────────────────────────────────────
  // Resize the slime: drawn size, collision circle, mass and paint width all follow,
  // so painting, bouncing and shoving stay consistent. Velocity is kept.
  setSizeScale(scale) {
    const S = SETTINGS;
    const L = this.L;
    const r = Math.round(this.baseRadius * scale);
    const body = this.body;
    const vx = body.velocity.x;
    const vy = body.velocity.y;
    const growing = r > this.radius;
    const c = body.center;
    // stay fully inside the rim, so growing never causes a bogus wall bounce
    const cx = Math.min(L.gridX + L.gridW - r, Math.max(L.gridX + r, c.x));
    const cy = Math.min(L.gridY + L.gridH - r, Math.max(L.gridY + r, c.y));

    this.radius = r;
    body.setCircle(r, this.baseRadius - r, this.baseRadius - r);
    this.zone.setPosition(cx, cy);
    body.updateFromGameObject();
    body.prev.copy(body.position);
    body.prevFrame.copy(body.position);
    body.setVelocity(vx, vy);

    const f = r / this.baseRadius;
    body.mass = S.slime.mass * Math.pow(f, S.powerUps.growMassExponent);
    this.paintRadiusScale = f;
    this.scene.tweens.add({ targets: this, visScale: f, duration: 240, ease: 'Back.Out' });
    // squash-and-stretch pop: tall and thin first, then wide and short, settling out
    this.popAmp = growing ? 0.36 : 0.14;
    this.popT = 0;
    this.scene.tweens.add({ targets: this, popT: 1, duration: 560, ease: 'Linear' });
  }

  // The shield bubble flashes when something bounces off it.
  flashShield() {
    this.shieldFlash = 1;
  }

  // Take a persistent power-up (grow, speed or shield). At most maxActivePerSlime can be
  // active: a third pickup replaces the oldest. Collecting a type you already have
  // refreshes it. Returns a list of what got replaced.
  activate(type, opts = {}) {
    const P = SETTINGS.powerUps;
    const replaced = [];
    const same = this.active.findIndex((a) => a.type === type);
    if (same >= 0) {
      const [old] = this.active.splice(same, 1);
      this.undo(old);
    }
    while (this.active.length >= P.maxActivePerSlime) {
      const old = this.active.shift();
      this.undo(old);
      replaced.push(old.type);
    }
    const entry = { type, ...opts };
    this.active.push(entry);
    if (type === 'grow') this.setSizeScale(opts.scale);
    else if (type === 'speed') this.body.velocity.scale(P.speedMultiplier);
    else if (type === 'shield') {
      this.shielded = true;
      this.body.immovable = true; // others bounce off; this slime is not pushed and keeps its speed
      this.bubbleT = 0; // the bubble expands out from the slime
      this.scene.tweens.add({ targets: this, bubbleT: 1, duration: 420, ease: 'Back.Out' });
    }
    return replaced;
  }

  undo(entry) {
    if (entry.type === 'grow') this.setSizeScale(1);
    else if (entry.type === 'shield') {
      this.shielded = false;
      this.body.immovable = false;
    }
  }

  // Everything lasts one launch only.
  deactivateAll() {
    while (this.active.length) this.undo(this.active.shift());
    this.shielded = false;
    this.body.immovable = false;
    if (this.radius !== this.baseRadius) this.setSizeScale(1);
  }

  markPosition() {
    this.prev.x = this.body.center.x;
    this.prev.y = this.body.center.y;
  }

  // Speed for a launch at the given power, using the power curve.
  launchSpeed(power) {
    return SETTINGS.physics.maxLaunchSpeed * Math.pow(power, SETTINGS.physics.powerCurve);
  }

  launch() {
    if (!this.aim) return false;
    const speed = this.launchSpeed(this.aim.power);
    this.body.setVelocity(Math.cos(this.aim.angle) * speed, Math.sin(this.aim.angle) * speed);
    this.aim = null;
    return true;
  }

  sync(time, idle) {
    const bob = idle ? Math.sin(time / 260 + this.index) * 0.025 : 0;
    const vs = this.visScale;
    const r = this.baseRadius * vs; // drawn radius
    const dt = Math.max(0, Math.min(100, time - this.lastSyncT));
    this.lastSyncT = time;
    this.shieldFlash = Math.max(0, this.shieldFlash - dt / SETTINGS.powerUps.shieldFlashMs);
    // squash and stretch while resizing
    const sq = this.popT < 1 ? this.popAmp * (1 - this.popT) * Math.sin(this.popT * Math.PI * 3.2) : 0;
    // Visual-only squash and stretch (the art pass): a stretch along the direction of travel
    // when fast, a squash against whatever it hit, and a tiny wobble when it comes to rest.
    const look = SETTINGS.artPass.slimeLook;
    let mx = 1;
    let my = 1;
    const sp = idle ? 0 : this.speed();
    if (sp > 20) {
      const k = Math.min(1, sp / look.stretchSpeed) * look.stretchAmount;
      const ux = this.body.velocity.x / sp;
      const uy = this.body.velocity.y / sp;
      mx += k * (ux * ux - 0.6 * uy * uy);
      my += k * (uy * uy - 0.6 * ux * ux);
    }
    const moving = sp > 60;
    if (this.wasMoving && !moving && sp < 25) this.hit(0, 1, 0.35); // came to rest: a small settling wobble
    this.wasMoving = moving;
    if (this.sqT < 1) {
      this.sqT = Math.min(1, this.sqT + dt / ((look.squashSeconds + look.wobbleSeconds) * 1000));
      const w = Math.pow(1 - this.sqT, 2) * Math.cos(this.sqT * Math.PI * 3);
      const a = this.sqAmp * w;
      mx += a * (-Math.abs(this.sqNx) + 0.5 * Math.abs(this.sqNy));
      my += a * (-Math.abs(this.sqNy) + 0.5 * Math.abs(this.sqNx));
    }
    this.img.setPosition(this.x, this.y + r * 0.04 * -bob * 10);
    this.img.setScale(this.baseScale * vs * (1 - bob * 0.5 - sq * 0.85) * mx, this.baseScale * vs * (1 + bob + sq) * my);
    // the face layers follow the body exactly
    this.updateExpression(time);
    for (const f of [this.face, this.faceOld]) {
      f.setPosition(this.img.x, this.img.y);
      f.setScale(this.img.scaleX, this.img.scaleY);
    }
    this.shadowImg.setPosition(this.x, this.y + r * 0.62);
    this.shadowImg.setDisplaySize(this.shadowSize.w * vs, this.shadowSize.h * vs);
    this.syncPowerUpVisuals(time, r);
  }

  // Shield bubble and the little badges showing this slime's active power-ups.
  syncPowerUpVisuals(time, r) {
    const g = this.bubble;
    g.clear();
    if (this.shielded) {
      const x = this.x;
      const y = this.y;
      const e = this.bubbleT; // 0 -> 1 (a little past 1 while it springs open)
      const f = this.shieldFlash;
      const fade = Math.min(1, e * 1.5);
      const open = r * 0.85 + (r + 10 - r * 0.85) * e;
      const br = open * (1 + Math.sin(time / 170) * 0.018) * (1 + f * 0.07);
      // soft glow, tinted body, crisp rim: bright enough to read at a glance
      g.lineStyle(13, 0xbfefff, (0.18 + 0.32 * f) * fade);
      g.strokeCircle(x, y, br + 2);
      g.fillStyle(0xe4f9ff, (0.2 + 0.32 * f) * fade);
      g.fillCircle(x, y, br);
      g.lineStyle(5 + 5 * f, 0xffffff, 0.96 * fade);
      g.strokeCircle(x, y, br);
      g.lineStyle(2.5, 0x8fd6f2, 0.75 * fade);
      g.strokeCircle(x, y, br - 5);
      // shimmer: bright arcs sweeping round the rim, and twinkles
      for (let k = 0; k < 3; k++) {
        const a0 = time / 420 + (k * Math.PI * 2) / 3;
        g.lineStyle(6, 0xffffff, (0.55 + 0.35 * Math.sin(time / 230 + k * 2)) * fade);
        g.beginPath();
        g.arc(x, y, br - 3, a0, a0 + 0.55);
        g.strokePath();
      }
      for (let k = 0; k < 4; k++) {
        const ang = -time / 700 + (k * Math.PI) / 2;
        const tw = Math.max(0, Math.sin(time / 180 + k * 1.7));
        g.fillStyle(0xffffff, tw * 0.95 * fade);
        g.fillCircle(x + Math.cos(ang) * (br - 2), y + Math.sin(ang) * (br - 2), 2.5 + 2.5 * tw);
      }
    }
    const n = this.active.length;
    this.badges.forEach((b, i) => {
      const entry = this.active[i];
      const show = !!entry;
      b.bg.setVisible(show);
      b.shine.setVisible(show);
      b.img.setVisible(show);
      if (!show) return;
      const k = this.badgeK;
      const bx = this.x + (n === 1 ? 0 : (i === 0 ? -22 : 22));
      const by = this.y - r * 1.55 - 20 * k + Math.sin(time / 300 + i) * 2; // above the accessory
      b.bg.setPosition(bx, by);
      b.shine.setPosition(bx - 5 * k, by - 9 * k);
      b.img.setTexture(`pu-${entry.type}`).setPosition(bx, by).setDisplaySize(30 * k, 30 * k);
    });
  }
}
