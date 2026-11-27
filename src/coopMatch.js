// Co-op during a match. The HOST runs the whole game (physics, painting, power-ups, bots, scoring) exactly
// as in solo play and tells everyone what happens; a CLIENT sends only its aim and draws what the host
// says. Loaded only when co-op is used. Numbers and texts: SETTINGS.coop.
//
// What the host sends (small JSON, `t` is the message type):
//   ph  k:'plan'  a new planning phase: round, the host's clock, how long it lasts, the pickups
//   ph  k:'rev'   the reveal: everyone's locked-in aim        ph  k:'go'   the launch
//   ph  k:'sum'   the round is over: final positions, scores and (to line the boards up) who owns what
//   ph  k:'over'  the match is over (same as 'sum')
//   s             a snapshot, 20 times a second during a launch: positions, scores and little events
//   col           a pickup was collected (so the client plays the same effect)
//   hb / vis / left   still here / the host's tab was hidden or shown / a player left (a bot took over)
// What a client sends: 'aim' (when you let go of a drag), 'rdyg' (my match screen is ready), 'bye'.
import { SETTINGS } from './settings.js';
import { applyAssignment, PALETTE } from './palette.js';

const C = () => SETTINGS.coop;
const r1 = (v) => Math.round(v * 10) / 10;
const r3 = (v) => Math.round(v * 1000) / 1000;
const pack = (owner) => { let s = ''; for (let i = 0; i < owner.length; i++) s += String.fromCharCode(48 + owner[i] + 1); return s; };
const unpack = (str, owner) => { for (let i = 0; i < owner.length; i++) owner[i] = (str.charCodeAt(i) || 48) - 49; };

// set the colours, rounds and paint mode for a match from the setup the host sent (the same on every device)
export function applyCoopSetup(cfg) {
  const ids = [...cfg.humans.map((h) => h.col), ...cfg.bots.map((b) => b.col)];
  for (const p of PALETTE) { if (ids.length >= 4) break; if (!ids.includes(p.id)) ids.push(p.id); } // (spare slots get unused colours)
  applyAssignment(ids);
  SETTINGS.rounds.count = cfg.rounds;
  SETTINGS.paint.defaultMode = cfg.mode === 'blocky' ? 'blocky' : 'smooth';
  SETTINGS.match.botCount = cfg.total - 1;
  if (SETTINGS.bots.presets[cfg.botLevel]) SETTINGS.bots.difficulty = cfg.botLevel;
}

export default class CoopGame {
  constructor(scene, session, cfg) {
    this.scene = scene;
    this.session = session;
    this.net = session.net;
    this.cfg = cfg;
    this.host = session.isHost;
    this.mySlot = cfg.humans.findIndex((h) => h.id === session.myId);
    this.humanSlots = cfg.humans.map((h) => h.slot);
    this.seq = 0;
    this.lastSend = 0;
    this.lastSnap = 0;
    this.events = []; // little events for the next snapshot
    this.buf = []; // a client's snapshots
    this.gone = new Set(); // slots whose player left
    this.waiting = new Set(cfg.humans.filter((h) => h.id !== session.myId && !(session.gameReady && session.gameReady.has(h.id))).map((h) => h.id)); // host: clients whose match screen is not ready yet
    this.offs = [];
    this.attach();
  }

  // ── wiring ──
  attach() {
    const n = this.net;
    const sc = this.scene;
    const on = (type, fn) => this.offs.push(n.on(type, fn));
    if (this.host) {
      on('aim', (m, from) => {
        const h = this.cfg.humans.find((x) => x.id === from);
        if (h) sc.coopAim(h.slot, m);
      });
      on('rdyg', (m, from) => { this.waiting.delete(from); if (this.onAllReady && !this.waiting.size) { const f = this.onAllReady; this.onAllReady = null; f(); } });
      on('bye', (m, from) => this.playerGone(from));
      on('peer-close', (id) => this.playerGone(id));
      const fwd = [['slime:bump', (p) => ['b', p.a, p.b, Math.round(p.strength), r3(p.nx), r3(p.ny)]], ['slime:wall', (p) => ['w', p.index, p.nx, p.ny]], ['shield:hit', (p) => ['h', Math.round(p.strength)]]];
      fwd.forEach(([name, enc]) => { const fn = (p) => this.events.push(enc(p)); sc.events.on(name, fn); this.offs.push(() => sc.events.off(name, fn)); });
    } else {
      on('ph', (m) => sc.coopPhase(m));
      on('s', (m) => this.onSnap(m));
      on('col', (m) => sc.coopCollect(m));
      on('left', (m) => { this.gone.add(m.slot); });
      on('vis', (m) => { sc.coopHostHidden(!!m.hidden); });
      on('hb', () => {});
      on('hostleft', () => sc.coopHostLeft());
      on('peer-close', (id) => { if (id === this.net.hostId) sc.coopHostLeft(); });
      this.net.send(this.net.hostId, { t: 'rdyg' });
    }
  }

  // host: start once every other human has reported that their match screen is ready (or after a while)
  whenClientsReady(fn) {
    if (!this.waiting.size) { fn(); return; }
    this.onAllReady = fn;
    setTimeout(() => { if (this.onAllReady) { const f = this.onAllReady; this.onAllReady = null; f(); } }, 9000);
  }

  playerGone(id) {
    const h = this.cfg.humans.find((x) => x.id === id);
    if (!h || this.gone.has(h.slot)) return;
    this.gone.add(h.slot);
    this.waiting.delete(id);
    if (this.onAllReady && !this.waiting.size) { const f = this.onAllReady; this.onAllReady = null; f(); }
    this.scene.coopPlayerLeft(h.slot);
    this.net.broadcast({ t: 'left', slot: h.slot });
  }

  destroy() {
    this.offs.forEach((f) => f());
    this.offs = [];
  }

  // ══ host → everyone ═══════════════════════════════════════════════════════
  send(msg) { this.net.broadcast(msg); this.lastSend = performance.now(); }

  planning(round, pickups, ms) {
    this.send({ t: 'ph', k: 'plan', r: round, h: r1(performance.now()), ms, pu: pickups.map((p) => [p.id, p.type, r1(p.x), r1(p.y), r3(p.angle || 0)]) });
  }
  reveal(slimes) {
    this.send({ t: 'ph', k: 'rev', a: slimes.map((s, i) => (s.aim ? [i, r3(s.aim.angle), r3(s.aim.power)] : null)).filter(Boolean) });
  }
  launch() { this.send({ t: 'ph', k: 'go', h: r1(performance.now()) }); }
  collected(id, slot, scale) { this.send({ t: 'col', id, slot, sc: scale || 0 }); }

  // positions, scores and little events, at snapshotHz, while the slimes move
  snapshot(slimes, counts) {
    const now = performance.now();
    if (now - this.lastSnap < 1000 / C().snapshotHz) return;
    this.lastSnap = now;
    this.send({ t: 's', n: ++this.seq, h: r1(now), p: slimes.map((s) => [r1(s.x), r1(s.y)]), c: counts.slice(), e: this.events.splice(0) });
  }

  // the end of a round or of the match: where everyone stopped, the scores, and who owns each cell
  roundEnd(kind, round, slimes, scene) {
    this.events.length = 0;
    this.send({
      t: 'ph', k: kind, r: round, p: slimes.map((s) => [r1(s.x), r1(s.y)]), c: scene.paint.counts.slice(),
      b: pack(scene.blocky.owner), s: pack(scene.smooth.owner),
    });
  }

  heartbeat() {
    const now = performance.now();
    if (now - this.lastSend > C().heartbeatMs) this.send({ t: 'hb' });
  }

  // ══ client ═════════════════════════════════════════════════════════════════
  sendAim(aim) {
    this.net.send(this.net.hostId, { t: 'aim', a: aim ? r3(aim.angle) : null, p: aim ? r3(aim.power) : 0 });
  }

  onSnap(m) {
    this.buf.push(m);
    if (this.buf.length > 40) this.buf.shift();
    this.scene.coopSnapshot(m);
  }

  // the slimes' positions as they were a moment ago (interpolDelay behind the host's clock)
  positions() {
    const b = this.buf;
    if (!b.length) return null;
    const t = this.net.hostNow() - C().interpDelayMs;
    if (t <= b[0].h) return b[0].p;
    for (let i = b.length - 1; i > 0; i--) {
      const a = b[i - 1];
      const c = b[i];
      if (t >= a.h && t <= c.h) {
        const k = (t - a.h) / Math.max(1, c.h - a.h);
        return a.p.map((p, j) => [p[0] + (c.p[j][0] - p[0]) * k, p[1] + (c.p[j][1] - p[1]) * k]);
      }
    }
    return b[b.length - 1].p;
  }

  // line the boards up with the host's (the ownership of every cell, and the scores)
  applyBoards(m, scene) {
    if (m.b) { unpack(m.b, scene.blocky.owner); scene.blocky.counts.fill(0); for (const o of scene.blocky.owner) if (o >= 0) scene.blocky.counts[o]++; scene.blocky.shown.set(scene.blocky.owner); scene.blocky.pending && scene.blocky.pending.fill(0); scene.blocky.dirty = true; }
    if (m.s) { unpack(m.s, scene.smooth.owner); scene.smooth.counts.fill(0); for (const o of scene.smooth.owner) if (o >= 0) scene.smooth.counts[o]++; }
  }
}
