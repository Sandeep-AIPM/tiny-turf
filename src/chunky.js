// Chunky, bubbly lettering drawn in code (the logo and the "Settings" title).
// Each letter is its own texture so letters can bounce and turn on their own. Layers per
// letter, back to front: a soft drop shadow, a thick dark outer outline, a thin lighter
// inner outline, the gradient fill, a glossy highlight band along the top third, and a
// few sparkle stars. A separate "shine" texture of the same letter lets a glossy sweep run
// across the word.
import { makeCanvasTexture } from './art.js';
import { cssHex, FONT } from './ui.js';

const SCALE = 2;

function star(ctx, x, y, r, alpha) {
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = alpha;
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 1.3);
  g.addColorStop(0, 'rgba(255,255,255,0.6)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(-r * 1.4, -r * 1.4, r * 2.8, r * 2.8);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
    const rr = i % 2 === 0 ? r : r * 0.22;
    ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

// Where each letter goes so that the OUTLINES of neighbouring letters never touch: letters
// are placed by their real ink width (not the font's advance), with `gapRatio` x fontPx of
// clear space between one letter's outer outline and the next. Positions are relative to
// the word's left visible edge (outline included).
export function wordMetrics(word, fontPx, o = {}) {
  const probe = document.createElement('canvas').getContext('2d');
  probe.font = `900 ${fontPx}px ${FONT}`;
  const capH = fontPx * 0.72;
  const outer = fontPx * 0.0275 + fontPx * 0.026 + (o.outlineRatio ?? 0.1) * capH + ((o.fatRatio ?? 0.055) - 0.055) * fontPx * 0.5; // stroke reach beyond the glyph
  const gap = (o.gapRatio ?? 0) * fontPx;
  const items = [];
  let right = 0;
  let ascent = 0;
  let descent = 0;
  [...word].forEach((ch, i) => {
    const m = probe.measureText(ch);
    ascent = Math.max(ascent, m.actualBoundingBoxAscent);
    descent = Math.max(descent, m.actualBoundingBoxDescent);
    const bl = m.actualBoundingBoxLeft; // ink extends this far left of the letter's origin
    const br = m.actualBoundingBoxRight;
    const inkLeft = i ? right + 2 * outer + gap : outer;
    const origin = inkLeft + bl;
    right = origin + br;
    items.push({ ch, origin, inkMid: (br - bl) / 2, inkHalf: (br + bl) / 2 });
  });
  return { items, width: right + outer, outer, capH, ascent, descent };
}

// o = { fontPx, fill: [top, bottom], outline, innerOutline, outlineRatio, sparkles, gapRatio }
// Returns { letters: [{ key, shineKey, w, h, advance, ch, baseline, origin, inkMid, inkHalf }], height, width, outer }
export function buildChunkyWord(scene, prefix, word, o) {
  const fontPx = o.fontPx;
  const metrics = wordMetrics(word, fontPx, o);
  const font = `900 ${fontPx}px ${FONT}`;
  const probe = document.createElement('canvas').getContext('2d');
  probe.font = font;

  const capH = fontPx * 0.72;
  const fat = fontPx * (o.fatRatio ?? 0.055); // makes the letters chunkier (stroke added to the fill)
  const t2 = fontPx * 0.026; // thin inner outline, outward thickness
  const t1 = (o.outlineRatio ?? 0.1) * capH; // thick outer outline, outward thickness
  const pad = Math.ceil(t1 + t2 + fat + fontPx * 0.1);
  const ext = (o.extrude ?? 0) * capH; // extruded base: the letters look like thick 3D blocks
  const h = Math.ceil(fontPx * 1.2 + pad * 2 + ext);
  const baseline = pad + fontPx * 0.95;
  const letters = [];

  [...word].forEach((ch, i) => {
    const adv = probe.measureText(ch).width;
    const w = Math.ceil(adv + pad * 2);
    const key = `${prefix}-${i}`;
    const shineKey = `${prefix}-${i}-shine`;
    const glyph = (ctx, wide, color) => {
      ctx.font = font;
      ctx.textBaseline = 'alphabetic';
      ctx.textAlign = 'left';
      ctx.lineJoin = 'round';
      ctx.lineWidth = wide;
      if (color) { ctx.strokeStyle = color; ctx.fillStyle = color; }
      ctx.strokeText(ch, pad, baseline);
      ctx.fillText(ch, pad, baseline);
    };

    if (!scene.textures.exists(key)) makeCanvasTexture(scene, key, w, h, (ctx) => {
      // soft drop shadow
      ctx.save();
      ctx.translate(0, fontPx * 0.07 + ext);
      glyph(ctx, fat + 2 * (t1 + t2), 'rgba(40,20,5,0.3)');
      ctx.restore();
      // the extruded base: copies of the outlined letter stepping straight down
      if (ext > 0) {
        const steps = Math.ceil(ext / 2);
        for (let k = steps; k >= 1; k--) {
          ctx.save();
          ctx.translate(0, (ext * k) / steps);
          glyph(ctx, fat + 2 * (t1 + t2), cssHex(o.extrudeColor ?? o.outline));
          ctx.restore();
        }
      }
      // thick dark outline, then the thinner lighter one
      glyph(ctx, fat + 2 * (t1 + t2), cssHex(o.outline));
      glyph(ctx, fat + 2 * t2, cssHex(o.innerOutline));
      // fill with a vertical gradient
      const g = ctx.createLinearGradient(0, baseline - capH, 0, baseline);
      g.addColorStop(0, cssHex(o.fill[0]));
      g.addColorStop(1, cssHex(o.fill[1]));
      ctx.font = font;
      ctx.lineJoin = 'round';
      ctx.lineWidth = fat;
      ctx.strokeStyle = g;
      ctx.fillStyle = g;
      ctx.strokeText(ch, pad, baseline);
      ctx.fillText(ch, pad, baseline);
      // glossy band along the top third, clipped to the letter's shape
      const tmp = document.createElement('canvas');
      tmp.width = Math.ceil(w * SCALE);
      tmp.height = Math.ceil(h * SCALE);
      const tc = tmp.getContext('2d');
      tc.scale(SCALE, SCALE);
      glyph(tc, fat, '#ffffff');
      tc.globalCompositeOperation = 'source-in';
      const hg = tc.createLinearGradient(0, baseline - capH, 0, baseline - capH * 0.6);
      hg.addColorStop(0, 'rgba(255,255,255,0.6)');
      hg.addColorStop(1, 'rgba(255,255,255,0.05)');
      tc.fillStyle = hg;
      tc.fillRect(0, 0, w, h);
      ctx.drawImage(tmp, 0, 0, w, h);
      // a few sparkles
      if (o.sparkles && (i % 2 === 0)) star(ctx, pad + adv * 0.22, baseline - capH * 0.86, fontPx * 0.09, 0.95);
      if (o.sparkles && i % 3 === 1) star(ctx, pad + adv * 0.82, baseline - capH * 0.2, fontPx * 0.06, 0.85);
    }, SCALE);

    // the shine layer: the letter's shape filled with a diagonal bright band
    if (!scene.textures.exists(shineKey)) makeCanvasTexture(scene, shineKey, w, h, (ctx) => {
      const tmp = document.createElement('canvas');
      tmp.width = Math.ceil(w * SCALE);
      tmp.height = Math.ceil(h * SCALE);
      const tc = tmp.getContext('2d');
      tc.scale(SCALE, SCALE);
      glyph(tc, fat, '#ffffff');
      tc.globalCompositeOperation = 'source-in';
      const sg = tc.createLinearGradient(w * 0.2, h * 0.2, w * 0.8, h * 0.8);
      sg.addColorStop(0.0, 'rgba(255,255,255,0)');
      sg.addColorStop(0.45, 'rgba(255,255,255,0.9)');
      sg.addColorStop(0.55, 'rgba(255,255,255,0.9)');
      sg.addColorStop(1.0, 'rgba(255,255,255,0)');
      tc.fillStyle = sg;
      tc.fillRect(0, 0, w, h);
      ctx.drawImage(tmp, 0, 0, w, h);
    }, SCALE);

    const mi = metrics.items[i];
    letters.push({ key, shineKey, w, h, advance: adv, ch, baseline, pad, origin: mi.origin, inkMid: mi.inkMid, inkHalf: mi.inkHalf });
  });
  return { letters, height: h, ext, capH, pad, fontPx, width: metrics.width, outer: metrics.outer, ascent: metrics.ascent, descent: metrics.descent };
}

export const CHUNKY_SCALE = SCALE;

// A whole line of text in the same chunky style as the logo, as ONE texture (plus one
// "shine" texture of the same shape, for a sweeping glossy highlight). Used for the winner
// banner on the result screen. Returns { key, shineKey, w, h }.
export function buildChunkyLine(scene, key, text, o) {
  const fontPx = o.fontPx;
  const font = `900 ${fontPx}px ${FONT}`;
  const probe = document.createElement('canvas').getContext('2d');
  probe.font = font;
  const adv = probe.measureText(text).width;
  const capH = fontPx * 0.72;
  const fat = fontPx * 0.055;
  const t2 = fontPx * 0.026;
  const t1 = (o.outlineRatio ?? 0.1) * capH;
  const pad = Math.ceil(t1 + t2 + fat + fontPx * 0.12);
  const w = Math.ceil(adv + pad * 2);
  const h = Math.ceil(fontPx * 1.2 + pad * 2);
  const baseline = pad + fontPx * 0.95;
  const glyph = (ctx, wide, color) => {
    ctx.font = font;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.lineJoin = 'round';
    ctx.lineWidth = wide;
    if (color) { ctx.strokeStyle = color; ctx.fillStyle = color; }
    ctx.strokeText(text, pad, baseline);
    ctx.fillText(text, pad, baseline);
  };
  const shineKey = `${key}-shine`;
  if (scene.textures.exists(key)) return { key, shineKey, w, h }; // already made
  makeCanvasTexture(scene, key, w, h, (ctx) => {
    ctx.save();
    ctx.translate(0, fontPx * 0.07);
    glyph(ctx, fat + 2 * (t1 + t2), 'rgba(40,20,5,0.3)');
    ctx.restore();
    glyph(ctx, fat + 2 * (t1 + t2), cssHex(o.outline));
    glyph(ctx, fat + 2 * t2, cssHex(o.innerOutline));
    const g = ctx.createLinearGradient(0, baseline - capH, 0, baseline);
    g.addColorStop(0, cssHex(o.fill[0]));
    g.addColorStop(1, cssHex(o.fill[1]));
    ctx.font = font;
    ctx.lineJoin = 'round';
    ctx.lineWidth = fat;
    ctx.strokeStyle = g;
    ctx.fillStyle = g;
    ctx.strokeText(text, pad, baseline);
    ctx.fillText(text, pad, baseline);
    // glossy band along the top third, clipped to the letters
    const tmp = document.createElement('canvas');
    tmp.width = Math.ceil(w * SCALE);
    tmp.height = Math.ceil(h * SCALE);
    const tc = tmp.getContext('2d');
    tc.scale(SCALE, SCALE);
    glyph(tc, fat, '#ffffff');
    tc.globalCompositeOperation = 'source-in';
    const hg = tc.createLinearGradient(0, baseline - capH, 0, baseline - capH * 0.6);
    hg.addColorStop(0, 'rgba(255,255,255,0.6)');
    hg.addColorStop(1, 'rgba(255,255,255,0.05)');
    tc.fillStyle = hg;
    tc.fillRect(0, 0, w, h);
    ctx.drawImage(tmp, 0, 0, w, h);
  }, SCALE);
  makeCanvasTexture(scene, shineKey, w, h, (ctx) => {
    const tmp = document.createElement('canvas');
    tmp.width = Math.ceil(w * SCALE);
    tmp.height = Math.ceil(h * SCALE);
    const tc = tmp.getContext('2d');
    tc.scale(SCALE, SCALE);
    glyph(tc, fat, '#ffffff');
    tc.globalCompositeOperation = 'source-in';
    tc.fillStyle = 'rgba(255,255,255,0.95)';
    tc.fillRect(0, 0, w, h);
    ctx.drawImage(tmp, 0, 0, w, h);
  }, SCALE);
  return { key, shineKey, w, h };
}
