// A LIGHT slime texture laid over the flat paint: a few faint soft sheen patches, a few
// tiny bubbles, and a very slight mottling. All of it is drawn with 'source-atop', so it only
// ever lands on paint that is already there (never on bare sand), and every strength comes from
// SETTINGS.artPass.trailTexture. At strength 0 nothing is drawn at all, which leaves exactly
// the flat paint.
import { SETTINGS } from './settings.js';

const TAU = Math.PI * 2;
const mixToWhite = (c, t) => [c[0] + (255 - c[0]) * t, c[1] + (255 - c[1]) * t, c[2] + (255 - c[2]) * t];
const rgba = (c, a) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${a})`;

// A soft, slightly irregular lighter patch (two overlapping soft ellipses). `r` is its
// radius in game px. Drawn at the origin of ctx.
export function drawSheen(ctx, rgb, r, rot, alpha) {
  const T = SETTINGS.artPass.trailTexture;
  const light = mixToWhite(rgb, T.sheenLighten);
  ctx.save();
  ctx.rotate(rot);
  for (const [dx, dy, sx, sy] of [[0, 0, 1, 0.62], [r * 0.35, -r * 0.1, 0.62, 0.42]]) {
    ctx.save();
    ctx.translate(dx, dy);
    ctx.scale(sx, sy);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
    g.addColorStop(0, rgba(light, alpha));
    g.addColorStop(1, rgba(light, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

// A tiny bubble: a faint lighter ring with a tiny dot highlight.
export function drawBubble(ctx, rgb, r, alpha) {
  const light = mixToWhite(rgb, 0.7);
  ctx.strokeStyle = rgba(light, alpha);
  ctx.lineWidth = Math.max(0.5, r * 0.34);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.stroke();
  ctx.fillStyle = rgba([255, 255, 255], Math.min(0.3, alpha * 1.4));
  ctx.beginPath();
  ctx.arc(-r * 0.34, -r * 0.36, Math.max(0.4, r * 0.28), 0, TAU);
  ctx.fill();
}

// A very soft patch a little lighter or a little darker than the paint (the mottling).
export function drawMottle(ctx, rgb, r, light, amount) {
  const c = light ? [255, 255, 255] : [0, 0, 0];
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
  g.addColorStop(0, rgba(c, amount));
  g.addColorStop(1, rgba(c, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.fill();
}

export const trailTextureOn = () => SETTINGS.artPass.trailTexture.strength > 0;
export const trailTextureLow = () => SETTINGS.artPass.trailTexture.quality === 'low';
