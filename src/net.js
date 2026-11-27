// The network layer for local co-op: WebRTC data channels through PeerJS, peer to peer. The free PeerJS
// cloud broker only introduces the devices; the game data then goes straight between them (public STUN
// servers, no TURN, no paid service). This file is loaded only when co-op is used, so it adds nothing
// to a solo player's download. Numbers and texts: SETTINGS.coop.
//
//   const net = new Net();
//   await net.openHost(code)           host: a Peer with the id  tinyturf-CODE
//   await net.openClient(); net.connect(code)    a joiner
//   net.on('type', (msg, peerId) => ...)         messages are small JSON objects { t: 'type', ... }
//   net.send(peerId, msg) / net.broadcast(msg)
//   net.hostNow()                      a client's estimate of the host's clock (ms)
import Peer from 'peerjs';
import { SETTINGS } from './settings.js';

const C = () => SETTINGS.coop;
const SIM = typeof location !== 'undefined' && new URLSearchParams(location.search).get('coopsim') === 'lag';

export const peerIdOf = (code) => `tinyturf-${code}`;

// a random room code of unambiguous characters (no 0, O, 1, I or L)
export function makeCode() {
  const chars = C().codeChars;
  let s = '';
  for (let i = 0; i < C().roomCodeLength; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}
export function cleanCode(text) {
  const chars = C().codeChars;
  return String(text || '').toUpperCase().split('').filter((c) => chars.includes(c)).join('').slice(0, C().roomCodeLength);
}

export class Net {
  constructor() {
    this.peer = null;
    this.conns = new Map(); // peerId -> DataConnection
    this.handlers = {};
    this.closed = false;
    this.offset = 0; // host clock minus this device's clock (ms), for a client
    this.ping = 0;
    this.bestRtt = Infinity;
    this.lastRx = performance.now();
    // for the debug overlay: bytes and messages per second
    this.stats = { rxBytes: 0, txBytes: 0, rxSnaps: 0, rxBps: 0, txBps: 0, snapsPerSec: 0, _rb: 0, _tb: 0, _sn: 0, _t: performance.now() };
    this.statTimer = setInterval(() => {
      const s = this.stats;
      const now = performance.now();
      const dt = (now - s._t) / 1000;
      s.rxBps = Math.round((s.rxBytes - s._rb) / dt);
      s.txBps = Math.round((s.txBytes - s._tb) / dt);
      s.snapsPerSec = Math.round((s.rxSnaps - s._sn) / dt);
      s._rb = s.rxBytes; s._tb = s.txBytes; s._sn = s.rxSnaps; s._t = now;
    }, 1000);
  }

  on(type, fn) {
    (this.handlers[type] = this.handlers[type] || []).push(fn);
    return () => { this.handlers[type] = (this.handlers[type] || []).filter((f) => f !== fn); };
  }

  emit(type, a, b) {
    (this.handlers[type] || []).slice().forEach((fn) => { try { fn(a, b); } catch (e) { console.error('[coop]', e); } });
  }

  // ── making the peer ──
  makePeer(id) {
    const opts = { debug: 0, config: { iceServers: C().iceServers }, ...C().signalling };
    return id ? new Peer(id, opts) : new Peer(opts);
  }

  // Wait for the broker to say hello. Rejects with { kind: 'broker' | 'taken' }.
  waitOpen(peer) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject({ kind: 'broker' }), C().joinTimeoutMs);
      peer.on('open', (id) => { clearTimeout(timer); resolve(id); });
      peer.on('error', (err) => {
        clearTimeout(timer);
        if (err && err.type === 'unavailable-id') reject({ kind: 'taken' });
        else if (err && ['network', 'server-error', 'socket-error', 'socket-closed', 'browser-incompatible'].includes(err.type)) reject({ kind: 'broker', err });
        else reject({ kind: 'broker', err });
      });
    });
  }

  async openHost(code) {
    this.peer = this.makePeer(peerIdOf(code));
    await this.waitOpen(this.peer);
    this.isHost = true;
    this.peer.on('connection', (conn) => this.wire(conn));
    this.peer.on('error', (err) => { if (!this.closed) this.emit('peer-error', err); });
    this.peer.on('disconnected', () => { if (!this.closed) { try { this.peer.reconnect(); } catch (e) { /* ignore */ } } });
    return code;
  }

  async openClient() {
    this.peer = this.makePeer();
    await this.waitOpen(this.peer);
    this.isHost = false;
    this.peer.on('error', (err) => { if (!this.closed) this.emit('peer-error', err); });
    return this.peer.id;
  }

  // a joiner: connect to the host of this room. Rejects with { kind: 'notfound' | 'timeout' | 'broker' }.
  connect(code) {
    return new Promise((resolve, reject) => {
      const conn = this.peer.connect(peerIdOf(code), { serialization: 'json', reliable: true });
      let done = false;
      const fail = (kind) => { if (!done) { done = true; clearTimeout(timer); reject({ kind }); } };
      const timer = setTimeout(() => fail('timeout'), C().joinTimeoutMs);
      const onErr = (err) => { if (err && err.type === 'peer-unavailable') fail('notfound'); };
      this.peer.on('error', onErr);
      conn.on('open', () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        this.hostId = conn.peer;
        this.wire(conn);
        resolve(conn);
      });
      conn.on('error', () => fail('timeout'));
    });
  }

  // listen to a connection
  wire(conn) {
    this.conns.set(conn.peer, conn);
    const start = () => this.emit('peer-open', conn.peer);
    if (conn.open) start(); else conn.on('open', start);
    conn.on('data', (data) => this.receive(data, conn.peer));
    conn.on('close', () => { this.conns.delete(conn.peer); if (!this.closed) this.emit('peer-close', conn.peer); });
    conn.on('error', () => { /* the close event follows */ });
  }

  receive(data, from) {
    if (!data || typeof data !== 'object') return;
    const deliver = () => {
      this.lastRx = performance.now();
      this.stats.rxBytes += (JSON.stringify(data) || '').length;
      if (data.t === 's') this.stats.rxSnaps++;
      if (data.t === 'ping') { this.send(from, { t: 'pong', c: data.c, h: performance.now() }); return; }
      if (data.t === 'pong') { this.onPong(data); return; }
      this.emit(data.t, data, from);
    };
    if (SIM) {
      // ?coopsim=lag: 150 ms of delay, and 5 % of the position snapshots never arrive
      if (data.t === 's' && Math.random() * 100 < C().lag.lossPct) return;
      setTimeout(deliver, C().lag.delayMs);
    } else deliver();
  }

  send(peerId, msg) {
    const conn = this.conns.get(peerId);
    if (!conn || !conn.open) return false;
    try {
      conn.send(msg);
      this.stats.txBytes += (JSON.stringify(msg) || '').length;
      return true;
    } catch (e) { return false; }
  }

  broadcast(msg) {
    for (const id of this.conns.keys()) this.send(id, msg);
  }

  // ── the host's clock, for a client ──
  hostNow() {
    return performance.now() + this.offset;
  }

  onPong(m) {
    const now = performance.now();
    const rtt = now - m.c;
    this.ping = Math.round(this.ping ? this.ping * 0.7 + rtt * 0.3 : rtt);
    // the sample with the shortest round trip is the most trustworthy; later ones only nudge it
    const off = m.h - (m.c + rtt / 2);
    if (rtt <= this.bestRtt * 1.25 || !isFinite(this.bestRtt)) {
      this.offset = isFinite(this.bestRtt) ? this.offset * 0.5 + off * 0.5 : off;
      this.bestRtt = Math.min(this.bestRtt, rtt);
    }
  }

  // a few quick pings so the clock is lined up before the match; then one every couple of seconds
  syncClock() {
    const n = C().clockSyncSamples;
    return new Promise((resolve) => {
      let i = 0;
      const tick = () => {
        this.send(this.hostId, { t: 'ping', c: performance.now() });
        if (++i < n) setTimeout(tick, 120); else setTimeout(resolve, 200);
      };
      tick();
      if (!this.pingTimer) this.pingTimer = setInterval(() => { if (!this.closed && this.hostId) this.send(this.hostId, { t: 'ping', c: performance.now() }); }, C().pingEveryMs);
    });
  }

  close() {
    this.closed = true;
    clearInterval(this.statTimer);
    clearInterval(this.pingTimer);
    try { this.conns.forEach((c) => c.close()); } catch (e) { /* ignore */ }
    try { if (this.peer) this.peer.destroy(); } catch (e) { /* ignore */ }
    this.conns.clear();
  }
}
