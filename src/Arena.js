// The match screen's ground: a top-down desert, so the board reads as one clean play panel
// sitting inside a bigger sand arena (not a picture standing in front of a backdrop). Warm
// sand ground with very soft dunes, wind ripples, grain, pebbles and dry grass in the outer ring,
// and top-down props (palms, cacti, rocks, bushes) in the outer ring and the corners, each
// with a soft shadow falling toward the lower right (the light is in the upper left). Every
// texture is drawn ONCE (possibly ahead of time, a step per frame: see prebuild.js) and nothing is
// redrawn while playing. The board, its wall's position and the collider are not touched here.
import { SETTINGS } from './settings.js';
import { makeCanvasTexture, computeBoardLayout } from './art.js';
import { mulberry32 } from './goo.js';
import { VIEW, onView } from './view.js';

const TAU = Math.PI * 2;
const hexRgb = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255];

// ── safe areas: where props and pebbles must NOT go ────────────────────────────
// The board and its wall (plus a margin), the HUD sign above it, the hint text under it and the gear.
let signRect = null; // the top bar's actual place (set by layoutSign)
function blockedRects() {
  const A = SETTINGS.polishPass.arena;
  const X = SETTINGS.fixPass2;
  const L = computeBoardLayout();
  const m = A.clearMargin;
  const px = L.gridX - X.hud.panel.sidePad;
  const [gx0, gy0, gx1, gy1] = X.props.gearClear;
  const [tx0, ty0, tx1, ty1] = X.props.textClear;
  return [
    [L.outerX - m, L.outerY - m, L.outerX + L.outerW + m, L.outerY + L.outerH + m], // board + wall
    signRect
      ? [signRect[0] - m, signRect[1] - m, signRect[2] + m, signRect[3] + m] // the HUD sign
      : [px - m, 0, px + L.gridW + 2 * X.hud.panel.sidePad + m, X.hud.panel.top + X.hud.panel.height + m],
    [tx0 - m, ty0 - m, tx1 + m, ty1 + m], // the hint text
    [gx0 - m, gy0 - m, gx1 + m, gy1 + m], // the pause gear
  ];
}
const blocked = (x, y, r = 0) => blockedRects().some(([x0, y0, x1, y1]) => x + r > x0 && x - r < x1 && y + r > y0 && y - r < y1);

// Does a prop of this type, scale and place keep clear of everything it must not touch?
export function propFits(type, x, y, scale) {
  const r = SETTINGS.fixPass2.props.radius[type] * scale;
  return !blocked(x, y, r); // (the rects already include the clear margin)
}

// ── shadows ────────────────────────────────────────────────────────────────────
// Draw `fn` (which must fill its shape) only as a soft shadow, offset toward the lower right.
function castShadow(ctx, fn, dx, dy, blur, alpha) {
  const k = ctx.getTransform().a; // shadow offsets and blur are in device px
  const FAR = 4000;
  ctx.save();
  ctx.shadowColor = `rgba(80,45,12,${alpha})`;
  ctx.shadowBlur = blur * k;
  ctx.shadowOffsetX = (dx + FAR) * k;
  ctx.shadowOffsetY = dy * k;
  ctx.translate(-FAR, 0);
  ctx.fillStyle = '#000';
  fn();
  ctx.restore();
}

const lg = (ctx, x0, y0, x1, y1, stops) => {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  stops.forEach(([o, c]) => g.addColorStop(o, c));
  return g;
};

// ── the ground ─────────────────────────────────────────────────────────────────
// Clearly darker and warmer than the board floor (which stays light), but still sand: a base
// colour that deepens toward the edges and corners, big soft blotches of lighter and darker sand,
// a few darker packed patches and lighter dusty patches, long flowing wind ripples, fine grain,
// pebbles, dry grass, and a vignette toward the screen edges. Drawn once.
function drawGround(ctx, W, H, MX, MT, MB) {
  ctx.translate(MX, MT); // (everything below is in design coordinates; the texture reaches MX at the sides, MT above and MB below)
  const EW = W + 2 * MX;
  const EH = H + MT + MB;
  const area = (EW * EH) / (W * H); // how many times bigger than the design area
  const rX = () => rnd() * EW - MX;
  const rY = () => rnd() * EH - MT;
  const G = SETTINGS.fixPass2.ground;
  const rnd = mulberry32(777);
  const base = hexRgb(G.base);
  const edge = hexRgb(G.edge);
  const vig = hexRgb(G.vignette);
  // base: light in the middle, deeper toward the corners
  const cg = ctx.createRadialGradient(W * 0.5, H * 0.5, H * 0.08, W * 0.5, H * 0.5, H * 0.72);
  cg.addColorStop(0, `rgb(${base})`);
  cg.addColorStop(1, `rgb(${edge})`);
  ctx.fillStyle = cg;
  ctx.fillRect(-MX, -MT, EW, EH);
  // big soft blotches of lighter and darker sand (a slow noise, a few percent of variation)
  for (let i = 0; i < Math.round(G.blotchCount * area); i++) {
    const x = rX();
    const y = rY();
    const r = 90 + rnd() * 170;
    const dark = rnd() < 0.5;
    const col = dark ? '150,100,40' : '255,244,214';
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${col},${G.blotchStrength})`);
    g.addColorStop(1, `rgba(${col},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // a few darker patches of packed sand and lighter dusty patches (soft-edged ellipses)
  const patch = (n, col, a, rx0, rx1) => {
    for (let i = 0; i < n; i++) {
      const x = rX();
      const y = rY();
      const rx = rx0 + rnd() * (rx1 - rx0);
      const ry = rx * (0.4 + rnd() * 0.3);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(-0.4 + rnd() * 0.8);
      ctx.scale(1, ry / rx);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
      g.addColorStop(0, `rgba(${col},${a})`);
      g.addColorStop(0.6, `rgba(${col},${a * 0.6})`);
      g.addColorStop(1, `rgba(${col},0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  };
  patch(Math.round(G.packedPatches * area), '120,78,30', 0.13, 70, 150);
  patch(Math.round(G.dustyPatches * area), '255,246,220', 0.16, 70, 150);
  // long, flowing wind ripples in a darker sand tone, a few gentle curves
  const rc = hexRgb(G.rippleColor);
  ctx.lineCap = 'round';
  for (let i = 0; i < Math.round(G.rippleCount * area); i++) {
    const x0 = rX() - 120;
    const y0 = rY();
    const len = 340 + rnd() * 420;
    const ang = -0.3 - rnd() * 0.25;
    const x1 = x0 + Math.cos(ang) * len;
    const y1 = y0 + Math.sin(ang) * len;
    const bend = (rnd() - 0.5) * 120;
    for (const [dy, col, al, lw] of [[0, rc, G.rippleAlpha, 3.6], [6, [255, 246, 220], G.rippleAlpha * 0.5, 2.2]]) {
      const g = ctx.createLinearGradient(x0, y0, x1, y1);
      g.addColorStop(0, `rgba(${col},0)`);
      g.addColorStop(0.25, `rgba(${col},${al})`);
      g.addColorStop(0.75, `rgba(${col},${al})`);
      g.addColorStop(1, `rgba(${col},0)`);
      ctx.strokeStyle = g;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(x0, y0 + dy);
      ctx.bezierCurveTo(x0 + (x1 - x0) * 0.33, y0 + (y1 - y0) * 0.2 + bend + dy, x0 + (x1 - x0) * 0.66, y0 + (y1 - y0) * 0.9 - bend + dy, x1, y1 + dy);
      ctx.stroke();
    }
  }
  // grain
  for (let i = 0; i < Math.round(G.grainDots * area); i++) {
    const x = rX();
    const y = rY();
    const s = rnd() < 0.12 ? 2.2 : 1.2;
    ctx.fillStyle = rnd() < 0.6 ? `rgba(120,80,30,${G.grainAlpha})` : `rgba(255,250,230,${G.grainAlpha})`;
    ctx.fillRect(x, y, s, s);
  }
  // pebbles and tufts of dry grass, only in the outer ring (never under the board or the HUD)
  let placed = 0;
  for (let t = 0; t < 4000 && placed < Math.round(G.pebbles * area); t++) {
    const x = rX();
    const y = rY();
    if (blocked(x, y, 14)) continue;
    placed++;
    const rw = 3 + rnd() * 4.5;
    const rh = rw * (0.62 + rnd() * 0.2);
    const rot = rnd() * Math.PI;
    ctx.fillStyle = 'rgba(90,55,20,0.32)';
    ctx.beginPath();
    ctx.ellipse(x + rw * 0.3, y + rh * 0.6, rw * 1.05, rh * 0.85, rot, 0, TAU);
    ctx.fill();
    ctx.fillStyle = lg(ctx, x - rw * 0.4, y - rh, x + rw * 0.4, y + rh, [[0, rnd() < 0.5 ? '#e6cfa6' : '#d8d0c0'], [1, '#8c6e48']]);
    ctx.beginPath();
    ctx.ellipse(x, y, rw, rh, rot, 0, TAU);
    ctx.fill();
  }
  placed = 0;
  for (let t = 0; t < 4000 && placed < Math.round(G.grassTufts * area); t++) {
    const x = rX();
    const y = rY();
    if (blocked(x, y, 22)) continue;
    placed++;
    drawTuftAt(ctx, x, y, 1, rnd);
  }
  // the vignette: deepens toward the screen edges
  const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.78);
  vg.addColorStop(0, `rgba(${vig},0)`);
  vg.addColorStop(1, `rgba(${vig},${G.vignetteStrength})`);
  ctx.fillStyle = vg;
  ctx.fillRect(-MX, -MT, EW, EH);
  drawBottomDetails(ctx, W, H, MB, rnd);
}

// The band under the board: more sand ripples, footprints, pebbles and dry grass, so it never feels
// empty. Placed clear of the hint text. (Drawn once, into the ground texture.)
function drawBottomDetails(ctx, W, H, MB, rnd) {
  const B0 = SETTINGS.phoneFix2.bottomDetails;
  const band = (H + MB - B0.y0) / (H - B0.y0); // the band is taller on a tall screen: more detail to match
  const B = { ...B0, ripples: Math.round(B0.ripples * band), footprints: Math.round(B0.footprints * band), pebbles: Math.round(B0.pebbles * band), tufts: Math.round(B0.tufts * band) };
  const MY = MB;
  const [tx0, ty0, tx1, ty1] = SETTINGS.fixPass2.props.textClear;
  const y1 = H + MY;
  const inBand = () => ({ x: -200 + rnd() * (W + 400), y: B.y0 + rnd() * (y1 - B.y0) });
  const onText = (x, y, r) => x + r > tx0 - 10 && x - r < tx1 + 10 && y + r > ty0 - 8 && y - r < ty1 + 8;
  // long soft ripples
  const rc = hexRgb(SETTINGS.fixPass2.ground.rippleColor);
  ctx.lineCap = 'round';
  for (let i = 0; i < B.ripples; i++) {
    const { x, y } = inBand();
    const len = 160 + rnd() * 260;
    const bend = (rnd() - 0.5) * 40;
    for (const [dy, col, al, lw] of [[0, rc, 0.3, 3.2], [5, [255, 246, 220], 0.16, 2]]) {
      const gr = ctx.createLinearGradient(x, y, x + len, y - len * 0.2);
      gr.addColorStop(0, `rgba(${col},0)`);
      gr.addColorStop(0.3, `rgba(${col},${al})`);
      gr.addColorStop(0.7, `rgba(${col},${al})`);
      gr.addColorStop(1, `rgba(${col},0)`);
      ctx.strokeStyle = gr;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(x, y + dy);
      ctx.quadraticCurveTo(x + len / 2, y - len * 0.1 + bend + dy, x + len, y - len * 0.2 + dy);
      ctx.stroke();
    }
  }
  // footprints: little pairs of soft ovals walking across the sand
  for (let i = 0; i < B.footprints; i++) {
    const { x, y } = inBand();
    if (onText(x, y, 90)) continue;
    const ang = -0.5 + rnd() * 1.0;
    const steps = 4 + ((rnd() * 3) | 0);
    for (let k = 0; k < steps; k++) {
      const px = x + Math.cos(ang) * k * 34;
      const py = y + Math.sin(ang) * k * 34 + (k % 2 ? 9 : -9);
      ctx.fillStyle = 'rgba(110,70,28,0.2)';
      ctx.beginPath();
      ctx.ellipse(px, py, 7, 11, ang + Math.PI / 2, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,240,210,0.16)';
      ctx.beginPath();
      ctx.ellipse(px - 1.5, py - 2, 5, 8, ang + Math.PI / 2, 0, TAU);
      ctx.fill();
    }
  }
  // pebbles and dry grass
  for (let i = 0; i < B.pebbles; i++) {
    const { x, y } = inBand();
    if (onText(x, y, 16)) continue;
    const rw = 3 + rnd() * 5;
    const rh = rw * (0.62 + rnd() * 0.2);
    ctx.fillStyle = 'rgba(90,55,20,0.3)';
    ctx.beginPath();
    ctx.ellipse(x + rw * 0.3, y + rh * 0.6, rw * 1.05, rh * 0.85, 0.4, 0, TAU);
    ctx.fill();
    ctx.fillStyle = rnd() < 0.5 ? '#e0c89c' : '#cfc6b4';
    ctx.beginPath();
    ctx.ellipse(x, y, rw, rh, 0.4, 0, TAU);
    ctx.fill();
  }
  for (let i = 0; i < B.tufts; i++) {
    const { x, y } = inBand();
    if (onText(x, y, 24)) continue;
    drawTuftAt(ctx, x, y, 0.9 + rnd() * 0.5, rnd);
  }
}

// a small tuft of dry grass with its root at (x, y)
function drawTuftAt(ctx, x, y, s, rnd) {
  ctx.lineCap = 'round';
  for (let k = 0; k < 9; k++) {
    const a2 = -Math.PI / 2 + (k - 4) * 0.28 + (rnd() - 0.5) * 0.12;
    const len = (12 + rnd() * 12) * s;
    ctx.strokeStyle = k % 2 ? '#8f7230' : '#b08a38';
    ctx.lineWidth = 2 * Math.max(0.8, s);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + Math.cos(a2) * len * 0.5 + 3 * s, y + Math.sin(a2) * len * 0.6, x + Math.cos(a2) * len, y + Math.sin(a2) * len);
    ctx.stroke();
  }
}

// A tuft prop: a clump of dry grass blades with a tiny soft shadow.
function drawTuft(ctx, size, variant) {
  const c = size / 2 - 4;
  const rnd = mulberry32(55 + variant);
  ctx.save();
  ctx.translate(5, 6);
  ctx.globalAlpha = 0.3;
  drawTuftAt(ctx, c, c + 10, 1.25, mulberry32(55 + variant));
  ctx.restore();
  drawTuftAt(ctx, c, c + 10, 1.25, rnd);
}

// ── top-down props ─────────────────────────────────────────────────────────────
// Each is drawn around the centre of its canvas, with its own soft shadow to the lower right.

// A palm seen from above: a star of long curved fronds around a small trunk centre, lighter at
// the tips and darker at the base.
function drawPalm(ctx, size, variant) {
  const A = SETTINGS.polishPass.arena;
  const c = size / 2 - 14;
  const rnd = mulberry32(31 + variant * 17);
  const n = 7 + (variant % 3);
  const L = 88 - variant * 6;
  const fronds = [];
  for (let i = 0; i < n; i++) {
    fronds.push({ a: (i / n) * TAU + (rnd() - 0.5) * 0.3, len: L * (0.82 + rnd() * 0.3), curl: (rnd() < 0.5 ? -1 : 1) * (0.28 + rnd() * 0.2) });
  }
  const path = (f, widen = 1) => {
    const up = [];
    const dn = [];
    const N = 14;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const ang = f.a + f.curl * t * t;
      const x = c + Math.cos(ang) * f.len * t;
      const y = c + Math.sin(ang) * f.len * t;
      const w = 13 * widen * Math.sin(Math.PI * Math.pow(t, 0.65)) + (t < 0.1 ? 3 : 0);
      const nx = -Math.sin(ang);
      const ny = Math.cos(ang);
      up.push([x + nx * w, y + ny * w]);
      dn.push([x - nx * w, y - ny * w]);
    }
    ctx.beginPath();
    up.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    for (let i = dn.length - 1; i >= 0; i--) ctx.lineTo(dn[i][0], dn[i][1]);
    ctx.closePath();
  };
  castShadow(ctx, () => fronds.forEach((f) => { path(f); ctx.fill(); }), 16 * A.propShadowLength, 20 * A.propShadowLength, 12, A.propShadowAlpha);
  // lower fronds first, then the rest (so they overlap a little)
  fronds.forEach((f) => {
    path(f);
    ctx.fillStyle = lg(ctx, c, c, c + Math.cos(f.a) * f.len, c + Math.sin(f.a) * f.len, [[0, '#2c7a36'], [0.55, '#4fb04a'], [1, '#9be25a']]);
    ctx.fill();
    // a lighter edge on the side facing the light, and the midrib
    ctx.strokeStyle = 'rgba(215,255,150,0.45)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(20,90,40,0.5)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const ang = f.a + f.curl * t * t;
      const x = c + Math.cos(ang) * f.len * t;
      const y = c + Math.sin(ang) * f.len * t;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  });
  // the small trunk centre with a few coconuts
  ctx.fillStyle = lg(ctx, c - 9, c - 9, c + 9, c + 9, [[0, '#b98a52'], [1, '#6e4524']]);
  ctx.beginPath();
  ctx.arc(c, c, 10, 0, TAU);
  ctx.fill();
  for (const [dx, dy] of [[-4, -3], [5, -2], [0, 5]]) {
    ctx.fillStyle = '#7a4a26';
    ctx.beginPath();
    ctx.arc(c + dx, c + dy, 4, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,225,180,0.6)';
    ctx.beginPath();
    ctx.arc(c + dx - 1, c + dy - 1.2, 1.4, 0, TAU);
    ctx.fill();
  }
}

// A round cactus seen from above: ribs, a ring of tiny spine dots, and sometimes a flower.
function drawCactus(ctx, size, variant) {
  const A = SETTINGS.polishPass.arena;
  const c = size / 2 - 8;
  const R = 36;
  castShadow(ctx, () => { ctx.beginPath(); ctx.ellipse(c, c, R, R * 0.96, 0, 0, TAU); ctx.fill(); }, 14 * A.propShadowLength, 17 * A.propShadowLength, 9, A.propShadowAlpha);
  const g = ctx.createRadialGradient(c - R * 0.35, c - R * 0.35, 2, c, c, R);
  g.addColorStop(0, '#8fe07a');
  g.addColorStop(0.55, '#52b04a');
  g.addColorStop(1, '#2c7a3c');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(c, c, R, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(20,80,40,0.4)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * 7, c + Math.sin(a) * 7);
    ctx.lineTo(c + Math.cos(a) * (R - 1), c + Math.sin(a) * (R - 1));
    ctx.stroke();
  }
  ctx.fillStyle = '#fff3c4';
  for (let ring = 0; ring < 2; ring++) {
    const rr = R * (ring ? 0.58 : 0.84);
    const m = ring ? 10 : 14;
    for (let i = 0; i < m; i++) {
      const a = (i / m) * TAU + ring * 0.2;
      ctx.beginPath();
      ctx.arc(c + Math.cos(a) * rr, c + Math.sin(a) * rr, 1.5, 0, TAU);
      ctx.fill();
    }
  }
  if (variant === 0) {
    // a small flower at the centre
    ctx.fillStyle = '#ff7aa0';
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      ctx.beginPath();
      ctx.ellipse(c + Math.cos(a) * 6, c + Math.sin(a) * 6, 5, 3, a, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = '#ffd43b';
    ctx.beginPath();
    ctx.arc(c, c, 3.4, 0, TAU);
    ctx.fill();
  }
}

// A tall cactus seen from above: a rounded cross shape with a long shadow.
function drawTallCactus(ctx, size) {
  const A = SETTINGS.polishPass.arena;
  const c = size / 2 - 10;
  const body = () => {
    const r = (x, y, w, h, rad) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, rad); ctx.fill(); };
    r(c - 14, c - 60, 28, 120, 14); // the trunk
    r(c - 56, c - 14, 50, 22, 11); // left arm
    r(c - 56, c - 40, 20, 40, 10);
    r(c + 6, c - 4, 50, 22, 11); // right arm
    r(c + 36, c - 30, 20, 40, 10);
  };
  castShadow(ctx, body, 22 * A.propShadowLength, 26 * A.propShadowLength, 10, A.propShadowAlpha);
  ctx.fillStyle = lg(ctx, c - 56, 0, c + 56, 0, [[0, '#8fe07a'], [0.5, '#52b04a'], [1, '#2c7a3c']]);
  body();
  ctx.strokeStyle = 'rgba(20,80,40,0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(c, c - 56);
  ctx.lineTo(c, c + 56);
  ctx.stroke();
  ctx.fillStyle = '#fff3c4';
  for (let i = 0; i < 9; i++) {
    ctx.beginPath();
    ctx.arc(c - 8, c - 52 + i * 12.5, 1.4, 0, TAU);
    ctx.arc(c + 8, c - 46 + i * 12.5, 1.4, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = '#ff7aa0';
  ctx.beginPath();
  ctx.arc(c, c - 60, 5, 0, TAU);
  ctx.fill();
}

// A rock or mesa seen from above at a slight angle: an angular flat-topped block with a lit top
// face, a mid face and a shaded side stepping toward the lower right, a few cracks, and a long
// soft shadow.
const ROCKS = [
  [[-52, -22], [-30, -50], [18, -54], [54, -26], [58, 18], [30, 46], [-26, 50], [-56, 24]],
  [[-60, -10], [-34, -44], [10, -48], [48, -30], [62, 6], [40, 40], [-14, 46], [-54, 30]],
  [[-44, -34], [4, -52], [50, -30], [56, 12], [30, 46], [-30, 44], [-54, 6]],
];
function drawRock(ctx, size, variant) {
  const A = SETTINGS.polishPass.arena;
  const c = size / 2 - 22;
  const pts = ROCKS[variant % ROCKS.length];
  const poly = (dx, dy) => {
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(c + x + dx, c + y + dy) : ctx.moveTo(c + x + dx, c + y + dy)));
    ctx.closePath();
  };
  castShadow(ctx, () => { poly(26 * A.propShadowLength, 30 * A.propShadowLength); ctx.fill(); }, 8, 8, 16, A.propShadowAlpha);
  ctx.lineJoin = 'round';
  poly(13, 16); // the shaded side
  ctx.fillStyle = '#c25f2c';
  ctx.fill();
  poly(7, 9); // the mid face
  ctx.fillStyle = '#e8823f';
  ctx.fill();
  poly(0, 0); // the lit top
  ctx.fillStyle = lg(ctx, c - 60, c - 54, c + 50, c + 50, [[0, '#ffc088'], [0.5, '#f6a55e'], [1, '#e8914f']]);
  ctx.fill();
  ctx.strokeStyle = 'rgba(120,52,22,0.5)';
  ctx.lineWidth = 1.8;
  ctx.stroke();
  // cracks and a light edge on the upper left
  ctx.strokeStyle = 'rgba(120,52,22,0.45)';
  ctx.lineWidth = 1.6;
  for (const [x0, y0, x1, y1, x2, y2] of [[-10, -30, -4, -8, -14, 10], [22, -14, 12, 6, 26, 26], [-34, 4, -22, 16, -30, 30]]) {
    ctx.beginPath();
    ctx.moveTo(c + x0, c + y0);
    ctx.lineTo(c + x1, c + y1);
    ctx.lineTo(c + x2, c + y2);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(255,230,190,0.6)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  pts.slice(0, 3).forEach(([x, y], i) => (i ? ctx.lineTo(c + x + 1, c + y + 1) : ctx.moveTo(c + x + 1, c + y + 1)));
  ctx.stroke();
}

// A dry bush: a tangle of curved dry twigs, with a soft shadow.
function drawBush(ctx, size, variant) {
  const A = SETTINGS.polishPass.arena;
  const c = size / 2 - 8;
  const rnd = mulberry32(99 + variant * 7);
  const twigs = [];
  for (let i = 0; i < 16; i++) twigs.push({ a: rnd() * TAU, len: 22 + rnd() * 20, bend: (rnd() - 0.5) * 0.8 });
  const draw = () => {
    ctx.lineCap = 'round';
    twigs.forEach((t) => {
      ctx.beginPath();
      ctx.moveTo(c, c);
      ctx.quadraticCurveTo(c + Math.cos(t.a + t.bend) * t.len * 0.6, c + Math.sin(t.a + t.bend) * t.len * 0.6, c + Math.cos(t.a) * t.len, c + Math.sin(t.a) * t.len);
      ctx.stroke();
    });
  };
  ctx.save();
  ctx.translate(11, 13);
  ctx.strokeStyle = `rgba(80,45,12,${A.propShadowAlpha})`;
  ctx.lineWidth = 5;
  draw();
  ctx.restore();
  ctx.strokeStyle = '#8a6a34';
  ctx.lineWidth = 3;
  draw();
  ctx.strokeStyle = '#c9a24a';
  ctx.lineWidth = 1.4;
  draw();
}


// (off = how far the prop's centre sits up and left of the canvas centre, leaving room for its shadow)
const PROPS = {
  palm: { make: drawPalm, size: 250, variants: 3, off: 14 },
  cactus: { make: drawCactus, size: 130, variants: 2, off: 8 },
  tallcactus: { make: (c, s) => drawTallCactus(c, s), size: 180, variants: 1, off: 10 },
  rock: { make: drawRock, size: 210, variants: 3, off: 22 },
  bush: { make: drawBush, size: 120, variants: 2, off: 8 },
  tuft: { make: drawTuft, size: 70, variants: 1, off: 4 },
};

// ── the HUD sign: a wooden panel with a gradient face, a brown border, an inner light line, a
// darker band along the top with small rivets, a top highlight and a soft shadow. Drawn once.
const SIGN_PAD = { x: 14, top: 8, bottom: 26 };
function drawSign(ctx, w, h) {
  const P = SETTINGS.fixPass2.hud.panel;
  const x = SIGN_PAD.x;
  const y = SIGN_PAD.top;
  const r = P.radius;
  const bw = P.borderWidth;
  ctx.save();
  ctx.shadowColor = `rgba(70,38,8,${P.shadowAlpha})`;
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = P.shadowOffset;
  ctx.fillStyle = '#8b5a2b';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
  ctx.restore();
  const hex = (c) => `#${c.toString(16).padStart(6, '0')}`;
  ctx.fillStyle = hex(P.border);
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
  // the face: a warm gradient
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + bw, y + bw, w - bw * 2, h - bw * 2, r - bw);
  ctx.clip();
  ctx.fillStyle = lg(ctx, 0, y + bw, 0, y + h - bw, [[0, hex(P.fillTop)], [1, hex(P.fillBottom)]]);
  ctx.fillRect(x, y, w, h);
  // the darker band at the very top, and a light highlight line under it
  ctx.fillStyle = `rgba(${hexRgb(P.topBand)},0.8)`;
  ctx.fillRect(x, y + bw, w, P.topBandHeight);
  ctx.fillStyle = `rgba(255,252,235,${P.highlightAlpha})`;
  ctx.fillRect(x + bw, y + bw + P.topBandHeight, w - bw * 2, 2);
  ctx.restore();
  // the inner lighter line just inside the border
  ctx.strokeStyle = hex(P.innerLine);
  ctx.lineWidth = P.innerLineWidth;
  ctx.beginPath();
  ctx.roundRect(x + bw + P.innerLineWidth / 2, y + bw + P.innerLineWidth / 2, w - 2 * bw - P.innerLineWidth, h - 2 * bw - P.innerLineWidth, r - bw);
  ctx.stroke();
  // rivets along the top band
  if (P.rivets) {
    const n = Math.floor((w - 90) / 60);
    const ry = y + bw + P.topBandHeight / 2;
    for (let i = 0; i <= n; i++) {
      const rx = x + 45 + (i * (w - 90)) / n;
      ctx.fillStyle = hex(P.rivetRim);
      ctx.beginPath();
      ctx.arc(rx, ry, P.rivetRadius * 0.62, 0, TAU);
      ctx.fill();
      ctx.fillStyle = hex(P.rivetColor);
      ctx.beginPath();
      ctx.arc(rx - 0.3, ry - 0.3, P.rivetRadius * 0.42, 0, TAU);
      ctx.fill();
    }
  }
}

// The textures, one at a time (a generator, so they can be spread over frames). A texture
// that already exists is skipped.
export function* arenaTextureSteps(scene) {
  const W = SETTINGS.canvas.width;
  const H = SETTINGS.canvas.height;
  if (!scene.textures.exists('ar-ground')) {
    const { marginX: MX, marginTop: MT, marginBottom: MB } = SETTINGS.phoneFix2.ground;
    makeCanvasTexture(scene, 'ar-ground', W + 2 * MX, H + MT + MB, (c) => drawGround(c, W, H, MX, MT, MB), 1);
    yield;
  }
  ensureSign(scene, SIGN_DEFAULT_W);
  for (const [type, P] of Object.entries(PROPS)) {
    for (let v = 0; v < P.variants; v++) {
      const key = `ar-${type}-${v}`;
      if (scene.textures.exists(key)) continue;
      makeCanvasTexture(scene, key, P.size, P.size, (c) => P.make(c, P.size, v), 2);
      yield;
    }
  }
}

// the wooden sign for a given width (made once per width)
const SIGN_DEFAULT_W = 600;
function ensureSign(scene, pw) {
  const key = `ar-sign-${pw}`;
  if (!scene.textures.exists(key)) {
    const P = SETTINGS.fixPass2.hud.panel;
    makeCanvasTexture(scene, key, pw + SIGN_PAD.x * 2, P.height + SIGN_PAD.top + SIGN_PAD.bottom, (c) => drawSign(c, pw, P.height), 2);
  }
  return key;
}

let lastLayout = -1; // (so the same layout does not come up twice in a row)

export default class Arena {
  constructor(scene) {
    this.scene = scene;
    // make whatever is missing (normally everything was prebuilt)
    for (const _ of arenaTextureSteps(scene));
    // the ground reaches well beyond the 720 x 1400 area, so it fills the whole screen
    const { marginX, marginTop } = SETTINGS.phoneFix2.ground;
    scene.add.image(-marginX, -marginTop, 'ar-ground').setOrigin(0, 0).setDepth(-10);
    // the wooden sign behind the round banner, the timer, the score bar and the percentages (laid out by the scene)
    this.sign = scene.add.image(0, 0, ensureSign(scene, SIGN_DEFAULT_W)).setOrigin(0, 0).setScale(0.5).setDepth(29);
    const L = computeBoardLayout();
    this.layoutSign(L.gridX - SETTINGS.fixPass2.hud.panel.sidePad, SIGN_DEFAULT_W);
    this.props = [];
    this.extras = [];
    this.off = onView(() => this.placeExtras());
    scene.events.once('shutdown', () => this.off());
  }

  // put the sign at x0 with width pw (a texture is made once for each width)
  layoutSign(x0, pw) {
    const P = SETTINGS.fixPass2.hud.panel;
    this.sign.setTexture(ensureSign(this.scene, pw)).setPosition(x0 - SIGN_PAD.x, P.top - SIGN_PAD.top);
    signRect = [x0, P.top, x0 + pw, P.top + P.height];
  }

  // Choose a layout (at random, with small random changes) and put its props down. Called when a
  // match starts, so it stays still during the match and differs from the last one. Props are
  // static images; nothing here runs per frame.
  roll(seed = (Date.now() ^ (Math.random() * 0x7fffffff)) >>> 0) {
    const X = SETTINGS.fixPass2.props;
    const rnd = mulberry32(seed);
    this.seed = seed;
    this.props.forEach((p) => p.destroy());
    this.props = [];
    this.circles = [];
    let li = Math.floor(rnd() * X.layouts.length);
    if (li === lastLayout) li = (li + 1 + Math.floor(rnd() * (X.layouts.length - 1))) % X.layouts.length;
    lastLayout = li;
    this.layoutIndex = li;
    const items = X.layouts[li].map((it) => {
      let out = { ...it, rot: 0 };
      for (let k = 0; k < 4; k++) {
        const cand = {
          ...it,
          x: it.x + (rnd() * 2 - 1) * X.offsetPx,
          y: it.y + (rnd() * 2 - 1) * X.offsetPx,
          scale: it.scale * (1 + (rnd() * 2 - 1) * X.scaleJitter),
          rot: it.type === 'cactus' || it.type === 'tallcactus' || it.type === 'tuft' ? 0 : ((rnd() * 2 - 1) * X.rotationDegrees * Math.PI) / 180,
        };
        if (propFits(cand.type, cand.x, cand.y, cand.scale)) { out = cand; break; }
      }
      return out;
    }).sort((p, q) => p.y - q.y); // back to front
    items.forEach((it) => {
      this.props.push(this.put(it));
      this.circles.push({ x: it.x, y: it.y, r: SETTINGS.fixPass2.props.radius[it.type] * it.scale });
    });
    this.placeExtras();
  }

  put(it) {
    const P = PROPS[it.type];
    const v = (it.variant || 0) % P.variants;
    return this.scene.add.image(it.x, it.y, `ar-${it.type}-${v}`)
      .setOrigin(0.5 - P.off / P.size, 0.5 - P.off / P.size)
      .setScale(it.scale / 2)
      .setRotation(it.rot || 0)
      .setDepth(-9 + it.y / 10000);
  }

  // Extra props where the screen is bigger than the 720 x 1400 area (the side, top and bottom
  // margins), plus a few small ones in the band under the board, so no part of the screen looks
  // empty. Never on the board, the top bar or the hint text. Placed again if the screen's size changes.
  placeExtras() {
    if (!this.circles) return; // (no layout chosen yet)
    const E = SETTINGS.phoneFix2.props;
    this.extras.forEach((p) => p.destroy());
    this.extras = [];
    const rnd = mulberry32((this.seed ^ 0x9e3779b9) >>> 0);
    const placed = [...this.circles];
    const DW = SETTINGS.canvas.width;
    const DH = SETTINGS.canvas.height;
    const margin = Math.max(0, (VIEW.right - VIEW.left) * (VIEW.bottom - VIEW.top) - DW * DH);
    const nMargin = Math.min(E.marginMax, Math.round((margin / 100000) * E.marginPer100kPx2));
    const tryPlace = (n, accept) => {
      let made = 0;
      for (let t = 0; t < n * 40 && made < n; t++) {
        const x = VIEW.left + rnd() * (VIEW.right - VIEW.left);
        const y = VIEW.top + rnd() * (VIEW.bottom - VIEW.top);
        if (!accept(x, y)) continue;
        const type = E.types[(rnd() * E.types.length) | 0];
        const scale = E.sizes[0] + rnd() * (E.sizes[1] - E.sizes[0]);
        const r = SETTINGS.fixPass2.props.radius[type] * scale;
        if (!propFits(type, x, y, scale)) continue;
        if (placed.some((c) => Math.hypot(c.x - x, c.y - y) < c.r + r + E.minGapPx)) continue;
        const rot = type === 'cactus' || type === 'tallcactus' || type === 'tuft' ? 0 : ((rnd() * 2 - 1) * 12 * Math.PI) / 180;
        const it = { type, x, y, scale, variant: (rnd() * 3) | 0, rot };
        this.extras.push(this.put(it));
        placed.push({ x, y, r });
        made++;
      }
    };
    const outside = (x, y) => x < 0 || x > DW || y < 0 || y > DH;
    tryPlace(nMargin, outside); // the margins
    // under the board, and below it on a tall screen: more props for every extra 100 px of height
    const spare = Math.max(0, VIEW.bottom - DH);
    const nBottom = Math.min(E.bottomMax, E.bottomCount + Math.round((spare / 100) * E.bottomPer100px));
    tryPlace(nBottom, (x, y) => y > E.bottomBandTop && x >= VIEW.left && x <= VIEW.right);
  }
}
