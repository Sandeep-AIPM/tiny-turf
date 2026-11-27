// Art for the start screen, all drawn in code (gradients and shapes). The composition is
// inspired by the references (tall orange rock towers framing the centre, hazy mesas,
// rippled dunes, puffy clouds, cacti and flat rocks in front), but nothing is traced from
// or copied out of them. Colours come from SETTINGS.startScreen.
import { SETTINGS } from './settings.js';
import { makeCanvasTexture } from './art.js';
import { cssHex, mixHex } from './ui.js';

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const vg = (ctx, y0, y1, stops) => {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  stops.forEach(([o, c]) => g.addColorStop(o, c));
  return g;
};

// ── sky ──────────────────────────────────────────────────────────────────────
export function drawSky(ctx, W, H, S) {
  ctx.fillStyle = vg(ctx, 0, H, [
    [0, cssHex(S.sky.top)],
    [0.34, cssHex(S.sky.middle)],
    [0.6, cssHex(S.sky.horizon)],
    [1, cssHex(S.sky.horizon)],
  ]);
  ctx.fillRect(0, 0, W, H);
  // warm light from the upper left: a soft glow and a few faint rays, baked into the sky
  // (a separate full-screen light layer rendered dark in the browser, so it lives here)
  const peak = Math.min(1, S.light.glowAlpha * 2.5);
  const g = ctx.createRadialGradient(W * 0.05, -H * 0.02, 0, W * 0.05, -H * 0.02, W * 1.25);
  g.addColorStop(0, cssHex(S.light.glowColor, peak));
  g.addColorStop(0.5, cssHex(S.light.glowColor, peak * 0.3));
  g.addColorStop(1, cssHex(S.light.glowColor, 0));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // faint light rays from the upper left. Each ray is built from thin strips whose strength
  // follows a smooth hump, so its sides fade to nothing; it also fades to zero along its length,
  // so no ray has a visible edge.
  ctx.save();
  ctx.translate(W * 0.1, -H * 0.05);
  ctx.rotate(-0.32);
  for (const [x, w, a] of [[0.1, 0.07, 0.1], [0.26, 0.12, 0.08], [0.46, 0.06, 0.07]]) {
    const strips = 14;
    for (let i = 0; i < strips; i++) {
      const t = (i + 0.5) / strips;
      const hump = Math.sin(Math.PI * t) ** 2;
      const rg = ctx.createLinearGradient(0, 0, 0, H * 1.1);
      rg.addColorStop(0, `rgba(255,250,225,${a * hump})`);
      rg.addColorStop(1, 'rgba(255,250,225,0)');
      ctx.fillStyle = rg;
      ctx.fillRect(W * x + (W * w * i) / strips, 0, (W * w) / strips + 0.6, H * 1.1);
    }
  }
  ctx.restore();
}

// ── a puffy cloud: overlapping puffs, white on top, a faint blue-grey underside ──
export function drawCloud(ctx, W, H, seed, under) {
  // Every puff lies fully inside the texture and the bottom is the natural round shape of the
  // puffs (no straight cut anywhere), so the cloud has no hard edge.
  const r = rng(seed);
  const base = H * 0.64;
  const puffs = [];
  const n = 7 + Math.floor(r() * 3);
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const hump = Math.sin(Math.PI * t);
    const rad = H * (0.13 + 0.15 * hump + r() * 0.04);
    puffs.push([W * (0.22 + 0.56 * t), base - rad * 0.55 - hump * H * 0.06, rad]);
  }
  // white puffs, then a soft blue-grey underside fading in toward the bottom of the cloud
  ctx.save();
  ctx.beginPath();
  for (const [x, y, rad] of puffs) { ctx.moveTo(x + rad, y); ctx.arc(x, y, rad, 0, Math.PI * 2); }
  ctx.clip();
  const lowest = Math.max(...puffs.map(([, y, rad]) => y + rad));
  const highest = Math.min(...puffs.map(([, y, rad]) => y - rad));
  ctx.fillStyle = vg(ctx, highest, lowest, [[0, '#ffffff'], [0.6, '#ffffff'], [1, cssHex(under)]]);
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

// a smooth closed curve through points (every corner is rounded; nothing is stepped or faceted)
function smoothClosed(ctx, pts) {
  const n = pts.length;
  const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  const m0 = mid(pts[n - 1], pts[0]);
  ctx.beginPath();
  ctx.moveTo(m0[0], m0[1]);
  for (let i = 0; i < n; i++) {
    const m = mid(pts[i], pts[(i + 1) % n]);
    ctx.quadraticCurveTo(pts[i][0], pts[i][1], m[0], m[1]);
  }
  ctx.closePath();
}

// ── far mesas: soft, rounded, hazy blocks fading into the sky (no edges, no lines) ──
export function drawMesas(ctx, W, H, S) {
  const shapes = [
    [-0.02, 0.26, 0.5], [0.15, 0.2, 0.34], [0.3, 0.28, 0.6], [0.5, 0.2, 0.38], [0.62, 0.27, 0.56], [0.83, 0.22, 0.42],
  ];
  shapes.forEach(([x, w, hh], i) => {
    const left = x * W;
    const width = w * W;
    const top = H * (1 - hh);
    const rr = Math.min(width * 0.46, H * 0.3);
    ctx.beginPath();
    ctx.roundRect(left, top, width, H - top + rr, [rr, rr, 0, 0]);
    const far = i % 2 === 0;
    const c = mixHex(far ? S.mesas.farColor : S.mesas.color, S.mesas.haze, 0.3);
    ctx.fillStyle = vg(ctx, top, H, [[0, cssHex(mixHex(c, 0xffffff, 0.18))], [0.5, cssHex(c)], [1, cssHex(mixHex(c, S.mesas.haze, 0.7))]]);
    ctx.fill();
    // a soft light on the upper left of each one
    const g = ctx.createRadialGradient(left + width * 0.3, top + rr * 0.5, 0, left + width * 0.3, top + rr * 0.5, width * 0.6);
    g.addColorStop(0, 'rgba(255,244,222,0.38)');
    g.addColorStop(1, 'rgba(255,244,222,0)');
    ctx.save();
    ctx.clip();
    ctx.fillStyle = g;
    ctx.fillRect(left - 4, top - 4, width + 8, H);
    ctx.restore();
  });
  // distance haze over everything: white-yellow, thickest at the bottom
  ctx.fillStyle = vg(ctx, 0, H, [[0, cssHex(S.mesas.haze, 0.1)], [1, cssHex(S.mesas.haze, S.mesas.hazeAlpha + 0.3)]]);
  ctx.fillRect(0, 0, W, H);
}

// ── a rock tower: one smooth, rounded, bulging column (like the big orange rocks of the desert reference) ──
// A gently changing width (a rounded top, a soft shoulder and waist, a wide foot), a lit side fading through
// orange to a deeper shade side, a soft light on the top, soft blotches instead of lines, a darker foot and a
// light haze. No steps, no strata, no streaks. "haze" (0..1) makes far towers paler and hazier.
export function drawMesa(ctx, W, H, S, seed, o = {}) {
  const r = rng(seed);
  const T = S.towers;
  const haze = o.haze || 0;
  const tint = (hex) => (haze ? mixHex(hex, S.mesas.haze, haze) : hex);
  const lit = tint(mixHex(T.lit, 0xffdcae, 0.4));
  const mid = tint(T.side);
  const dark = tint(mixHex(T.shadow, 0x8a3416, 0.35));
  const k = 1 - haze * 0.55; // detail fades with distance
  const pad = 8;
  const cx = W / 2;
  const base = o.base ?? 0.4;
  const lean = (o.lean ?? 0) * W;
  const ph = [r() * 6, r() * 6];
  const halfWidth = (t, side) => W * base * (0.8 + 0.2 * t + 0.055 * Math.sin(t * 4.6 + ph[side]) + 0.035 * Math.sin(t * 9.5 + ph[side] * 1.7)) * Math.sqrt(Math.min(1, t / 0.2 + 0.0001));
  const N = 70;
  const left = [];
  const right = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const y = pad + t * (H - pad);
    left.push([cx - halfWidth(t, 0) + lean * (1 - t), y]);
    right.push([cx + halfWidth(t, 1) + lean * (1 - t), y]);
  }
  const outline = () => {
    ctx.beginPath();
    ctx.moveTo(left[0][0], left[0][1]);
    for (let i = 0; i <= N; i++) ctx.lineTo(right[i][0], right[i][1]);
    ctx.lineTo(right[N][0], H + 4);
    ctx.lineTo(left[N][0], H + 4);
    for (let i = N; i >= 0; i--) ctx.lineTo(left[i][0], left[i][1]);
    ctx.closePath();
  };
  const minX = Math.min(...left.map((q) => q[0]));
  const maxX = Math.max(...right.map((q) => q[0]));
  const width = maxX - minX;
  outline();
  const g = ctx.createLinearGradient(minX, 0, maxX, 0);
  g.addColorStop(0, cssHex(lit));
  g.addColorStop(0.34, cssHex(mid));
  g.addColorStop(0.7, cssHex(mixHex(mid, dark, 0.5)));
  g.addColorStop(1, cssHex(dark));
  ctx.fillStyle = g;
  ctx.fill();

  ctx.save();
  outline();
  ctx.clip();
  // a soft light on the rounded top and the lit side
  const tg = ctx.createRadialGradient(minX + width * 0.36, pad + H * 0.06, 0, minX + width * 0.36, pad + H * 0.06, width * 0.7);
  tg.addColorStop(0, `rgba(255,236,196,${0.6 * k})`);
  tg.addColorStop(1, 'rgba(255,236,196,0)');
  ctx.fillStyle = tg;
  ctx.fillRect(0, 0, W, H);
  const lg = ctx.createLinearGradient(minX, 0, minX + width * 0.4, 0);
  lg.addColorStop(0, `rgba(255,240,214,${0.34 * k})`);
  lg.addColorStop(1, 'rgba(255,240,214,0)');
  ctx.fillStyle = lg;
  ctx.fillRect(0, 0, W, H);
  // soft blotches (light and dark), big and blurry, for a rock-like surface without any lines
  for (let i = 0; i < 9; i++) {
    const bx = minX + width * (0.12 + 0.76 * r());
    const by = H * (0.12 + 0.8 * r());
    const br = width * (0.16 + 0.2 * r());
    const isLight = r() < 0.45;
    const bg = ctx.createRadialGradient(bx, by, 0, bx, by, br);
    bg.addColorStop(0, isLight ? `rgba(255,228,184,${0.2 * k})` : `rgba(120,44,18,${0.18 * k})`);
    bg.addColorStop(1, isLight ? 'rgba(255,228,184,0)' : 'rgba(120,44,18,0)');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
  }
  // shade deepening on the shade side
  const sg = ctx.createLinearGradient(minX + width * 0.55, 0, maxX, 0);
  sg.addColorStop(0, 'rgba(90,30,12,0)');
  sg.addColorStop(1, `rgba(90,30,12,${0.3 * k})`);
  ctx.fillStyle = sg;
  ctx.fillRect(0, 0, W, H);
  // a darker, softer foot where the rock meets the sand
  const fg = ctx.createLinearGradient(0, H * 0.72, 0, H);
  fg.addColorStop(0, 'rgba(110,40,16,0)');
  fg.addColorStop(1, `rgba(110,40,16,${0.36 * k})`);
  ctx.fillStyle = fg;
  ctx.fillRect(0, 0, W, H);
  // haze that thickens toward the ground
  if (haze) {
    const hg = ctx.createLinearGradient(0, 0, 0, H);
    hg.addColorStop(0, cssHex(S.mesas.haze, 0));
    hg.addColorStop(1, cssHex(S.mesas.haze, 0.5 * haze + 0.15));
    ctx.fillStyle = hg;
    ctx.fillRect(0, 0, W, H);
  }
  ctx.restore();
  // a thin pale rim of light along the top edge (it fades down the sides)
  outline();
  const rg = ctx.createLinearGradient(0, pad, 0, pad + H * 0.3);
  rg.addColorStop(0, `rgba(255,244,222,${0.7 * k})`);
  rg.addColorStop(1, 'rgba(255,244,222,0)');
  ctx.strokeStyle = rg;
  ctx.lineWidth = 5;
  ctx.lineJoin = 'round';
  ctx.stroke();
}

// ── dunes: a rolling band with a highlight on the ridge (and ripples on the nearest) ─
export function drawDune(ctx, W, H, color, S, o) {
  const top = H * 0.2;
  const ridge = (x) => top + Math.sin(x / W * Math.PI * o.waves + o.phase) * H * o.amp + Math.sin(x / W * Math.PI * (o.waves * 2.3) + o.phase * 1.7) * H * o.amp * 0.3;
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let x = 0; x <= W; x += 8) ctx.lineTo(x, ridge(x));
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fillStyle = vg(ctx, top - H * o.amp, H, [[0, cssHex(mixHex(color, 0xffffff, 0.16))], [0.22, cssHex(color)], [1, cssHex(mixHex(color, 0x000000, 0.06))]]);
  ctx.fill();
  // a gentle highlight along the ridge
  ctx.strokeStyle = cssHex(S.dunes.ridge, 0.75);
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let x = 0; x <= W; x += 8) { const y = ridge(x) + 3; if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
  ctx.stroke();
  if (o.ripples) {
    ctx.strokeStyle = cssHex(S.dunes.ripple, 0.4);
    ctx.lineWidth = 3;
    for (let k = 1; k <= o.ripples; k++) {
      ctx.beginPath();
      for (let x = 0; x <= W; x += 8) {
        const y = ridge(x) + k * H * 0.085 + Math.sin(x / 26 + k) * 2.4;
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }
}

// ── foreground props ───────────────────────────────────────────────────────────
function drawCactusRound(ctx, W, H, S) {
  const C = S.cactus;
  const cx = W / 2;
  const cy = H * 0.62;
  const rx = W * 0.38;
  const ry = H * 0.34;
  ctx.fillStyle = vg(ctx, 0, 0, [[0, '#000'], [1, '#000']]);
  const g = ctx.createLinearGradient(cx - rx, 0, cx + rx, 0);
  g.addColorStop(0, cssHex(mixHex(C.body, 0xffffff, 0.3)));
  g.addColorStop(0.45, cssHex(C.body));
  g.addColorStop(1, cssHex(C.shade));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.clip();
  ctx.strokeStyle = cssHex(C.shade, 0.45);
  ctx.lineWidth = 3;
  for (let k = -3; k <= 3; k++) {
    ctx.beginPath();
    ctx.moveTo(cx + k * rx * 0.16, cy - ry);
    ctx.quadraticCurveTo(cx + k * rx * 0.55, cy, cx + k * rx * 0.25, cy + ry);
    ctx.stroke();
  }
  ctx.fillStyle = cssHex(C.spike);
  for (let k = -3; k <= 3; k++) for (let j = 0; j < 5; j++) {
    const t = (j + 0.5) / 5;
    ctx.fillRect(cx + k * rx * (0.16 + 0.4 * Math.sin(Math.PI * t)) - 1.5, cy - ry + t * ry * 2, 3.5, 3.5);
  }
  ctx.fillStyle = vg(ctx, cy, cy + ry, [[0, 'rgba(0,40,20,0)'], [1, 'rgba(0,40,20,0.3)']]);
  ctx.fillRect(cx - rx, cy, rx * 2, ry);
  ctx.restore();
  // small pink-red flower on top
  ctx.fillStyle = cssHex(C.flower);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
    ctx.beginPath();
    ctx.ellipse(cx + Math.cos(a) * 11, cy - ry - 4 + Math.sin(a) * 9, 9, 6.5, a, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#ffd43b';
  ctx.beginPath();
  ctx.arc(cx, cy - ry - 4, 5.5, 0, Math.PI * 2);
  ctx.fill();
}

function drawCactusTall(ctx, W, H, S) {
  const C = S.cactus;
  const arm = (pts, w) => {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const [col, ww, dx] of [[cssHex(C.shade), w + 7, 0], [cssHex(C.body), w, 0], [cssHex(mixHex(C.body, 0xffffff, 0.4), 0.8), w * 0.26, -w * 0.22]]) {
      ctx.strokeStyle = col;
      ctx.lineWidth = ww;
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x + dx, y) : ctx.moveTo(x + dx, y)));
      ctx.stroke();
    }
  };
  arm([[W * 0.38, H * 0.68], [W * 0.14, H * 0.68], [W * 0.14, H * 0.36]], W * 0.17);
  arm([[W * 0.62, H * 0.55], [W * 0.86, H * 0.55], [W * 0.86, H * 0.26]], W * 0.17);
  arm([[W * 0.5, H * 0.96], [W * 0.5, H * 0.1]], W * 0.27);
  ctx.fillStyle = cssHex(C.spike);
  for (let y = H * 0.14; y < H * 0.92; y += 22) {
    ctx.fillRect(W * 0.42, y, 4, 4);
    ctx.fillRect(W * 0.55, y + 11, 4, 4);
  }
  ctx.fillStyle = cssHex(C.flower);
  ctx.beginPath();
  ctx.arc(W * 0.5, H * 0.08, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffd43b';
  ctx.beginPath();
  ctx.arc(W * 0.5, H * 0.08, 5, 0, Math.PI * 2);
  ctx.fill();
}

// flat, red-brown rock slabs with a lit top face
function drawFlatRock(ctx, W, H, S, variant) {
  const R = S.rocks;
  const shapes = [
    { top: [[0.04, 0.5], [0.2, 0.2], [0.62, 0.1], [0.92, 0.34], [0.96, 0.52], [0.5, 0.62], [0.1, 0.6]], front: [[0.04, 0.5], [0.1, 0.6], [0.5, 0.62], [0.96, 0.52], [0.94, 0.9], [0.5, 0.97], [0.08, 0.86]] },
    { top: [[0.02, 0.52], [0.3, 0.14], [0.78, 0.12], [0.98, 0.44], [0.6, 0.6], [0.14, 0.62]], front: [[0.02, 0.52], [0.14, 0.62], [0.6, 0.6], [0.98, 0.44], [0.96, 0.88], [0.5, 0.97], [0.06, 0.86]] },
    { top: [[0.08, 0.46], [0.34, 0.1], [0.7, 0.16], [0.94, 0.4], [0.7, 0.56], [0.22, 0.58]], front: [[0.08, 0.46], [0.22, 0.58], [0.7, 0.56], [0.94, 0.4], [0.9, 0.9], [0.5, 0.98], [0.1, 0.88]] },
  ];
  const s = shapes[variant % shapes.length];
  const poly = (pts) => smoothClosed(ctx, pts.map(([x, y]) => [x * W, y * H]));
  ctx.lineJoin = 'round';
  poly(s.front);
  ctx.fillStyle = vg(ctx, H * 0.5, H, [[0, cssHex(R.dark)], [1, cssHex(mixHex(R.dark, 0x000000, 0.22))]]);
  ctx.fill();
  poly(s.top);
  ctx.fillStyle = vg(ctx, 0, H * 0.62, [[0, cssHex(mixHex(R.light, 0xffffff, 0.2))], [1, cssHex(R.light)]]);
  ctx.fill();
  ctx.strokeStyle = cssHex(mixHex(R.dark, 0x000000, 0.3), 0.6);
  ctx.lineWidth = 3;
  poly(s.top);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,225,190,0.3)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(W * 0.24, H * 0.24);
  ctx.lineTo(W * 0.6, H * 0.16);
  ctx.stroke();
}

function drawGrass(ctx, W, H) {
  ctx.lineCap = 'round';
  const blades = [[0.5, 0.0, 0.08], [0.45, -0.3, 0.12], [0.55, 0.28, 0.1], [0.4, -0.55, 0.16], [0.6, 0.5, 0.15]];
  for (const [x, lean, hh] of blades) {
    ctx.strokeStyle = lean < 0 ? '#c9a24a' : '#a98a3a';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(W * x, H);
    ctx.quadraticCurveTo(W * (x + lean * 0.25), H * 0.55, W * (x + lean * 0.5), H * (0.9 - hh * 4));
    ctx.stroke();
  }
}

// a long soft shadow, thrown to the right of a rock or cactus
function drawLongShadow(ctx, W, H) {
  ctx.translate(W / 2, H / 2);
  ctx.scale(1, 0.28);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, W / 2);
  g.addColorStop(0, 'rgba(110,50,20,0.55)');
  g.addColorStop(0.6, 'rgba(110,50,20,0.25)');
  g.addColorStop(1, 'rgba(110,50,20,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, W / 2, 0, Math.PI * 2);
  ctx.fill();
}

// ── build every texture ─────────────────────────────────────────────────────────
export function createStartTextures(scene) {
  const S = SETTINGS.startScreen;
  const CW = SETTINGS.canvas.width;
  const CH = SETTINGS.canvas.height;
  const mk = (key, w, h, fn, scale = 1.5) => makeCanvasTexture(scene, key, w, h, fn, scale);

  mk('ss-sky', CW, CH, (c) => drawSky(c, CW, CH, S), 1);
  [[0, 380, 190, 11], [1, 300, 150, 23], [2, 440, 200, 37]].forEach(([i, w, h, seed]) => {
    mk(`ss-cloud-${i}`, w, h, (c) => drawCloud(c, w, h, seed, S.clouds.underside), 1.25);
  });
  mk('ss-mesas', CW * 1.3, 360, (c) => drawMesas(c, CW * 1.3, 360, S), 1);
  // chunky mesas framing the centre: three per side at different depths (far = paler, hazier)
  const mesa = (key, w, h, seed, o) => mk(key, w, h, (c) => drawMesa(c, w, h, S, seed, o), 1.25);
  mesa('ss-mesa-l0', 200, 480, 71, { haze: 0.6, base: 0.42, lean: 0.02 });
  mesa('ss-mesa-l1', 250, 610, 83, { haze: 0.3, base: 0.43, lean: -0.03 });
  mesa('ss-mesa-l2', 320, 740, 97, { haze: 0, base: 0.44, lean: 0.02 });
  mesa('ss-mesa-r0', 200, 450, 111, { haze: 0.6, base: 0.42, lean: -0.02 });
  mesa('ss-mesa-r1', 250, 580, 127, { haze: 0.3, base: 0.43, lean: 0.03 });
  mesa('ss-mesa-r2', 320, 700, 139, { haze: 0, base: 0.44, lean: -0.02 });
  const duneW = CW * 1.15;
  mk('ss-dune-0', duneW, 600, (c) => drawDune(c, duneW, 600, S.dunes.colors[0], S, { waves: 2.4, phase: 0.6, amp: 0.05, ripples: 0 }), 1);
  mk('ss-dune-1', duneW, 560, (c) => drawDune(c, duneW, 560, S.dunes.colors[1], S, { waves: 1.8, phase: 2.4, amp: 0.06, ripples: 0 }), 1);
  mk('ss-dune-2', duneW, 520, (c) => drawDune(c, duneW, 520, S.dunes.colors[2], S, { waves: 1.4, phase: 4.1, amp: 0.07, ripples: 5 }), 1);
  mk('ss-cactus-round', 220, 230, (c) => drawCactusRound(c, 220, 230, S));
  mk('ss-cactus-tall', 170, 360, (c) => drawCactusTall(c, 170, 360, S));
  for (let v = 0; v < 3; v++) mk(`ss-rock-${v}`, 300, 190, (c) => drawFlatRock(c, 300, 190, S, v));
  mk('ss-grass', 120, 90, (c) => drawGrass(c, 120, 90));
  mk('ss-longshadow', 300, 90, (c) => drawLongShadow(c, 300, 90), 1);
}
