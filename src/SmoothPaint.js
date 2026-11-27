import { SETTINGS } from './settings.js';
import { slimeRadiusPx } from './art.js';
import { drawSplat, mulberry32 } from './goo.js';
import { drawSheen, drawBubble, drawMottle, trailTextureOn, trailTextureLow } from './trailTexture.js';

const smoothstep = (t) => t * t * (3 - 2 * t);
const TAU = Math.PI * 2;

// Brush dab: opaque in the middle, easing out to nothing at the rim. `softness`
// 0..1 trades a firmer core for a wider fade (and lower peak opacity, because
// overlapping dabs build opacity up).
function dabAlpha(t, core, peak) {
  if (t >= 1) return 0;
  if (t <= core) return peak;
  return peak * (1 - smoothstep((t - core) / (1 - core)));
}

const SPACING = 0.12; // dab spacing as a fraction of the dab radius, fixed along the path

// How far out (as a fraction of the dab radius) a stroke made of overlapping dabs
// is exactly 50% opaque. The brush width setting is matched to this edge.
function halfOpacityEdge(core, peak) {
  for (let e = 0; e <= 1; e += 0.002) {
    let keep = 1;
    for (let k = -300; k <= 300; k++) keep *= 1 - dabAlpha(Math.hypot(e, k * SPACING), core, peak);
    if (1 - keep < 0.5) return e;
  }
  return 1;
}

// "Smooth" paint mode.
//   * A hidden fine grid (N x N, default 64 x 64) records who owns each cell. It is
//     used only for counting, so the live score and result percentages stay accurate.
//   * The visible paint is flat colour: a continuous soft-edged brush stroke drawn onto a
//     canvas laid over a plain sand floor. Dabs are placed at a fixed spacing along the
//     path length, so the stroke is identical whatever the slime's speed.
//   * On top of the flat colour goes a LIGHT slime texture (faint sheen patches, a few tiny
//     bubbles, slight mottling; see trailTexture.js), drawn only onto paint that is already
//     there. At artPass.trailTexture.strength 0 the paint is exactly the flat original.
//   * Last painter wins, both visually (drawn later = on top) and in the grid.
export default class SmoothPaint {
  constructor(scene, L, playerCount) {
    const C = SETTINGS.paint.smooth;
    this.scene = scene;
    this.L = L;
    this.playerCount = playerCount;
    // the hidden counting grid follows the board's shape: fineGridSize cells across, and
    // as many rows as keep the cells square (64 x 80 for a 16 x 20 board)
    this.cols = C.fineGridSize;
    this.rows = Math.max(1, Math.round((C.fineGridSize * L.gridH) / L.gridW));
    this.cellW = L.gridW / this.cols;
    this.cellH = L.gridH / this.rows;
    this.owner = new Int8Array(this.cols * this.rows).fill(-1);
    this.counts = new Array(playerCount).fill(0);
    this.covers = []; // reveal covers for effects that are still spreading (see beginCover)
    this.coverSeq = 0;

    // brush calibration: size the dabs so the stroke's 50% edge sits at the requested width
    const soft = Math.max(0, Math.min(1, C.edgeSoftness));
    this.peak = 1 - 0.6 * soft;
    this.core = 0.5 * (1 - soft);
    const edge = halfOpacityEdge(this.core, this.peak);
    // half-way edge of the stroke: a fraction of the slime's diameter, so it follows slime size
    this.visRadius = (C.brushWidthVsSlime * 2 * slimeRadiusPx(L)) / 2;
    this.dabRadius = this.visRadius / edge;

    // paint canvas, laid over the board
    this.sc = C.textureScale;
    const w = Math.ceil(L.gridW * this.sc);
    const h = Math.ceil(L.gridH * this.sc);
    if (scene.textures.exists('smooth-paint')) scene.textures.remove('smooth-paint');
    this.tex = scene.textures.createCanvas('smooth-paint', w, h);
    this.ctx = this.tex.getContext();
    this.image = scene.add
      .image(L.gridX, L.gridY, 'smooth-paint')
      .setOrigin(0, 0)
      .setDisplaySize(L.gridW, L.gridH)
      .setDepth(1.5)
      .setVisible(false);

    this.rgb = SETTINGS.colors.players.slice(0, playerCount).map((c) => [(c >> 16) & 255, (c >> 8) & 255, c & 255]);
    this.dabs = SETTINGS.colors.players.slice(0, playerCount).map((c) => this.makeDab(c));
    // flat round droplets for the splash decoration (Phaser textures, one per colour)
    this.beadKeys = this.rgb.map((rgb, i) => {
      const key = `paint-bead-${i}`;
      if (scene.textures.exists(key)) scene.textures.remove(key);
      const t = scene.textures.createCanvas(key, 48, 48);
      const g = t.getContext();
      const grad = g.createRadialGradient(24, 24, 8, 24, 24, 22);
      grad.addColorStop(0, `rgba(${rgb},1)`);
      grad.addColorStop(0.8, `rgba(${rgb},1)`);
      grad.addColorStop(1, `rgba(${rgb},0)`);
      g.fillStyle = grad;
      g.fillRect(0, 0, 48, 48);
      t.refresh();
      return key;
    });
    this.stroke = Array.from({ length: playerCount }, () => this.newStroke());
    this.dirty = false;
    this.visible = false;
  }

  get totalTiles() {
    return this.owner.length; // every cell of the full board
  }

  newStroke() {
    return { first: true, carry: 0, dist: 0, nextSheen: 0, nextBubble: 0, nextMottle: 0, heading: 0, pend: [] };
  }

  resetStroke(st) {
    const T = SETTINGS.artPass.trailTexture;
    const w = this.visRadius * 2;
    st.first = true;
    st.carry = 0;
    st.dist = 0;
    st.heading = 0;
    st.nextSheen = Math.random() * w * T.sheenEveryWidths;
    st.nextBubble = Math.random() * w * T.bubbleEveryWidths;
    st.nextMottle = Math.random() * w * T.mottleEveryWidths;
    st.pend.length = 0;
  }

  makeDab(color) {
    const r = Math.ceil(this.dabRadius * this.sc) + 1;
    const cv = document.createElement('canvas');
    cv.width = cv.height = r * 2;
    const g = cv.getContext('2d');
    const rgb = [(color >> 16) & 255, (color >> 8) & 255, color & 255];
    const grad = g.createRadialGradient(r, r, 0, r, r, r - 1);
    const stops = 16;
    for (let k = 0; k <= stops; k++) {
      const t = k / stops;
      grad.addColorStop(t, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${dabAlpha(t, this.core, this.peak)})`);
    }
    g.fillStyle = grad;
    g.fillRect(0, 0, r * 2, r * 2);
    return { cv, half: r };
  }

  reset() {
    [...this.covers].forEach((c) => this.endCover(c));
    this.owner.fill(-1);
    this.counts.fill(0);
    this.ctx.clearRect(0, 0, this.tex.width, this.tex.height);
    this.stroke.forEach((s) => this.resetStroke(s));
    this.dirty = true;
  }

  // Call when a player launches, so their next stroke starts with a fresh dab.
  beginStroke(player) {
    this.resetStroke(this.stroke[player]);
  }

  // Paint along the path from (x0,y0) to (x1,y1). Returns how many fine cells changed
  // owner (used to time splash pops).
  paintSegment(player, x0, y0, x1, y1, scale = 1) {
    return this.stampAlong(player, x0, y0, x1, y1, scale, this.stroke[player]);
  }

  // A free-standing straight stroke from (x0,y0) to (x1,y1), independent of the slime's
  // own running stroke (used by the arrow power-up's edge-to-edge stripe).
  paintLine(player, x0, y0, x1, y1, scale = 1) {
    const st = this.newStroke();
    this.resetStroke(st);
    const n = this.stampAlong(player, x0, y0, x1, y1, scale, st);
    this.flushTexture(player, st, true);
    return n;
  }

  // A slime has stopped: lay down any texture that was still waiting (nothing else changes).
  endStroke(player) {
    this.flushTexture(player, this.stroke[player], true);
  }

  // Walk a straight stroke, calling fn(x, y) at evenly spaced points along its length.
  walkStamps(x0, y0, x1, y1, scale, st, fn) {
    const spacing = SPACING * this.dabRadius * scale;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const seg = Math.hypot(dx, dy);
    if (st.first) {
      fn(x0, y0);
      st.first = false;
      st.carry = spacing;
    }
    let d = st.carry;
    while (d <= seg) {
      fn(x0 + (dx * d) / seg, y0 + (dy * d) / seg);
      d += spacing;
    }
    st.carry = d - seg;
  }

  stampAlong(player, x0, y0, x1, y1, scale, st) {
    let flipped = 0;
    const spacing = SPACING * this.dabRadius * scale;
    if (Math.hypot(x1 - x0, y1 - y0) > 0.001) st.heading = Math.atan2(y1 - y0, x1 - x0);
    this.walkStamps(x0, y0, x1, y1, scale, st, (x, y) => {
      flipped += this.dab(player, x, y, scale, st);
      st.dist += spacing;
    });
    return flipped;
  }

  // One dab: draw it (flat colour, soft edge), and give the fine cells under the brush to this
  // player. It is also drawn on any reveal cover that is up, so a slime driving through a
  // spreading effect shows at once and can never be painted over by the effect's later reveal.
  dab(player, x, y, scale, st) {
    const L = this.L;
    const { cv, half } = this.dabs[player];
    const size = half * 2 * scale;
    const px = (x - L.gridX) * this.sc - size / 2;
    const py = (y - L.gridY) * this.sc - size / 2;
    this.ctx.drawImage(cv, px, py, size, size);
    for (const c of this.covers) { c.ctx.drawImage(cv, px, py, size, size); c.dirty = true; }
    this.dirty = true;
    if (trailTextureOn()) this.queueTexture(player, x, y, scale, st);
    return this.assignCells(player, x, y, this.visRadius * scale);
  }

  // ── the light slime texture ─────────────────────────────────────────────────
  // Sheen patches, bubbles and mottling are queued as the stroke is laid and drawn a little
  // later, once the stroke has moved on, so the dabs that follow cannot paint over them.
  queueTexture(player, x, y, scale, st) {
    const T = SETTINGS.artPass.trailTexture;
    const w = this.visRadius * 2 * scale;
    const hd = st.heading;
    const side = () => {
      const lat = (Math.random() - 0.5) * 0.5 * w;
      return [x - Math.sin(hd) * lat, y + Math.cos(hd) * lat];
    };
    if (st.dist >= st.nextSheen) {
      st.nextSheen = st.dist + w * T.sheenEveryWidths * (0.6 + Math.random() * 0.8);
      const [px, py] = side();
      st.pend.push({ k: 0, x: px, y: py, r: (w * (T.sheenSize[0] + Math.random() * (T.sheenSize[1] - T.sheenSize[0]))) / 2, rot: Math.random() * TAU, at: st.dist });
    }
    if (!trailTextureLow()) {
      if (st.dist >= st.nextBubble) {
        st.nextBubble = st.dist + w * T.bubbleEveryWidths * (0.6 + Math.random() * 0.8);
        const [px, py] = side();
        st.pend.push({ k: 1, x: px, y: py, r: w * (T.bubbleSize[0] + Math.random() * (T.bubbleSize[1] - T.bubbleSize[0])), at: st.dist });
      }
      if (st.dist >= st.nextMottle) {
        st.nextMottle = st.dist + w * T.mottleEveryWidths * (0.6 + Math.random() * 0.8);
        const [px, py] = side();
        st.pend.push({ k: 2, x: px, y: py, r: w * (T.mottleSize[0] + Math.random() * (T.mottleSize[1] - T.mottleSize[0])), light: Math.random() < 0.5, at: st.dist });
      }
    }
    if (st.pend.length) this.flushTexture(player, st, false, scale);
  }

  flushTexture(player, st, all, scale = 1) {
    const hold = this.visRadius * scale * 1.3;
    while (st.pend.length && (all || st.pend[0].at <= st.dist - hold)) this.drawTexture(st.pend.shift(), this.rgb[player]);
  }

  drawTexture(it, rgb) {
    const L = this.L;
    const sc = this.sc;
    const T = SETTINGS.artPass.trailTexture;
    const draw = (ctx) => {
      ctx.save();
      ctx.globalCompositeOperation = 'source-atop'; // only onto paint that is already there
      ctx.translate((it.x - L.gridX) * sc, (it.y - L.gridY) * sc);
      ctx.scale(sc, sc);
      if (it.k === 0) drawSheen(ctx, rgb, it.r, it.rot, T.sheenOpacity * T.strength);
      else if (it.k === 1) drawBubble(ctx, rgb, it.r, T.bubbleOpacity * T.strength);
      else drawMottle(ctx, rgb, it.r, it.light, T.mottling * T.strength);
      ctx.restore();
    };
    draw(this.ctx);
    for (const c of this.covers) { draw(c.ctx); c.dirty = true; }
    this.dirty = true;
  }

  // ── splash (the paint bucket) ───────────────────────────────────────────────
  // An irregular splash, drawn as flat paint with the same light texture, and given to its
  // collector in the grid: the picture and the claimed cells come from the very same outline,
  // so they match.
  paintSplat(player, x, y, shape) {
    const L = this.L;
    const rgb = this.rgb[player];
    const w = this.visRadius * 2;
    const draw = (ctx) => {
      ctx.save();
      ctx.translate((x - L.gridX) * this.sc, (y - L.gridY) * this.sc);
      ctx.scale(this.sc, this.sc);
      drawSplat(ctx, shape, rgb, w, mulberry32(shape.seed + 7));
      ctx.restore();
    };
    draw(this.ctx);
    for (const c of this.covers) { draw(c.ctx); c.dirty = true; }
    this.dirty = true;
    return this.assignCellsShape(player, x, y, shape);
  }

  assignCellsShape(player, x, y, shape) {
    const L = this.L;
    const radius = shape.maxR;
    const c0 = Math.max(0, Math.floor((x - radius - L.gridX) / this.cellW));
    const c1 = Math.min(this.cols - 1, Math.floor((x + radius - L.gridX) / this.cellW));
    const r0 = Math.max(0, Math.floor((y - radius - L.gridY) / this.cellH));
    const r1 = Math.min(this.rows - 1, Math.floor((y + radius - L.gridY) / this.cellH));
    let flipped = 0;
    for (let row = r0; row <= r1; row++) {
      for (let col = c0; col <= c1; col++) {
        const cx = L.gridX + (col + 0.5) * this.cellW;
        const cy = L.gridY + (row + 0.5) * this.cellH;
        if (!shape.inside(cx - x, cy - y)) continue;
        const i = row * this.cols + col;
        const prev = this.owner[i];
        if (prev === player) continue;
        if (prev >= 0) this.counts[prev]--;
        this.owner[i] = player;
        this.counts[player]++;
        flipped++;
      }
    }
    return flipped;
  }

  // A soft-edged disc (used to erase the reveal covers).
  drawDisc(ctx, mode, player, x, y, radius) {
    const L = this.L;
    const w = Math.max(1, this.dabRadius * 0.125);
    const rgb = this.rgb[player];
    const cx = (x - L.gridX) * this.sc;
    const cy = (y - L.gridY) * this.sc;
    const outer = (radius + w) * this.sc;
    const inner = Math.max(0, (radius - w) * this.sc);
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, outer);
    const c = (a) => `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${a})`;
    g.addColorStop(0, c(1));
    g.addColorStop(Math.min(0.999, inner / outer), c(1));
    g.addColorStop(1, c(0));
    ctx.globalCompositeOperation = mode;
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, outer, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  }

  // Give every fine cell whose centre is within `radius` of (x, y) to this player.
  // Returns how many cells changed owner.
  assignCells(player, x, y, radius) {
    const L = this.L;
    const c0 = Math.max(0, Math.floor((x - radius - L.gridX) / this.cellW));
    const c1 = Math.min(this.cols - 1, Math.floor((x + radius - L.gridX) / this.cellW));
    const r0 = Math.max(0, Math.floor((y - radius - L.gridY) / this.cellH));
    const r1 = Math.min(this.rows - 1, Math.floor((y + radius - L.gridY) / this.cellH));
    let flipped = 0;
    for (let row = r0; row <= r1; row++) {
      for (let col = c0; col <= c1; col++) {
        const cx = L.gridX + (col + 0.5) * this.cellW;
        const cy = L.gridY + (row + 0.5) * this.cellH;
        if (Math.hypot(x - cx, y - cy) > radius) continue;
        const i = row * this.cols + col;
        const prev = this.owner[i];
        if (prev === player) continue;
        if (prev >= 0) this.counts[prev]--;
        this.owner[i] = player;
        this.counts[player]++;
        flipped++;
      }
    }
    return flipped;
  }

  // ── reveal covers: spreading effects that are only visual ───────────────────
  // A paint bucket or arrow decides ownership, and draws its final paint, at the instant
  // of pickup. To still SHOW it spreading, a cover is laid over the board first: a copy
  // of the picture as it was just before the effect. The animation erases the cover bit by
  // bit, revealing the finished paint underneath. The cover is thrown away at the end, so
  // the final picture is simply the true one. Usage: beginCover(), draw the effect,
  // registerCover(); then eraseDisc / eraseAlong each frame; endCover() when done.
  beginCover() {
    const L = this.L;
    const key = `reveal-${this.coverSeq++}`;
    const tex = this.scene.textures.createCanvas(key, this.tex.width, this.tex.height);
    const ctx = tex.getContext();
    ctx.drawImage(this.tex.getCanvas(), 0, 0);
    tex.refresh();
    const img = this.scene.add
      .image(L.gridX, L.gridY, key)
      .setOrigin(0, 0)
      .setDisplaySize(L.gridW, L.gridH)
      .setDepth(1.55)
      .setVisible(this.visible);
    return { key, tex, ctx, img, dirty: false };
  }

  registerCover(cover) {
    this.covers.push(cover);
  }

  endCover(cover) {
    const i = this.covers.indexOf(cover);
    if (i >= 0) this.covers.splice(i, 1);
    cover.img.destroy();
    if (this.scene.textures.exists(cover.key)) this.scene.textures.remove(cover.key);
  }

  // Erase a soft-edged disc of the cover, revealing the finished paint beneath.
  eraseDisc(cover, player, x, y, radius) {
    this.drawDisc(cover.ctx, 'destination-out', player, x, y, radius);
    cover.dirty = true;
  }

  // Erase along a stroke of the cover, with the same brush the stroke was painted with.
  eraseAlong(cover, player, x0, y0, x1, y1, scale, st) {
    const L = this.L;
    const { cv, half } = this.dabs[player];
    const size = half * 2 * scale;
    cover.ctx.globalCompositeOperation = 'destination-out';
    this.walkStamps(x0, y0, x1, y1, scale, st, (x, y) => {
      cover.ctx.drawImage(cv, (x - L.gridX) * this.sc - size / 2, (y - L.gridY) * this.sc - size / 2, size, size);
    });
    cover.ctx.globalCompositeOperation = 'source-over';
    cover.dirty = true;
  }

  setVisible(v) {
    this.visible = v;
    this.image.setVisible(v);
    this.covers.forEach((c) => { c.img.setVisible(v); c.dirty = true; });
    if (v) this.dirty = true;
  }

  // Upload the canvases to the GPU only when something changed and they can be seen.
  redraw() {
    if (!this.visible) return;
    if (this.dirty) {
      this.dirty = false;
      this.tex.refresh();
    }
    for (const c of this.covers) {
      if (c.dirty) { c.dirty = false; c.tex.refresh(); }
    }
  }
}
