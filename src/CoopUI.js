// The co-op screens on the start screen: Host a Game / Join a Game, typing a room code, "Connecting...",
// errors with a Retry button, and the lobby (the room code with a Copy link button and the match info, the
// colour slots with the colours already taken greyed out, the player chips with Ready ticks, rounds, how many
// slimes in all, Ready and Start). Loaded only when co-op is used. Numbers and texts: SETTINGS.coop, and
// SETTINGS.menuFix for the sizes the lobby shares with the setup screen.
// The Back button, the title and the gear are the scene's shared MenuHeader (menuKit.js).
import { SETTINGS } from './settings.js';
import { PillButton, createPillTexture, roleColors, FONT } from './ui.js';
import SetupScreen from './SetupScreen.js';
import { VIEW } from './view.js';
import { sound } from './audio.js';
import { Session, coop } from './coopSession.js';
import { cleanCode } from './net.js';
import { menuMetrics, stackBlocks, centreOffset, checkMenu } from './menuKit.js';

const T = () => SETTINGS.coop.texts;
const MF = () => SETTINGS.menuFix;
const GREY = { top: 0xdcdcdc, main: 0xb9b9b9, rim: 0x8c8c8c, base: 0x6e6e6e };

// ══ the screens before the lobby ═══════════════════════════════════════════════
export class CoopUI {
  // o = { depth, onBack(), onStartMatch(session, cfg) }
  constructor(scene, o = {}) {
    this.scene = scene;
    this.o = o;
    this.depth = o.depth ?? 112;
    this.state = null;
    this.isOpen = false;
    this.build();
    scene.events.once('shutdown', () => this.destroyInput());
  }

  build() {
    const sc = this.scene;
    const W = SETTINGS.canvas.width;
    const H = SETTINGS.canvas.height;
    const C = SETTINGS.playerPicker;
    this.root = sc.add.container(0, 0).setDepth(this.depth).setVisible(false);
    this.dim = sc.add.rectangle(W / 2, H / 2, W * 5, H * 4, 0x000000, C.overlayAlpha).setAlpha(0).setInteractive();
    this.root.add(this.dim);

    this.screens = {};
    this.pills = []; // every pill button here: { btn, y }  (its touch zone lives in the scene, so relayout moves it)
    const bw = C.buttonWidth;
    const bh = C.buttonHeight;
    const pill = (label, y, onClick, colors = roleColors('green')) => {
      const btn = new PillButton(sc, W / 2, y, bw, bh, label, { colors, depth: this.depth, fontSize: 54, pxPerCssPx: 1 / VIEW.f, onClick });
      this.pills.push({ btn, y });
      return btn;
    };
    const screen = (name) => { const c = sc.add.container(0, 0).setVisible(false); this.root.add(c); const s = { c, zones: [] }; this.screens[name] = s; return s; };
    const addBtn = (s, b) => { s.c.add(b.root); s.zones.push(b.zone); b.zone.disableInteractive(); return b; };
    // (all y values below are from the top of the content area, which is the same on every menu screen)

    // Host a Game | Join a Game
    const menu = screen('menu');
    addBtn(menu, pill('Host a Game', bh / 2 + 6, () => this.hostGame()));
    addBtn(menu, pill('Join a Game', bh / 2 + 6 + bh + C.buttonGap * 1.5, () => this.openJoin()));
    menu.c.add(sc.add.text(W / 2, 6 + 2 * bh + C.buttonGap * 3 + 30, T().sameWifi, { fontFamily: FONT, fontSize: '24px', color: '#4a2a10', align: 'center', wordWrap: { width: 560 }, stroke: '#fff3d6', strokeThickness: 4 }).setOrigin(0.5, 0));

    // typing a room code
    const join = screen('join');
    join.c.add(sc.add.text(W / 2, 40, 'Room code', { fontFamily: FONT, fontStyle: 'bold', fontSize: '44px', color: '#fff1c9', stroke: '#3a1f0c', strokeThickness: 10 }).setOrigin(0.5));
    this.joinBtn = addBtn(join, pill('Join', 300, () => this.tryJoin()));
    this.joinMsg = sc.add.text(W / 2, 380, '', { fontFamily: FONT, fontStyle: 'bold', fontSize: '30px', color: '#fff8e0', stroke: '#4a2a10', strokeThickness: 7, align: 'center', wordWrap: { width: 600 } }).setOrigin(0.5, 0);
    join.c.add(this.joinMsg);

    // connecting...
    const busy = screen('busy');
    this.busyText = sc.add.text(W / 2, 70, '', { fontFamily: FONT, fontStyle: 'bold', fontSize: '46px', color: '#fff8e0', stroke: '#4a2a10', strokeThickness: 9, align: 'center', wordWrap: { width: 600 } }).setOrigin(0.5);
    busy.c.add(this.busyText);

    // a message, with Retry (or Home)
    const err = screen('error');
    this.errText = sc.add.text(W / 2, 80, '', { fontFamily: FONT, fontStyle: 'bold', fontSize: '40px', color: '#fff8e0', stroke: '#4a2a10', strokeThickness: 9, align: 'center', wordWrap: { width: 600 } }).setOrigin(0.5);
    err.c.add(this.errText);
    this.retryBtn = addBtn(err, pill('Retry', 260, () => { if (this.retryFn) this.retryFn(); }));
    // how tall each screen's content is (so it can be centred); the join screen is not centred: it stays high
    this.screenH = { menu: 470, join: 0, busy: 140, error: 340 };
    this.makeInput();
    this.relayout();
  }

  // everything below the header starts at the same height as on every other menu screen
  relayout() {
    const M = menuMetrics();
    // the content block is centred between the header and the bottom safe area (the join screen stays high)
    this.top = M.contentTop + (this.state === 'lobby' || this.state === 'join' ? 0 : centreOffset(this.screenH[this.state] ?? 0));
    this.root.setY(this.top);
    this.pills.forEach((p) => p.btn.zone.setPosition(p.btn.root.x, this.top + p.y));
    this.positionInput();
    if (this.lobby) this.lobby.relayout();
  }

  show(name, title) {
    this.state = name;
    for (const [k, s] of Object.entries(this.screens)) {
      s.c.setVisible(k === name);
      s.zones.forEach((z) => (k === name ? z.setInteractive() : z.disableInteractive()));
    }
    this.dim.setVisible(name !== 'lobby');
    const h = this.scene.menuHeader;
    if (h) h.show({ title: name === 'lobby' ? 'Lobby' : (title || 'Local Co-op'), onBack: () => this.back(), onGear: () => this.scene.openSettings && this.scene.openSettings() });
    this.relayout();
    this.showInput(name === 'join');
    this.scene.time.delayedCall(300, () => this.check());
  }

  check() {
    if (!this.isOpen) return;
    const h = this.scene.menuHeader;
    const first = Object.values(this.screens).find((s) => s.c.visible);
    checkMenu(this.scene, `co-op ${this.state}`, { 'header title': h && h.title, 'Back button': h && h.back.root, screen: first && first.c });
  }

  // ── open / close ──
  open() {
    if (this.isOpen) return;
    this.isOpen = true;
    this.scene.tweens.killTweensOf(this.dim);
    this.root.setVisible(true).setAlpha(1);
    this.dim.setAlpha(0);
    this.scene.tweens.add({ targets: this.dim, alpha: 1, duration: 220 });
    this.relayout();
  }

  openMenu() {
    this.open();
    this.show('menu', 'Local Co-op');
  }

  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    Object.values(this.screens).forEach((s) => s.zones.forEach((z) => z.disableInteractive()));
    this.showInput(false);
    this.root.setVisible(false);
    if (this.lobby) this.lobby.close();
  }

  back() {
    sound.click();
    if (this.state === 'menu') { this.close(); if (this.o.onBack) this.o.onBack(); }
    else if (this.state === 'lobby') { this.leaveRoom(); this.show('menu', 'Local Co-op'); }
    else { this.show('menu', 'Local Co-op'); }
  }

  leaveRoom() {
    if (this.lobby) { this.lobby.close(); this.lobby.destroy(); this.lobby = null; }
    if (coop.session) coop.session.leave();
  }

  // ── host ──
  async hostGame() {
    this.show('busy', 'Host a Game');
    this.busyText.setText('Creating the room...');
    const s = new Session('host');
    coop.session = s;
    try {
      await s.openHost();
    } catch (e) {
      s.leave();
      this.fail(e && e.kind === 'broker' ? T().brokerDown : T().cantConnect, () => this.hostGame());
      return;
    }
    this.enterLobby(s);
  }

  // ── join ──
  openJoin(prefill = '') {
    this.show('join', 'Join a Game');
    this.input.value = cleanCode(prefill);
    this.joinMsg.setText('');
    this.positionInput();
    this.updateJoinBtn();
    setTimeout(() => { try { this.input.focus(); } catch (e) { /* ignore */ } }, 50);
  }

  updateJoinBtn() {
    const ok = cleanCode(this.input.value).length === SETTINGS.coop.roomCodeLength;
    this.joinBtn.root.setAlpha(ok ? 1 : 0.55);
  }

  tryJoin() {
    const code = cleanCode(this.input.value);
    if (code.length !== SETTINGS.coop.roomCodeLength) { this.joinMsg.setText(`The code has ${SETTINGS.coop.roomCodeLength} characters`); return; }
    this.joinGame(code);
  }

  async joinGame(code) {
    this.open();
    this.show('busy', 'Join a Game');
    this.busyText.setText('Connecting...');
    const s = new Session('client');
    coop.session = s;
    try {
      await s.join(code);
    } catch (e) {
      s.leave();
      const k = e && e.kind;
      if (k === 'notfound') this.fail(T().notFound, null, 'join');
      else if (k === 'full') this.fail(T().full, null, 'join');
      else if (k === 'started') this.fail(T().started, null, 'join');
      else if (k === 'broker') this.fail(T().brokerDown, () => this.joinGame(code));
      else this.fail(T().cantConnect, () => this.joinGame(code));
      return;
    }
    this.enterLobby(s);
  }

  fail(text, retry, backTo = 'menu') {
    this.errText.setText(text);
    this.retryFn = retry;
    this.show('error', 'Local Co-op');
    this.retryBtn.root.setVisible(!!retry);
    if (!retry) this.retryBtn.zone.disableInteractive();
    this.errBack = backTo;
  }

  // ── the lobby ──
  enterLobby(session) {
    this.show('lobby', '');
    if (this.lobby) { this.lobby.close(); this.lobby.destroy(); }
    this.lobby = new CoopLobby(this.scene, {
      depth: this.depth + 2, session,
      onBack: () => this.back(),
      onStart: (cfg) => { if (this.o.onStartMatch) this.o.onStartMatch(session, cfg); },
      onHostLeft: () => { this.leaveRoom(); this.fail(T().hostLeft, null); this.retryBtn.root.setVisible(false); },
    });
    this.lobby.open();
  }

  // ── the room code box (an HTML input, so a phone's keyboard appears) ──
  makeInput() {
    const el = document.createElement('input');
    el.type = 'text';
    el.maxLength = SETTINGS.coop.roomCodeLength;
    el.autocomplete = 'off';
    el.autocapitalize = 'characters';
    el.spellcheck = false;
    el.setAttribute('aria-label', 'Room code');
    el.setAttribute('enterkeyhint', 'go');
    el.style.cssText = [
      'position:fixed', 'display:none', 'z-index:60', 'box-sizing:border-box', 'text-align:center', 'text-transform:uppercase',
      'font-family:"Trebuchet MS",monospace', 'font-weight:800', 'color:#4a2a10', 'background:#fff3d6',
      'border:4px solid #8b5a2b', 'border-radius:22px', 'outline:none', '-webkit-user-select:text', 'user-select:text',
      'touch-action:manipulation',
    ].join(';');
    el.addEventListener('input', () => { el.value = cleanCode(el.value); this.updateJoinBtn(); });
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter') this.tryJoin(); });
    document.body.appendChild(el);
    this.input = el;
  }

  showInput(on) {
    if (!this.input) return;
    this.input.style.display = on ? 'block' : 'none';
    // while the code is typed, the game keeps exactly the size it had (the on-screen keyboard must not rescale it)
    const box = document.getElementById('game');
    if (box) {
      if (on) { const r = box.getBoundingClientRect(); box.style.width = `${r.width}px`; box.style.height = `${r.height}px`; } else { box.style.width = ''; box.style.height = ''; }
    }
    if (on) this.positionInput();
  }

  positionInput() {
    if (!this.input || this.input.style.display === 'none') return;
    const W = SETTINGS.canvas.width;
    const M = menuMetrics();
    const f = VIEW.f;
    const w = 380 * f;
    const h = 130 * f;
    const x = (W / 2 + VIEW.ox) * f - w / 2;
    const y = (M.contentTop + 150 + VIEW.oy) * f - h / 2;
    Object.assign(this.input.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px`, fontSize: `${78 * f}px`, letterSpacing: `${10 * f}px` });
  }

  destroyInput() {
    const box = document.getElementById('game');
    if (box) { box.style.width = ''; box.style.height = ''; }
    if (this.input) { this.input.remove(); this.input = null; }
  }
}

// ══ the lobby ═════════════════════════════════════════════════════════════════
// It reuses the setup screen's colour slots, rounds buttons and Ready button. The host sees: the room code with
// Copy link and the match info, the rounds and slimes controls, the player chips, the colour slots, Ready and Start.
// A joiner sees only: the room code and the match info (set by the host), the colour slots, and Ready.
class CoopLobby extends SetupScreen {
  // o = { depth, session, onBack, onStart(cfg), onHostLeft }
  constructor(scene, o) {
    super(scene, o);
  }

  build() {
    const sc = this.scene;
    const s = this.o.session;
    this.session = s;
    const W = SETTINGS.canvas.width;
    const L = MF().lobby;
    const B = MF().buttons;
    const depth = this.o.depth;
    const host = s.isHost;
    this.root = sc.add.container(0, 0).setDepth(depth).setVisible(false);
    this.dim = this.makeBackdrop();
    this.root.add(this.dim);
    this.zones = [];
    this.blocks = [];

    // ── the room: the code, Copy link beside it, and the match info under them ──
    const panel = sc.add.container(0, 0);
    this.root.add(panel);
    const pw = L.panelW;
    const ph = L.panelH;
    const bg = sc.add.graphics();
    bg.fillStyle(0x3a2008, 0.2);
    bg.fillRoundedRect(W / 2 - pw / 2, -ph / 2 + 6, pw, ph, 34);
    bg.fillStyle(0xfff3d6, 1);
    bg.fillRoundedRect(W / 2 - pw / 2, -ph / 2, pw, ph, 34);
    bg.lineStyle(4, 0x8b5a2b, 1);
    bg.strokeRoundedRect(W / 2 - pw / 2, -ph / 2, pw, ph, 34);
    panel.add(bg);
    const cx = host ? W / 2 - 170 : W / 2; // where the code sits
    panel.add(sc.add.text(cx, -ph / 2 + 16, 'Room code', { fontFamily: FONT, fontStyle: 'bold', fontSize: '28px', color: '#8a5a1c' }).setOrigin(0.5, 0));
    panel.add(sc.add.text(cx, -ph / 2 + 44, s.code, { fontFamily: FONT, fontStyle: 'bold', fontSize: host ? '84px' : '104px', color: '#4a2a10', stroke: '#fff3d6', strokeThickness: 8 }).setOrigin(0.5, 0));
    this.info = sc.add.text(W / 2, ph / 2 - 30, '', { fontFamily: FONT, fontStyle: 'bold', fontSize: '38px', color: '#6b4313' }).setOrigin(0.5);
    panel.add(this.info);
    const panelBlock = { c: panel, h: ph + 10, pills: [] };
    if (host) {
      this.copyBtn = new PillButton(sc, W / 2 + 190, -ph / 2 + 100, 250, 76, 'Copy link', { colors: roleColors('teal'), depth, fontSize: 38, pxPerCssPx: 1 / VIEW.f, onClick: () => this.copyLink() });
      panel.add(this.copyBtn.root);
      panelBlock.pills.push(this.copyBtn);
      this.zones.push(this.copyBtn.zone);
    }
    this.blocks.push(panelBlock);

    // ── rounds and how many slimes (only the host chooses) ──
    if (host) {
      this.blocks.push(this.makeRoundsBlock(true, (n) => s.setRounds(n)));
      this.blocks.push(this.makeTotalBlock());
      this.blocks.push(this.makeSlotsBlock());
    }

    // ── the colour slots ──
    this.blocks.push(this.makeGridBlock({ prefix: 'cl', onPick: (id) => this.pick(id) }));

    // ── Ready (everyone) and Start (the host, lit only when every player is Ready) ──
    const bw = B.readyW;
    const bh = B.readyH;
    const buttons = sc.add.container(0, 0);
    this.root.add(buttons);
    const bx = host ? W / 2 - (bw + B.pairGap) / 2 : W / 2;
    this.ready = new PillButton(sc, bx, 0, bw, bh, 'Ready', { colors: roleColors('green'), depth, fontSize: 60, pxPerCssPx: 1 / VIEW.f, onClick: () => this.toggleReady() });
    buttons.add(this.ready.root);
    const btnBlock = { c: buttons, h: bh + 12, pills: [this.ready] };
    this.zones.push(this.ready.zone);
    if (host) {
      const sx = W / 2 + (bw + B.pairGap) / 2;
      this.startOn = new PillButton(sc, sx, 0, bw, bh, 'Start', { colors: roleColors('orange'), depth, fontSize: 60, pxPerCssPx: 1 / VIEW.f, onClick: () => this.start() });
      this.startOff = new PillButton(sc, sx, 0, bw, bh, 'Start', { colors: GREY, depth, fontSize: 60, pxPerCssPx: 1 / VIEW.f });
      this.startOff.zone.disableInteractive();
      buttons.add([this.startOn.root, this.startOff.root]);
      btnBlock.pills.push(this.startOn, this.startOff);
      this.zones.push(this.startOn.zone);
    }
    this.blocks.push(btnBlock);
    this.relayout();

    // listen to the room
    this.onLobby = () => this.refresh();
    s.on('lobby', this.onLobby);
    this.onStartMsg = (cfg) => { if (this.o.onStart) this.o.onStart(cfg); };
    s.on('start', this.onStartMsg);
    this.onHostLeft = () => { if (this.o.onHostLeft) this.o.onHostLeft(); };
    s.on('hostleft', this.onHostLeft);
    this.hostLeftMsg = s.net.on('hostleft', () => this.onHostLeft());
  }

  // "Slimes in the match": 2, 3 or 4 (the bots fill the empty places)
  makeTotalBlock() {
    const sc = this.scene;
    const B = MF().buttons;
    const s = this.session;
    const W = SETTINGS.canvas.width;
    const c = sc.add.container(0, 0);
    this.root.add(c);
    const w = B.totalW;
    const h = B.totalH;
    const key = `cl-total-${w}x${h}`;
    const tex = createPillTexture(sc, key, w, h, roleColors('orange'));
    this.totalBtns = [2, 3, 4].map((n, i) => {
      const x = W / 2 + 62 + i * (w + 12);
      const root = sc.add.container(x, 0);
      const img = sc.add.image(0, -h * 0.1, key).setDisplaySize(tex.W, tex.H);
      const txt = sc.add.text(0, -h * 0.14, String(n), { fontFamily: FONT, fontStyle: 'bold', fontSize: '40px', color: '#ffffff' }).setOrigin(0.5);
      txt.setShadow(0, 3, 'rgba(90,40,0,0.6)', 2);
      const sel = this.border(w, h, h / 2);
      sel.setPosition(0, -h * 0.1 - h * 0.12);
      const hit = sc.add.zone(0, 0, w + 10, h + 14).setInteractive();
      hit.input.cursor = 'pointer';
      hit.on('pointerup', () => { if (n >= s.lobby.players.length) { sound.click(); s.setTotal(n); } });
      root.add([img, sel, txt, hit]);
      c.add(root);
      return { n, root, sel, img, hit };
    });
    c.add(sc.add.text(W / 2 + 2, -4, 'Slimes in the match', { fontFamily: FONT, fontStyle: 'bold', fontSize: '31px', color: '#fff8e0', stroke: '#4a2a10', strokeThickness: 7 }).setOrigin(1, 0.5));
    return { c, h: h + 16 };
  }

  // the players so far: four chips, each the slime wearing its accessory (one picture), with a grey circle
  // (not ready) or a tick (ready); bots fill the rest
  makeSlotsBlock() {
    const sc = this.scene;
    const L = MF().lobby;
    const W = SETTINGS.canvas.width;
    const c = sc.add.container(0, 0);
    this.root.add(c);
    this.slots = [0, 1, 2, 3].map((i) => {
      const x = W / 2 + (i - 1.5) * (L.slotW + L.slotGap);
      const chip = sc.add.container(x, 0);
      const g = sc.add.graphics();
      const body = sc.add.image(0, -8, 'shadow').setVisible(false);
      const face = sc.add.image(0, -8, 'shadow').setVisible(false);
      const tick = sc.add.graphics();
      tick.setPosition(L.slotW / 2 - 22, -L.slotH / 2 + 22);
      const label = sc.add.text(0, L.slotH / 2 - 14, '', { fontFamily: FONT, fontStyle: 'bold', fontSize: '21px', color: '#4a2a10' }).setOrigin(0.5);
      chip.add([g, body, face, tick, label]);
      c.add(chip);
      return { chip, g, body, face, tick, label };
    });
    return { c, h: L.slotH + 10 };
  }

  pick(id) {
    const s = this.session;
    if (s.takenBy(id, s.myId)) return;
    if (s.isHost) s.hostPick(id); else s.clientPick(id);
    this.setColour(id, true); // (shown at once; the host's answer follows)
  }

  toggleReady() {
    const s = this.session;
    const on = !(s.me && s.me.rdy);
    if (s.isHost) s.hostReady(on); else s.clientReady(on);
  }

  start() {
    const s = this.session;
    const cfg = s.startMatch();
    if (cfg && this.o.onStart) this.o.onStart(cfg);
  }

  async copyLink() {
    const url = this.session.shareUrl;
    let ok = false;
    try { await navigator.clipboard.writeText(url); ok = true; } catch (e) {
      try {
        const ta = document.createElement('textarea');
        ta.value = url;
        ta.style.cssText = 'position:fixed;opacity:0';
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand('copy');
        ta.remove();
      } catch (e2) { /* ignore */ }
    }
    if (!this.copyBtn) return;
    this.copyBtn.text.setText(ok ? 'Copied!' : 'Not copied');
    this.scene.time.delayedCall(2000, () => { if (this.copyBtn && this.copyBtn.text.scene) this.copyBtn.text.setText('Copy link'); });
  }

  // redraw everything from the room's state
  refresh() {
    const s = this.session;
    const L = s.lobby;
    const me = s.me;
    const sc = this.scene;
    const LM = MF().lobby;
    if (!this.isOpen) return;
    const total = Math.max(L.total, L.players.length);
    this.info.setText(`${L.rounds} Rounds  ·  ${total} Slimes`);
    // colours: mine is selected; everybody else's are greyed out
    if (me) this.setColour(me.col);
    this.taken = s.takenColours(s.myId);
    this.cells.forEach((c) => {
      const t = this.taken.includes(c.id);
      c.setTaken(t);
      if (t) c.hit.disableInteractive(); else c.hit.setInteractive();
    });
    if (this.roundBtns) this.roundBtns.forEach((b) => b.sel.setVisible(b.n === L.rounds));
    if (this.totalBtns) this.totalBtns.forEach((b) => { b.sel.setVisible(b.n === total); b.root.setAlpha(b.n < L.players.length ? 0.4 : 1); });
    // the player chips (host only)
    if (this.slots) {
      this.slots.forEach((sl, i) => {
        const p = L.players[i];
        sl.g.clear();
        sl.g.fillStyle(0x3a2008, 0.2);
        sl.g.fillRoundedRect(-LM.slotW / 2, -LM.slotH / 2 + 5, LM.slotW, LM.slotH, 24);
        sl.g.fillStyle(p ? 0xfff3d6 : 0xe9dcc0, 1);
        sl.g.fillRoundedRect(-LM.slotW / 2, -LM.slotH / 2, LM.slotW, LM.slotH, 24);
        sl.g.lineStyle(3, p && p.id === s.myId ? 0x2fc768 : 0xc9a05a, 1);
        sl.g.strokeRoundedRect(-LM.slotW / 2, -LM.slotH / 2, LM.slotW, LM.slotH, 24);
        sl.tick.clear();
        if (p) {
          const cell = this.cells.find((c) => c.id === p.col);
          const sz = 70;
          const ratio = sz / (cell ? cell.size : sz);
          if (cell) {
            sl.body.setTexture(cell.bodyKey).setDisplaySize(cell.size * ratio, cell.size * ratio).setVisible(true).clearTint();
            sl.face.setTexture(cell.faceKey).setDisplaySize(cell.size * ratio, cell.size * ratio).setVisible(true);
          }
          sl.tick.fillStyle(p.rdy ? 0x2fc768 : 0xb9b9b9, 1);
          sl.tick.fillCircle(0, 0, 17);
          sl.tick.lineStyle(3, 0xffffff, 1);
          sl.tick.strokeCircle(0, 0, 17);
          sl.tick.lineStyle(5, 0xffffff, 1);
          if (p.rdy) { sl.tick.beginPath(); sl.tick.moveTo(-7, 1); sl.tick.lineTo(-2, 6); sl.tick.lineTo(8, -6); sl.tick.strokePath(); }
          sl.label.setText(p.id === s.myId ? 'You' : '');
        } else {
          sl.body.setVisible(false);
          sl.face.setVisible(false);
          sl.label.setText(i < total ? 'Bot' : '');
        }
        sl.chip.setAlpha(p || i < total ? 1 : 0.35);
      });
    }
    // buttons
    const ready = !!(me && me.rdy);
    this.ready.text.setText(ready ? 'Not ready' : 'Ready');
    this.ready.text.setFontSize(ready ? 46 : 60);
    if (this.startOn) {
      const lit = s.allReady && L.open;
      this.startOn.root.setVisible(lit);
      this.startOff.root.setVisible(!lit);
      if (lit) this.startOn.zone.setInteractive(); else this.startOn.zone.disableInteractive();
    }
  }

  open() {
    if (this.isOpen) return;
    this.isOpen = true;
    this.scene.tweens.killTweensOf([this.root, this.dim]);
    this.root.setVisible(true).setAlpha(1);
    this.dim.setAlpha(1);
    this.blocks.forEach((b) => b.c.setAlpha(1));
    this.zones.forEach((z) => z.setInteractive());
    if (this.roundBtns && this.session.isHost) this.roundBtns.forEach((b) => b.hit.setInteractive());
    this.taken = [];
    this.relayout();
    this.refresh();
    this.scene.time.delayedCall(300, () => this.check());
  }

  check() {
    if (!this.isOpen) return;
    const h = this.scene.menuHeader;
    checkMenu(this.scene, `lobby (${this.session.isHost ? 'host' : 'joiner'})`, {
      'room panel': this.blocks[0].c, 'first colour slot': this.cells[0].root, 'last colour slot': this.cells[7].root, 'Ready button': this.ready.root,
      'header title': h && h.title, 'Back button': h && h.back.root,
    });
  }

  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.zones.forEach((z) => z.disableInteractive());
    if (this.startOn) this.startOn.zone.disableInteractive();
    this.root.setVisible(false);
  }

  destroy() {
    const s = this.session;
    s.off('lobby', this.onLobby);
    s.off('start', this.onStartMsg);
    s.off('hostleft', this.onHostLeft);
    if (this.hostLeftMsg) this.hostLeftMsg();
    [this.ready, this.startOn, this.startOff, this.copyBtn].forEach((b) => { if (b) b.destroy(); });
    this.root.destroy();
  }

  stackGaps() {
    const S = MF().stack;
    return [S.minGap, this.session.isHost ? S.maxGap : S.maxGap * 3]; // (a joiner has fewer blocks, so more room between them)
  }
}
