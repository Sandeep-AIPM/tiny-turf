// Power-up pickups, drawn in code in a chunky, glossy, 3D-looking style: a light top
// edge, a darker underside, a soft drop shadow (separate texture) and a gentle bob
// (done by the pickup manager). Our own designs, inspired by the reference sheet;
// none of the reference images is used or shipped.
import { SETTINGS } from './settings.js';
import { mix, makeCanvasTexture, RENDER_SCALE } from './art.js';

export const PU_BOX = 112; // logical size of every pickup texture
// Pickups are drawn 15% larger (polishPass.pickupScale), so the textures are re-rendered at that
// larger pixel size and stay crisp (the picture is shown at 1:1 of the larger render).
export const PU_RENDER = RENDER_SCALE * SETTINGS.polishPass.pickupScale;

const BLACK = 0x000000;
const WHITE = 0xffffff;
const css = (c, a = 1) => `rgba(${c.r},${c.g},${c.b},${a})`;
const shade = (hex, t, target = BLACK, a = 1) => css(mix(hex, target, t), a);

function vGrad(ctx, y0, y1, stops) {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  stops.forEach(([o, c]) => g.addColorStop(o, c));
  return g;
}
function hGrad(ctx, x0, x1, stops) {
  const g = ctx.createLinearGradient(x0, 0, x1, 0);
  stops.forEach(([o, c]) => g.addColorStop(o, c));
  return g;
}

// A polygon with softly rounded corners.
function roundedPoly(ctx, pts, r) {
  ctx.beginPath();
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i + n - 1) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const d1 = Math.hypot(p1.x - p0.x, p1.y - p0.y);
    const d2 = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const a = Math.min(r, d1 / 2, d2 / 2);
    const sx = p1.x + ((p0.x - p1.x) / d1) * a;
    const sy = p1.y + ((p0.y - p1.y) / d1) * a;
    const ex = p1.x + ((p2.x - p1.x) / d2) * a;
    const ey = p1.y + ((p2.y - p1.y) / d2) * a;
    if (i === 0) ctx.moveTo(sx, sy);
    else ctx.lineTo(sx, sy);
    ctx.quadraticCurveTo(p1.x, p1.y, ex, ey);
  }
  ctx.closePath();
}

function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// The shared 3D look. `pathFn` draws the silhouette path. The shape is stacked
// downward in a darker colour (the underside), then filled in a light colour, then
// the body gradient is laid over it shifted down a little, leaving a light sliver
// along every upper edge.
function raised(ctx, pathFn, { depth = 6, under, light, top, bottom, y0, y1, edge = 2.6 }) {
  ctx.fillStyle = under;
  for (let d = depth; d >= 1; d -= 1) {
    ctx.save();
    ctx.translate(0, d);
    pathFn();
    ctx.fill();
    ctx.restore();
  }
  pathFn();
  ctx.fillStyle = light;
  ctx.fill();
  ctx.save();
  pathFn();
  ctx.clip();
  ctx.translate(0, edge);
  pathFn();
  ctx.fillStyle = vGrad(ctx, y0, y1, [[0, top], [1, bottom]]);
  ctx.fill();
  ctx.restore();
}

function gloss(ctx, x, y, rx, ry, rot = -0.5, a = 0.55) {
  ctx.fillStyle = `rgba(255,255,255,${a})`;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
  ctx.fill();
}

// ── GROW: glass flask, teal liquid, cork, tag with a plus ───────────────────
function drawGrow(ctx) {
  const teal = SETTINGS.colors.powerUps.grow;
  const cx = 50;
  const cy = 66;
  const R = 30;

  // string behind the tag, then the flask glass
  const flask = () => { ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); };
  raised(ctx, flask, {
    depth: 6, under: shade(teal, 0.5), light: 'rgba(255,255,255,0.95)',
    top: 'rgba(222,252,248,1)', bottom: shade(teal, 0.55, WHITE), y0: cy - R, y1: cy + R,
  });

  // neck + flange
  const neck = () => roundRectPath(ctx, 41, 28, 18, 18, 3);
  raised(ctx, neck, { depth: 3, under: shade(teal, 0.45), light: 'rgba(255,255,255,0.95)', top: 'rgba(224,250,246,1)', bottom: shade(teal, 0.5, WHITE), y0: 28, y1: 46, edge: 1.5 });
  const flange = () => roundRectPath(ctx, 36, 23, 28, 9, 4);
  raised(ctx, flange, { depth: 3, under: shade(teal, 0.4), light: '#ffffff', top: '#effcfa', bottom: shade(teal, 0.45, WHITE), y0: 23, y1: 32, edge: 1.5 });

  // liquid inside the flask
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, R - 3.5, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = vGrad(ctx, cy - 6, cy + R, [[0, shade(teal, 0.25, WHITE)], [0.45, css(mix(teal, WHITE, 0))], [1, shade(teal, 0.38)]]);
  ctx.fillRect(cx - R, cy - 8, R * 2, R * 2);
  ctx.fillStyle = shade(teal, 0.55, WHITE, 0.9); // liquid surface
  ctx.beginPath();
  ctx.ellipse(cx, cy - 8, R - 4, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  gloss(ctx, cx - 14, cy - 2, 5, 12, 0.35, 0.55); // glass highlight
  gloss(ctx, cx - 6, cy - 20, 3.5, 2.2, -0.4, 0.8);

  // cork
  const cork = () => roundRectPath(ctx, 40, 6, 20, 19, 5);
  raised(ctx, cork, { depth: 3, under: '#7a4a1e', light: '#e9b377', top: '#d89a57', bottom: '#b9783a', y0: 6, y1: 25, edge: 2 });

  // string loop + tag with a plus
  ctx.strokeStyle = '#a8662a';
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.ellipse(50, 47, 11, 4.5, 0, 0, Math.PI * 2);
  ctx.stroke();
  const tx = 70;
  const ty = 74;
  const tag = () => { ctx.beginPath(); ctx.arc(tx, ty, 15, 0, Math.PI * 2); };
  raised(ctx, tag, { depth: 4, under: '#a58a5a', light: '#fff3d4', top: '#f6e2b6', bottom: '#dcc08a', y0: ty - 15, y1: ty + 15, edge: 2 });
  const plus = () => {
    roundRectPath(ctx, tx - 3.6, ty - 9, 7.2, 18, 2.5);
    ctx.moveTo(tx - 9, ty - 3.6);
    ctx.lineTo(tx - 9, ty + 3.6);
  };
  const plusV = () => roundRectPath(ctx, tx - 3.6, ty - 9, 7.2, 18, 2.5);
  const plusH = () => roundRectPath(ctx, tx - 9, ty - 3.6, 18, 7.2, 2.5);
  void plus;
  for (const p of [plusV, plusH]) {
    ctx.save();
    p();
    ctx.fillStyle = shade(teal, 0.5);
    ctx.translate(0, 1.6);
    p();
    ctx.fill();
    ctx.restore();
    p();
    ctx.fillStyle = vGrad(ctx, ty - 9, ty + 9, [[0, shade(teal, 0.15, WHITE)], [1, css(mix(teal, BLACK, 0.15))]]);
    ctx.fill();
  }
}

// ── SPEED: indigo and gold rocket ───────────────────────────────────────────
function drawSpeed(ctx) {
  const indigo = SETTINGS.colors.powerUps.speed;
  const goldTop = '#ffe27a';
  const goldBot = '#e0a012';
  const goldDark = '#8a5a08';

  // flame
  const flame = () => {
    ctx.beginPath();
    ctx.moveTo(45, 84);
    ctx.quadraticCurveTo(44, 100, 56, 110);
    ctx.quadraticCurveTo(68, 100, 67, 84);
    ctx.closePath();
  };
  flame();
  ctx.fillStyle = vGrad(ctx, 84, 110, [[0, '#fff3b0'], [0.5, '#ffd24a'], [1, '#f2a516']]);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(51, 86);
  ctx.quadraticCurveTo(50, 97, 56, 103);
  ctx.quadraticCurveTo(62, 97, 61, 86);
  ctx.closePath();
  ctx.fillStyle = '#fffbe0';
  ctx.fill();

  // fins
  for (const s of [-1, 1]) {
    const fin = () => {
      ctx.beginPath();
      ctx.moveTo(56 + s * 16, 62);
      ctx.quadraticCurveTo(56 + s * 30, 70, 56 + s * 31, 90);
      ctx.lineTo(56 + s * 16, 82);
      ctx.closePath();
    };
    raised(ctx, fin, { depth: 4, under: goldDark, light: '#fff4b8', top: goldTop, bottom: goldBot, y0: 62, y1: 90, edge: 2 });
  }

  // body
  const body = () => roundRectPath(ctx, 40, 38, 32, 46, 7);
  raised(ctx, body, {
    depth: 6, under: shade(indigo, 0.55), light: shade(indigo, 0.55, WHITE),
    top: shade(indigo, 0.28, WHITE), bottom: css(mix(indigo, BLACK, 0.1)), y0: 38, y1: 84, edge: 2.6,
  });
  ctx.fillStyle = 'rgba(255,255,255,0.22)'; // cylinder highlight
  roundRectPath(ctx, 46, 44, 6, 34, 3);
  ctx.fill();

  // window
  ctx.beginPath();
  ctx.arc(56, 58, 8.5, 0, Math.PI * 2);
  ctx.fillStyle = vGrad(ctx, 49, 67, [[0, goldTop], [1, goldBot]]);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(56, 58, 5.8, 0, Math.PI * 2);
  ctx.fillStyle = vGrad(ctx, 52, 64, [[0, '#e8f6ff'], [1, '#7fb4e8']]);
  ctx.fill();
  gloss(ctx, 54, 55.5, 2, 1.3, -0.5, 0.9);

  // gold band at the tail
  const band = () => roundRectPath(ctx, 37, 77, 38, 9, 4);
  raised(ctx, band, { depth: 3, under: goldDark, light: '#fff4b8', top: goldTop, bottom: goldBot, y0: 77, y1: 86, edge: 1.6 });

  // gold nose cone
  const cone = () => {
    ctx.beginPath();
    ctx.moveTo(38, 42);
    ctx.quadraticCurveTo(40, 18, 56, 4);
    ctx.quadraticCurveTo(72, 18, 74, 42);
    ctx.quadraticCurveTo(56, 48, 38, 42);
    ctx.closePath();
  };
  raised(ctx, cone, { depth: 4, under: goldDark, light: '#fffbd0', top: goldTop, bottom: goldBot, y0: 4, y1: 46, edge: 2.4 });
  gloss(ctx, 50, 24, 3, 9, 0.35, 0.6);
}

// ── SHIELD: steel rim, navy and cream quarters ──────────────────────────────
function drawShield(ctx) {
  const navy = SETTINGS.colors.powerUps.shield;
  const path = () => {
    ctx.beginPath();
    ctx.moveTo(14, 22);
    ctx.quadraticCurveTo(56, 6, 98, 22);
    ctx.lineTo(98, 54);
    ctx.quadraticCurveTo(98, 84, 56, 104);
    ctx.quadraticCurveTo(14, 84, 14, 54);
    ctx.closePath();
  };
  raised(ctx, path, {
    depth: 7, under: '#4b535c', light: '#f1f4f7',
    top: '#cfd5dc', bottom: '#8d96a0', y0: 8, y1: 104, edge: 2.6,
  });

  // inner face, inset
  const inner = () => {
    ctx.save();
    ctx.translate(56, 58);
    ctx.scale(0.76, 0.76);
    ctx.translate(-56, -58);
    path();
    ctx.restore();
  };
  ctx.save();
  inner();
  ctx.clip();
  const quarters = [
    [0, 0, 56, 60, navy, true],
    [56, 0, 60, 60, '#f4ead0', false],
    [0, 60, 56, 50, '#f4ead0', false],
    [56, 60, 60, 50, navy, true],
  ];
  for (const [x, y, w, h, c, dark] of quarters) {
    ctx.fillStyle = typeof c === 'number'
      ? vGrad(ctx, y, y + h, [[0, shade(c, 0.2, WHITE)], [1, css(mix(c, BLACK, 0.12))]])
      : vGrad(ctx, y, y + h, [[0, '#fff8e4'], [1, '#e7d6aa']]);
    ctx.fillRect(x, y, w, h);
    void dark;
  }
  ctx.strokeStyle = shade(navy, 0.45);
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(56, 12);
  ctx.lineTo(56, 104);
  ctx.moveTo(14, 60);
  ctx.lineTo(98, 60);
  ctx.stroke();
  ctx.restore();
  gloss(ctx, 30, 36, 3, 11, 0.45, 0.45);
}

// ── PAINT BUCKET: tipped slate bucket spilling hot-pink paint ───────────────
function drawBucket(ctx) {
  const pink = SETTINGS.colors.powerUps.paintBucket;
  const slate = 0x4b5a6d;

  // puddle
  const puddle = () => {
    ctx.beginPath();
    ctx.moveTo(14, 96);
    ctx.bezierCurveTo(10, 88, 30, 86, 40, 90);
    ctx.bezierCurveTo(58, 84, 84, 86, 96, 94);
    ctx.bezierCurveTo(104, 100, 92, 106, 76, 105);
    ctx.bezierCurveTo(60, 108, 44, 108, 30, 105);
    ctx.bezierCurveTo(18, 104, 12, 101, 14, 96);
    ctx.closePath();
  };
  raised(ctx, puddle, { depth: 3, under: shade(pink, 0.45), light: shade(pink, 0.55, WHITE), top: shade(pink, 0.15, WHITE), bottom: css(mix(pink, BLACK, 0.05)), y0: 84, y1: 108, edge: 1.8 });
  ctx.beginPath();
  ctx.arc(88, 108, 3.2, 0, Math.PI * 2);
  ctx.fillStyle = css(mix(pink, BLACK, 0.05));
  ctx.fill();
  gloss(ctx, 40, 94, 6, 1.8, 0, 0.6);

  ctx.save();
  ctx.translate(56, 60);
  ctx.rotate(-0.2);
  ctx.translate(-56, -60);

  // handle (behind)
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#6c7682';
  ctx.lineWidth = 6.5;
  ctx.beginPath();
  ctx.moveTo(26, 44);
  ctx.quadraticCurveTo(54, -6, 86, 44);
  ctx.stroke();
  ctx.strokeStyle = '#b3bcc6';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(28, 40);
  ctx.quadraticCurveTo(54, -2, 80, 38);
  ctx.stroke();

  // bucket body
  const body = () => {
    ctx.beginPath();
    ctx.moveTo(26, 42);
    ctx.lineTo(86, 42);
    ctx.lineTo(77, 90);
    ctx.quadraticCurveTo(56, 98, 35, 90);
    ctx.closePath();
  };
  raised(ctx, body, { depth: 5, under: shade(slate, 0.55), light: shade(slate, 0.5, WHITE), top: shade(slate, 0.22, WHITE), bottom: css(mix(slate, BLACK, 0.18)), y0: 42, y1: 96, edge: 2.2 });
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  roundRectPath(ctx, 34, 48, 6, 36, 3);
  ctx.fill();

  // rim with paint inside
  ctx.fillStyle = vGrad(ctx, 34, 52, [[0, '#d7dde4'], [1, '#8c96a1']]);
  ctx.beginPath();
  ctx.ellipse(56, 43, 32, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = shade(slate, 0.45);
  ctx.beginPath();
  ctx.ellipse(56, 44, 27, 7.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = vGrad(ctx, 38, 50, [[0, shade(pink, 0.2, WHITE)], [1, shade(pink, 0)]]);
  ctx.beginPath();
  ctx.ellipse(56, 45, 25, 6.2, 0, 0, Math.PI * 2);
  ctx.fill();
  gloss(ctx, 46, 43, 6, 1.4, 0, 0.7);

  // drip over the front lip
  const drip = () => {
    ctx.beginPath();
    ctx.moveTo(60, 47);
    ctx.lineTo(72, 47);
    ctx.lineTo(70, 66);
    ctx.arc(66, 66, 4.6, 0, Math.PI);
    ctx.lineTo(62, 56);
    ctx.closePath();
  };
  drip();
  ctx.fillStyle = vGrad(ctx, 47, 72, [[0, shade(pink, 0.15, WHITE)], [1, shade(pink, 0)]]);
  ctx.fill();
  gloss(ctx, 64, 55, 1.4, 4.5, 0, 0.6);
  ctx.restore();
}

// ── ARROW: a flat double-headed arrow drawn as a raised block, at any angle ─
// Drawn per pickup so the underside always points straight down the screen.
export function createArrowTexture(scene, key, angle) {
  const crimson = SETTINGS.colors.powerUps.arrow;
  makeCanvasTexture(scene, key, PU_BOX, PU_BOX, (ctx) => {
    const local = [
      [52, 0], [18, -27], [18, -11], [-18, -11], [-18, -27], [-52, 0],
      [-18, 27], [-18, 11], [18, 11], [18, 27],
    ];
    const ca = Math.cos(angle);
    const sa = Math.sin(angle);
    const pts = local.map(([x, y]) => ({ x: 56 + x * ca - y * sa, y: 52 + x * sa + y * ca }));
    const path = () => roundedPoly(ctx, pts, 5);
    raised(ctx, path, {
      depth: 8, under: shade(crimson, 0.55), light: shade(crimson, 0.6, WHITE),
      top: shade(crimson, 0.22, WHITE), bottom: css(mix(crimson, BLACK, 0.12)), y0: 20, y1: 84, edge: 2.8,
    });
  }, PU_RENDER);
}

export function createPowerUpTextures(scene) {
  makeCanvasTexture(scene, 'pu-grow', PU_BOX, PU_BOX, drawGrow, PU_RENDER);
  makeCanvasTexture(scene, 'pu-speed', PU_BOX, PU_BOX, drawSpeed, PU_RENDER);
  makeCanvasTexture(scene, 'pu-shield', PU_BOX, PU_BOX, drawShield, PU_RENDER);
  makeCanvasTexture(scene, 'pu-paintBucket', PU_BOX, PU_BOX, drawBucket, PU_RENDER);
  // soft drop shadow shared by all pickups
  makeCanvasTexture(scene, 'pu-shadow', 90, 34, (ctx) => {
    ctx.translate(45, 17);
    ctx.scale(1, 0.38);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 44);
    g.addColorStop(0, 'rgba(60,35,10,0.45)');
    g.addColorStop(0.6, 'rgba(60,35,10,0.22)');
    g.addColorStop(1, 'rgba(60,35,10,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 44, 0, Math.PI * 2);
    ctx.fill();
  });
}
