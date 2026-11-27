// The visible screen. The game is designed on a 720 x 1400 area (the "design area": the board, the
// HUD and every button live there and keep their shape), but the canvas always fills the WHOLE
// screen: the design area is fitted inside the safe part of the screen (never stretched) and the
// backgrounds are drawn out to every edge. Everything in the game keeps using design coordinates;
// the camera is simply scrolled so the design area sits in the middle.
//
//   VIEW.gw, VIEW.gh        the canvas size in game pixels (one game pixel = 1 / VIEW.f CSS pixels)
//   VIEW.ox, VIEW.oy        where the design area's top-left corner sits on that canvas
//   VIEW.left/right/top/bottom   the whole visible screen in DESIGN coordinates
//   VIEW.safe.*             the notch / system-bar insets, in design pixels
//   VIEW.f                  CSS pixels per design pixel (about 0.54 on a 390 px wide phone)
//   cssToDesign(px)         a size in CSS pixels, as design pixels (for minimum touch sizes and text)
//
// Values: SETTINGS.phoneFix2.view.
import { SETTINGS } from './settings.js';

const DW = SETTINGS.canvas.width;
const DH = SETTINGS.canvas.height;

export const VIEW = {
  gw: DW, gh: DH, ox: 0, oy: 0, f: 1,
  left: 0, right: DW, top: 0, bottom: DH,
  safe: { top: 0, right: 0, bottom: 0, left: 0 },
  cssW: DW, cssH: DH,
};
const listeners = new Set();
export function onView(cb) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
export const cssToDesign = (px) => px / VIEW.f;

let align = 'center'; // 'center' or 'top' (see setVerticalAlign)
let applyView = null;
// Where the design area sits vertically: centred, or pinned to the top of the safe area (then any spare
// height on a tall screen is below it, for scenery). The match screen pins to the top.
export function setVerticalAlign(mode) {
  if (mode === align) return;
  align = mode;
  if (applyView) applyView();
}

let probe = null;
function readSafe() {
  if (!probe) probe = document.getElementById('safe');
  if (!probe) return { top: 0, right: 0, bottom: 0, left: 0 };
  const cs = getComputedStyle(probe);
  const n = (v) => parseFloat(v) || 0;
  return { top: n(cs.paddingTop), right: n(cs.paddingRight), bottom: n(cs.paddingBottom), left: n(cs.paddingLeft) };
}

// work out the layout for the current window; returns true if anything changed
export function computeView() {
  const P = SETTINGS.phoneFix2.view;
  const box = document.getElementById('game');
  const r = box ? box.getBoundingClientRect() : { width: window.innerWidth, height: window.innerHeight };
  const cssW = Math.max(100, Math.round(r.width));
  const cssH = Math.max(100, Math.round(r.height));
  const s = readSafe();
  const safeW = Math.max(50, cssW - s.left - s.right);
  const safeH = Math.max(50, cssH - s.top - s.bottom);
  const f = Math.min(safeW / DW, safeH / DH); // fit INSIDE the safe area (never stretched)
  const gw = Math.min(P.maxGamePx, Math.round(cssW / f));
  const gh = Math.min(P.maxGamePx, Math.round(cssH / f));
  // the design area is centred inside the safe rectangle
  const ox = (s.left + (safeW - DW * f) / 2) / f;
  const gap = SETTINGS.phoneFix2.layout.topGapCssPx || 0;
  const oy = align === 'top' ? (s.top + gap) / f : (s.top + (safeH - DH * f) / 2) / f;
  const changed = gw !== VIEW.gw || gh !== VIEW.gh || Math.abs(ox - VIEW.ox) > 0.5 || Math.abs(oy - VIEW.oy) > 0.5 || Math.abs(f - VIEW.f) > 1e-4;
  Object.assign(VIEW, {
    gw, gh, ox, oy, f, cssW, cssH,
    left: -ox, right: gw - ox, top: -oy, bottom: gh - oy,
    safe: { top: s.top / f, right: s.right / f, bottom: s.bottom / f, left: s.left / f },
  });
  return changed;
}

// Make the canvas fill the screen and keep it that way (resize, orientation, fullscreen, the browser
// bar sliding away). `game` is the Phaser game.
export function installView(game) {
  const apply = () => {
    // while a text box has the keyboard open (the room code), the game is left exactly as it is
    const a = document.activeElement;
    if (a && a.tagName === 'INPUT') return;
    const changed = computeView();
    if (changed) {
      game.scale.setGameSize(VIEW.gw, VIEW.gh);
      game.scale.refresh();
      listeners.forEach((cb) => cb(VIEW));
    }
  };
  // scroll every active scene's camera so the design area sits where VIEW says (cheap; once per frame)
  game.events.on('prerender', () => {
    for (const sc of game.scene.getScenes(true)) {
      const cam = sc.cameras && sc.cameras.main;
      if (cam) cam.setScroll(-VIEW.ox, -VIEW.oy);
    }
  });
  let t = 0;
  const later = () => { clearTimeout(t); t = setTimeout(apply, 60); };
  window.addEventListener('resize', later);
  window.addEventListener('orientationchange', () => setTimeout(apply, 200));
  document.addEventListener('fullscreenchange', later);
  document.addEventListener('webkitfullscreenchange', later);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', later);
  // (some browsers change the visible size, as the address bar slides away, without a resize event: look twice a second)
  setInterval(apply, 500);
  applyView = apply;
  return apply;
}

// The style of the hint under the board ("Pull back anywhere to aim") and of the power / angle readout
// while pulling: cream text with a thick dark-brown outline and a soft shadow, sized so it is at least
// 20 CSS px (hint) or 18 CSS px (readout) on the real screen, whatever the phone.
const FONT = '"Trebuchet MS", "Segoe UI", Verdana, sans-serif';
export function textStyle(kind) {
  const T = SETTINGS.phoneFix2.text;
  const hint = kind === 'hint';
  const px = Math.round(Math.max(hint ? 30 : 26, (hint ? T.hintMinCssPx : T.readoutMinCssPx) / VIEW.f));
  return {
    px,
    style: {
      fontFamily: FONT, fontStyle: 'bold', fontSize: `${px}px`, color: T.color,
      stroke: T.outline, strokeThickness: Math.min(14, Math.round(T.outlinePx / VIEW.f)),
    },
  };
}
export function applyHintShadow(text) {
  return text.setShadow(0, 3, SETTINGS.phoneFix2.text.shadow, 4);
}
