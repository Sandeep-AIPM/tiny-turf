// The setup screen, shown after the player count: pick the number of rounds (3 or 5) and your colour
// (eight slimes, each wearing its own accessory, each sitting in a solid sand socket), then tap Ready.
// Your last choices are remembered, so a returning player just taps Ready.
//
// It is a reusable component: `open({ taken })` takes a list of colours (palette ids) that are already
// taken; those slimes are shown greyed out and cannot be chosen. The co-op lobby is built on it and uses
// exactly the same colour slots, rounds buttons and Ready button (menuKit.js, SETTINGS.menuFix).
// The Back button, the title and the settings gear are the scene's shared MenuHeader.
import { SETTINGS } from './settings.js';
import { createPillTexture, PillButton, roleColors, FONT } from './ui.js';
import { sound } from './audio.js';
import { PALETTE, byId, savedColourId } from './palette.js';
import { menuMetrics, makeSelectBorder, makeSocket, stackBlocks, stackHeight, centreOffset, checkMenu } from './menuKit.js';
import { VIEW } from './view.js';

const MF = () => SETTINGS.menuFix;

export default class SetupScreen {
  // o = { depth, onReady({ rounds, colourId }), onBack(), taken: [] }
  constructor(scene, o = {}) {
    this.scene = scene;
    this.o = o;
    this.isOpen = false;
    this.taken = o.taken || [];
    this.rounds = SETTINGS.rounds.count;
    this.colourId = savedColourId();
    this.build();
  }

  // a cream-white border with a soft warm glow round a rounded shape centred at (0, 0)
  border(w, h, radius) {
    return makeSelectBorder(this.scene, w, h, radius);
  }

  // the calmer backdrop (a soft warm-grey wash over the desert), shared by the setup screen and the lobby
  makeBackdrop() {
    const W = SETTINGS.canvas.width;
    const H = SETTINGS.canvas.height;
    const B = MF().backdrop;
    return this.scene.add.rectangle(W / 2, H / 2, W * 5, H * 4, B.color, B.alpha).setAlpha(0).setInteractive();
  }

  build() {
    const sc = this.scene;
    const W = SETTINGS.canvas.width;
    const depth = this.o.depth ?? 110;
    this.root = sc.add.container(0, 0).setDepth(depth).setVisible(false);
    this.dim = this.makeBackdrop();
    this.root.add(this.dim);
    this.zones = [];

    this.blocks = [this.makeRoundsBlock(true), this.makeGridBlock()];
    const B = MF().buttons;
    const readyBlock = { c: sc.add.container(0, 0), h: B.readyH + 12 };
    this.root.add(readyBlock.c);
    this.ready = new PillButton(sc, W / 2, 0, B.readyW, B.readyH, 'Ready', {
      colors: roleColors('green'), depth, fontSize: 60, pxPerCssPx: 1 / VIEW.f,
      onClick: () => { if (this.isOpen && this.o.onReady) this.o.onReady({ rounds: this.rounds, colourId: this.colourId }); },
    });
    readyBlock.c.add(this.ready.root);
    readyBlock.pills = [this.ready];
    this.ready.zone.disableInteractive();
    this.blocks.push(readyBlock);
    this.relayout();
  }

  // ── blocks (each is a container whose y is set by relayout) ──
  // the two rounds buttons side by side (blue); the chosen one has the cream border and glow.
  // `active`: whether the player can press them (a joiner in the lobby only looks)
  makeRoundsBlock(active, onPick) {
    const sc = this.scene;
    const C = SETTINGS.setupScreen;
    const B = MF().buttons;
    const W = SETTINGS.canvas.width;
    const w = B.roundsW;
    const h = B.roundsH;
    const thick = h * SETTINGS.artPass.buttons.baseRatio;
    const c = sc.add.container(0, 0);
    this.root.add(c);
    const key = `rounds-${w}x${h}`;
    const tex = createPillTexture(sc, key, w, h, C.rounds.colors);
    const buttons = C.rounds.options.map((n, i) => {
      const x = W / 2 + (i - 0.5) * (w + B.pairGap);
      const root = sc.add.container(x, 0);
      const group = sc.add.container(0, 0);
      const dy = -thick / 2;
      const img = sc.add.image(0, dy, key).setDisplaySize(tex.W, tex.H);
      const lab = C.rounds.labels[n];
      const two = !!lab.sub;
      const text = sc.add.text(0, dy - 4 - (two ? 13 : 0), lab.text, { fontFamily: FONT, fontStyle: 'bold', fontSize: '46px', color: '#ffffff' }).setOrigin(0.5);
      text.setShadow(0, 4, 'rgba(0,30,60,0.6)', 3);
      const sel = makeSelectBorder(sc, w, h, h / 2);
      sel.setPosition(0, -thick);
      group.add([img, sel, text]);
      if (two) {
        const sub = sc.add.text(0, dy + 25, lab.sub, { fontFamily: FONT, fontStyle: 'bold', fontSize: `${C.rounds.subFontPx - 4}px`, color: '#e6f4ff' }).setOrigin(0.5);
        sub.setShadow(0, 3, 'rgba(0,30,60,0.6)', 2);
        group.add(sub);
      }
      root.add(group);
      const hit = sc.add.zone(0, -thick / 2, w + 12, h + thick + 16).setInteractive();
      hit.input.cursor = 'pointer';
      hit.on('pointerdown', () => {
        if (!active) return;
        sound.click();
        if (onPick) onPick(n); else this.setRounds(n);
        sc.tweens.killTweensOf(group);
        sc.tweens.add({ targets: group, y: SETTINGS.artPass.buttons.pressSinkPx, scaleX: 0.985, scaleY: 0.96, duration: 70, ease: 'Quad.Out' });
      });
      const up = () => { sc.tweens.killTweensOf(group); sc.tweens.add({ targets: group, y: 0, scaleX: 1, scaleY: 1, duration: 200, ease: 'Back.Out' }); };
      hit.on('pointerup', up);
      hit.on('pointerout', up);
      root.add(hit);
      if (!active) hit.disableInteractive();
      c.add(root);
      return { n, root, group, sel, hit };
    });
    this.roundBtns = buttons;
    return { c, h: h + 14 };
  }

  // the colour slots: 8 slimes in 2 rows of 4, each wearing its accessory, each in a solid sand socket
  makeGridBlock(o = {}) {
    const sc = this.scene;
    const G = MF().grid;
    const W = SETTINGS.canvas.width;
    const c = sc.add.container(0, 0);
    this.root.add(c);
    const stepX = G.cellW + G.gapX;
    const stepY = G.cellH + G.gapY;
    this.cells = PALETTE.map((p, i) => {
      const x = W / 2 + ((i % 4) - 1.5) * stepX;
      const y = (Math.floor(i / 4) - 0.5) * stepY;
      const cell = makeSocket(sc, p, x, y, {
        prefix: o.prefix || 'su',
        onPick: (id) => { if (o.onPick) o.onPick(id); else this.setColour(id, true); },
      });
      c.add(cell.root);
      return cell;
    });
    return { c, h: G.cellH * 2 + G.gapY + 10 };
  }

  // place the blocks from the top of the content area (the same height on every screen)
  relayout() {
    const M = menuMetrics();
    const avail = M.contentBottom - M.contentTop;
    const [minGap, maxGap] = this.stackGaps();
    // the whole block is centred between the header and the bottom safe area
    const top = M.contentTop + centreOffset(stackHeight(this.blocks, avail, minGap, maxGap));
    this.root.setY(top);
    stackBlocks(this.blocks.map((b) => ({
      h: b.h,
      place: (yc) => {
        b.c.setY(yc);
        b.c.__home = yc;
        (b.pills || []).forEach((p) => p.zone.setPosition(p.root.x, top + yc + p.root.y));
        (b.zoneAt || []).forEach((z) => z.zone.setPosition(z.x, top + yc + z.y));
      },
    })), avail, minGap, maxGap);
  }

  // how far apart the blocks are (more room on this screen than in the lobby, which has more blocks)
  stackGaps() {
    const S = MF().stack;
    return [S.minGap + 16, S.maxGap * 2 + 30];
  }

  setRounds(n) {
    this.rounds = n;
    this.roundBtns.forEach((b) => b.sel.setVisible(b.n === n));
  }

  setColour(id, bounce = false) {
    this.colourId = id;
    const sc = this.scene;
    this.cells.forEach((c) => {
      const on = c.id === id;
      c.sel.setVisible(on);
      c.tick.setVisible(on);
      sc.tweens.killTweensOf(c.slime);
      c.slime.setScale(1, 1);
      if (on && bounce) {
        // a slight bounce: squash, stretch, settle
        sc.tweens.chain({
          targets: c.slime,
          tweens: [
            { scaleX: 1.12, scaleY: 0.86, duration: 80, ease: 'Quad.Out' },
            { scaleX: 0.93, scaleY: 1.1, duration: 120, ease: 'Quad.Out' },
            { scaleX: 1, scaleY: 1, duration: 180, ease: 'Back.Out' },
          ],
        });
      }
    });
  }

  // which colours are already taken (a later co-op lobby passes them in); they are greyed out and cannot be chosen
  setTaken(ids) {
    this.taken = ids || [];
    this.cells.forEach((c) => c.setTaken(this.taken.includes(c.id)));
    if (this.taken.includes(this.colourId)) {
      const free = PALETTE.find((p) => !this.taken.includes(p.id));
      if (free) this.setColour(free.id);
    }
  }

  open(o = {}) {
    if (this.isOpen) return;
    const sc = this.scene;
    this.isOpen = true;
    if (o.taken) this.taken = o.taken;
    this.rounds = SETTINGS.rounds.count;
    this.colourId = byId(this.colourId) ? savedColourId() : this.colourId;
    // (a close that was still fading must not leave this screen see-through: stop it and show everything)
    sc.tweens.killTweensOf([this.root, this.dim, ...this.blocks.map((b) => b.c)]);
    this.root.setVisible(true).setAlpha(1);
    this.relayout();
    this.setRounds(this.rounds);
    this.setColour(this.colourId);
    this.setTaken(this.taken);
    this.cells.forEach((c) => { if (!c.taken) c.hit.setInteractive(); });
    this.roundBtns.forEach((b) => b.hit.setInteractive());
    this.ready.zone.setInteractive();
    this.ready.group.setScale(1).setY(0);
    this.dim.setAlpha(0);
    sc.tweens.add({ targets: this.dim, alpha: 1, duration: 220 });
    // everything slides up and fades in together
    this.blocks.forEach((b, i) => {
      b.c.setAlpha(0).setY(b.c.__home + 40);
      sc.tweens.add({ targets: b.c, alpha: 1, y: b.c.__home, duration: 260, delay: i * 40, ease: 'Back.Out' });
    });
    this.afterOpen();
  }

  // (the header: set by the screen that owns this one)
  afterOpen() {
    if (this.scene.menuHeader) this.scene.menuHeader.show({ title: SETTINGS.setupScreen.title, onBack: () => { if (this.o.onBack) this.o.onBack(); }, onGear: () => this.scene.openSettings && this.scene.openSettings() });
    this.scene.time.delayedCall(320, () => this.check());
  }

  check() {
    if (!this.isOpen) return;
    const h = this.scene.menuHeader;
    checkMenu(this.scene, 'setup', {
      'rounds buttons': this.roundBtns[0].root, 'colour slot': this.cells[0].root, 'last colour slot': this.cells[7].root, 'Ready button': this.ready.root,
      'header title': h && h.title, 'Back button': h && h.back.root,
    });
  }

  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    const sc = this.scene;
    this.cells.forEach((c) => c.hit.disableInteractive());
    this.roundBtns.forEach((b) => b.hit.disableInteractive());
    this.ready.zone.disableInteractive();
    sc.tweens.killTweensOf(this.root);
    sc.tweens.add({ targets: this.root, alpha: 0, duration: 160, onComplete: () => { if (!this.isOpen) { this.root.setVisible(false); this.root.setAlpha(1); } } });
  }
}
