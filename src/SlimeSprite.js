// A slime made only for the start screen (and the tiny ones perched on the logo). It uses
// the very same drawing code as the match slimes (body + accessories from art.js, face
// from slimeFace.js), so the look matches exactly. Visual only: no physics.
//
// Structure: root (stands on the ground at x, y) > inner (squash, hop) > body + two face
// layers. Squash scales around the ground point so the slime never sinks into the floor.
import { SETTINGS } from './settings.js';
import { createSlimeTexture, createFaceTexture, createShadowTexture } from './art.js';

const rand = (a, b) => a + Math.random() * (b - a);
const FACES = ['neutral', 'blink', 'happy', 'surprised', 'dizzy'];

export default class SlimeSprite {
  // o = { colorIndex, radius (px), depth, prefix, scale (texture sharpness), shadow, look }
  constructor(scene, x, y, o) {
    this.scene = scene;
    const looks = SETTINGS.slimeLooks;
    this.R = o.radius;
    this.colorIndex = o.colorIndex;
    this.color = SETTINGS.colors.players[o.colorIndex];
    this.lookMax = o.look ?? 0.11; // how far the face may slide toward what it is watching (x R)
    const prefix = o.prefix;
    const scale = o.scale ?? 2;
    const bodyKey = `ss-slime-${prefix}`;
    const accessories = looks.accessoriesOn ? looks.accessories[this.colorIndex] || [] : [];
    const size = createSlimeTexture(scene, bodyKey, this.color, this.R, accessories, scale, looks.accessoryScale[this.colorIndex] ?? 1);
    this.faceKeys = {};
    for (const expr of FACES) {
      const fk = `ss-face-${prefix}-${expr}`;
      createFaceTexture(scene, fk, this.color, this.R, { expr, cheeks: true }, scale);
      this.faceKeys[expr] = fk;
    }

    this.root = scene.add.container(x, y).setDepth(o.depth ?? 10);
    // a soft shadow on the ground
    if (o.shadow !== false) {
      const shKey = `ss-shadow-${prefix}`;
      const sh = createShadowTexture(scene, shKey, this.R);
      this.shadow = scene.add.image(0, this.R * 0.06, shKey).setDisplaySize(sh.w * 1.15, sh.h * 0.9);
      this.shadowW = sh.w * 1.15;
      this.shadowH = sh.h * 0.9;
      this.root.add(this.shadow);
    }
    this.inner = scene.add.container(0, 0);
    // the body texture is `size` px square with the body centred, so lift it by one radius
    this.body = scene.add.image(0, -this.R, bodyKey).setDisplaySize(size, size);
    this.faceOld = scene.add.image(0, -this.R, this.faceKeys.neutral).setDisplaySize(size, size).setAlpha(0);
    this.face = scene.add.image(0, -this.R, this.faceKeys.neutral).setDisplaySize(size, size);
    this.inner.add([this.body, this.faceOld, this.face]);
    this.root.add(this.inner);

    this.expr = 'neutral';
    this.tempExpr = null;
    this.tempUntil = 0;
    this.blinkRange = o.blink ?? [looks.blinkMinSeconds, looks.blinkMaxSeconds];
    this.nextBlink = scene.time.now + rand(...this.blinkRange) * 1000;
    this.blinkUntil = 0;
    this.lookX = 0;
    this.lookY = 0;
    this.targetLX = 0;
    this.targetLY = 0;
    this.hop = 0; // height off the ground in px
  }

  get x() { return this.root.x; }
  get y() { return this.root.y; }

  // show an expression for a while, then go back to neutral
  showExpression(expr, seconds) {
    this.tempExpr = expr;
    this.tempUntil = this.scene.time.now + seconds * 1000;
  }

  // face the point (wx, wy) in game coordinates (or nothing, with null)
  lookAt(wx, wy) {
    if (wx == null) { this.targetLX = 0; this.targetLY = 0; return; }
    const cx = this.root.x;
    const cy = this.root.y - this.R - this.hop;
    const dx = wx - cx;
    const dy = wy - cy;
    const d = Math.hypot(dx, dy) || 1;
    const k = Math.min(1, d / (this.R * 3));
    this.targetLX = (dx / d) * k;
    this.targetLY = (dy / d) * k;
  }

  // squash (<1 tall) and stretch about the ground point
  setSquash(sx, sy) { this.inner.setScale(sx, sy); }

  setHop(h) {
    this.hop = h;
    this.inner.y = -h;
    if (this.shadow) {
      const f = 1 - Math.min(0.4, h / (this.R * 5));
      this.shadow.setDisplaySize(this.shadowW * f, this.shadowH * f).setAlpha(0.55 + 0.45 * f);
    }
  }

  update(now) {
    // which face?
    let want = 'neutral';
    if (this.tempExpr && now < this.tempUntil) want = this.tempExpr;
    else {
      this.tempExpr = null;
      if (SETTINGS.phoneFix2.slimes.blink && now >= this.nextBlink) {
        this.blinkUntil = now + SETTINGS.slimeLooks.blinkSeconds * 1000;
        this.nextBlink = now + rand(...this.blinkRange) * 1000;
      }
      if (now < this.blinkUntil) want = 'blink';
    }
    if (want !== this.expr) {
      const blend = SETTINGS.slimeLooks.blendSeconds * 1000;
      const tw = this.scene.tweens;
      tw.killTweensOf([this.face, this.faceOld]);
      this.faceOld.setTexture(this.faceKeys[this.expr]).setAlpha(this.face.alpha);
      this.face.setTexture(this.faceKeys[want]).setAlpha(0);
      tw.add({ targets: this.face, alpha: 1, duration: blend });
      tw.add({ targets: this.faceOld, alpha: 0, duration: blend });
      this.expr = want;
    }
    // ease the gaze toward its target
    this.lookX += (this.targetLX - this.lookX) * 0.18;
    this.lookY += (this.targetLY - this.lookY) * 0.18;
    const ox = this.lookX * this.R * this.lookMax * 1.6;
    const oy = this.lookY * this.R * this.lookMax * 1.1;
    for (const f of [this.face, this.faceOld]) f.setPosition(ox, -this.R + oy);
  }

  destroy() { this.root.destroy(); }
}
