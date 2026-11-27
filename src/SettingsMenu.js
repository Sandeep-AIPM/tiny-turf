// The settings menu: a cream card that slides up over a dimmed screen. Rows with a left
// icon: Bot level, Paint style, Show live score, How to play (Replay). Choices are saved in
// localStorage and applied to SETTINGS straight away. It works in any scene, so the match
// screen can open it later with the same two lines.
import Phaser from 'phaser';
import { SETTINGS } from './settings.js';
import { loadJSON, saveJSON, setFlag } from './storage.js';
import { makeCanvasTexture } from './art.js';
import { sound } from './audio.js';
import { requestFullscreen, exitFullscreen } from './fullscreen.js';
import { createIconTexture, createPillTexture, roleColors, cssHex, mixHex, FONT } from './ui.js';
import { menuMetrics, centreOffset, checkMenu } from './menuKit.js';

const BOT_LEVELS = ['easy', 'medium', 'hard'];
const PAINT_STYLES = ['blocky', 'smooth'];
const PW = 640; // panel width
// Layout, in canvas px (the game is drawn 720 wide; on a 390 px phone one canvas px is about
// 0.54 css px, so ICON is about 40 px, TOGGLE rows about 56 px and the gaps about 12 px).
const BORDER = 14; // the card's wood border
const PAD = 37; // inner padding, about 20 px
const ICON = 74; // round icon
const ROW_H = 96; // a row with one control at the right
const PILLROW_H = 158; // label above, a full-width row of pills below
const ROW_GAP = 16;
const TOP = 34; // (the title and the Back button are the shared header above the card)
const PILL_H = 78;
const CONTROL_H = 70; // toggles and the Replay button
const CONTENT_W = PW - 2 * (BORDER + PAD);
const PILL_GAP = 14;
const PILL3_W = Math.floor((CONTENT_W - 2 * PILL_GAP) / 3);
const PILL2_W = Math.floor((CONTENT_W - PILL_GAP) / 2);
const REPLAY_W = 210;
const HINT_H = 56; // the small iPhone hint at the bottom
const PH = TOP + 2 * PILLROW_H + 5 * ROW_H + 6 * ROW_GAP + HINT_H + PAD + BORDER; // panel height

export function readPrefs() {
  const D = SETTINGS.settingsMenu.defaults;
  const s = loadJSON(SETTINGS.settingsMenu.storageKey, {});
  return {
    botLevel: BOT_LEVELS.includes(s.botLevel) ? s.botLevel : D.botLevel,
    // the paint style is NOT remembered: every launch starts smooth, and a change made here
    // only lasts for this session
    paintStyle: PAINT_STYLES.includes(SETTINGS.paint.defaultMode) ? SETTINGS.paint.defaultMode : D.paintStyle,
    showLiveScore: typeof s.showLiveScore === 'boolean' ? s.showLiveScore : D.showLiveScore,
    musicOn: typeof s.musicOn === 'boolean' ? s.musicOn : D.musicOn,
    soundOn: typeof s.soundOn === 'boolean' ? s.soundOn : D.soundOn,
    fullscreen: typeof s.fullscreen === 'boolean' ? s.fullscreen : SETTINGS.phoneFix2.fullscreen.default,
  };
}

export default class SettingsMenu {
  // o = { depth, onChange(prefs), onReplay(), onClose() }
  constructor(scene, o = {}) {
    this.scene = scene;
    this.o = o;
    this.depth = o.depth ?? 100;
    this.isOpen = false;
    this.prefs = readPrefs();
    this.build();
  }

  // ── textures ────────────────────────────────────────────────────────────────
  makeTextures(withCard = true) {
    const sc = this.scene;
    const M = SETTINGS.settingsMenu;
    const P = M.pill;
    // the choice pills: every pill in a group shares the width evenly (so there is one size per group)
    const on = { top: P.selectedTop, main: P.selected, rim: P.selectedRim };
    const off = { top: mixHex(P.sand, 0xffffff, 0.45), main: P.sand, rim: P.sandRim };
    this.pills = {};
    for (const w of [PILL3_W, PILL2_W]) {
      this.pills[w] = { on: createPillTexture(sc, `sm-pill-on-${w}`, w, PILL_H, on), off: createPillTexture(sc, `sm-pill-off-${w}`, w, PILL_H, off) };
    }
    this.pillOnW = createPillTexture(sc, 'sm-pillw-on', REPLAY_W, CONTROL_H, roleColors('teal')); // Replay: teal, as tall as a toggle
    // toggles: ON is clearly green, OFF is clearly grey
    this.trackOn = createPillTexture(sc, 'sm-track-on', 136, CONTROL_H, { top: P.selectedTop, main: P.selected, rim: P.selectedRim });
    this.trackOff = createPillTexture(sc, 'sm-track-off', 136, CONTROL_H, { top: 0xdcdcdc, main: 0xb4b4b4, rim: 0x8c8c8c });
    if (!sc.textures.exists('sm-knob')) makeCanvasTexture(sc, 'sm-knob', 64, 64, (ctx) => {
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath(); ctx.arc(32, 36, 26, 0, Math.PI * 2); ctx.fill();
      const g = ctx.createLinearGradient(0, 8, 0, 56);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(1, '#e6dcc4');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(32, 32, 26, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath(); ctx.ellipse(24, 20, 10, 5, -0.5, 0, Math.PI * 2); ctx.fill();
    }, 2);
    // the card, with a soft drop shadow
    if (withCard && !sc.textures.exists('sm-card')) makeCanvasTexture(sc, 'sm-card', PW + 60, PH + 80, (ctx) => {
      const x = 30, y = 30;
      ctx.fillStyle = `rgba(40,20,5,${M.panel.shadowAlpha})`;
      ctx.beginPath(); ctx.roundRect(x, y + 18, PW, PH, 54); ctx.fill();
      ctx.fillStyle = cssHex(M.panel.border);
      ctx.beginPath(); ctx.roundRect(x, y, PW, PH, 54); ctx.fill();
      ctx.fillStyle = cssHex(M.panel.fill);
      ctx.beginPath(); ctx.roundRect(x + 14, y + 14, PW - 28, PH - 28, 42); ctx.fill();
      // a faint lighter band along the top inside
      // soft inner shadow just inside the border, so the card looks like a raised tray
      ctx.save();
      ctx.beginPath(); ctx.roundRect(x + 14, y + 14, PW - 28, PH - 28, 42); ctx.clip();
      ctx.strokeStyle = 'rgba(120,70,25,0.17)'; ctx.lineWidth = 18;
      ctx.beginPath(); ctx.roundRect(x + 14, y + 14, PW - 28, PH - 28, 42); ctx.stroke();
      ctx.restore();
      const g = ctx.createLinearGradient(0, y + 14, 0, y + 200);
      g.addColorStop(0, 'rgba(255,255,255,0.5)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.roundRect(x + 14, y + 14, PW - 28, 190, [42, 42, 0, 0]); ctx.fill();
    }, 2);
    // the title strip: a wood-brown banner
    if (!sc.textures.exists('sm-title')) makeCanvasTexture(sc, 'sm-title', 460, 150, (ctx) => {
      const w = 420, h = 108, x = 20, y = 18;
      ctx.fillStyle = 'rgba(30,15,5,0.35)';
      ctx.beginPath(); ctx.roundRect(x, y + 12, w, h, 38); ctx.fill();
      ctx.fillStyle = cssHex(mixHex(M.panel.title, 0x000000, 0.35));
      ctx.beginPath(); ctx.roundRect(x, y, w, h, 38); ctx.fill();
      const g = ctx.createLinearGradient(0, y, 0, y + h);
      g.addColorStop(0, cssHex(mixHex(M.panel.title, 0xffffff, 0.22)));
      g.addColorStop(1, cssHex(M.panel.title));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.roundRect(x + 6, y + 6, w - 12, h - 18, 32); ctx.fill();
      // wood grain
      ctx.strokeStyle = 'rgba(60,30,10,0.18)';
      ctx.lineWidth = 3;
      for (let k = 0; k < 4; k++) {
        ctx.beginPath();
        ctx.moveTo(x + 24, y + 22 + k * 20);
        ctx.bezierCurveTo(x + 150, y + 14 + k * 20, x + 260, y + 34 + k * 20, x + w - 24, y + 22 + k * 20);
        ctx.stroke();
      }
    }, 2);
    for (const k of ['bot', 'drop', 'eye', 'music', 'sound', 'full', 'help']) createIconTexture(sc, `sm-icon-${k}`, k, 0xfff3d6, false);
    createIconTexture(sc, 'sm-icon-x', 'x', 0xffffff);
    createIconTexture(sc, 'sm-icon-replay', 'play', 0xffffff, false);
  }

  // ── layout ────────────────────────────────────────────────────────────────────
  // A clean grid inside the card. Every row is: a round icon at the left (fully inside the card),
  // the label, and the control at the right. Bot level and Paint style are wider, so their label
  // goes on its own line above a full-width row of evenly sized pills. Rows are separated by a
  // thin divider. The label font shrinks to fit rather than ever touching a control.
  build() {
    const sc = this.scene;
    const M = SETTINGS.settingsMenu;
    const W = SETTINGS.canvas.width;
    const H = SETTINGS.canvas.height;
    this.makeTextures();

    this.root = sc.add.container(0, 0).setDepth(this.depth).setVisible(false);
    // dim layer (a light dim, so the scene keeps its colour): swallows touches, and a tap on it closes the menu
    this.dim = sc.add.rectangle(W / 2, H / 2, W * 5, H * 4, 0x000000, M.overlayAlpha).setAlpha(0);
    this.dim.setInteractive();
    this.dim.on('pointerup', () => this.close());
    this.root.add(this.dim);

    this.panel = sc.add.container(W / 2, this.homeY());
    this.root.add(this.panel);
    const card = sc.add.image(0, 0, 'sm-card').setDisplaySize(PW + 60, PH + 80);
    this.panel.add(card);
    // a quiet hit area over the card, so taps on the card itself do nothing
    const block = sc.add.zone(0, 0, PW, PH).setInteractive();
    this.panel.add(block);
    const top = -PH / 2;
    // rows
    const left = -PW / 2 + BORDER + PAD; // the content's left edge
    const right = PW / 2 - BORDER - PAD;
    const rows = [
      { kind: 'pills', icon: 'bot', label: 'Bot level' },
      { kind: 'pills', icon: 'drop', label: 'Paint style' },
      { kind: 'toggle', icon: 'eye', label: 'Show live score', key: 'showLiveScore' },
      { kind: 'toggle', icon: 'music', label: 'Music', key: 'musicOn' },
      { kind: 'toggle', icon: 'sound', label: 'Sound', key: 'soundOn' },
      { kind: 'toggle', icon: 'full', label: 'Fullscreen', key: 'fullscreen' },
      { kind: 'replay', icon: 'help', label: 'How to play' },
    ];
    this.toggles = {};
    let y = top + TOP;
    rows.forEach((r, i) => {
      const h = r.kind === 'pills' ? PILLROW_H : ROW_H;
      const cy = r.kind === 'pills' ? y + ICON / 2 : y + h / 2; // the icon and label line
      // the round icon, fully inside the card
      this.panel.add([
        sc.add.circle(left + ICON / 2, cy, ICON / 2, M.panel.border).setStrokeStyle(4, mixHex(M.panel.border, 0x000000, 0.3)),
        sc.add.image(left + ICON / 2, cy, `sm-icon-${r.icon}`).setScale(0.42),
      ]);
      // the label (shrinks to fit, never touching the control)
      const labelX = left + ICON + 22;
      const avail = (r.kind === 'pills' ? right : right - 150) - labelX;
      const text = sc.add.text(labelX, cy, r.label, {
        fontFamily: FONT, fontStyle: 'bold', fontSize: '36px', color: cssHex(M.pill.label), stroke: '#fff3d6', strokeThickness: 3,
      }).setOrigin(0, 0.5);
      for (let px = 36; text.width > avail && px > 28; px -= 1) text.setFontSize(px);
      this.panel.add(text);
      if (r.kind === 'pills') {
        const py = y + ICON + 12 + PILL_H / 2;
        if (r.icon === 'bot') this.botPills = this.makePillRow(left, right, py, BOT_LEVELS, ['Easy', 'Medium', 'Hard'], PILL3_W, (v) => this.set({ botLevel: v }), () => this.prefs.botLevel);
        else this.paintPills = this.makePillRow(left, right, py, PAINT_STYLES, ['Blocky', 'Smooth'], PILL2_W, (v) => this.set({ paintStyle: v }), () => this.prefs.paintStyle);
      } else if (r.kind === 'toggle') {
        this.makeToggle(right - 68, cy, r.key);
      } else {
        this.makeReplay(right - REPLAY_W / 2, cy);
      }
      y += h;
      if (i < rows.length - 1) {
        this.panel.add(sc.add.rectangle(0, y + ROW_GAP / 2, CONTENT_W, 3, M.pill.sandRim, 0.45));
        y += ROW_GAP;
      }
    });
    // the iPhone hint (Safari cannot make a page fullscreen; a home-screen app can)
    const hint = sc.add.text(0, top + PH - BORDER - PAD - HINT_H / 2 + 6, SETTINGS.phoneFix2.fullscreen.hint, {
      fontFamily: FONT, fontStyle: 'bold', fontSize: '22px', color: cssHex(M.pill.label), align: 'center', wordWrap: { width: CONTENT_W },
    }).setOrigin(0.5);
    this.panel.add(hint);
    this.refresh(false);
  }

  // A row of pills that share the width evenly: same size, same spacing, text centred.
  makePillRow(left, right, y, values, labels, w, onPick, current) {
    const sc = this.scene;
    const M = SETTINGS.settingsMenu;
    const tex = this.pills[w];
    const n = values.length;
    const gap = (right - left - n * w) / (n - 1);
    const items = values.map((v, i) => {
      const x = left + w / 2 + i * (w + gap);
      const img = sc.add.image(x, y, `sm-pill-off-${w}`).setDisplaySize(tex.off.W, tex.off.H);
      const txt = sc.add.text(x, y - 4, labels[i], { fontFamily: FONT, fontStyle: 'bold', fontSize: '32px', color: cssHex(M.pill.label) }).setOrigin(0.5);
      for (let px = 32; txt.width > w - 24 && px > 22; px -= 1) txt.setFontSize(px);
      const hit = sc.add.zone(x, y, w + 4, PILL_H + 22).setInteractive();
      hit.input.cursor = 'pointer';
      hit.on('pointerup', () => { sound.click(); onPick(v); this.press(img, txt); });
      this.panel.add([img, txt, hit]);
      return { v, img, txt };
    });
    return { items, current, w };
  }

  press(img, txt) {
    this.scene.tweens.add({ targets: [img, txt], scaleX: '*=1.05', scaleY: '*=0.94', duration: 70, yoyo: true });
  }

  makeToggle(x, y, key) {
    const sc = this.scene;
    const track = sc.add.image(x, y, 'sm-track-on').setDisplaySize(this.trackOn.W, this.trackOn.H);
    const knob = sc.add.image(x + 32, y - 3, 'sm-knob').setDisplaySize(64, 64);
    const hit = sc.add.zone(x, y, 170, 100).setInteractive();
    hit.input.cursor = 'pointer';
    hit.on('pointerup', () => { sound.click(); this.set({ [key]: !this.prefs[key] }); });
    this.panel.add([track, knob, hit]);
    this.toggles[key] = { track, knob, x };
  }

  // the Replay button: a teal pill, as tall as a toggle, with the play triangle
  makeReplay(x, y) {
    const sc = this.scene;
    const img = sc.add.image(x, y, 'sm-pillw-on').setDisplaySize(this.pillOnW.W, this.pillOnW.H);
    const tri = sc.add.image(x - 66, y - 3, 'sm-icon-replay').setScale(0.3);
    const txt = sc.add.text(x + 14, y - 4, 'Replay', { fontFamily: FONT, fontStyle: 'bold', fontSize: '32px', color: '#ffffff' }).setOrigin(0.5);
    txt.setShadow(0, 2, 'rgba(0,60,20,0.5)', 2);
    const hit = sc.add.zone(x, y, REPLAY_W + 14, CONTROL_H + 30).setInteractive();
    hit.input.cursor = 'pointer';
    hit.on('pointerup', () => this.replay());
    this.panel.add([img, tri, txt, hit]);
  }

  // the hint hand runs once, on the next match (the menu closes first)
  replay() {
    sound.click();
    setFlag(SETTINGS.tutorial.replayKey, true);
    if (this.o.onReplay) this.o.onReplay();
    this.close();
  }

  // ── state ────────────────────────────────────────────────────────────────────
  set(patch) {
    Object.assign(this.prefs, patch);
    const { paintStyle, ...remembered } = this.prefs; // (the paint style is session-only)
    saveJSON(SETTINGS.settingsMenu.storageKey, { ...loadJSON(SETTINGS.settingsMenu.storageKey, {}), ...remembered });
    SETTINGS.bots.difficulty = this.prefs.botLevel;
    SETTINGS.paint.defaultMode = this.prefs.paintStyle;
    SETTINGS.hud.showLiveScore = this.prefs.showLiveScore;
    SETTINGS.audio.musicOn = this.prefs.musicOn;
    SETTINGS.audio.soundOn = this.prefs.soundOn;
    SETTINGS.phoneFix2.fullscreenOn = this.prefs.fullscreen;
    // (inside the tap, as browsers require): turning it on asks for fullscreen, turning it off leaves it
    if ('fullscreen' in patch) { if (this.prefs.fullscreen) requestFullscreen(); else exitFullscreen(); }
    sound.applySettings();
    this.refresh(true);
    if (this.o.onChange) this.o.onChange({ ...this.prefs });
  }

  refresh(animate) {
    const P = SETTINGS.settingsMenu.pill;
    for (const row of [this.botPills, this.paintPills]) {
      const cur = row.current();
      for (const it of row.items) {
        const on = it.v === cur;
        it.img.setTexture(on ? `sm-pill-on-${row.w}` : `sm-pill-off-${row.w}`);
        it.txt.setColor(on ? '#ffffff' : cssHex(P.label));
        it.txt.setShadow(0, on ? 2 : 0, 'rgba(0,60,20,0.5)', on ? 2 : 0);
      }
    }
    for (const [key, t] of Object.entries(this.toggles)) {
      const on = this.prefs[key];
      t.track.setTexture(on ? 'sm-track-on' : 'sm-track-off');
      const kx = t.x + (on ? 32 : -32);
      if (animate) this.scene.tweens.add({ targets: t.knob, x: kx, duration: 140, ease: 'Back.Out' });
      else t.knob.x = kx;
    }
  }

  // ── open / close ────────────────────────────────────────────────────────────
  // where the card sits: its top edge is where the content starts on every menu screen
  homeY() {
    return menuMetrics().contentTop + centreOffset(PH + 8) + PH / 2 + 4;
  }

  relayout() {
    if (this.isOpen) this.panel.setY(this.homeY());
  }

  open() {
    if (this.isOpen) return;
    const sc = this.scene;
    const M = SETTINGS.settingsMenu;
    this.prefs = readPrefs();
    this.refresh(false);
    this.isOpen = true;
    // (a close that was still fading must not leave this menu see-through: stop it first)
    sc.tweens.killTweensOf([this.dim, this.panel]);
    this.root.setVisible(true);
    this.dim.setAlpha(0);
    const home = this.homeY();
    this.panel.setAlpha(0).setScale(0.9).setY(home + 100);
    const ms = M.slideSeconds * 1000;
    sc.tweens.add({ targets: this.dim, alpha: 1, duration: ms });
    sc.tweens.add({ targets: this.panel, alpha: 1, scale: 1, y: home, duration: ms, ease: 'Back.Out' });
    // the header shows the title and a Back button (no gear: this IS the settings)
    if (sc.menuHeader) sc.menuHeader.push({ title: 'Settings', onBack: () => this.close() });
    sc.time.delayedCall(ms + 120, () => this.check());
    if (this.o.onOpen) this.o.onOpen();
  }

  check() {
    if (!this.isOpen) return;
    const h = this.scene.menuHeader;
    checkMenu(this.scene, 'settings', { card: this.panel, 'header title': h && h.title, 'Back button': h && h.back.root });
  }

  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    const sc = this.scene;
    const ms = SETTINGS.settingsMenu.slideSeconds * 800;
    sc.tweens.killTweensOf([this.dim, this.panel]);
    sc.tweens.add({ targets: this.dim, alpha: 0, duration: ms });
    sc.tweens.add({ targets: this.panel, alpha: 0, scale: 0.92, y: this.homeY() + 60, duration: ms, ease: 'Quad.In',
      onComplete: () => { if (!this.isOpen) this.root.setVisible(false); } });
    if (sc.menuHeader) sc.menuHeader.pop();
    if (this.o.onClose) this.o.onClose();
  }
}

// The pieces both menus share (pills, toggles, banner, icons), made once for any scene.
export function menuTextures(scene, withCard = true) {
  const holder = { scene };
  SettingsMenu.prototype.makeTextures.call(holder, withCard);
  return holder;
}
