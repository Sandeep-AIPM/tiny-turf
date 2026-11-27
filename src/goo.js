// The paint bucket's splash shape, and how it is drawn. A splash is an irregular outline (lobes,
// a few fingers, some droplets) given as a table of radii around the centre, so "is this point
// inside the splash?" is the same question for the picture and for the ownership grid. The
// splash covers the same area as the circle it replaces, whatever its shape. It is drawn as
// FLAT paint (the player's colour) with the same light slime texture as the trails.
import { SETTINGS } from './settings.js';
import { drawSheen, drawBubble, drawMottle, trailTextureOn, trailTextureLow } from './trailTexture.js';

const TAU = Math.PI * 2;

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeSplash(seed, R) {
  const S = SETTINGS.artPass.splash;
  const rnd = mulberry32(seed);
  const between = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const N = 128;
  const lobes = between(S.lobes[0], S.lobes[1]);
  const p1 = rnd() * TAU;
  const p2 = rnd() * TAU;
  const p3 = rnd() * TAU;
  const nFingers = between(S.fingers[0], S.fingers[1]);
  const f0 = rnd() * TAU;
  const fingers = [];
  for (let i = 0; i < nFingers; i++) {
    fingers.push({
      a: f0 + (i / nFingers) * TAU + (rnd() - 0.5) * 0.7,
      len: (S.fingerLength - 1) * (0.65 + 0.35 * rnd()),
      w: S.fingerWidth[0] + rnd() * (S.fingerWidth[1] - S.fingerWidth[0]),
    });
  }
  const radii = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const t = (i / N) * TAU;
    let r = 1 + S.radiusNoise * (0.55 * Math.cos(lobes * t + p1) + 0.3 * Math.cos((lobes + 3) * t + p2) + 0.15 * Math.cos(2 * t + p3));
    for (const f of fingers) {
      let d = Math.abs(t - f.a) % TAU;
      if (d > Math.PI) d = TAU - d;
      r += f.len * Math.exp(-((d / f.w) ** 2));
    }
    radii[i] = r;
  }
  // scale so the area equals the circle's: pi R^2
  let area = 0;
  for (let i = 0; i < N; i++) area += 0.5 * radii[i] * radii[i] * (TAU / N);
  const k = R * Math.sqrt(Math.PI / area);
  let maxR = 0;
  for (let i = 0; i < N; i++) {
    radii[i] *= k;
    maxR = Math.max(maxR, radii[i]);
  }
  const radiusAt = (t) => {
    let u = (((t % TAU) + TAU) % TAU) / TAU * N;
    const i0 = Math.floor(u) % N;
    const i1 = (i0 + 1) % N;
    u -= Math.floor(u);
    return radii[i0] * (1 - u) + radii[i1] * u;
  };
  const droplets = [];
  const nDrops = between(S.droplets[0], S.droplets[1]);
  for (let i = 0; i < nDrops; i++) {
    const a = rnd() * TAU;
    droplets.push({
      a,
      dist: radiusAt(a) * (1.1 + rnd() * 0.3) + 6,
      r: S.dropletRadiusPx[0] + rnd() * (S.dropletRadiusPx[1] - S.dropletRadiusPx[0]),
    });
  }
  return {
    R, N, maxR, radii, radiusAt, droplets, seed,
    // is the point (dx, dy), measured from the centre, inside the splash?
    inside(dx, dy) {
      return Math.hypot(dx, dy) <= radiusAt(Math.atan2(dy, dx));
    },
  };
}

// A smooth closed path through the splash's radii, at offset (ox, oy) and scale s.
export function splashPath(ctx, shape, ox = 0, oy = 0, s = 1) {
  const { N, radii } = shape;
  const pt = (i) => {
    const a = (i / N) * TAU;
    return [ox + Math.cos(a) * radii[((i % N) + N) % N] * s, oy + Math.sin(a) * radii[((i % N) + N) % N] * s];
  };
  ctx.beginPath();
  const step = 2;
  const start = pt(0);
  const first = [(start[0] + pt(-step)[0]) / 2, (start[1] + pt(-step)[1]) / 2];
  ctx.moveTo(first[0], first[1]);
  for (let i = 0; i < N; i += step) {
    const a = pt(i);
    const b = pt(i + step);
    ctx.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
  }
  ctx.closePath();
}

// Draw a splash as flat paint with the light texture, its centre at the origin of ctx (the
// caller translates and scales). `rgb` is the player's colour and `w` the brush width the
// texture sizes are measured against. Units are game px.
export function drawSplat(ctx, shape, rgb, w, rnd = mulberry32(shape.seed + 7)) {
  splashPath(ctx, shape);
  ctx.fillStyle = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
  ctx.fill();
  if (!trailTextureOn()) return;
  const T = SETTINGS.artPass.trailTexture;
  ctx.save();
  splashPath(ctx, shape);
  ctx.clip(); // the texture stays inside the splash
  const at = (fn) => {
    const a = rnd() * TAU;
    const rr = Math.sqrt(rnd()) * shape.radiusAt(a) * 0.8;
    ctx.save();
    ctx.translate(Math.cos(a) * rr, Math.sin(a) * rr);
    fn();
    ctx.restore();
  };
  // a few faint sheen patches (soft and irregular, never a strip)
  const nSheen = 3 + Math.floor(rnd() * 3);
  for (let i = 0; i < nSheen; i++) {
    const r = (w * (T.sheenSize[0] + rnd() * (T.sheenSize[1] - T.sheenSize[0]))) / 2;
    at(() => drawSheen(ctx, rgb, r, rnd() * TAU, T.sheenOpacity * T.strength));
  }
  if (!trailTextureLow()) {
    // very slight mottling, and a few tiny bubbles
    const nMottle = 7 + Math.floor(rnd() * 4);
    for (let i = 0; i < nMottle; i++) {
      const r = w * (T.mottleSize[0] + rnd() * (T.mottleSize[1] - T.mottleSize[0]));
      at(() => drawMottle(ctx, rgb, r, rnd() < 0.5, T.mottling * T.strength));
    }
    const nBubbles = 2 + Math.floor(rnd() * 3);
    for (let i = 0; i < nBubbles; i++) {
      const r = w * (T.bubbleSize[0] + rnd() * (T.bubbleSize[1] - T.bubbleSize[0]));
      at(() => drawBubble(ctx, rgb, r, T.bubbleOpacity * T.strength));
    }
  }
  ctx.restore();
}
