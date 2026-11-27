// The two choice screens shown after Play: HOW MANY PLAYERS (three wide green pill buttons: 2, 3 or
// 4 Players) and HOW MANY ROUNDS (two blue pills: 3 Rounds / Quick and 5 Rounds / Long), built by the
// same code so they match exactly: a wooden title strip, wide pill buttons of equal size with a dome
// and a thick base, and a small round teal Back button with an arrow. You are always the green
// slime; the others are bots (purple, blue, orange, in that order). The last choice is marked with
// a cream-white border and a soft warm glow. (The slime-face badge maker below is still used by the
// result screen.)
import Phaser from 'phaser';
import { SETTINGS } from './settings.js';
import { createPillTexture, roleColors, FONT } from './ui.js';
import { menuMetrics, stackBlocks, stackHeight, centreOffset, checkMenu } from './menuKit.js';
import { makeCanvasTexture, mix } from './art.js';
import { drawFace } from './slimeFace.js';
import { sound } from './audio.js';

// A tiny round slime face in a player's colour (a glossy ball with eyes and a smile).
export function makeFaceBadge(scene, key, color) {
  const size = 56;
  makeCanvasTexture(scene, key, size, size, (ctx) => {
    const c = size / 2;
    const R = size * 0.42;
    const css = (m, a = 1) => `rgba(${m.r},${m.g},${m.b},${a})`;
    const light = mix(color, 0xffffff, 0.4);
    const dark = mix(color, 0x000000, 0.3);
    ctx.fillStyle = 'rgba(40,20,5,0.3)';
    ctx.beginPath();
    ctx.ellipse(c + 1.5, c + R * 0.95, R * 0.85, R * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
    const g = ctx.createLinearGradient(0, c - R, 0, c + R);
    g.addColorStop(0, css(light));
    g.addColorStop(0.5, css(mix(color, 0xffffff, 0)));
    g.addColorStop(1, css(dark));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(c, c, R, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = css(dark, 0.9);
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.beginPath();
    ctx.ellipse(c - R * 0.4, c - R * 0.55, R * 0.28, R * 0.14, -0.5, 0, Math.PI * 2);
    ctx.fill();
    drawFace(ctx, c, c, R, color, { expr: 'neutral', cheeks: false });
  }, 2);
}

// make the four face badges if they do not exist yet (the result screen uses them too)
export function ensureFaceBadges(scene) {
  SETTINGS.colors.players.forEach((col, i) => {
    const key = `pp-face-${SETTINGS.colors.playerIds[i]}`; // (one per palette colour, so a changed colour gets its own)
    if (!scene.textures.exists(key)) makeFaceBadge(scene, key, col);
  });
}

export default class PlayerPicker {
  // o = { kind: 'players' (default) | 'rounds', depth, onPick(value), onBack() }
  constructor(scene, o = {}) {
    this.scene = scene;
    this.o = o;
    this.isOpen = false;
    const R = SETTINGS.fixPass2.rounds;
    this.cfg = o.kind === 'rounds'
      ? {
        prefix: 'rp', title: R.title, colors: R.colors, shadow: 'rgba(0,30,60,0.6)', count: R.options.length, startRow: 0.5,
        options: R.options.map((v) => ({ value: v, label: R.labels[v].text, sub: R.labels[v].sub })),
      }
      : {
        prefix: 'pp', title: SETTINGS.playerPicker.title, colors: roleColors('green'), shadow: 'rgba(0,50,20,0.6)', count: 4, startRow: 0,
        // (the fourth button opens the local co-op screens)
        options: [...[2, 3, 4].map((v) => ({ value: v, label: `${v} Players` })), { value: 'coop', label: 'Local Co-op' }],
      };
    this.selected = o.kind === 'rounds' ? R.default : 2;
    this.build();
  }

  build() {
    const sc = this.scene;
    const C = SETTINGS.playerPicker;
    const W = SETTINGS.canvas.width;
    const H = SETTINGS.canvas.height;
    const depth = this.o.depth ?? 110;

    this.root = sc.add.container(0, 0).setDepth(depth).setVisible(false);
    // a light dim over the desert scene; the start screen's own characters and buttons are
    // hidden by the scene while this is open (see StartScene.showStartUi)
    this.dim = sc.add.rectangle(W / 2, H / 2, W * 5, H * 4, 0x000000, C.overlayAlpha).setAlpha(0).setInteractive();
    this.root.add(this.dim);

    // wide pill buttons of equal size (the same size, spacing and look on both screens); text only
    const cfg = this.cfg;
    this.buttons = cfg.options.map((opt, i) => {
      const y = 0; // (placed by relayout, from the top of the content area)
      const key = `${cfg.prefix}-btn-${opt.value}`;
      const tex = createPillTexture(sc, key, C.buttonWidth, C.buttonHeight, cfg.colors);
      const b = this.makeButton(W / 2, y, key, tex, opt, cfg);
      // the selected mark: a cream-white border with a soft warm glow (no star, no badge)
      b.sel = this.makeSelectedMark(C);
      b.group.addAt(b.sel, 1);
      return b;
    });

    this.root.add(this.buttons.map((b) => b.root));
    this.relayout();
  }

  // The border round the pill: a soft glow outside, a 4 px cream-white line, and a tiny inner highlight.
  makeSelectedMark(C) {
    const S = SETTINGS.fixPass2.selected;
    const w = C.buttonWidth;
    const h = C.buttonHeight;
    const thick = h * SETTINGS.artPass.buttons.baseRatio;
    const cy = -thick; // the pill's centre inside a button
    const g = this.scene.add.graphics();
    const ring = (grow, lw, col, a) => {
      g.lineStyle(lw, col, a);
      g.strokeRoundedRect(-w / 2 - grow, cy - h / 2 - grow, w + grow * 2, h + grow * 2, h / 2 + grow);
    };
    const steps = 5;
    for (let i = steps; i >= 1; i--) ring(S.borderWidth / 2 + (S.glowPx * i) / steps / 2, S.borderWidth + (S.glowPx * i) / steps, S.glowColor, (S.glowAlpha / steps) * 0.9); // the glow
    ring(S.borderWidth / 2, S.borderWidth, S.border, 1); // the border
    g.lineStyle(2, 0xffffff, S.innerHighlightAlpha);
    g.strokeRoundedRect(-w / 2 + S.borderWidth, cy - h / 2 + S.borderWidth, w - S.borderWidth * 2, h - S.borderWidth * 2, h / 2 - S.borderWidth);
    return g.setVisible(false);
  }

  setSelected(value) {
    this.selected = value;
    this.buttons.forEach((b) => b.sel.setVisible(b.n === value));
  }

  makeButton(x, y, key, tex, opt, cfg) {
    const label = opt.label;
    const n = opt.value;
    const sc = this.scene;
    const C = SETTINGS.playerPicker;
    const w = C.buttonWidth;
    const h = C.buttonHeight;
    const root = sc.add.container(x, y);
    const group = sc.add.container(0, 0); // the part that sinks when pressed
    const dy = -SETTINGS.artPass.buttons.baseRatio * h * 0.5;
    const img = sc.add.image(0, dy, key).setDisplaySize(tex.W, tex.H);
    const two = !!opt.sub; // a small second line (Quick / Long)
    const text = sc.add.text(0, dy - 4 - (two ? 16 : 0), label, {
      fontFamily: FONT, fontStyle: 'bold', fontSize: '54px', color: '#ffffff',
    }).setOrigin(0.5);
    text.setShadow(0, 4, cfg.shadow, 3);
    group.add([img, text]);
    if (two) {
      const sub = sc.add.text(0, dy + 30, opt.sub, {
        fontFamily: FONT, fontStyle: 'bold', fontSize: `${SETTINGS.fixPass2.rounds.subFontPx}px`, color: '#e6f4ff',
      }).setOrigin(0.5);
      sub.setShadow(0, 3, cfg.shadow, 2);
      group.add(sub);
    }
    root.add(group);
    const hit = sc.add.zone(0, 0, w + 20, h + 20).setInteractive();
    hit.input.cursor = 'pointer';
    root.add(hit);
    let down = false;
    hit.on('pointerdown', () => {
      down = true;
      this.setSelected(n); // the border moves here at once, before the screen changes
      sound.click();
      sc.tweens.killTweensOf(group);
      sc.tweens.add({ targets: group, y: SETTINGS.artPass.buttons.pressSinkPx, scaleX: 0.985, scaleY: 0.96, duration: 70, ease: 'Quad.Out' });
    });
    const up = () => {
      sc.tweens.killTweensOf(group);
      sc.tweens.add({ targets: group, y: 0, scaleX: 1, scaleY: 1, duration: 200, ease: 'Back.Out' });
    };
    hit.on('pointerout', () => { if (down) { down = false; up(); } });
    hit.on('pointerup', () => {
      if (!down) return;
      down = false;
      up();
      if (this.o.onPick) this.o.onPick(n);
    });
    return { root, group, n, hit, sel: null };
  }

  // place the buttons from the top of the content area (the same height as on every other menu screen)
  relayout() {
    const M = menuMetrics();
    const C = SETTINGS.playerPicker;
    const h = C.buttonHeight + 12;
    const blocks = this.buttons.map((b) => ({ h, place: (yc) => { b.root.setY(yc - 6); } }));
    const avail = M.contentBottom - M.contentTop;
    this.root.setY(M.contentTop + centreOffset(stackHeight(blocks, avail, C.buttonGap, C.buttonGap * 2)));
    stackBlocks(blocks, avail, C.buttonGap, C.buttonGap * 2);
  }

  open(selected = this.selected) {
    if (this.isOpen) return;
    const sc = this.scene;
    const C = SETTINGS.playerPicker;
    this.isOpen = true;
    this.selected = selected;
    sc.tweens.killTweensOf([this.dim, this.root, ...this.buttons.map((b) => b.root)]);
    this.root.setVisible(true).setAlpha(1);
    this.relayout();
    this.buttons.forEach((b) => {
      b.hit.setInteractive();
      b.sel.setVisible(b.n === selected);
      b.group.setScale(1).setY(0);
    });
    // the Back button, the title and the gear are the scene's shared header
    const sc2 = this.scene;
    if (sc2.menuHeader) sc2.menuHeader.show({ title: this.cfg.title, onBack: () => { if (this.o.onBack) this.o.onBack(); }, onGear: () => sc2.openSettings && sc2.openSettings() });
    const ms = C.slideSeconds * 1000;
    this.dim.setAlpha(0);
    sc.tweens.add({ targets: this.dim, alpha: 1, duration: ms });
    // the buttons slide up and bounce in one after another (0.4 s in all), then stay still
    const total = C.bounceSeconds * 1000;
    const stagger = total * 0.15;
    const dur = total - stagger * (this.buttons.length - 1);
    this.buttons.forEach((b, i) => {
      const t = b.root;
      const y = t.y;
      t.setAlpha(0).setScale(0.85).setY(y + 60);
      sc.tweens.add({ targets: t, alpha: 1, scale: 1, y, duration: dur, delay: i * stagger, ease: 'Back.Out' });
    });
    sc.time.delayedCall(total + 100, () => this.check());
  }

  check() {
    if (!this.isOpen) return;
    const h = this.scene.menuHeader;
    checkMenu(this.scene, 'player picker', { 'first button': this.buttons[0].root, 'last button': this.buttons[this.buttons.length - 1].root, 'header title': h && h.title, 'Back button': h && h.back.root });
  }

  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    const sc = this.scene;
    const ms = SETTINGS.playerPicker.slideSeconds * 800;
    this.buttons.forEach((b) => b.hit.disableInteractive());
    sc.tweens.add({ targets: [this.dim, ...this.buttons.map((b) => b.root)], alpha: 0, duration: ms,
      onComplete: () => { if (!this.isOpen) this.root.setVisible(false); } });
  }

  // (no idle motion: the buttons stay still once they have bounced in)
  update() {}
}
