// The pieces every menu screen shares (values: SETTINGS.menuFix):
//   menuMetrics()      where the header sits and where the content below it starts, from the real screen edges
//   MenuHeader         ONE Back button + title + settings gear, the same place and size on every menu screen
//   makeSocket()       one colour slot (a solid sand "socket" with a slime sitting in it), used by the setup
//                      screen and the co-op lobby
//   makeSelectBorder() the cream border with a soft glow round the chosen item
//   stackBlocks()      lay blocks out from the top of the content area, with gaps that grow on tall screens
//   checkMenu()        (?debug=1) warn about menu elements that are invisible, at zero scale or off the screen
import Phaser from 'phaser';
import { SETTINGS } from './settings.js';
import { VIEW } from './view.js';
import { RoundButton, createIconTexture, roleColors, FONT } from './ui.js';
import { createSlimeTexture, createFaceTexture, createShadowTexture } from './art.js';
import { sound } from './audio.js';
import { menuTextures } from './SettingsMenu.js';

const MF = () => SETTINGS.menuFix;

// ── where things go (design px, from the real edges of the screen, inside the safe area) ──
export function menuMetrics() {
  const H = MF().header;
  const f = VIEW.f;
  const size = Math.round(H.buttonCssPx / f);
  const m = H.marginCssPx / f;
  const left = VIEW.left + VIEW.safe.left + m;
  const right = VIEW.right - VIEW.safe.right - m;
  const top = VIEW.top + VIEW.safe.top + m;
  return {
    size, left, right, top,
    cy: top + size / 2,                                   // the middle of the header row
    backX: left + size / 2, gearX: right - size / 2,
    titleX: SETTINGS.canvas.width / 2,
    contentTop: top + size + SETTINGS.polish2.layout.titleGapCssPx / f, // the first content starts here, on every screen (a clear gap under the title plaque)
    contentBottom: VIEW.bottom - SETTINGS.phoneFix2.view.bottomClearCssPx / f, // nothing in the bottom 70 CSS px
  };
}

// put a round button at (x, y), `size` wide, with a touch area of at least minHitCssPx
export function fitRound(btn, x, y, size) {
  btn.root.setPosition(x, y).setScale(size / btn.size);
  const r = Math.max(size / 2 + 4, MF().header.minHitCssPx / VIEW.f / 2);
  btn.zone.setPosition(x, y).setSize(r * 2, r * 2);
  const area = btn.zone.input && btn.zone.input.hitArea;
  if (area) { area.x = r; area.y = r; area.radius = r; }
  btn.hitRadius = r;
}

// ── the header ───────────────────────────────────────────────────────────────────
export class MenuHeader {
  // o = { depth }
  constructor(scene, o = {}) {
    this.scene = scene;
    this.depth = o.depth ?? 125;
    this.stack = [];
    this.state = null;
    const M = menuMetrics();
    const bs = M.size;
    if (!scene.textures.exists('sm-title')) menuTextures(scene, false); // (the wooden title strip)
    createIconTexture(scene, 'pp-icon-back', 'back', 0xffffff);
    if (!scene.textures.exists('ss-icon-gear')) createIconTexture(scene, 'ss-icon-gear', 'gear', SETTINGS.startScreen.gearButton.icon);
    this.root = scene.add.container(0, 0).setDepth(this.depth).setVisible(false);
    this.banner = scene.add.image(M.titleX, M.cy, 'sm-title');
    this.title = scene.add.text(M.titleX, M.cy, '', {
      fontFamily: FONT, fontStyle: 'bold', fontSize: '40px', color: '#fff1c9', stroke: '#3a1f0c', strokeThickness: 9,
    }).setOrigin(0.5);
    this.title.setShadow(0, 4, 'rgba(30,12,2,0.6)', 2);
    this.root.add([this.banner, this.title]);
    const pxPerCss = scene.scale.displayScale?.x || 1;
    this.back = new RoundButton(scene, M.backX, M.cy, 'mh-back', bs, 'pp-icon-back', {
      colors: roleColors('teal'), depth: this.depth + 1, sinkPx: 5, iconScale: 0.95, minHitPx: MF().header.minHitCssPx, pxPerCssPx: pxPerCss,
      onClick: () => { const s = this.state; if (s && s.onBack) s.onBack(); },
    });
    this.gear = new RoundButton(scene, M.gearX, M.cy, 'mh-gear', bs, 'ss-icon-gear', {
      colors: roleColors('orange'), depth: this.depth + 1, sinkPx: 5, iconScale: 0.72, minHitPx: MF().header.minHitCssPx, pxPerCssPx: pxPerCss,
      onClick: () => { const s = this.state; if (s && s.onGear) s.onGear(); },
    });
    this.layout();
    this.apply();
  }

  // show the header for a screen: { title, onBack, onGear }  (no onBack / onGear: that button is hidden)
  show(state) {
    this.state = state;
    this.apply();
  }

  hide() {
    this.state = null;
    this.apply();
  }

  // the settings screen opens over another screen and returns to it when it closes
  push(state) {
    this.stack.push(this.state);
    this.show(state);
  }

  pop() {
    if (this.stack.length) this.show(this.stack.pop());
  }

  setTitle(text) {
    if (this.state) this.state.title = text;
    this.fitTitle(text);
  }

  apply() {
    const s = this.state;
    const on = !!s;
    this.root.setVisible(on);
    const set = (btn, show) => {
      btn.root.setVisible(on && show);
      if (btn.zone.input) btn.zone.input.enabled = on && show;
    };
    set(this.back, on && !!s.onBack);
    set(this.gear, on && !!s.onGear);
    if (on) this.fitTitle(s.title || '');
  }

  // the wooden strip between the two buttons, with the title shrunk to fit
  fitTitle(text) {
    const M = menuMetrics();
    const H = MF().header;
    const slots = M.size * 2 + 24 / VIEW.f; // room kept for Back and gear
    const room = Math.max(120, (M.right - M.left) - slots);
    const bh = Math.round(M.size * H.titleHeightRatio);
    const bw = Math.min(Math.round((bh * 460) / 150), room);
    this.banner.setPosition(M.titleX, M.cy).setDisplaySize(bw, Math.round((bw * 150) / 460));
    const inner = bw * (420 / 460) - 44;
    this.title.setPosition(M.titleX, M.cy - 2).setText(text);
    let px = Math.round(M.size * H.titleFontRatio);
    this.title.setFontSize(px);
    while (this.title.width > inner && px > H.titleMinFontPx) { px -= 1; this.title.setFontSize(px); }
    this.title.setStroke('#3a1f0c', Math.max(4, Math.round(px / 5)));
  }

  // re-place everything (the screen changed size, was rotated, went fullscreen, ...)
  layout() {
    const M = menuMetrics();
    fitRound(this.back, M.backX, M.cy, M.size);
    fitRound(this.gear, M.gearX, M.cy, M.size);
    this.fitTitle(this.state ? this.state.title || '' : '');
  }

  destroy() {
    this.back.destroy();
    this.gear.destroy();
    this.root.destroy();
  }
}

// ── the cream border with a soft glow round a rounded shape centred at (0, 0) ─────────────
export function makeSelectBorder(scene, w, h, radius) {
  const S = SETTINGS.fixPass2.selected;
  const g = scene.add.graphics();
  const ring = (grow, lw, col, a) => {
    g.lineStyle(lw, col, a);
    g.strokeRoundedRect(-w / 2 - grow, -h / 2 - grow, w + grow * 2, h + grow * 2, radius + grow);
  };
  const steps = 5;
  for (let i = steps; i >= 1; i--) ring(S.borderWidth / 2 + (S.glowPx * i) / steps / 2, S.borderWidth + (S.glowPx * i) / steps, S.glowColor, (S.glowAlpha / steps) * 0.9);
  ring(S.borderWidth / 2, S.borderWidth, S.border, 1);
  g.lineStyle(2, 0xffffff, S.innerHighlightAlpha);
  g.strokeRoundedRect(-w / 2 + S.borderWidth, -h / 2 + S.borderWidth, w - S.borderWidth * 2, h - S.borderWidth * 2, Math.max(2, radius - S.borderWidth));
  return g.setVisible(false);
}

// ── one colour slot ─────────────────────────────────────────────────────────────────────
// A solid sand socket (no see-through), a soft inner shadow, and the slime sitting in it wearing its
// accessory. o = { prefix, onPick(id), isTaken(id) }. Returns { id, root, slime, body, face, shadow, sel, tick,
// hit, size, setTaken(bool) }.
export function makeSocket(scene, p, x, y, o = {}) {
  const sc = scene;
  const G = MF().grid;
  const K = MF().socket;
  const R = G.slimeR;
  const px = o.prefix || 'su';
  const bodyKey = `${px}-body-${p.id}`;
  const faceKey = `${px}-face-${p.id}`;
  const k = SETTINGS.setupScreen.accessoryScale[p.accessory] ?? 0.9;
  let size;
  if (!sc.textures.exists(bodyKey)) size = createSlimeTexture(sc, bodyKey, p.hex, R, [p.accessory], 2, k);
  else size = Math.ceil(R * 2 + Math.ceil(R * 0.6) * 2);
  if (!sc.textures.exists(faceKey)) createFaceTexture(sc, faceKey, p.hex, R, { expr: 'neutral', cheeks: false }, 2);
  if (!sc.textures.exists(`${px}-shadow`)) createShadowTexture(sc, `${px}-shadow`, R);

  const w = G.cellW;
  const h = G.cellH;
  const r = K.radius;
  const root = sc.add.container(x, y);
  const bg = sc.add.graphics();
  bg.fillStyle(K.shade, 0.22);
  bg.fillRoundedRect(-w / 2, -h / 2 + 7, w, h, r);            // a soft shadow under the socket
  bg.fillStyle(K.lip, 1);
  bg.fillRoundedRect(-w / 2, -h / 2 + 3, w, h, r);            // the light lower lip
  bg.fillStyle(K.rim, 1);
  bg.fillRoundedRect(-w / 2, -h / 2, w, h, r);                // the rim
  bg.fillStyle(K.face, 1);
  bg.fillRoundedRect(-w / 2 + 6, -h / 2 + 6, w - 12, h - 12, r - 5);   // the sand floor of the socket
  for (let i = 0; i < 6; i++) {                               // inner shadow, darkest at the top and left edges
    bg.lineStyle(3, K.shade, 0.11 * (1 - i / 6));
    bg.strokeRoundedRect(-w / 2 + 6 + i * 1.6, -h / 2 + 6 + i * 2.2, w - 12 - i * 1.6, h - 12 - i * 2.2, Math.max(4, r - 5 - i));
  }
  const slimeY = Math.round(h * 0.095);                       // the body sits a little low so the accessory has room above
  const shadow = sc.add.image(0, slimeY + R * 0.78, `${px}-shadow`).setDisplaySize(R * 2.5, R * 1.3).setAlpha(0.7);
  const slime = sc.add.container(0, slimeY + R * 0.78);       // pivot at the ground, so the bounce squashes from the floor
  const body = sc.add.image(0, -R * 0.78, bodyKey).setDisplaySize(size, size);
  const face = sc.add.image(0, -R * 0.78, faceKey).setDisplaySize(size, size);
  slime.add([body, face]);
  const sel = makeSelectBorder(sc, w, h, r);
  const tick = sc.add.graphics();                             // a small green disc with a white check, top right
  tick.fillStyle(0x000000, 0.25);
  tick.fillCircle(2, 3, 22);
  tick.fillStyle(0x2fc768, 1);
  tick.fillCircle(0, 0, 21);
  tick.lineStyle(4, 0xffffff, 1);
  tick.strokeCircle(0, 0, 21);
  tick.lineStyle(7, 0xffffff, 1);
  tick.beginPath();
  tick.moveTo(-9, 1);
  tick.lineTo(-2, 8);
  tick.lineTo(10, -8);
  tick.strokePath();
  tick.setPosition(w / 2 - 14, -h / 2 + 16).setVisible(false);
  const hit = sc.add.zone(0, 0, w, h).setInteractive();
  hit.input.cursor = 'pointer';
  const cell = { id: p.id, root, slime, body, face, shadow, sel, tick, hit, size, taken: false, bodyKey, faceKey };
  hit.on('pointerup', () => {
    if (cell.taken) return;
    sound.click();
    if (o.onPick) o.onPick(p.id);
  });
  // a taken colour is greyed out (the socket stays solid)
  cell.setTaken = (t) => {
    cell.taken = !!t;
    body.setTint(t ? K.takenTint : 0xffffff);
    face.setAlpha(t ? K.takenAlpha : 1);
    body.setAlpha(t ? K.takenAlpha : 1);
    shadow.setAlpha(t ? 0.25 : 0.7);
  };
  root.add([bg, shadow, slime, sel, tick, hit]);
  return cell;
}

// how far down to push a block of height `h` so it is centred in the space between the header and the bottom safe area
export function centreOffset(h) {
  if (!SETTINGS.polish2.layout.centre) return 0;
  const M = menuMetrics();
  return Math.max(0, (M.contentBottom - M.contentTop - h) / 2);
}

// the height blocks take up when stacked (without placing them)
export function stackHeight(blocks, avail, minGap, maxGap) {
  const total = blocks.reduce((s, b) => s + b.h, 0);
  const n = blocks.length;
  const gap = n > 1 ? Math.max(minGap, Math.min(maxGap, (avail - total) / (n - 1))) : 0;
  return total + gap * (n - 1);
}

// ── stacking ────────────────────────────────────────────────────────────────────────────
// blocks = [{ h, place(centreY) }], laid out from y = 0 (the top of the content area). The gap between
// blocks is as big as the room allows, between stack.minGap and stack.maxGap.
export function stackBlocks(blocks, avail, minGap, maxGap) {
  const total = blocks.reduce((s, b) => s + b.h, 0);
  const n = blocks.length;
  const gap = n > 1 ? Math.max(minGap, Math.min(maxGap, (avail - total) / (n - 1))) : 0;
  let y = 0;
  blocks.forEach((b) => { b.place(y + b.h / 2); y += b.h + gap; });
  return { gap, height: y - gap };
}

// ── the menu health check (?debug=1) ─────────────────────────────────────────────────────
const debugOn = () => { try { return new URLSearchParams(window.location.search).get('debug') === '1'; } catch (e) { return false; } };

// why a game object would not be seen (or null if it would)
export function whyHidden(obj) {
  if (!obj || !obj.scene) return 'destroyed';
  let alpha = 1;
  for (let o = obj; o; o = o.parentContainer) {
    if (o.visible === false) return 'not visible';
    alpha *= o.alpha === undefined ? 1 : o.alpha;
  }
  if (alpha <= 0.01) return 'alpha 0';
  const m = obj.getWorldTransformMatrix();
  if (Math.abs(m.scaleX) < 1e-3 || Math.abs(m.scaleY) < 1e-3) return 'zero scale';
  const e = MF().check.edgePx;
  if (!isFinite(m.tx) || !isFinite(m.ty)) return 'bad position';
  if (m.tx < VIEW.left - e || m.tx > VIEW.right + e || m.ty < VIEW.top - e || m.ty > VIEW.bottom + e) return `off screen (${Math.round(m.tx)}, ${Math.round(m.ty)})`;
  return null;
}

// items = { name: gameObject }; logs a warning for each one that would not be seen
export function checkMenu(scene, label, items) {
  if (!MF().check.on || !debugOn()) return [];
  const bad = [];
  for (const [name, obj] of Object.entries(items)) {
    if (!obj) continue;
    const why = whyHidden(obj);
    if (why) bad.push(`${label}: ${name} is ${why}`);
  }
  bad.forEach((msg) => {
    console.warn(`[menu check] ${msg}`);
    (window.__errors = window.__errors || []).push(`menu check - ${msg}`);
  });
  return bad;
}
