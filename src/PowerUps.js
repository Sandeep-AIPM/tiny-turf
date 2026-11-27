import Phaser from 'phaser';
import { SETTINGS } from './settings.js';
import { RENDER_SCALE, makeCanvasTexture } from './art.js';
import { PU_BOX, PU_RENDER, createArrowTexture } from './powerUpArt.js';
import { frameLog } from './frameLog.js';

// The pickups lying on the board: spawn rules, the gentle bob, and collection.
export default class PowerUps {
  constructor(scene, L) {
    this.scene = scene;
    this.L = L;
    this.items = [];
    this.arrowSeq = 0;
    this.idSeq = 1; // every pickup has an id (the host and its clients name pickups by it)
  }

  get sizePx() {
    return SETTINGS.powerUps.sizeTiles * this.L.tile;
  }

  // The collection radius: unchanged by the visual scale below.
  get radiusPx() {
    return this.sizePx / 2;
  }

  // How big a pickup is DRAWN (icon, shadow, glow ring, sparkle): polishPass.pickupScale times
  // its collection size. Only the looks grow; collection, spacing and counts do not change.
  get visualSizePx() {
    return this.sizePx * SETTINGS.polishPass.pickupScale;
  }

  // The four corner start spots (whether or not a player starts there).
  cornerSpots() {
    const L = this.L;
    const off = (SETTINGS.slime.startTileFromCorner + 0.5) * L.tile;
    return [
      { x: L.gridX + off, y: L.gridY + L.gridH - off },
      { x: L.gridX + L.gridW - off, y: L.gridY + off },
      { x: L.gridX + L.gridW - off, y: L.gridY + L.gridH - off },
      { x: L.gridX + off, y: L.gridY + off },
    ];
  }

  // `n` types, chosen by weight WITHOUT replacement: a type is never picked twice in a
  // round unless every type has already been picked (no other option), and only then
  // does the pool refill.
  pickTypes(n) {
    const w = SETTINGS.powerUps.weights;
    const all = Object.keys(w).filter((t) => w[t] > 0);
    const out = [];
    let pool = [...all];
    while (out.length < n) {
      if (!pool.length) pool = [...all];
      let r = Math.random() * pool.reduce((a, t) => a + w[t], 0);
      let pick = pool[pool.length - 1];
      for (const t of pool) {
        r -= w[t];
        if (r <= 0) { pick = t; break; }
      }
      out.push(pick);
      pool = pool.filter((t) => t !== pick);
    }
    return out;
  }

  clear() {
    frameLog.section('clear pickups', () => { for (const it of this.items) this.destroyItem(it, false); });
    this.items = [];
  }

  // Fresh pickups for a new planning phase: 3 or 4 of them, well spaced, away from the
  // corner starts, from every slime, and from the rim.
  spawnRound(slimes) {
    return frameLog.section('spawn power-ups', () => this.spawnRoundNow(slimes));
  }

  // How many pickups this round: a random count with weights from the settings
  // (powerUps.countWeights, one table per player count).
  pickCount(playerCount) {
    const P = SETTINGS.powerUps;
    const table = P.countWeights[playerCount] || P.countWeights[Math.max(...Object.keys(P.countWeights).map(Number))];
    const entries = Object.entries(table).map(([n, w]) => [Number(n), w]);
    let r = Math.random() * entries.reduce((a, [, w]) => a + w, 0);
    for (const [n, w] of entries) {
      r -= w;
      if (r <= 0) return n;
    }
    return entries[entries.length - 1][0];
  }

  spawnRoundNow(slimes) {
    const P = SETTINGS.powerUps;
    const L = this.L;
    const tile = L.tile;
    this.clear();

    const count = this.pickCount(slimes.length);
    const margin = P.wallMarginTiles * tile;
    const corners = this.cornerSpots();
    const spacing = P.minSpacingTiles * tile; // never relaxed
    const isRare = (type) => P.rareTypes.includes(type);

    // Place pickups one by one, retrying a new spot whenever one is too close. If a
    // placement gets boxed in, start the whole set again from scratch (with a fresh draw
    // of types too, so an impossible combination is not retried forever).
    let best = [];
    for (let attempt = 0; attempt < 120 && best.length < count; attempt++) {
      const types = this.pickTypes(count);
      const pts = []; // { x, y, type }
      const ok = (p, type) => {
        if (corners.some((c) => Math.hypot(p.x - c.x, p.y - c.y) < P.cornerClearanceTiles * tile)) return false;
        if (slimes.some((s) => Math.hypot(p.x - s.x, p.y - s.y) < P.slimeClearanceTiles * tile)) return false;
        // rare types: much farther from EVERY slime's start position
        if (isRare(type) && slimes.some((s) => Math.hypot(p.x - s.home.x, p.y - s.home.y) < P.rareCornerClearanceTiles * tile)) return false;
        return pts.every((q) => Math.hypot(p.x - q.x, p.y - q.y) >= spacing);
      };
      // the picky ones go first: they have the fewest places to fit
      const order = types.map((t, i) => i).sort((a, b) => Number(isRare(types[b])) - Number(isRare(types[a])));
      for (const idx of order) {
        let placed = false;
        for (let tries = 0; tries < 250 && !placed; tries++) {
          const p = {
            x: Phaser.Math.FloatBetween(L.gridX + margin, L.gridX + L.gridW - margin),
            y: Phaser.Math.FloatBetween(L.gridY + margin, L.gridY + L.gridH - margin),
            type: types[idx],
          };
          if (ok(p, p.type)) { pts.push(p); placed = true; }
        }
        if (!placed) break;
      }
      if (pts.length > best.length) best = pts;
    }

    best.forEach((p) => this.items.push(this.makeItem(p.type, p.x, p.y)));
  }

  makeItem(type, x, y, opts = {}) {
    const scene = this.scene;
    const size = this.visualSizePx;
    const item = { id: opts.id ?? this.idSeq++, type, x, y, angle: 0, texKey: `pu-${type}` };
    if (type === 'arrow') {
      item.angle = opts.angle ?? Math.random() * Math.PI; // double-headed, so half a turn covers every direction
      item.texKey = `pu-arrow-${this.arrowSeq++}`;
      frameLog.section('arrow texture', () => createArrowTexture(scene, item.texKey, item.angle));
    }
    const base = size / Math.ceil(PU_BOX * PU_RENDER);
    item.base = base;
    item.shadow = scene.add.image(x, y + size * 0.36, 'pu-shadow').setDepth(5).setDisplaySize(size * 0.95, size * 0.36).setAlpha(0);
    item.img = scene.add.image(x, y, item.texKey).setDepth(8).setScale(0).setAlpha(0);
    scene.tweens.add({ targets: item.img, scale: base, alpha: 1, duration: 280, ease: 'Back.Out', delay: Math.random() * 120 });
    scene.tweens.add({ targets: item.shadow, alpha: 1, duration: 280 });
    // a soft warm-white glow ring under the pickup (never a player colour), and a tiny
    // sparkle that twinkles on it now and then, so it catches the eye from far away
    const PP = SETTINGS.artPass.pickups;
    this.ensureGlowTexture();
    item.glow = scene.add.image(x, y + size * 0.3, 'pu-glow').setDepth(4.8).setDisplaySize(size * 1.7, size * 0.8).setAlpha(0);
    scene.tweens.add({ targets: item.glow, alpha: PP.glowAlpha, duration: 380 });
    item.spark = scene.add.image(x + size * 0.34, y - size * 0.34, 'sparkle').setDepth(9).setScale(0).setTint(0xffffff);
    const sparkSize = (size * 0.4) / (48 * RENDER_SCALE);
    item.sparkTween = scene.tweens.add({
      targets: item.spark, scale: { from: 0, to: sparkSize }, rotation: { from: 0, to: 1.6 }, duration: 520, yoyo: true,
      repeat: -1, repeatDelay: PP.sparkleEverySeconds * 1000 * (0.7 + Math.random() * 0.6), delay: 400 + Math.random() * 1200, ease: 'Sine.InOut',
    });
    // gentle bob (bobPx up and down over bobSeconds); the glow and the sparkle ride with it
    item.bob = scene.tweens.add({
      targets: item.img, y: y - PP.bobPx, duration: PP.bobSeconds * 500 * (0.9 + Math.random() * 0.2), yoyo: true, repeat: -1, ease: 'Sine.InOut', delay: Math.random() * 600,
      onUpdate: () => { item.spark.y = item.img.y - size * 0.34; },
    });
    return item;
  }

  destroyItem(it, animate) {
    const scene = this.scene;
    scene.tweens.killTweensOf(it.img);
    scene.tweens.killTweensOf(it.shadow);
    scene.tweens.killTweensOf([it.glow, it.spark]);
    const done = () => {
      it.img.destroy();
      it.shadow.destroy();
      it.glow.destroy();
      it.spark.destroy();
      if (it.type === 'arrow' && scene.textures.exists(it.texKey)) scene.textures.remove(it.texKey);
    };
    if (!animate) { done(); return; }
    scene.tweens.add({ targets: it.img, scale: it.base * 1.5, alpha: 0, y: it.y - 26, duration: 240, ease: 'Quad.Out', onComplete: done });
    scene.tweens.add({ targets: it.shadow, alpha: 0, duration: 160 });
    scene.tweens.add({ targets: [it.glow, it.spark], alpha: 0, duration: 160 });
  }

  // the soft glow ring texture (made once)
  ensureGlowTexture() {
    if (this.scene.textures.exists('pu-glow')) return;
    const c = SETTINGS.artPass.pickups.glowColor;
    const rgb = [(c >> 16) & 255, (c >> 8) & 255, c & 255];
    makeCanvasTexture(this.scene, 'pu-glow', 120, 56, (ctx) => {
      ctx.translate(60, 28);
      ctx.scale(1, 0.46);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 58);
      g.addColorStop(0, `rgba(${rgb},0.0)`);
      g.addColorStop(0.55, `rgba(${rgb},0.15)`);
      g.addColorStop(0.82, `rgba(${rgb},0.9)`);
      g.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, 58, 0, Math.PI * 2);
      ctx.fill();
    }, 2);
  }

  // Which pickups did this slime touch while moving from (x0,y0) to (x1,y1)? The whole
  // path is checked, so a fast slime cannot skip over one. Touched pickups are removed.
  collect(slime, x0, y0, x1, y1) {
    const reach = slime.radius + this.radiusPx * (1 - SETTINGS.powerUps.collectOverlap);
    const got = [];
    for (const it of this.items) {
      if (segmentDistance(it.x, it.y, x0, y0, x1, y1) <= reach) got.push(it);
    }
    if (got.length) {
      this.items = this.items.filter((it) => !got.includes(it));
      got.forEach((it) => this.destroyItem(it, true));
    }
    return got;
  }

  // For bots: where the pickups are, and how close a slime must pass to collect one.
  targets(slimeRadius) {
    const reach = slimeRadius + this.radiusPx * (1 - SETTINGS.powerUps.collectOverlap);
    return this.items.map((it) => ({ x: it.x, y: it.y, type: it.type, reach }));
  }
}

// Shortest distance from point (px,py) to the segment (x0,y0)-(x1,y1).
export function segmentDistance(px, py, x0, y0, x1, y1) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - x0) * dx + (py - y0) * dy) / len2));
  return Math.hypot(px - (x0 + dx * t), py - (y0 + dy * t));
}
