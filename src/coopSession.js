// A co-op room, seen from one device: the lobby (who has joined, their colours, who is ready, the number
// of rounds and slimes) and the hand-over to the match. The HOST owns the lobby; a joiner only sends its
// colour choice and its ready flag and shows what the host sends. Loaded only when co-op is used.
// Numbers and texts: SETTINGS.coop.
import { SETTINGS } from './settings.js';
import { Net, makeCode, peerIdOf } from './net.js';
import { PALETTE, savedColourId, lightness, byId } from './palette.js';

const C = () => SETTINGS.coop;
const MAX = () => Math.min(4, C().maxHumans);

// the room this device is in (null when not in co-op)
export const coop = { session: null };
if (typeof window !== 'undefined') window.__coop = coop; // (for the debug overlay and the console)

export class Session {
  constructor(role) {
    this.role = role;
    this.net = new Net();
    this.code = '';
    this.myId = '';
    this.listeners = {};
    this.lobby = { rounds: SETTINGS.rounds.count, total: 2, open: true, players: [] };
    this.inMatch = false;
    this.cfg = null;
    this.gameReady = new Set(); // host: joiners whose match screen is ready (they may say so before the host's own screen exists)
    // closing the tab or leaving the page: say goodbye at once (otherwise the others only notice after ~20 s)
    this.pageHide = () => { try { this.net.broadcast({ t: this.isHost ? 'hostleft' : 'bye' }); } catch (e) { /* ignore */ } };
    window.addEventListener('pagehide', this.pageHide);
  }

  // ── events for the screens: 'lobby' (changed), 'start' (cfg), 'hostleft', 'error' ──
  on(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); }
  off(type, fn) { this.listeners[type] = (this.listeners[type] || []).filter((f) => f !== fn); }
  fire(type, a) { (this.listeners[type] || []).slice().forEach((f) => { try { f(a); } catch (e) { console.error('[coop]', e); } }); }

  get isHost() { return this.role === 'host'; }
  get me() { return this.lobby.players.find((p) => p.id === this.myId); }
  get mySlot() { return this.lobby.players.findIndex((p) => p.id === this.myId); }
  takenBy(col, exceptId) { return this.lobby.players.some((p) => p.col === col && p.id !== exceptId); }
  takenColours(forId) { return this.lobby.players.filter((p) => p.id !== forId).map((p) => p.col); }
  get allReady() { return this.lobby.players.length > 0 && this.lobby.players.every((p) => p.rdy); }
  get shareUrl() { return `${location.origin}${location.pathname}?join=${this.code}`; }

  // the first colour not taken, by the bots' priority list
  firstFree() {
    const taken = this.lobby.players.map((p) => p.col);
    return SETTINGS.setupScreen.botPriority.find((id) => !taken.includes(id)) || PALETTE.find((p) => !taken.includes(p.id)).id;
  }

  // ══ host ═══════════════════════════════════════════════════════════════════
  // Make the room. Throws { kind: 'broker' } if the matchmaking service cannot be reached.
  async openHost() {
    let err;
    for (let tries = 0; tries < 6; tries++) {
      const code = makeCode();
      try {
        await this.net.openHost(code);
        this.code = code;
        this.myId = peerIdOf(code);
        err = null;
        break;
      } catch (e) {
        err = e;
        if (!e || e.kind !== 'taken') break;
        this.net.close();
        this.net = new Net();
      }
    }
    if (err) throw err;
    const saved = Math.max(2, Math.min(4, SETTINGS.match.botCount + 1));
    this.lobby = { rounds: SETTINGS.rounds.count, total: saved, open: true, players: [{ id: this.myId, col: savedColourId(), rdy: false }] };
    const n = this.net;
    n.on('hello', (m, from) => this.onHello(from));
    n.on('pick', (m, from) => this.onPick(from, m.col));
    n.on('rdy', (m, from) => { const p = this.lobby.players.find((q) => q.id === from); if (p && this.lobby.open) { p.rdy = !!m.on; this.sendLobby(); } });
    n.on('peer-close', (id) => this.onPeerGone(id));
    n.on('bye', (m, from) => this.onPeerGone(from));
    n.on('rdyg', (m, from) => this.gameReady.add(from));
    this.requestWakeLock();
    this.watchVisibility();
    return this.code;
  }

  onHello(from) {
    const L = this.lobby;
    if (!L.open) { this.net.send(from, { t: 'reject', why: 'started' }); return; }
    if (L.players.length >= MAX() || L.players.some((p) => p.id === from)) { if (!L.players.some((p) => p.id === from)) this.net.send(from, { t: 'reject', why: 'full' }); return; }
    L.players.push({ id: from, col: this.firstFree(), rdy: false });
    L.total = Math.max(L.total, L.players.length, 2);
    this.net.send(from, { t: 'welcome', id: from });
    this.sendLobby();
  }

  onPick(from, col) {
    const L = this.lobby;
    const p = L.players.find((q) => q.id === from);
    if (!p || !L.open || !byId(col) || this.takenBy(col, from)) { this.sendLobby(); return; } // (a taken colour is refused; everyone is told the truth)
    p.col = col;
    p.rdy = false;
    this.sendLobby();
  }

  onPeerGone(id) {
    const L = this.lobby;
    const i = L.players.findIndex((p) => p.id === id);
    if (i < 0) return;
    if (L.open) {
      L.players.splice(i, 1); // (the colour is free again; the others move up a slot)
      this.sendLobby();
    } else if (this.inMatch) {
      this.fire('playerleft', { id, slot: i }); // the match turns that slime into a bot
      this.net.broadcast({ t: 'left', slot: i });
    }
  }

  sendLobby() {
    this.net.broadcast({ t: 'lobby', L: this.lobby });
    this.fire('lobby');
  }

  // host's own actions
  hostPick(col) {
    if (this.takenBy(col, this.myId) || !this.lobby.open) return;
    this.me.col = col;
    this.me.rdy = false;
    this.sendLobby();
  }
  hostReady(on) { this.me.rdy = !!on; this.sendLobby(); }
  setRounds(n) { this.lobby.rounds = n; this.lobby.players.forEach((p) => { p.rdy = p.id === this.myId ? p.rdy : false; }); this.sendLobby(); }
  setTotal(n) { this.lobby.total = Math.max(n, this.lobby.players.length, 2); this.sendLobby(); }

  // Start the match: lock the lobby, give the bots their colours, tell everyone. Returns the match setup.
  startMatch() {
    const L = this.lobby;
    if (!L.open || !this.allReady) return null;
    L.open = false;
    const humans = L.players.map((p, i) => ({ id: p.id, slot: i, col: p.col }));
    const total = Math.max(L.total, humans.length, 2);
    // bots: the next free colours from the priority list (never one a human has), spread by lightness
    const ids = humans.map((h) => h.col);
    const rest = this.botColours(ids, total - humans.length);
    const cfg = {
      seed: (Math.random() * 0x7fffffff) | 0, rounds: L.rounds, total, mode: SETTINGS.paint.defaultMode, botLevel: SETTINGS.bots.difficulty,
      humans, bots: rest.map((col, k) => ({ slot: humans.length + k, col })),
    };
    this.cfg = cfg;
    this.inMatch = true;
    this.net.broadcast({ t: 'start', cfg });
    this.sendLobby();
    return cfg;
  }

  // the bots' colours: the next free ones from the priority list; two warm colours of similar lightness
  // are not put together when avoidable (the same rule as in solo play)
  botColours(taken, n) {
    const S = SETTINGS.setupScreen;
    const warm = (id) => S.warm.includes(id);
    const Lg = (id) => lightness(byId(id).hex);
    const clash = (a, b) => warm(a) && warm(b) && Math.abs(Lg(a) - Lg(b)) < S.warmLightnessGap;
    const chosen = [...taken];
    const pool = S.botPriority.filter((id) => !chosen.includes(id));
    const out = [];
    while (out.length < n && pool.length) {
      let pick = pool[0];
      const other = chosen.find((c) => clash(c, pick));
      if (other) {
        const cands = pool.slice(1).filter((c) => !chosen.some((x) => clash(x, c)));
        if (cands.length) pick = cands.reduce((b, c) => (Math.abs(Lg(c) - Lg(other)) > Math.abs(Lg(b) - Lg(other)) ? c : b), cands[0]);
      }
      out.push(pick);
      chosen.push(pick);
      pool.splice(pool.indexOf(pick), 1);
    }
    return out;
  }

  // the match is over: the host opens the lobby again (everyone un-readied)
  reopenLobby() {
    this.inMatch = false;
    this.cfg = null;
    this.gameReady.clear();
    if (this.isHost) {
      this.lobby.open = true;
      this.lobby.players.forEach((p) => { p.rdy = false; });
      this.sendLobby();
    }
  }

  // ══ joiner ═════════════════════════════════════════════════════════════════
  // Throws { kind: 'broker' | 'notfound' | 'timeout' | 'full' | 'started' | 'cantconnect' }.
  async join(code) {
    this.code = code;
    const n = this.net;
    await n.openClient();
    this.myId = n.peer.id;
    await n.connect(code);
    const answer = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject({ kind: 'timeout' }), C().joinTimeoutMs);
      n.on('welcome', () => { clearTimeout(timer); resolve(); });
      n.on('reject', (m) => { clearTimeout(timer); reject({ kind: m.why }); });
      n.on('peer-close', () => { clearTimeout(timer); reject({ kind: 'cantconnect' }); });
    });
    n.send(n.hostId, { t: 'hello' });
    await answer;
    n.on('lobby', (m) => { this.lobby = m.L; this.fire('lobby'); });
    n.on('start', (m) => { this.cfg = m.cfg; this.inMatch = true; this.fire('start', m.cfg); });
    n.on('peer-close', (id) => { if (id === n.hostId) this.fire('hostleft'); });
    await n.syncClock();
    return this;
  }

  clientPick(col) { if (!this.takenBy(col, this.myId)) this.net.send(this.net.hostId, { t: 'pick', col }); }
  clientReady(on) { this.net.send(this.net.hostId, { t: 'rdy', on: !!on }); }

  // ══ both ═══════════════════════════════════════════════════════════════════
  async requestWakeLock() {
    try {
      if ('wakeLock' in navigator) this.wake = await navigator.wakeLock.request('screen'); // (keep the screen on while hosting)
    } catch (e) { /* not supported, or refused: just carry on */ }
  }

  // if the host's tab is hidden the browser slows or stops the game: tell the clients
  watchVisibility() {
    this.visFn = () => {
      this.net.broadcast({ t: 'vis', hidden: document.hidden });
      if (!document.hidden && this.wake && this.wake.released) this.requestWakeLock();
    };
    document.addEventListener('visibilitychange', this.visFn);
  }

  leave() {
    try { if (this.net) this.net.broadcast({ t: this.isHost ? 'hostleft' : 'bye' }); } catch (e) { /* ignore */ }
    if (this.visFn) document.removeEventListener('visibilitychange', this.visFn);
    window.removeEventListener('pagehide', this.pageHide);
    try { if (this.wake) this.wake.release(); } catch (e) { /* ignore */ }
    const net = this.net;
    setTimeout(() => net.close(), 150); // (let the goodbye go out first)
    if (coop.session === this) coop.session = null;
  }
}
