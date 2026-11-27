import { SETTINGS } from './settings.js';

// Tile ownership for the blocky paint mode. Each tile stores exactly one owner (a player
// index, or -1 for unpainted). The last slime over a tile owns it.
//
// `owner` is the truth, and is what scoring reads. `shown` is what is DRAWN. They are
// always equal, except while a paint-bucket or arrow effect is still spreading: the effect
// decides ownership at the instant of pickup, and `pending` marks tiles whose picture has
// not caught up yet. The spreading animation only copies owner -> shown, tile by tile, so
// it can never change who owns anything. If anyone else paints a pending tile first, it
// takes that tile's colour at once and the animation skips it.
export default class PaintLayer {
  constructor(scene, L, playerCount) {
    this.L = L;
    this.cols = L.cols;
    this.rows = L.rows;
    this.playerCount = playerCount;
    const n = this.cols * this.rows;
    this.owner = new Int8Array(n).fill(-1);
    this.shown = new Int8Array(n).fill(-1);
    this.pending = new Uint8Array(n);
    this.counts = new Array(playerCount).fill(0);
    this.g = scene.add.graphics().setDepth(1);
    // a faint top-left gloss on newly painted tiles only; it fades out quickly
    this.scene = scene;
    this.gloss = scene.add.graphics().setDepth(1.05);
    this.fresh = [];
    this.dirty = true;
  }

  reset() {
    this.owner.fill(-1);
    this.shown.fill(-1);
    this.pending.fill(0);
    this.counts.fill(0);
    this.fresh.length = 0;
    this.gloss.clear();
    this.dirty = true;
  }

  get totalTiles() {
    return this.owner.length;
  }

  tileCenter(col, row) {
    const L = this.L;
    return { x: L.gridX + (col + 0.5) * L.tile, y: L.gridY + (row + 0.5) * L.tile };
  }

  // Paint at a slime-centre position (x, y). A tile flips only if the centre is INSIDE it,
  // or within `radius` of the tile's centre. Adds to `flipped` every tile that changed
  // owner. With `defer` the new owner is recorded now but the picture is left for a
  // spreading effect to reveal (see revealTiles).
  paintBrush(player, x, y, radius, flipped, defer = false) {
    const L = this.L;
    const inCol = Math.min(this.cols - 1, Math.max(0, Math.floor((x - L.gridX) / L.tile)));
    const inRow = Math.min(this.rows - 1, Math.max(0, Math.floor((y - L.gridY) / L.tile)));
    const reach = Math.ceil(radius / L.tile) + 1;
    for (let row = Math.max(0, inRow - reach); row <= Math.min(this.rows - 1, inRow + reach); row++) {
      for (let col = Math.max(0, inCol - reach); col <= Math.min(this.cols - 1, inCol + reach); col++) {
        const inside = col === inCol && row === inRow;
        if (!inside) {
          const tcx = L.gridX + (col + 0.5) * L.tile;
          const tcy = L.gridY + (row + 0.5) * L.tile;
          if (Math.hypot(x - tcx, y - tcy) > radius) continue;
        }
        const i = row * this.cols + col;
        const prev = this.owner[i];
        if (prev === player) continue;
        if (prev >= 0) this.counts[prev]--;
        this.owner[i] = player;
        this.counts[player]++;
        if (defer) {
          this.pending[i] = 1; // owner decided; the picture will catch up
        } else {
          this.shown[i] = player; // drawn at once (and any pending reveal here is cancelled)
          this.pending[i] = 0;
          this.dirty = true;
          if (this.g.visible) this.fresh.push({ i, t: this.scene.time.now });
        }
        flipped.push({ col, row, from: prev, i });
      }
    }
  }

  // Paint along the straight line from the previous position to the current one,
  // sampling densely so fast slimes leave no gaps in the trail.
  paintSegment(player, x0, y0, x1, y1, radius = SETTINGS.paint.radiusTiles * this.L.tile, defer = false) {
    const flipped = [];
    const dist = Math.hypot(x1 - x0, y1 - y0);
    const stepPx = Math.max(1, SETTINGS.paint.sampleStepTiles * this.L.tile);
    const steps = Math.max(1, Math.ceil(dist / stepPx));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      this.paintBrush(player, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, radius, flipped, defer);
    }
    return flipped;
  }

  // Let the picture catch up with ownership for these tiles (those that pass `ready`).
  // Tiles someone else has painted since are no longer pending and are left alone.
  revealTiles(tiles, ready) {
    for (const t of tiles) {
      if (!this.pending[t.i] || !ready(t)) continue;
      this.shown[t.i] = this.owner[t.i];
      this.pending[t.i] = 0;
      this.dirty = true;
    }
  }

  // The gloss on tiles painted in the last 0.3 s: a faint white wedge in the upper-left corner.
  drawGloss() {
    const g = this.gloss;
    if (!this.fresh.length) {
      if (this.glossShown) { g.clear(); this.glossShown = false; }
      return;
    }
    const L = this.L;
    const now = this.scene.time.now;
    const life = 300;
    g.clear();
    let keep = 0;
    for (let k = 0; k < this.fresh.length; k++) {
      const f = this.fresh[k];
      const a = 1 - (now - f.t) / life;
      if (a <= 0) continue;
      this.fresh[keep++] = f;
      const col = f.i % this.cols;
      const row = (f.i - col) / this.cols;
      const x = L.gridX + col * L.tile;
      const y = L.gridY + row * L.tile;
      g.fillStyle(0xfff6dc, 0.38 * a);
      g.fillTriangle(x + 2, y + 2, x + L.tile * 0.66, y + 2, x + 2, y + L.tile * 0.66);
    }
    this.fresh.length = keep;
    this.glossShown = true;
  }

  redraw() {
    this.drawGloss();
    if (!this.dirty) return;
    this.dirty = false;
    const L = this.L;
    const g = this.g;
    g.clear();
    for (let row = 0; row < this.rows; row++) {
      for (let col = 0; col < this.cols; col++) {
        const o = this.shown[row * this.cols + col];
        if (o < 0) continue;
        g.fillStyle(SETTINGS.colors.players[o], 1);
        g.fillRect(L.gridX + col * L.tile, L.gridY + row * L.tile, L.tile, L.tile);
      }
    }
  }
}
