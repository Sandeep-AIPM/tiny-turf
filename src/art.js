// All visuals are drawn in code. Nothing from the reference images is shipped.
import { SETTINGS } from './settings.js';
import { drawAccessory } from './slimeAccessories.js';
import { drawFace } from './slimeFace.js';

// ── colour helpers ───────────────────────────────────────────────────────────
export function hexToRgb(hex) {
  return { r: (hex >> 16) & 255, g: (hex >> 8) & 255, b: hex & 255 };
}
export function mix(hex, target, t) {
  const a = hexToRgb(hex);
  const b = hexToRgb(target);
  return {
    r: Math.round(a.r + (b.r - a.r) * t),
    g: Math.round(a.g + (b.g - a.g) * t),
    b: Math.round(a.b + (b.b - a.b) * t),
  };
}
const css = (c, a = 1) => `rgba(${c.r},${c.g},${c.b},${a})`;
const WHITE = 0xffffff;
const BLACK = 0x000000;

// The slime radius in whole pixels. Everything that depends on slime size (drawing,
// collision circle, smooth brush width) reads it from here, so they cannot drift apart.
export function slimeRadiusPx(L) {
  return Math.round(L.tile * SETTINGS.slime.radiusTiles);
}

// ── board geometry (shared by drawing and by the physics bounds) ─────────────
export function computeBoardLayout() {
  const { width } = SETTINGS.canvas;
  const { gridWidth, gridHeight, tilePx, topY, rimThickness } = SETTINGS.board;
  const tile = tilePx;
  const gridW = tile * gridWidth;
  const gridH = tile * gridHeight;
  const gridX = Math.round((width - gridW) / 2);
  const gridY = topY + rimThickness;
  return {
    cols: gridWidth, // tiles across
    rows: gridHeight, // tiles down
    tile,
    gridX,
    gridY,
    gridW,
    gridH,
    rim: rimThickness,
    // Outer edge of the rim
    outerX: gridX - rimThickness,
    outerY: gridY - rimThickness,
    outerW: gridW + rimThickness * 2,
    outerH: gridH + rimThickness * 2,
  };
}

// ── board: sand tiles + rim wall ─────────────────────────────────────────────
// The rim is drawn OUTSIDE the grid rectangle, and the physics world bounds are
// exactly the grid rectangle, so the visible wall IS the collider.
export function drawBoard(scene, L) {
  const c = SETTINGS.colors;
  const g = scene.add.graphics();

  // The rim is a raised sandstone wall seen from above: a soft shadow on the ground to its lower
  // right, a darker outer face along the outside, then the lit flat top (light from the upper
  // left), with faint block joints and slightly lighter corner blocks. Its inner edge is the
  // grid rectangle, exactly as before, so the wall is still the collider.
  const A = SETTINGS.polishPass.arena;
  const R = 14;
  const fd = A.wallFaceDepth;
  // soft outer shadow, to the lower right
  for (let i = 0; i < 9; i++) {
    g.fillStyle(0x6a4010, A.wallShadow / 9 * (1 - i / 11));
    g.fillRoundedRect(L.outerX + 4 + i * 1.2 - 4, L.outerY + 10 + i * 1.2 - 4, L.outerW + 8 + i * 1.5, L.outerH + 8 + i * 1.5, R + 6 + i);
  }
  // the outer face (what you see of the wall's side, mostly along the bottom and right)
  g.fillStyle(A.wallFace, 1);
  g.fillRoundedRect(L.outerX + 2, L.outerY + fd, L.outerW, L.outerH, R);
  // the lit top
  g.fillStyle(A.wallTop, 1);
  g.fillRoundedRect(L.outerX, L.outerY, L.outerW, L.outerH, R);
  // light edge on the upper left, darker edge on the lower right
  g.lineStyle(2.5, 0xfff0c8, 0.75);
  g.beginPath();
  g.moveTo(L.outerX + 1.5, L.outerY + L.outerH - R);
  g.lineTo(L.outerX + 1.5, L.outerY + R);
  g.arc(L.outerX + R, L.outerY + R, R - 1.5, Math.PI, Math.PI * 1.5);
  g.lineTo(L.outerX + L.outerW - R, L.outerY + 1.5);
  g.strokePath();
  g.lineStyle(2, 0xa87a3c, 0.55);
  g.beginPath();
  g.moveTo(L.outerX + L.outerW - 1, L.outerY + R);
  g.lineTo(L.outerX + L.outerW - 1, L.outerY + L.outerH - R);
  g.arc(L.outerX + L.outerW - R, L.outerY + L.outerH - R, R - 1, 0, Math.PI / 2);
  g.lineTo(L.outerX + R, L.outerY + L.outerH - 1);
  g.strokePath();
  // faint block joints across the wall top (every ~two tiles), and four corner blocks
  const rimT = L.rim;
  g.lineStyle(1.5, 0xb88a48, 0.35);
  for (let x = L.gridX + 70; x < L.gridX + L.gridW - 40; x += 70) {
    g.lineBetween(x, L.outerY + 3, x, L.gridY - 3);
    g.lineBetween(x + 35, L.gridY + L.gridH + 3, x + 35, L.outerY + L.outerH - 3);
  }
  for (let y = L.gridY + 70; y < L.gridY + L.gridH - 40; y += 70) {
    g.lineBetween(L.outerX + 3, y, L.gridX - 3, y);
    g.lineBetween(L.gridX + L.gridW + 3, y + 35, L.outerX + L.outerW - 3, y + 35);
  }
  if (A.cornerBlocks) {
    for (const [cx, cy] of [[L.outerX, L.outerY], [L.gridX + L.gridW, L.outerY], [L.outerX, L.gridY + L.gridH], [L.gridX + L.gridW, L.gridY + L.gridH]]) {
      g.fillStyle(0xf2d9a0, 0.9);
      g.fillRoundedRect(cx + 2, cy + 2, rimT - 4, rimT - 4, 6);
      g.lineStyle(1.5, 0xb88a48, 0.5);
      g.strokeRoundedRect(cx + 2, cy + 2, rimT - 4, rimT - 4, 6);
    }
  }

  g.setDepth(0);

  // Blocky mode floor: soft two-tone checker.
  const checker = scene.add.graphics().setDepth(0.1);
  for (let row = 0; row < L.rows; row++) {
    for (let col = 0; col < L.cols; col++) {
      checker.fillStyle((row + col) % 2 === 0 ? c.sandLight : c.sandDark, 1);
      checker.fillRect(L.gridX + col * L.tile, L.gridY + row * L.tile, L.tile, L.tile);
    }
  }

  // Smooth mode floor: plain sand, no checker.
  const plain = scene.add.graphics().setDepth(0.1).setVisible(false);
  plain.fillStyle(c.sandLight, 1);
  plain.fillRect(L.gridX, L.gridY, L.gridW, L.gridH);

  return { rim: g, checker, plain };
}

// Grid lines, inner wall shadow and the crisp collider edge. Drawn ABOVE the
// paint layer so painted tiles still show the faint grid.
export function drawBoardOverlay(scene, L) {
  const c = SETTINGS.colors;

  // faint grid lines (blocky mode only)
  const lines = scene.add.graphics().setDepth(2);
  lines.lineStyle(1, c.gridLine, c.gridLineAlpha);
  for (let i = 0; i <= L.cols; i++) {
    lines.lineBetween(L.gridX + i * L.tile, L.gridY, L.gridX + i * L.tile, L.gridY + L.gridH);
  }
  for (let i = 0; i <= L.rows; i++) {
    lines.lineBetween(L.gridX, L.gridY + i * L.tile, L.gridX + L.gridW, L.gridY + i * L.tile);
  }

  const g = scene.add.graphics();

  // inner shadow just inside the wall, so the sand reads as recessed
  // (the raised rim throws its shadow down-right, so the top and left edges are the shaded ones;
  // the bottom and right inner edges catch a little light)
  const F = SETTINGS.artPass.floor;
  const depth = 14;
  for (let i = 0; i < depth; i++) {
    const a = SETTINGS.polishPass.arena.innerShadow * Math.pow(1 - i / depth, 1.6);
    g.fillStyle(0x8a5a1c, a);
    g.fillRect(L.gridX, L.gridY + i, L.gridW, 1);           // top
    g.fillRect(L.gridX + i, L.gridY, 1, L.gridH);           // left
    g.fillStyle(0x8a5a1c, a * 0.3);
    g.fillRect(L.gridX, L.gridY + L.gridH - 1 - i, L.gridW, 1); // bottom
    g.fillRect(L.gridX + L.gridW - 1 - i, L.gridY, 1, L.gridH); // right
  }
  g.fillStyle(0xfff4d6, F.rimHighlight * 0.5);
  g.fillRect(L.gridX, L.gridY + L.gridH - 2, L.gridW, 2);       // lit lip, bottom
  g.fillRect(L.gridX + L.gridW - 2, L.gridY, 2, L.gridH);       // lit lip, right
  // crisp line exactly on the collider edge
  g.lineStyle(2, c.rimShadow, 0.9);
  g.strokeRect(L.gridX, L.gridY, L.gridW, L.gridH);

  g.setDepth(2);
  return { lines, frame: g };
}

// ── desert floor ─────────────────────────────────────────────────────────────
// Warm pale sand: a soft diagonal colour wash with very gentle large-scale variation, fine
// grain, a few long soft wind ripples (mostly diagonal), and some pebbles with tiny shadows,
// kept away from the four start spots and the centre. Drawn once into a texture. Paint
// always covers it and it stays low-contrast, so every paint colour reads clearly. The
// smooth floor is opaque (it replaces the plain sand); a grain-only layer is also made for
// blocky mode, which keeps its checker.
// Draw the floor textures (heavy, so it can be done ahead of time during the start screen).
export function prebuildFloor(scene, L) {
  if (scene.textures.exists('smooth-floor') && scene.textures.exists('blocky-grain')) return;
  const F = SETTINGS.artPass.floor;
  const sc = 1.5;
  const w = Math.ceil(L.gridW * sc);
  const h = Math.ceil(L.gridH * sc);
  const hex = (c) => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
  const A = hex(F.sandA);
  const B = hex(F.sandB);
  const rnd = mulberry32(20261125);
  const between = (a, b) => a + Math.floor(rnd() * (b - a + 1));

  const grain = (ctx, alpha) => {
    for (let i = 0; i < F.grainDots; i++) {
      const x = rnd() * w;
      const y = rnd() * h;
      const s = (rnd() < 0.12 ? 1.8 : 1) * sc * 0.75;
      const a = alpha * (0.5 + rnd());
      ctx.fillStyle = rnd() < 0.6 ? `rgba(150,105,50,${a})` : `rgba(255,250,230,${a})`;
      ctx.fillRect(x, y, s, s);
    }
  };

  // ── smooth-mode floor ──
  if (scene.textures.exists('smooth-floor')) scene.textures.remove('smooth-floor');
  const tex = scene.textures.createCanvas('smooth-floor', w, h);
  const ctx = tex.getContext();
  const wash = ctx.createLinearGradient(0, 0, w, h);
  wash.addColorStop(0, `rgb(${A})`);
  wash.addColorStop(1, `rgb(${B})`);
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, w, h);
  // very soft large patches of lighter and darker sand (about the "variation" strength)
  for (let i = 0; i < F.blotches; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    const r = (70 + rnd() * 110) * sc;
    const dark = rnd() < 0.5;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const c = dark ? '176,124,58' : '255,248,224';
    g.addColorStop(0, `rgba(${c},${F.variation})`);
    g.addColorStop(1, `rgba(${c},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // long soft wind ripples: a slightly darker line with a faint lighter one beside it,
  // fading out at both ends, mostly running diagonally
  ctx.lineCap = 'round';
  for (let i = 0; i < F.rippleCount; i++) {
    const len = (0.35 + rnd() * 0.5) * w;
    const ang = -(0.35 + rnd() * 0.35) + (rnd() < 0.2 ? 0.9 : 0);
    const cx = rnd() * w;
    const cy = rnd() * h;
    const x0 = cx - Math.cos(ang) * len * 0.5;
    const y0 = cy - Math.sin(ang) * len * 0.5;
    const x1 = cx + Math.cos(ang) * len * 0.5;
    const y1 = cy + Math.sin(ang) * len * 0.5;
    const bend = (rnd() - 0.5) * 40 * sc;
    for (const [dy, col, a, lw] of [[0, '170,118,52', F.rippleAlpha, 4.5 * sc], [5 * sc, '255,246,220', F.rippleAlpha * 0.8, 2.5 * sc]]) {
      const g = ctx.createLinearGradient(x0, y0, x1, y1);
      g.addColorStop(0, `rgba(${col},0)`);
      g.addColorStop(0.25, `rgba(${col},${a})`);
      g.addColorStop(0.75, `rgba(${col},${a})`);
      g.addColorStop(1, `rgba(${col},0)`);
      ctx.strokeStyle = g;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(x0, y0 + dy);
      ctx.quadraticCurveTo(cx + bend, cy + bend * 0.4 + dy, x1, y1 + dy);
      ctx.stroke();
    }
  }
  grain(ctx, F.grainAlpha);

  // pebbles: away from the start corners and the middle, each with a tiny shadow
  const off = (SETTINGS.slime.startTileFromCorner + 0.5) * L.tile;
  const spots = [
    [off, off], [L.gridW - off, off], [off, L.gridH - off], [L.gridW - off, L.gridH - off], [L.gridW / 2, L.gridH / 2],
  ];
  const keep = [F.pebbleKeepFromCornerTiles * L.tile, F.pebbleKeepFromCornerTiles * L.tile, F.pebbleKeepFromCornerTiles * L.tile, F.pebbleKeepFromCornerTiles * L.tile, F.pebbleKeepFromCentreTiles * L.tile];
  const n = between(F.pebbles[0], F.pebbles[1]);
  let placed = 0;
  for (let tries = 0; tries < 400 && placed < n; tries++) {
    const gx = 18 + rnd() * (L.gridW - 36);
    const gy = 18 + rnd() * (L.gridH - 36);
    if (spots.some((p, i) => Math.hypot(gx - p[0], gy - p[1]) < keep[i])) continue;
    placed++;
    const x = gx * sc;
    const y = gy * sc;
    const rw = ((F.pebbleSizePx[0] + rnd() * (F.pebbleSizePx[1] - F.pebbleSizePx[0])) / 2) * sc;
    const rh = rw * (0.6 + rnd() * 0.22);
    const rot = rnd() * Math.PI;
    const a = F.pebbleAlpha;
    const warm = rnd() < 0.6;
    ctx.fillStyle = `rgba(110,72,32,${0.28 * a})`;
    ctx.beginPath();
    ctx.ellipse(x + rw * 0.28, y + rh * 0.55, rw * 1.05, rh * 0.85, rot, 0, Math.PI * 2);
    ctx.fill();
    const g = ctx.createLinearGradient(x - rw * 0.4, y - rh, x + rw * 0.4, y + rh);
    if (warm) {
      g.addColorStop(0, `rgba(226,190,140,${a})`);
      g.addColorStop(1, `rgba(150,108,66,${a})`);
    } else {
      g.addColorStop(0, `rgba(214,206,190,${a})`);
      g.addColorStop(1, `rgba(140,128,112,${a})`);
    }
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y, rw, rh, rot, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(255,255,255,${0.4 * a})`;
    ctx.beginPath();
    ctx.ellipse(x - rw * 0.28, y - rh * 0.32, rw * 0.3, rh * 0.2, rot, 0, Math.PI * 2);
    ctx.fill();
  }
  tex.refresh();

  // ── blocky-mode floor: only the grain, laid over the checker ──
  if (scene.textures.exists('blocky-grain')) scene.textures.remove('blocky-grain');
  const gtex = scene.textures.createCanvas('blocky-grain', w, h);
  grain(gtex.getContext(), F.blockyGrainAlpha);
  gtex.refresh();

}

export function createSmoothFloor(scene, L) {
  prebuildFloor(scene, L); // (a no-op if it was already built)
  const image = scene.add
    .image(L.gridX, L.gridY, 'smooth-floor')
    .setOrigin(0, 0)
    .setDisplaySize(L.gridW, L.gridH)
    .setDepth(0.15)
    .setVisible(false);
  image.grain = scene.add
    .image(L.gridX, L.gridY, 'blocky-grain')
    .setOrigin(0, 0)
    .setDisplaySize(L.gridW, L.gridH)
    .setDepth(0.12);
  return image;
}

// ── splash textures ──────────────────────────────────────────────────────────
// White flat blobs (tinted to the player's colour at use): a lumpy body, a few
// tendrils with round tips, and one loose droplet, like the splatter reference.
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const SPLAT_VARIANTS = 3;
export const SPLAT_SIZE = 96; // logical px of each splat texture

export function createSplashTextures(scene) {
  const size = SPLAT_SIZE;
  for (let v = 0; v < SPLAT_VARIANTS; v++) {
    const rnd = mulberry32(1234 + v * 977);
    makeCanvasTexture(scene, `splat-${v}`, size, size, (ctx) => {
      const c = size / 2;
      ctx.fillStyle = '#ffffff';

      // lumpy body: smooth closed curve through noisy radii
      const n = 9;
      const pts = [];
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + rnd() * 0.3;
        const r = size * (0.2 + rnd() * 0.1);
        pts.push({ x: c + Math.cos(a) * r, y: c + Math.sin(a) * r });
      }
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const p0 = pts[i];
        const p1 = pts[(i + 1) % n];
        const mx = (p0.x + p1.x) / 2;
        const my = (p0.y + p1.y) / 2;
        if (i === 0) ctx.moveTo(mx, my);
        else ctx.quadraticCurveTo(p0.x, p0.y, mx, my);
      }
      ctx.quadraticCurveTo(pts[0].x, pts[0].y, (pts[0].x + pts[1].x) / 2, (pts[0].y + pts[1].y) / 2);
      ctx.closePath();
      ctx.fill();

      // tendrils with round tips
      const arms = 3 + Math.floor(rnd() * 2);
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#ffffff';
      for (let i = 0; i < arms; i++) {
        const a = rnd() * Math.PI * 2;
        const len = size * (0.3 + rnd() * 0.14);
        const w = size * (0.05 + rnd() * 0.04);
        const ex = c + Math.cos(a) * len;
        const ey = c + Math.sin(a) * len;
        ctx.lineWidth = w;
        ctx.beginPath();
        ctx.moveTo(c + Math.cos(a) * size * 0.15, c + Math.sin(a) * size * 0.15);
        ctx.lineTo(ex, ey);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(ex, ey, w * 0.95, 0, Math.PI * 2);
        ctx.fill();
      }

      // one detached droplet
      const da = rnd() * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(c + Math.cos(da) * size * 0.42, c + Math.sin(da) * size * 0.42, size * 0.04, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  makeCanvasTexture(scene, 'droplet', 16, 16, (ctx) => {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(8, 8, 6, 0, Math.PI * 2);
    ctx.fill();
  });
}

// ── slime textures ───────────────────────────────────────────────────────────
const RENDER_SCALE = 3; // textures are drawn at 3x and displayed scaled down, so they stay crisp

export function makeCanvasTexture(scene, key, w, h, draw, scale = RENDER_SCALE) {
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const tex = scene.textures.createCanvas(key, Math.ceil(w * scale), Math.ceil(h * scale));
  const ctx = tex.getContext();
  ctx.scale(scale, scale);
  draw(ctx);
  tex.refresh();
  return tex;
}

function squirclePath(ctx, cx, cy, rx, ry, n = 2.6) {
  ctx.beginPath();
  const steps = 96;
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    const ct = Math.cos(t);
    const st = Math.sin(t);
    const x = cx + rx * Math.sign(ct) * Math.pow(Math.abs(ct), 2 / n);
    const y = cy + ry * Math.sign(st) * Math.pow(Math.abs(st), 2 / n);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

// One shared base shape; only the colour changes. Returns the logical (display) size.
export function createSlimeTexture(scene, key, color, radius, accessories = [], scale = RENDER_SCALE, accessoryScale = 1) {
  // extra room around the body so an accessory can poke out past the top
  const pad = Math.ceil(radius * 0.6);
  const size = Math.ceil(radius * 2 + pad * 2);
  const cx = size / 2;
  const cy = size / 2;
  const R = radius;
  const base = mix(color, BLACK, 0);
  const SL = SETTINGS.artPass.slimeLook;
  const light = mix(color, 0xfff3d6, SL.topLight); // lighter top (warm white mixed in)
  const dark = mix(color, BLACK, SL.bottomShade); // darker bottom
  const deeper = mix(color, BLACK, 0.5);

  makeCanvasTexture(scene, key, size, size, (ctx) => {
    // accessories that look planted in the body go first, so the body covers their base
    for (const a of accessories) drawAccessory(ctx, a, 'behind', cx, cy, R, color, accessoryScale);

    // body gradient: lighter top, darker bottom
    const grad = ctx.createLinearGradient(0, cy - R, 0, cy + R);
    grad.addColorStop(0, css(light));
    grad.addColorStop(0.45, css(base));
    grad.addColorStop(1, css(dark));
    squirclePath(ctx, cx, cy, R, R);
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.save();
    squirclePath(ctx, cx, cy, R, R);
    ctx.clip();

    // shading band near the bottom
    ctx.fillStyle = css(deeper, 0.30);
    ctx.beginPath();
    ctx.ellipse(cx, cy + R * 0.62, R * 1.15, R * 0.7, 0, 0, Math.PI * 2);
    ctx.fill();

    // bright rim light along the lower edge
    const rimGrad = ctx.createLinearGradient(0, cy, 0, cy + R);
    rimGrad.addColorStop(0, css(mix(color, WHITE, 0.6), 0));
    rimGrad.addColorStop(1, css(mix(color, WHITE, 0.6), 0.85));
    squirclePath(ctx, cx, cy, R, R);
    ctx.lineWidth = R * 0.22;
    ctx.strokeStyle = rimGrad;
    ctx.stroke();

    // soft inner glow, low in the body (light scattering through the goo)
    const glow = ctx.createRadialGradient(cx + R * 0.1, cy + R * 0.35, 0, cx + R * 0.1, cy + R * 0.35, R * 0.9);
    glow.addColorStop(0, css(mix(color, 0xfff3d6, 0.55), SL.innerGlow));
    glow.addColorStop(1, css(mix(color, 0xfff3d6, 0.55), 0));
    ctx.fillStyle = glow;
    ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
    // a bright rim light along the upper-left edge, and a soft crescent just inside it
    ctx.lineCap = 'round';
    const rimG = ctx.createLinearGradient(cx - R, cy - R, cx + R * 0.3, cy + R * 0.3);
    rimG.addColorStop(0, css(mix(color, 0xfff3d6, 0.85), SL.rimLight));
    rimG.addColorStop(1, css(mix(color, 0xfff3d6, 0.85), 0));
    squirclePath(ctx, cx, cy, R, R);
    ctx.lineWidth = R * 0.12;
    ctx.strokeStyle = rimG;
    ctx.stroke();
    ctx.lineWidth = R * 0.13;
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.8, Math.PI * 1.08, Math.PI * 1.48);
    ctx.stroke();
    ctx.restore();

    // glossy specular blobs
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.beginPath();
    ctx.ellipse(cx - R * 0.42, cy - R * 0.55, R * 0.22, R * 0.12, -0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx - R * 0.1, cy - R * 0.7, R * 0.055, 0, Math.PI * 2);
    ctx.fill();

    // (the eyes, mouth and cheeks are a separate face layer, see createFaceTexture)

    // accessories that sit on top (the hat)
    for (const a of accessories) drawAccessory(ctx, a, 'front', cx, cy, R, color, accessoryScale);
  }, scale);
  return size;
}

// The face for a slime: eyes, mouth and cheeks only, on a transparent canvas the same size
// and centre as the slime's body texture, so it simply lays on top of it. One texture per
// expression (and per look direction), so a slime can switch expression instantly.
export function createFaceTexture(scene, key, color, radius, face, scale = RENDER_SCALE) {
  const pad = Math.ceil(radius * 0.6);
  const size = Math.ceil(radius * 2 + pad * 2);
  makeCanvasTexture(scene, key, size, size, (ctx) => {
    drawFace(ctx, size / 2, size / 2, radius, color, face);
  }, scale);
  return size;
}

// Soft dark ground shadow, shared by all slimes
export function createShadowTexture(scene, key, radius) {
  const w = radius * 2.8;
  const h = radius * 1.8;
  makeCanvasTexture(scene, key, w, h, (ctx) => {
    ctx.translate(w / 2, h / 2);
    ctx.scale(1, 0.62);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, w / 2);
    g.addColorStop(0, 'rgba(60,35,10,0.42)');
    g.addColorStop(0.6, 'rgba(60,35,10,0.22)');
    g.addColorStop(1, 'rgba(60,35,10,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, w / 2, 0, Math.PI * 2);
    ctx.fill();
  });
  return { w, h };
}

export { RENDER_SCALE };
