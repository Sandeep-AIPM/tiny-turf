// The small panel behind the match screen's gear: only Music, Sound and Volume, plus Resume
// and Home. (Bot level, paint style and the live-score switch live only in the start-screen
// settings and cannot be changed during a match.) The scene pauses itself; this is just the
// panel. Music, Sound and Volume are applied at once and saved between sessions.
import { SETTINGS } from './settings.js';
import { loadJSON, saveJSON } from './storage.js';
import { makeCanvasTexture } from './art.js';
import { buildChunkyWord, CHUNKY_SCALE } from './chunky.js';
import Phaser from 'phaser';
import { createIconTexture, createPillTexture, createRoundButtonTextures, roleColors, cssHex, mixHex, homeIconScale, FONT } from './ui.js';
import { menuTextures } from './SettingsMenu.js';
import { sound } from './audio.js';

const PW = 620;
const ROW = 140;
const PH = 3 * ROW + 300; // title + three rows + buttons
const TRACK_X0 = -10; // slider track, relative to the panel centre
const TRACK_X1 = 235;

// The panel card texture (made once; also built ahead of time, see prebuild.js).
export function makePauseCard(sc) {
  if (sc.textures.exists('pm-card')) return;
  const M = SETTINGS.settingsMenu;
  makeCanvasTexture(sc, 'pm-card', PW + 60, PH + 80, (ctx) => {
    const x = 30, y = 30;
    ctx.fillStyle = `rgba(40,20,5,${M.panel.shadowAlpha})`;
    ctx.beginPath(); ctx.roundRect(x, y + 18, PW, PH, 54); ctx.fill();
    ctx.fillStyle = cssHex(M.panel.border);
    ctx.beginPath(); ctx.roundRect(x, y, PW, PH, 54); ctx.fill();
    ctx.fillStyle = cssHex(M.panel.fill);
    ctx.beginPath(); ctx.roundRect(x + 14, y + 14, PW - 28, PH - 28, 42); ctx.fill();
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
}

const PAUSE_WORD = { fontPx: 62, fill: [0xfff1c9, 0xffd97a], outline: 0x3a1f0c, innerOutline: 0x6b4313, outlineRatio: 0.07, sparkles: false };

// Everything the pause panel needs that is slow to draw, in one call (the panel itself, its
// buttons, and the "Paused" lettering). Safe to call any time; it only makes what is missing.
export function prebuildPauseArt(sc) {
  menuTextures(sc, false);
  createIconTexture(sc, 'pm-icon-sliders', 'sliders', 0xfff3d6, false);
  createPillTexture(sc, 'pm-resume', 330, 96, roleColors('green'));
  createRoundButtonTextures(sc, 'pm-home', SETTINGS.artPass.buttons.homeSize, roleColors('teal'));
  createIconTexture(sc, 'pm-icon-home', 'home', 0xffffff);
  makePauseCard(sc);
  buildChunkyWord(sc, 'pm-word', 'Paused', PAUSE_WORD);
}

export default class PauseMenu {
  // o = { depth, onResume(), onHome() }
  constructor(scene, o = {}) {
    this.scene = scene;
    this.o = o;
    this.depth = o.depth ?? 150;
    this.isOpen = false;
    this.dragging = false;
    this.build();
  }

  build() {
    const sc = this.scene;
    const M = SETTINGS.settingsMenu;
    const PM = SETTINGS.pauseMenu;
    const W = SETTINGS.canvas.width;
    const H = SETTINGS.canvas.height;
    const tex = menuTextures(sc, false);
    createIconTexture(sc, 'pm-icon-sliders', 'sliders', 0xfff3d6, false);
    const P = M.pill;
    void P;
    const green = createPillTexture(sc, 'pm-resume', 330, 96, roleColors('green'));
    const homeTex = createRoundButtonTextures(sc, 'pm-home', SETTINGS.artPass.buttons.homeSize, roleColors('teal'));
    createIconTexture(sc, 'pm-icon-home', 'home', 0xffffff);
    makePauseCard(sc);

    this.root = sc.add.container(0, 0).setDepth(this.depth).setVisible(false);
    this.dim = sc.add.rectangle(W / 2, H / 2, W * 5, H * 4, 0x000000, PM.overlayAlpha).setAlpha(0).setInteractive();
    this.root.add(this.dim);
    this.panel = sc.add.container(W / 2, H / 2);
    this.root.add(this.panel);
    this.panel.add(sc.add.image(0, 0, 'pm-card').setDisplaySize(PW + 60, PH + 80));
    this.panel.add(sc.add.zone(0, 0, PW, PH).setInteractive()); // taps on the card do nothing

    // title
    const top = -PH / 2;
    this.panel.add(sc.add.image(0, top + 6, 'sm-title').setDisplaySize(460, 150));
    const word = buildChunkyWord(sc, 'pm-word', 'Paused', {
      fontPx: 62, fill: [0xfff1c9, 0xffd97a], outline: 0x3a1f0c, innerOutline: 0x6b4313, outlineRatio: 0.07, sparkles: false,
    });
    const total = word.letters.reduce((s, l) => s + l.advance * 0.96, 0);
    let cursor = -total / 2;
    word.letters.forEach((l) => {
      const gx = cursor + (l.advance * 0.96) / 2;
      cursor += l.advance * 0.96;
      this.panel.add(sc.add.image(gx, top + 2, l.key).setOrigin((l.pad + l.advance / 2) / l.w, (l.baseline - word.capH / 2) / l.h).setScale(1 / CHUNKY_SCALE));
    });

    // rows: icon badge, label, then a toggle or the slider
    const rowY = [0, 1, 2].map((i) => top + 190 + i * ROW);
    const rows = [['music', 'Music'], ['sound', 'Sound'], ['sliders', 'Volume']];
    rows.forEach(([icon, label], i) => {
      const y = rowY[i];
      const iconKey = icon === 'sliders' ? 'pm-icon-sliders' : `sm-icon-${icon}`;
      this.panel.add([
        sc.add.circle(-238, y, 38, M.panel.border).setStrokeStyle(5, mixHex(M.panel.border, 0x000000, 0.3)),
        sc.add.image(-238, y, iconKey).setScale(0.48),
        sc.add.text(-188, y, label, { fontFamily: FONT, fontStyle: 'bold', fontSize: '36px', color: cssHex(M.pill.label) }).setOrigin(0, 0.5),
      ]);
      if (i < 2) this.panel.add(sc.add.rectangle(0, y + ROW / 2, PW - 90, 4, M.pill.sandRim, 0.45));
    });
    this.tex = tex;
    this.toggles = {};
    this.makeToggle(215, rowY[0], 'musicOn');
    this.makeToggle(215, rowY[1], 'soundOn');
    this.makeSlider(rowY[2]);

    // Resume and Home
    const by = PH / 2 - 96;
    this.makeButton(-66, by, 'pm-resume', green, 'Resume', '#ffffff', () => this.o.onResume && this.o.onResume());
    this.makeRoundButton(214, by - 4, 'pm-home', SETTINGS.artPass.buttons.homeSize, homeTex, 'pm-icon-home', () => this.o.onHome && this.o.onHome());
    this.refresh(false);
  }

  makeToggle(x, y, key) {
    const sc = this.scene;
    const track = sc.add.image(x, y, 'sm-track-on').setDisplaySize(this.tex.trackOn.W, this.tex.trackOn.H);
    const knob = sc.add.image(x + 32, y - 3, 'sm-knob').setDisplaySize(64, 64);
    const hit = sc.add.zone(x, y, 170, 100).setInteractive();
    hit.input.cursor = 'pointer';
    hit.on('pointerup', () => { sound.click(); this.set({ [key]: !SETTINGS.audio[key] }); });
    this.panel.add([track, knob, hit]);
    this.toggles[key] = { track, knob, x };
  }

  makeSlider(y) {
    const sc = this.scene;
    this.sliderY = y;
    this.sliderG = sc.add.graphics();
    this.knob = sc.add.image(TRACK_X0, y - 3, 'sm-knob').setDisplaySize(64, 64);
    const hit = sc.add.zone((TRACK_X0 + TRACK_X1) / 2, y, TRACK_X1 - TRACK_X0 + 90, 110).setInteractive();
    hit.input.cursor = 'pointer';
    const move = (p) => {
      const px = p.x - this.panel.x;
      const step = SETTINGS.pauseMenu.sliderStep;
      const v = Math.round(Math.min(1, Math.max(0, (px - TRACK_X0) / (TRACK_X1 - TRACK_X0))) / step) * step;
      this.set({ masterVolume: +v.toFixed(2) });
    };
    hit.on('pointerdown', (p) => { this.dragging = true; move(p); });
    sc.input.on('pointermove', (p) => { if (this.dragging && this.isOpen && p.isDown) move(p); });
    const end = () => { if (this.dragging) { this.dragging = false; sound.click(); } };
    sc.input.on('pointerup', end);
    this.panel.add([this.sliderG, this.knob, hit]);
  }

  // A round glossy button that lives inside the panel (so it moves and scales with it).
  makeRoundButton(x, y, key, size, tex, iconKey, onClick) {
    const sc = this.scene;
    const group = sc.add.container(x, y);
    const dy = -(tex.cy - tex.H / 2) - (size * SETTINGS.artPass.buttons.baseRatio) / 2;
    const base = sc.add.image(0, dy, `${key}-base`).setScale(0.5);
    const press = sc.add.container(0, 0);
    const dome = sc.add.image(0, dy, `${key}-dome`).setScale(0.5);
    const icon = sc.add.image(0, dy - size * 0.01, iconKey).setScale((size * 0.5) / 100 * homeIconScale());
    press.add([dome, icon]);
    group.add([base, press]);
    const hit = sc.add.zone(x, y, 112, 112).setInteractive(new Phaser.Geom.Circle(56, 56, 56), Phaser.Geom.Circle.Contains);
    hit.input.cursor = 'pointer';
    let down = false;
    hit.on('pointerdown', () => {
      down = true;
      sound.click();
      sc.tweens.killTweensOf(press);
      sc.tweens.add({ targets: press, y: SETTINGS.artPass.buttons.pressSinkPx, scaleX: 1.04, scaleY: 0.94, duration: 70 });
    });
    const up = () => { sc.tweens.killTweensOf(press); sc.tweens.add({ targets: press, y: 0, scaleX: 1, scaleY: 1, duration: 220, ease: 'Back.Out' }); };
    hit.on('pointerout', () => { if (down) { down = false; up(); } });
    hit.on('pointerup', () => { if (!down) return; down = false; up(); onClick(); });
    this.panel.add([group, hit]);
  }

  makeButton(x, y, key, tex, label, color, onClick) {
    const sc = this.scene;
    const group = sc.add.container(x, y);
    const img = sc.add.image(0, 0, key).setDisplaySize(tex.W, tex.H);
    const text = sc.add.text(0, -4, label, { fontFamily: FONT, fontStyle: 'bold', fontSize: '42px', color }).setOrigin(0.5);
    text.setShadow(0, 3, 'rgba(0,40,10,0.5)', 3);
    group.add([img, text]);
    const hit = sc.add.zone(x, y, 350, 124).setInteractive();
    hit.input.cursor = 'pointer';
    let down = false;
    hit.on('pointerdown', () => {
      down = true;
      sound.click();
      sc.tweens.killTweensOf(group);
      sc.tweens.add({ targets: group, y: y + 6, scaleX: 0.97, scaleY: 0.95, duration: 70 });
    });
    const up = () => { sc.tweens.killTweensOf(group); sc.tweens.add({ targets: group, y, scaleX: 1, scaleY: 1, duration: 200, ease: 'Back.Out' }); };
    hit.on('pointerout', () => { if (down) { down = false; up(); } });
    hit.on('pointerup', () => { if (!down) return; down = false; up(); onClick(); });
    this.panel.add([group, hit]);
  }

  // change a value, apply it now, save it for next time
  set(patch) {
    const A = SETTINGS.audio;
    Object.assign(A, patch);
    const key = SETTINGS.settingsMenu.storageKey;
    saveJSON(key, { ...loadJSON(key, {}), musicOn: A.musicOn, soundOn: A.soundOn, masterVolume: A.masterVolume });
    sound.applySettings();
    this.refresh(true);
  }

  refresh(animate) {
    const A = SETTINGS.audio;
    for (const [key, t] of Object.entries(this.toggles)) {
      const on = A[key];
      t.track.setTexture(on ? 'sm-track-on' : 'sm-track-off');
      const kx = t.x + (on ? 32 : -32);
      if (animate) this.scene.tweens.add({ targets: t.knob, x: kx, duration: 140, ease: 'Back.Out' });
      else t.knob.x = kx;
    }
    // the volume slider: a rounded track, filled up to the knob
    const g = this.sliderG;
    const y = this.sliderY;
    const P = SETTINGS.settingsMenu.pill;
    const kx = TRACK_X0 + (TRACK_X1 - TRACK_X0) * A.masterVolume;
    g.clear();
    g.fillStyle(P.sandRim, 1);
    g.fillRoundedRect(TRACK_X0 - 8, y - 14, TRACK_X1 - TRACK_X0 + 16, 28, 14);
    g.fillStyle(P.sand, 1);
    g.fillRoundedRect(TRACK_X0 - 5, y - 11, TRACK_X1 - TRACK_X0 + 10, 22, 11);
    g.fillStyle(P.selected, 1);
    g.fillRoundedRect(TRACK_X0 - 5, y - 11, Math.max(22, kx - TRACK_X0 + 5), 22, 11);
    this.knob.x = kx;
  }

  open() {
    if (this.isOpen) return;
    const sc = this.scene;
    const H = SETTINGS.canvas.height;
    this.isOpen = true;
    this.refresh(false);
    this.root.setVisible(true);
    this.dim.setAlpha(0);
    this.panel.setAlpha(0).setScale(0.9).setY(H / 2 + 100);
    const ms = SETTINGS.pauseMenu.slideSeconds * 1000;
    sc.tweens.add({ targets: this.dim, alpha: 1, duration: ms });
    sc.tweens.add({ targets: this.panel, alpha: 1, scale: 1, y: H / 2, duration: ms, ease: 'Back.Out' });
  }

  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.dragging = false;
    const sc = this.scene;
    const H = SETTINGS.canvas.height;
    const ms = SETTINGS.pauseMenu.slideSeconds * 800;
    sc.tweens.killTweensOf([this.dim, this.panel]);
    sc.tweens.add({ targets: this.dim, alpha: 0, duration: ms });
    sc.tweens.add({ targets: this.panel, alpha: 0, scale: 0.92, y: H / 2 + 60, duration: ms, ease: 'Quad.In',
      onComplete: () => { if (!this.isOpen) this.root.setVisible(false); } });
  }
}
