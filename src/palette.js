// The eight player colours (and the accessory that goes with each one), who gets which colour in a
// match, and the little accessory icons shown beside the scores. Numbers: SETTINGS.setupScreen.
//
// The slots in SETTINGS.colors (players, playerDark, playerNames, playerIds) and
// SETTINGS.slimeLooks.accessories are what the rest of the game reads; applyAssignment() fills them
// in from the palette before each match, so slimes, trails, tiles, splashes, particles, the win blast
// and the score chips all follow the colours chosen on the setup screen.
import { SETTINGS } from './settings.js';
import { loadJSON, saveJSON } from './storage.js';
import { drawAccessory } from './slimeAccessories.js';
import { makeCanvasTexture } from './art.js';

const SS = () => SETTINGS.setupScreen;
export const PALETTE = SETTINGS.setupScreen.palette;
export const byId = (id) => PALETTE.find((p) => p.id === id);

// CIE L* (0 black .. 100 white) of an 0xRRGGBB colour
export function lightness(hex) {
  const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const Y = 0.2126 * lin((hex >> 16) & 255) + 0.7152 * lin((hex >> 8) & 255) + 0.0722 * lin(hex & 255);
  return Y > 0.008856 ? 116 * Math.cbrt(Y) - 16 : 903.3 * Y;
}
const L = (id) => lightness(byId(id).hex);

// Colours for `count` slots: slot 0 is the human's choice, the rest are the bots', taken from the
// priority list (skipping the human's colour and anything in `taken`). If a pick would put two warm
// colours of similar lightness together (pink and orange, say), the colour in the rest of the list that
// differs most in lightness from the one it clashes with is used instead. No two slots ever share a colour.
export function assignColours(humanId, count = 4, taken = []) {
  const S = SS();
  const warm = (id) => S.warm.includes(id);
  const clash = (a, b) => warm(a) && warm(b) && Math.abs(L(a) - L(b)) < S.warmLightnessGap;
  const chosen = [humanId];
  const pool = S.botPriority.filter((id) => id !== humanId && !taken.includes(id));
  while (chosen.length < count && pool.length) {
    let pick = pool[0];
    const other = chosen.find((c) => clash(c, pick));
    if (other) {
      const cands = pool.slice(1).filter((c) => !chosen.some((x) => clash(x, c)));
      if (cands.length) pick = cands.reduce((best, c) => (Math.abs(L(c) - L(other)) > Math.abs(L(best) - L(other)) ? c : best), cands[0]);
    }
    chosen.push(pick);
    pool.splice(pool.indexOf(pick), 1);
  }
  return chosen;
}

// put the colours (by palette id, slot by slot) where the game reads them
export function applyAssignment(ids) {
  const C = SETTINGS.colors;
  const looks = SETTINGS.slimeLooks;
  ids.forEach((id, i) => {
    const p = byId(id);
    C.players[i] = p.hex;
    C.playerDark[i] = p.dark;
    C.playerNames[i] = p.name;
    C.playerIds[i] = p.id;
    looks.accessories[i] = [p.accessory];
    looks.accessoryScale[i] = SS().accessoryScale[p.accessory] ?? 0.9;
  });
}

// the remembered colour (palette id), with safe fallbacks
export function savedColourId() {
  try {
    const s = loadJSON(SETTINGS.settingsMenu.storageKey, {});
    if (byId(s.colourId)) return s.colourId;
  } catch (e) { /* ignore */ }
  return SS().defaults.colour;
}
export function saveColourId(id) {
  try {
    const key = SETTINGS.settingsMenu.storageKey;
    saveJSON(key, { ...loadJSON(key, {}), colourId: id });
  } catch (e) { /* ignore */ }
}

// the colours the game starts with (so ?screen=game and the start screen already use the remembered one)
applyAssignment(assignColours(savedColourId(), 4));

// ── accessory icons ────────────────────────────────────────────────────────────
// One small texture per accessory (made once): the accessory alone, cropped, with a thin cream outline
// so it reads on any colour of score chip. Used on the score chips and the result screen.
export const iconKey = (accessory) => `acc-icon-${accessory}`;

export function ensureAccessoryIcons(scene) {
  const I = SS().icon;
  const S = I.renderPx;
  PALETTE.forEach((p) => {
    const key = iconKey(p.accessory);
    if (scene.textures.exists(key)) return;
    // draw the accessory big on a scratch canvas, find its bounds
    const W = 480;
    const off = document.createElement('canvas');
    off.width = W; off.height = W;
    const o = off.getContext('2d');
    const R = 100;
    for (const phase of ['behind', 'front']) drawAccessory(o, p.accessory, phase, W / 2, W * 0.62, R, p.hex, 1);
    const img = o.getImageData(0, 0, W, W).data;
    let x0 = W, y0 = W, x1 = 0, y1 = 0;
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) if (img[(y * W + x) * 4 + 3] > 20) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const bw = Math.max(1, x1 - x0 + 1);
    const bh = Math.max(1, y1 - y0 + 1);
    // a cream silhouette of it, for the outline
    const sil = document.createElement('canvas');
    sil.width = W; sil.height = W;
    const sc = sil.getContext('2d');
    sc.drawImage(off, 0, 0);
    sc.globalCompositeOperation = 'source-in';
    sc.fillStyle = `#${I.outline.toString(16).padStart(6, '0')}`;
    sc.fillRect(0, 0, W, W);
    makeCanvasTexture(scene, key, S, S, (ctx) => {
      const pad = I.outlinePx * 2.6;
      const k = (S - pad * 2) / Math.max(bw, bh);
      const dx = (S - bw * k) / 2;
      const dy = (S - bh * k) / 2;
      const put = (src, ox, oy) => ctx.drawImage(src, x0, y0, bw, bh, dx + ox, dy + oy, bw * k, bh * k);
      const r = I.outlinePx * (S / 40); // the outline's width in this texture
      for (let a = 0; a < 16; a++) put(sil, Math.cos((a / 16) * Math.PI * 2) * r, Math.sin((a / 16) * Math.PI * 2) * r);
      put(off, 0, 0);
    }, 1);
  });
}

if (typeof window !== 'undefined') window.__palette = { assignColours, applyAssignment, PALETTE, lightness }; // (for checking from the console)
