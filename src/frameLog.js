// Slow-frame log (a debug aid). Whenever a frame takes longer than debug.slowFrameMs it
// prints one console line: how long the frame took, how much of that was our own work,
// which timed sections ran in it (spawning power-ups, a bot choosing its shot, building
// textures...) and what the game was doing. The last entries are also kept in
// window.__slowFrames. Turn it off with debug.logSlowFrames in the settings file.
import { SETTINGS } from './settings.js';

const sections = []; // { name, ms } recorded since the previous frame started
let hiddenSince = false;

export const frameLog = {
  stats: {}, // name -> { calls, totalMs, maxMs } since the page loaded (window.__frameStats)
  // Run fn and record how long it took, under `name`, in the frame it ran in.
  section(name, fn) {
    const t = performance.now();
    try {
      return fn();
    } finally {
      const ms = performance.now() - t;
      const st = (frameLog.stats[name] ||= { calls: 0, totalMs: 0, maxMs: 0 }); // running totals, for finding the heavy parts
      st.calls++; st.totalMs += ms; if (ms > st.maxMs) st.maxMs = ms;
      const hit = sections.find((x) => x.name === name); // same name in one frame: add up
      if (hit) { hit.ms += ms; hit.n++; } else sections.push({ name, ms, n: 1 });
    }
  },

  install(game) {
    const D = SETTINGS.debug;
    window.__slowFrames = [];
    window.__frameStats = frameLog.stats;
    if (!D.logSlowFrames) return;
    document.addEventListener('visibilitychange', () => { hiddenSince = true; });
    let lastPre = 0;
    let preAt = 0;
    game.events.on('prestep', () => {
      const now = performance.now();
      const gap = lastPre ? now - lastPre : 0;
      if (gap > D.slowFrameMs && !hiddenSince) {
        const work = Math.max(0, (game.__lastPostRender || now) - lastPre);
        const named = sections.reduce((a, s) => a + s.ms, 0);
        const scene = game.scene.getScenes(true)[0];
        const info = scene
          ? `${scene.scene.key}${scene.state ? ` state=${scene.state}` : ''}${scene.round ? ` round=${scene.round}` : ''}${scene.playerCount ? ` players=${scene.playerCount}` : ''}${scene.planHeld ? ' (hint playing)' : ''}${scene.paused ? ' (paused)' : ''}`
          : 'no scene';
        const list = sections.map((s) => `${s.name}${s.n > 1 ? ` x${s.n}` : ''} ${s.ms.toFixed(0)}ms`).join(', ') || 'none';
        const entry = { ms: Math.round(gap), workMs: Math.round(work), sections: sections.map((s) => ({ ...s, ms: Math.round(s.ms) })), info, at: Math.round(now) };
        window.__slowFrames.push(entry);
        if (window.__slowFrames.length > 100) window.__slowFrames.shift();
        // eslint-disable-next-line no-console
        console.warn(`[slow frame] ${Math.round(gap)} ms (our work ${Math.round(work)} ms; timed: ${list}; unaccounted ${Math.max(0, Math.round(work - named))} ms) while ${info}`);
      }
      hiddenSince = false;
      sections.length = 0;
      lastPre = now;
      preAt = now;
    });
    game.events.on('postrender', () => { game.__lastPostRender = performance.now(); });
    void preAt;
  },
};
