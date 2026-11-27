// Sound for Tiny Turf, made entirely in code with Web Audio: no audio files.
//
//   sound.unlock()           start audio (needs a tap; called on the first tap on the start screen)
//   sound.setMusicMode(m)    'start' (full music) or 'match' (quieter)
//   sound.click() / paint() / launch() / pickup(type) / shield() / roundStart() / win() / lose()
//   sound.applySettings()    re-read the Music / Sound switches and volumes
//
// Every number (volumes, pitches, tempo) lives in SETTINGS.audio. If Web Audio is missing
// or blocked, every call quietly does nothing.
import { SETTINGS } from './settings.js';
// two recorded slingshot pulls (each: the band stretching, then the release); see fixPass3.sound.samples
import slingshot1 from './assets/sfx/slingshot-1.mp3?url';
import slingshot2 from './assets/sfx/slingshot-2.mp3?url';
const SAMPLE_URLS = { 1: slingshot1, 2: slingshot2 };

const NOTE = {
  D2: 73.42, A2: 110, B2: 123.47, G2: 98, D3: 146.83, A3: 220, B3: 246.94, G3: 196, E3: 164.81,
  D4: 293.66, E4: 329.63, Fs4: 369.99, G4: 392, A4: 440, B4: 493.88, Cs4: 277.18, Cs5: 554.37,
  D5: 587.33, E5: 659.25, Fs5: 739.99, A5: 880,
};

// Music: 8 bars, 8 eighth-note steps each. Chords D - A - Bm - G, twice. D major pentatonic
// melody (played by a soft pluck), a warm pad, a gentle bass, a soft hand drum and a shaker.
const CHORDS = [
  { root: NOTE.D2, bass: NOTE.D3, pad: [NOTE.D4, NOTE.Fs4, NOTE.A4] },
  { root: NOTE.A2, bass: NOTE.A3 / 2, pad: [NOTE.Cs4, NOTE.E4, NOTE.A4] },
  { root: NOTE.B2, bass: NOTE.B2, pad: [NOTE.D4, NOTE.Fs4, NOTE.B4] },
  { root: NOTE.G2, bass: NOTE.G2, pad: [NOTE.D4, NOTE.G4, NOTE.B4] },
];
const _ = null;
const MELODY = [
  [NOTE.A4, _, NOTE.D5, _, NOTE.Fs5, _, NOTE.E5, NOTE.D5],
  [NOTE.E5, _, NOTE.Cs5, _, NOTE.A4, _, _, _],
  [NOTE.B4, _, NOTE.D5, NOTE.Fs5, _, NOTE.D5, NOTE.B4, _],
  [NOTE.G4, _, NOTE.B4, _, NOTE.D5, _, _, _],
  [NOTE.D5, _, NOTE.Fs5, _, NOTE.A5, _, NOTE.Fs5, NOTE.E5],
  [NOTE.Cs5, _, NOTE.E5, _, NOTE.A4, NOTE.Cs5, _, _],
  [NOTE.D5, _, NOTE.B4, NOTE.D5, _, NOTE.Fs5, _, NOTE.D5],
  [NOTE.B4, _, NOTE.G4, _, NOTE.D5, _, NOTE.D5, _],
];

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.ok = typeof window !== 'undefined' && !!(window.AudioContext || window.webkitAudioContext);
    this.mode = 'start';
    this.musicStarted = false;
    this.lastPaint = 0;
    this.noiseBuf = null;
  }

  // ── set-up ──────────────────────────────────────────────────────────────────
  unlock() {
    if (!this.ok) return;
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        this.ctx = new AC();
        const c = this.ctx;
        this.master = c.createGain();
        this.comp = c.createDynamicsCompressor(); // keeps layered effects from clipping
        this.comp.threshold.value = SETTINGS.fixPass3.sound.compressor.threshold;
        this.comp.ratio.value = SETTINGS.fixPass3.sound.compressor.ratio;
        this.musicBus = c.createGain();
        this.sfxBus = c.createGain();
        this.musicBus.connect(this.master);
        this.sfxBus.connect(this.master);
        // softer sounds: the UI sounds, the bump and the win blast each pass through their own gain
        // and low-pass before the effects bus (so the harsh top end and the level are cut)
        const F3 = SETTINGS.fixPass3.sound;
        const soft = (level, hz) => {
          const g = c.createGain();
          g.gain.value = level;
          const lp = c.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.value = hz;
          g.connect(lp);
          lp.connect(this.sfxBus);
          return g;
        };
        this.uiBus = soft(F3.uiLevel, F3.uiLowpass);
        this.bumpBus = soft(F3.bumpLevel, F3.bumpLowpass);
        this.blastBus = soft(F3.blast.level, F3.blast.lowpass);
        this.loadSamples();
        this.master.connect(this.comp);
        this.comp.connect(c.destination);
        this.musicBus.gain.value = 0;
        this.applySettings();
        // a second of white noise, reused by every whoosh, shaker and click
        const n = c.sampleRate;
        this.noiseBuf = c.createBuffer(1, n, c.sampleRate);
        const d = this.noiseBuf.getChannelData(0);
        for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      }
      if (!this.hooked) {
        this.hooked = true;
        // if the browser suspends audio (or the tab was hidden), the next touch or key resumes it
        this.ctx.onstatechange = () => { if (this.ctx.state !== 'running') this.needsResume = true; };
        document.addEventListener('visibilitychange', () => { if (!document.hidden) this.resume(); });
        window.addEventListener('pageshow', () => this.resume());
        window.addEventListener('focus', () => this.resume());
      }
      this.resume();
      this.startMusic();
    } catch (e) {
      this.ok = false;
    }
  }

  // wake the audio context if it is not running (needs to happen inside a tap on some browsers)
  resume() {
    if (!this.ctx || this.ctx.state === 'running') return;
    try {
      const p = this.ctx.resume();
      if (p && p.catch) p.catch(() => {});
      // a silent blip inside the tap: older iPhones only unlock audio this way
      const b = this.ctx.createBuffer(1, 1, 22050);
      const src = this.ctx.createBufferSource();
      src.buffer = b;
      src.connect(this.ctx.destination);
      src.start(0);
    } catch (e) { /* ignore */ }
  }

  get ready() {
    return this.ok && this.ctx && this.ctx.state === 'running';
  }

  setMusicMode(mode) {
    this.mode = mode;
    this.applySettings();
  }

  // read the switches and volumes again (after the settings menu changes one)
  applySettings(instant = false) {
    if (!this.ctx) return;
    const A = SETTINGS.audio;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(A.masterVolume, t, 0.03);
    this.sfxBus.gain.setTargetAtTime(A.soundOn ? A.sfxVolume : 0, t, 0.03);
    const want = A.musicOn ? A.musicVolume * (this.mode === 'match' ? A.musicMatchFactor : 1) : 0;
    const slow = this.musicFadingIn ? A.musicFadeInSeconds : A.musicFadeSeconds;
    this.musicBus.gain.cancelScheduledValues(t);
    this.musicBus.gain.setValueAtTime(this.musicBus.gain.value, t);
    if (instant) this.musicBus.gain.setValueAtTime(want, t);
    else this.musicBus.gain.setTargetAtTime(want, t, Math.max(0.05, slow / 3));
  }

  // ── little building blocks ──────────────────────────────────────────────────
  tone({ type = 'sine', f0, f1, t = 0, dur = 0.15, vol = 0.3, attack = 0.004, bus, lp }) {
    const c = this.ctx;
    const start = c.currentTime + t;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, start);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, start + dur);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.linearRampToValueAtTime(vol, start + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    let node = o;
    if (lp) {
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = lp;
      o.connect(f);
      node = f;
    }
    node.connect(g);
    g.connect(bus || this.sfxBus);
    o.start(start);
    o.stop(start + dur + 0.05);
  }

  noise({ t = 0, dur = 0.2, vol = 0.2, type = 'bandpass', f0 = 1000, f1, q = 1, bus, attack = 0.01 }) {
    const c = this.ctx;
    const start = c.currentTime + t;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = c.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, start);
    if (f1) f.frequency.exponentialRampToValueAtTime(f1, start + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, start);
    g.gain.linearRampToValueAtTime(vol, start + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    src.connect(f);
    f.connect(g);
    g.connect(bus || this.sfxBus);
    src.start(start, Math.random() * 0.5);
    src.stop(start + dur + 0.05);
  }

  // ── effects ─────────────────────────────────────────────────────────────────
  vol(name) {
    return SETTINGS.audio.sfx[name];
  }

  // no more than one of the same sound per minGapMs (so rapid events never stack into a buzz)
  gate(name) {
    const now = performance.now();
    this.lastAt = this.lastAt || {};
    if (now - (this.lastAt[name] || 0) < SETTINGS.fixPass3.sound.minGapMs) return false;
    this.lastAt[name] = now;
    return true;
  }

  // soft rounded button pop: a sine dropping 520 -> 380 Hz in 70 ms, no noise
  click() {
    if (!this.ready || !this.gate('click')) return;
    const C = SETTINGS.fixPass3.sound.click;
    this.tone({ type: 'sine', f0: C.from, f1: C.to, dur: C.ms / 1000, vol: C.level, attack: 0.004, bus: this.uiBus });
  }

  // tile paint pop (thinned out)
  paint() {
    if (!this.ready) return;
    const now = performance.now();
    if (now - this.lastPaint < SETTINGS.audio.paintMinGapMs) return;
    this.lastPaint = now;
    const f = 340 + Math.random() * 90;
    this.tone({ type: 'sine', f0: f, f1: f * 0.45, dur: 0.07, vol: this.vol('paint') });
  }

  // launch whoosh
  launch() {
    if (!this.ready || !this.gate('launch')) return;
    const v = this.vol('launch');
    this.noise({ dur: 0.55, vol: v * 0.8, type: 'bandpass', f0: 380, f1: 2400, q: 1.4, attack: 0.12 });
    this.noise({ t: 0.25, dur: 0.4, vol: v * 0.35, type: 'bandpass', f0: 2400, f1: 500, q: 1.2, attack: 0.02 });
    this.tone({ type: 'sine', f0: 180, f1: 420, dur: 0.4, vol: v * 0.3, attack: 0.08 });
  }

  // power-up chime: a two-note sparkle, pitched per type
  pickup(type) {
    if (!this.ready || !this.gate('pickup')) return;
    const base = SETTINGS.audio.pickupPitch[type] || 600;
    const v = this.vol('pickup');
    const bus = this.uiBus;
    this.tone({ type: 'triangle', f0: base, dur: 0.28, vol: v * 0.6, bus });
    this.tone({ type: 'sine', f0: base * 2, dur: 0.2, vol: v * 0.2, bus });
    this.tone({ type: 'triangle', f0: base * 1.5, t: 0.085, dur: 0.4, vol: v * 0.6, bus });
    this.tone({ type: 'sine', f0: base * 3, t: 0.085, dur: 0.25, vol: v * 0.15, bus });
  }

  // something bounced off a shield: a dull, soft thud
  shield() {
    if (!this.ready || !this.gate('shield')) return;
    const v = this.vol('shield');
    this.tone({ type: 'sine', f0: 150, f1: 52, dur: 0.2, vol: v * 0.9, attack: 0.003 });
    this.noise({ dur: 0.08, vol: v * 0.35, type: 'lowpass', f0: 700 });
  }

  // round start: one short, friendly beep
  roundStart() {
    if (!this.ready || !this.gate('roundStart')) return;
    const v = this.vol('roundStart');
    this.tone({ type: 'sine', f0: 660, dur: 0.16, vol: v * 0.7, bus: this.uiBus });
    this.tone({ type: 'sine', f0: 990, dur: 0.12, vol: v * 0.2, bus: this.uiBus });
  }

  // win jingle: a bright rising run
  win() {
    if (!this.ready || !this.gate('win')) return;
    const v = this.vol('win');
    const bus = this.uiBus;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this.tone({ type: 'triangle', f0: f, t: i * 0.12, dur: 0.3, vol: v * 0.55, bus });
      this.tone({ type: 'sine', f0: f * 2, t: i * 0.12, dur: 0.2, vol: v * 0.15, bus });
    });
    this.tone({ type: 'triangle', f0: 1046.5, t: 0.5, dur: 0.7, vol: v * 0.5, bus });
    this.tone({ type: 'triangle', f0: 783.99, t: 0.5, dur: 0.7, vol: v * 0.35, bus });
    this.tone({ type: 'triangle', f0: 659.25, t: 0.5, dur: 0.7, vol: v * 0.3, bus });
  }

  // lose: a soft, slow, sinking pair of notes
  lose() {
    if (!this.ready || !this.gate('lose')) return;
    const v = this.vol('lose');
    this.tone({ type: 'triangle', f0: 392, f1: 370, dur: 0.38, vol: v * 0.55, lp: 1800, bus: this.uiBus });
    this.tone({ type: 'triangle', f0: 311.13, f1: 261.63, t: 0.3, dur: 0.7, vol: v * 0.55, lp: 1500, bus: this.uiBus });
  }

  // ── drag: stretching thick rubber ───────────────────────────────────────────
  // While you pull back to aim, three layers follow the pull p (0..1), all smoothed with a 40 ms
  // time constant (no vibrato, no random pitch):
  //   creak: white noise through a band-pass (300 -> 900 Hz, Q 6) with a slow 15 Hz amplitude
  //          flutter, getting louder with p: the squeaking rubber
  //   body:  a sine (90 -> 170 Hz) plus a quiet triangle an octave up, low-passed at 600 Hz: the weight
  //   ticks: tiny noise ticks, faster the further you pull (5/s -> 18/s)
  // ONE voice, reused. It fades in over 40 ms when the finger moves and out over 80 ms once the
  // finger has been still for 100 ms, or on release. (The scene only calls this while the drag is
  // long enough to count as a shot.) Numbers: SETTINGS.fixPass3.sound.
  // ── recorded slingshot sounds ─────────────────────────────────────────────
  // Decode the two recordings once (after the first tap). Until they are ready, or if they cannot
  // be loaded, the code-made rubber creak below plays instead. For each one the settings give a
  // stretch part (its middle is looped, with the loop ends matched so there is no click) and a
  // release part.
  loadSamples() {
    const M = SETTINGS.fixPass3.sound.samples;
    this.samples = this.samples || {};
    if (!M.enabled || this.samplesLoading) return;
    this.samplesLoading = true;
    Object.entries(M.variants).forEach(async ([id, V]) => {
      try {
        const res = await fetch(SAMPLE_URLS[id]);
        const buf = await this.ctx.decodeAudioData(await res.arrayBuffer());
        const d = buf.getChannelData(0);
        const sr = buf.sampleRate;
        // match the loop's two ends: the same level and slope (a seamless join)
        const at = (t) => Math.round(t * sr);
        const a = at(V.loop[0]);
        const slopeA = d[a + 1] - d[a];
        let best = at(V.loop[1]);
        let bestScore = Infinity;
        for (let e = at(V.loop[1]) - at(0.06); e < at(V.loop[1]) + at(0.06); e++) {
          const score = Math.abs(d[e] - d[a]) + Math.abs(d[e] - d[e - 1] - slopeA);
          if (score < bestScore) { bestScore = score; best = e; }
        }
        this.samples[id] = { buf, loopStart: V.loop[0], loopEnd: best / sr };
      } catch (e) { /* the code-made sound is used instead */ }
    });
  }

  sampleReady() {
    return !!this.samples && Object.keys(this.samples).length > 0;
  }

  // pick which recording this pull uses (random by default, or a fixed one)
  pickSample() {
    const M = SETTINGS.fixPass3.sound.samples;
    const ids = Object.keys(this.samples);
    if (M.pick !== 'random' && this.samples[M.pick]) return String(M.pick);
    return ids[(Math.random() * ids.length) | 0];
  }

  makeSampleVoice() {
    const c = this.ctx;
    const id = this.pickSample();
    const S = this.samples[id];
    const M = SETTINGS.fixPass3.sound.samples;
    const src = c.createBufferSource();
    src.buffer = S.buf;
    src.loop = true;
    src.loopStart = S.loopStart;
    src.loopEnd = S.loopEnd;
    src.playbackRate.value = M.rateMin;
    const out = c.createGain();
    out.gain.value = 0;
    src.connect(out);
    out.connect(this.sfxBus);
    src.start(0, M.variants[id].start);
    this.dragVariant = id;
    this.sv = { src, out };
  }

  makeCreak() {
    const c = this.ctx;
    const P = SETTINGS.fixPass3.sound;
    const K = P.creak;
    const B = P.body;
    const out = c.createGain();
    out.gain.value = 0;
    out.connect(this.sfxBus);
    // the creak
    const noise = c.createBufferSource();
    noise.buffer = this.noiseBuf;
    noise.loop = true;
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = K.q;
    bp.frequency.value = K.freqMin;
    const flutter = c.createGain(); // 1 +/- depth, at flutterHz
    flutter.gain.value = 1;
    const lfo = c.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = K.flutterHz;
    const lfoGain = c.createGain();
    lfoGain.gain.value = K.flutterDepth;
    lfo.connect(lfoGain);
    lfoGain.connect(flutter.gain);
    const creakGain = c.createGain();
    creakGain.gain.value = 0;
    noise.connect(bp);
    bp.connect(flutter);
    flutter.connect(creakGain);
    creakGain.connect(out);
    // the body
    const sine = c.createOscillator();
    sine.type = 'sine';
    sine.frequency.value = B.freqMin;
    const tri = c.createOscillator();
    tri.type = 'triangle';
    tri.frequency.value = B.freqMin * 2;
    const triGain = c.createGain();
    triGain.gain.value = B.octaveLevel;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = B.lowpass;
    const bodyGain = c.createGain();
    bodyGain.gain.value = 0;
    sine.connect(lp);
    tri.connect(triGain);
    triGain.connect(lp);
    lp.connect(bodyGain);
    bodyGain.connect(out);
    noise.start(0, Math.random() * 0.5);
    lfo.start();
    sine.start();
    tri.start();
    this.creak = {
      out, bp, creakGain, sine, tri, bodyGain,
      srcs: [noise, lfo, sine, tri],
      nodes: [out, noise, bp, flutter, lfo, lfoGain, creakGain, sine, tri, triGain, lp, bodyGain],
    };
  }

  // pull: 0 (just past the tiny-drag threshold) .. 1 (full pull)
  dragCreak(pull) {
    if (!this.ready) return;
    const P = SETTINGS.fixPass3.sound;
    const t = this.ctx.currentTime;
    const p = Math.min(1, Math.max(0, pull));
    const tc = P.smoothSeconds;
    clearTimeout(this.creakKill);
    if (this.sampleReady()) {
      // the recording: its middle loops while you pull; faster (higher) and louder the further you pull
      const M = P.samples;
      clearTimeout(this.svKill);
      if (!this.sv) this.makeSampleVoice();
      const v = this.sv;
      v.src.playbackRate.setTargetAtTime(M.rateMin + (M.rateMax - M.rateMin) * p, t, tc);
      v.out.gain.cancelScheduledValues(t);
      v.out.gain.setTargetAtTime(M.stretchGain * (M.gainAtZero + (1 - M.gainAtZero) * p), t, P.fadeInMs / 3000);
      this.creakOn = true;
      clearTimeout(this.creakTimer);
      this.creakTimer = setTimeout(() => this.dragStop(), P.stillMs);
      return;
    }
    if (!this.creak) this.makeCreak();
    const v = this.creak;
    v.bp.frequency.setTargetAtTime(P.creak.freqMin + (P.creak.freqMax - P.creak.freqMin) * p, t, tc);
    v.creakGain.gain.setTargetAtTime(P.creak.gainMax * P.creak.makeup * p, t, tc);
    const f = P.body.freqMin + (P.body.freqMax - P.body.freqMin) * p;
    v.sine.frequency.setTargetAtTime(f, t, tc);
    v.tri.frequency.setTargetAtTime(f * 2, t, tc);
    v.bodyGain.gain.setTargetAtTime(P.body.gainMax * p, t, tc);
    // fade in smoothly (never a click)
    v.out.gain.cancelScheduledValues(t);
    v.out.gain.setTargetAtTime(P.dragGain, t, P.fadeInMs / 3000);
    this.creakPull = p;
    if (!this.creakOn) {
      this.creakOn = true;
      this.creakTick();
    }
    clearTimeout(this.creakTimer);
    this.creakTimer = setTimeout(() => this.dragStop(), P.stillMs);
  }

  // one tiny rubber tick, then schedule the next (5/s at p=0.1 up to 18/s at p=1, +/-15 % timing)
  creakTick() {
    if (!this.creakOn || !this.ready) return;
    const T = SETTINGS.fixPass3.sound.ticks;
    const p = this.creakPull || 0;
    const k = Math.min(1, Math.max(0, (p - T.rateAtP) / (1 - T.rateAtP)));
    const rate = T.rateMin + (T.rateMax - T.rateMin) * k;
    this.noise({ dur: T.ms / 1000, vol: SETTINGS.fixPass3.sound.dragGain * T.level, type: 'bandpass', f0: T.freq, q: 3, attack: 0.0005 });
    this.tickTimer = setTimeout(() => this.creakTick(), (1000 / rate) * (1 + (Math.random() * 2 - 1) * T.jitter));
  }

  // fade the voice out (the finger stopped, was lifted, or the drag got too short to count)
  dragStop() {
    clearTimeout(this.creakTimer);
    clearTimeout(this.tickTimer);
    this.creakOn = false;
    if (this.sv && this.ctx) {
      const sv = this.sv;
      const P0 = SETTINGS.fixPass3.sound;
      const t0 = this.ctx.currentTime;
      sv.out.gain.cancelScheduledValues(t0);
      sv.out.gain.setTargetAtTime(0, t0, P0.fadeOutMs / 3000);
      clearTimeout(this.svKill);
      this.svKill = setTimeout(() => {
        if (this.sv !== sv) return;
        try { sv.src.stop(); sv.src.disconnect(); sv.out.disconnect(); } catch (e) { /* ignore */ }
        this.sv = null;
      }, P0.fadeOutMs + 150);
    }
    const v = this.creak;
    if (!v || !this.ctx) return;
    const P = SETTINGS.fixPass3.sound;
    const t = this.ctx.currentTime;
    v.out.gain.cancelScheduledValues(t);
    v.out.gain.setTargetAtTime(0, t, P.fadeOutMs / 3000);
    clearTimeout(this.creakKill);
    this.creakKill = setTimeout(() => {
      if (this.creak !== v) return;
      try { v.srcs.forEach((s) => s.stop()); v.nodes.forEach((n) => n.disconnect()); } catch (e) { /* ignore */ }
      this.creak = null;
    }, P.fadeOutMs + 150);
  }

  // ── release: the slingshot snap ─────────────────────────────────────────────
  // A 25 ms band-passed noise burst, a sine sweep 400 -> 120 Hz in 140 ms and a short soft thwip
  // (noise, high-passed at 2 kHz, 60 ms). Louder with a bigger pull (0.4 .. 1.0).
  snap(pull = 1) {
    if (!this.ready || !this.gate('snap')) return;
    if (this.sampleReady() && SETTINGS.fixPass3.sound.samples.releaseSample) {
      // the recording's release, from the same pull that was just heard; louder with a bigger pull
      const M = SETTINGS.fixPass3.sound.samples;
      const id = this.dragVariant && this.samples[this.dragVariant] ? this.dragVariant : this.pickSample();
      const V = M.variants[id];
      const c = this.ctx;
      const t = c.currentTime;
      const g = c.createGain();
      const pg = M.releaseGainMin + (1 - M.releaseGainMin) * Math.min(1, Math.max(0, pull));
      const len = V.release[1] - V.release[0];
      g.gain.setValueAtTime(M.releaseGain * pg, t);
      g.gain.setValueAtTime(M.releaseGain * pg, t + Math.max(0, len - 0.12));
      g.gain.linearRampToValueAtTime(0, t + len); // a short fade at the end, so it never clicks
      const src = c.createBufferSource();
      src.buffer = this.samples[id].buf;
      src.connect(g);
      g.connect(this.sfxBus);
      src.start(t, V.release[0], len);
      src.onended = () => { try { src.disconnect(); g.disconnect(); } catch (e) { /* ignore */ } };
      return;
    }
    const S = SETTINGS.fixPass3.sound.snap;
    const g = S.gainMin + (S.gainMax - S.gainMin) * Math.min(1, Math.max(0, pull));
    const v = S.level * g;
    this.noise({ dur: S.burstMs / 1000, vol: v * 0.8, type: 'bandpass', f0: S.burstFreq, q: 1.5, attack: 0.002 });
    this.tone({ type: 'sine', f0: S.sweepFrom, f1: S.sweepTo, dur: S.sweepMs / 1000, vol: v, attack: 0.003 });
    this.noise({ dur: S.thwipMs / 1000, vol: v * 0.3, type: 'highpass', f0: S.thwipHighpass, attack: 0.004 });
  }

  // ── win blast: a pop per cannon, then a short rising sparkle (once, at the first burst) ──
  blast(cannons = 2) {
    if (!this.ready || !this.gate('blast')) return;
    const B = SETTINGS.fixPass3.sound.blast;
    const bus = this.blastBus;
    for (let i = 0; i < cannons; i++) {
      const t = i * 0.02;
      this.noise({ t, dur: B.popMs / 1000, vol: 0.9, type: 'bandpass', f0: B.popFreq, q: 1, attack: 0.002, bus });
      this.tone({ t, type: 'sine', f0: B.thumpFrom, f1: B.thumpTo, dur: B.thumpMs / 1000, vol: 0.9, attack: 0.003, bus });
    }
    B.pings.forEach((f, i) => this.tone({ t: 0.12 + (i * B.pingGapMs) / 1000, type: 'sine', f0: f, dur: B.pingMs / 1000, vol: B.pingLevel, attack: 0.003, bus }));
  }

  // ── bump (slime hits slime) ─────────────────────────────────────────────────
  // A boing-thud: a sine dropping 240 -> 110 Hz over ~120 ms plus a low-passed noise thump. Louder
  // and a little higher for a harder hit; silent for a gentle touch; each colour pair a little
  // different in pitch; at most one per pair per 80 ms and four at once; `soft` < 1 when a
  // shield is involved (the shield thud plays on its own).
  bump({ strength, a, b, soft = 1 }) {
    if (!this.ready) return;
    const P = SETTINGS.polishPass.sound;
    if (strength < P.bumpMinSpeed || soft <= 0 || !this.gate('bump')) return;
    const now = performance.now();
    const key = a < b ? `${a}-${b}` : `${b}-${a}`;
    this.lastBump = this.lastBump || {};
    if (now - (this.lastBump[key] || 0) < P.bumpMinGapMs) return;
    this.bumpEnds = (this.bumpEnds || []).filter((e) => e > now);
    if (this.bumpEnds.length >= P.bumpMaxAtOnce) return;
    this.lastBump[key] = now;
    this.bumpEnds.push(now + P.bumpMs + 80);
    const k = Math.min(1, Math.max(0, (strength - P.bumpMinSpeed) / (P.bumpFullSpeed - P.bumpMinSpeed)));
    const pitch = (1 + P.bumpPitchPerColour * (a + b) / 2) * (1 + P.bumpPitchWithSpeed * k);
    const v = P.bumpVolume * (0.25 + 0.75 * k) * soft;
    const d = P.bumpMs / 1000;
    this.tone({ type: 'sine', f0: P.bumpPitchStart * pitch, f1: P.bumpPitchEnd * pitch, dur: d, vol: v, attack: 0.003, bus: this.bumpBus });
    this.noise({ dur: 0.07, vol: v * 0.55, type: 'lowpass', f0: 420, attack: 0.003, bus: this.bumpBus });
  }

  // ── music ───────────────────────────────────────────────────────────────────
  startMusic() {
    if (this.musicStarted || !this.ctx) return;
    this.musicStarted = true;
    this.step = 0;
    this.nextTime = this.ctx.currentTime + 0.1;
    this.timer = setInterval(() => this.schedule(), 30);
  }

  schedule() {
    const c = this.ctx;
    if (!c || c.state !== 'running') { if (c) this.nextTime = Math.max(this.nextTime, c.currentTime); return; }
    if (!this.fadedIn) {
      // the audio just started running (at load, or at the first touch if the browser made us wait):
      // the menu music fades in now
      this.fadedIn = true;
      this.musicFadingIn = true;
      this.applySettings();
      setTimeout(() => { this.musicFadingIn = false; }, SETTINGS.audio.musicFadeInSeconds * 1000);
    }
    const stepLen = 60 / SETTINGS.audio.musicBpm / 2; // eighth notes
    while (this.nextTime < c.currentTime + 0.15) {
      this.playStep(this.step, this.nextTime - c.currentTime);
      this.nextTime += stepLen;
      this.step = (this.step + 1) % 64;
    }
  }

  playStep(step, t) {
    const bar = Math.floor(step / 8);
    const s = step % 8;
    const chord = CHORDS[bar % 4];
    const mb = this.musicBus;
    const stepLen = 60 / SETTINGS.audio.musicBpm / 2;
    // warm pad: the chord swells at the start of each bar and fades across it
    if (s === 0) {
      chord.pad.forEach((f) => {
        this.tone({ type: 'sine', f0: f, t, dur: stepLen * 8, vol: 0.05, attack: stepLen * 2, bus: mb });
        this.tone({ type: 'triangle', f0: f * 1.003, t, dur: stepLen * 8, vol: 0.025, attack: stepLen * 2.5, bus: mb, lp: 1200 });
      });
    }
    // soft bass on beats 1 and 3
    if (s === 0 || s === 4) this.tone({ type: 'sine', f0: chord.root * 2, t, dur: stepLen * 3.5, vol: 0.18, attack: 0.01, bus: mb });
    // hand drum: a low thump on 1 and 3, a lighter one before beat 4
    if (s === 0 || s === 4) this.tone({ type: 'sine', f0: 140, f1: 65, t, dur: 0.16, vol: 0.2, attack: 0.002, bus: mb });
    if (s === 7 && bar % 2 === 1) this.tone({ type: 'sine', f0: 180, f1: 95, t, dur: 0.1, vol: 0.1, attack: 0.002, bus: mb });
    // shaker on every eighth, a little louder off the beat
    this.noise({ t, dur: 0.05, vol: s % 2 ? 0.05 : 0.03, type: 'highpass', f0: 6500, bus: mb, attack: 0.004 });
    // melody: a soft plucked tone
    const note = MELODY[bar][s];
    if (note) {
      this.tone({ type: 'triangle', f0: note, t, dur: stepLen * 2.6, vol: 0.13, attack: 0.005, bus: mb, lp: 2600 });
      this.tone({ type: 'sine', f0: note * 2, t, dur: stepLen * 1.2, vol: 0.03, attack: 0.004, bus: mb });
    }
  }
}

export const sound = new SoundEngine();
if (typeof window !== 'undefined') window.__sound = sound; // (for poking at it from the console)

// Browsers only allow sound after a touch, click or key press. The first one ANYWHERE on the
// page creates the audio (so the music can already play on the start screen), and every
// later one wakes it again if the browser suspended it. These listeners are never removed.
if (typeof window !== 'undefined') {
  const wake = () => sound.unlock();
  for (const type of ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'mousedown', 'mouseup', 'click', 'keydown']) {
    window.addEventListener(type, wake, true);
  }
  // Start as early as the browser allows: the AudioContext is made at load and the menu music is
  // queued; if the browser keeps it suspended until a touch, it simply waits (no screen, no message)
  // and the first pointerdown, touchstart or key press anywhere (even on the loading screen, which
  // the page records as window.__gesture) starts it at once.
  try { sound.unlock(); } catch (e) { /* silently wait for the first touch */ }
  if (window.__gesture) sound.unlock();
}
