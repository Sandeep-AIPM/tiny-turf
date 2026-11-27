// The start screen: a bright layered desert, the logo, a hero slime, two peekers, one big
// round play button and a gear. Everything is drawn in code; the numbers are all in
// SETTINGS.startScreen. It never touches gameplay: Play just fades into the match.
import Phaser from 'phaser';
import { SETTINGS } from './settings.js';
import { createStartTextures } from './startArt.js';
import { makeCanvasTexture } from './art.js';
import { buildChunkyWord, wordMetrics, CHUNKY_SCALE } from './chunky.js';
import { createIconTexture, RoundButton, roleColors, FONT } from './ui.js';
import { createSplashTextures } from './art.js';
import { createFxTextures } from './Effects.js';
import SlimeSprite from './SlimeSprite.js';
import SettingsMenu from './SettingsMenu.js';
import { sound } from './audio.js';
import { matchPrebuild } from './prebuild.js';
import PlayerPicker from './PlayerPicker.js';
import SetupScreen from './SetupScreen.js';
import { assignColours, applyAssignment, saveColourId } from './palette.js';
import { loadJSON, saveJSON } from './storage.js';
import { VIEW, onView, setVerticalAlign } from './view.js';
import { requestFullscreen } from './fullscreen.js';
import { MenuHeader, menuMetrics, fitRound, checkMenu } from './menuKit.js';

const rand = (a, b) => a + Math.random() * (b - a);
const TAU = Math.PI * 2;
let introPlayed = false; // has the logo's drop-in played yet in this page load? (memory only, never saved)

export default class StartScene extends Phaser.Scene {
  constructor() {
    super('Start');
  }

  create() {
    const S = SETTINGS.startScreen;
    const W = SETTINGS.canvas.width;
    const H = SETTINGS.canvas.height;
    this.W = W;
    this.H = H;
    this.S = S;
    this.leaving = false;
    // (Phaser reuses this scene object for every visit, but destroys the objects of the last visit: anything kept
    // from then would point at dead objects, so every reference is cleared here)
    this.coopUI = null;
    this.coopUIPromise = null;
    this.menuLoading = false;
    this.menuHeader = null;
    this.healthAt = 0;
    setVerticalAlign(SETTINGS.phoneFix2.layout.menus); // the start screen and its pickers are centred
    this.layers = []; // things that sway gently: { obj, baseX, amp, phase }
    this.clouds = [];
    this.dust = [];
    this.gaze = null; // { x, y, t }: where the player last pointed

    // a shortcut for testing: ?screen=game goes straight to the match
    try {
      if (new URLSearchParams(window.location.search).get('screen') === 'game') {
        this.scene.start('Game');
        return;
      }
    } catch (e) { /* ignore */ }

    if (!this.textures.exists('ss-sky')) createStartTextures(this);
    if (!this.textures.exists('splat-0')) createSplashTextures(this);
    if (!this.textures.exists('sparkle')) createFxTextures(this);
    createIconTexture(this, 'ss-icon-play', 'play', 0xffffff);
    createIconTexture(this, 'ss-icon-gear', 'gear', S.gearButton.icon);

    this.skipIntro = SETTINGS.polishPass.intro.firstLaunchOnly && introPlayed;
    introPlayed = true;
    this.buildScenery();
    this.buildLogo();
    this.buildSlimes();
    this.buildButtons();
    this.buildLightAndDust();
    this.layoutStart();
    this.offView = onView(() => { this.layoutStart(); this.relayoutMenus(); });
    this.events.once('shutdown', () => { if (this.offView) this.offView(); document.removeEventListener('visibilitychange', this.onShow); });
    this.settingsMenu = new SettingsMenu(this, { depth: 120 });
    // ONE header (Back, title, settings gear) shared by every menu screen: it never moves between screens
    this.menuHeader = new MenuHeader(this, { depth: 125 });
    try {
      const join = new URLSearchParams(window.location.search).get('join');
      const back = this.scene.settings.data && this.scene.settings.data.coopLobby;
      if (join || back) this.time.delayedCall(30, () => this.coopAuto(join ? join.toUpperCase().slice(0, 8) : null, !!back));
    } catch (e) { /* ignore */ }
    // after Play: how many players?, then how many rounds? (the last choices are remembered).
    // Back on the rounds screen returns to the players screen; Back there returns to the start screen.
    this.picker = new PlayerPicker(this, {
      depth: 110,
      onPick: (n) => this.pickPlayers(n),
      onBack: () => { this.picker.close(); this.showStartUi(true); },
    });
    // then the setup screen: rounds and your colour, and a big Ready button
    this.setup = new SetupScreen(this, {
      depth: 110,
      onReady: (choice) => this.ready(choice),
      onBack: () => { this.setup.close(); this.picker.open(SETTINGS.match.botCount + 1); },
    });

    this.onShow = () => { if (!document.hidden) { this.relayoutMenus(); this.ensureMenuState(); } };
    document.addEventListener('visibilitychange', this.onShow);
    this.time.delayedCall(700, () => this.checkHome());

    // eyes follow the finger
    this.input.on('pointermove', (p) => { this.gaze = { x: p.worldX, y: p.worldY, t: this.time.now }; });
    this.input.on('pointerdown', (p) => { this.gaze = { x: p.worldX, y: p.worldY, t: this.time.now }; });

    sound.setMusicMode('start'); // full-volume music on the start screen (it starts at the first tap)
    // build the match's heavy textures ahead of time, a small step every few frames, once the
    // start screen has settled (see prebuild.js; the match makes anything missing itself)
    this.prebuild = matchPrebuild(this);
    this.prebuildAt = this.time.now + 1800;
    this.prebuildTick = 0;
    this.scheduleHop();
    this.peekers.forEach((p, i) => this.schedulePeek(p, 2200 + i * 1700));

    // (coming back from somewhere: a quick fade only)
    // (the very first time, the loading screen is fading out on top of this: no fade from black under it)
    if (window.__booted) this.cameras.main.fadeIn((this.skipIntro ? SETTINGS.polishPass.intro.returnFadeSeconds : S.transitionSeconds) * 1000, 0, 0, 0);
    this.events.once('shutdown', () => {
      this.input.off('pointermove');
      this.input.off('pointerdown');
    });
  }

  // ── the desert ────────────────────────────────────────────────────────────────
  buildScenery() {
    const S = this.S;
    const W = this.W;
    const H = this.H;
    const P = S.parallax;
    const sway = (obj, amp, phase = 0) => { this.layers.push({ obj, baseX: obj.x, amp, phase }); return obj; };
    const img = (key, x, y, depth, ox = 0.5, oy = 1) => this.add.image(x, y, key).setOrigin(ox, oy).setDepth(depth);

    this.sky = this.add.image(0, 0, 'ss-sky').setOrigin(0, 0).setDepth(0); // (stretched to the whole screen by layoutStart)
    this.dunes = [];

    // puffy clouds drifting (and wrapping round) at different speeds
    const cl = [
      [0, 150, 120, 1.0, 1.0], [2, 560, 420, 0.95, 0.7], [1, 600, 210, 0.85, 1.3], [1, 90, 560, 0.8, 0.9], [0, 380, 700, 0.7, 0.6],
    ].slice(0, S.clouds.count);
    cl.forEach(([k, x, y, s, sp]) => {
      const c = this.add.image(x, y, `ss-cloud-${k}`).setDepth(2).setScale(s).setAlpha(S.clouds.alpha);
      this.clouds.push({ img: c, speed: S.clouds.speedPxPerSec * sp });
    });

    // far mesas, then hazy and near rock towers, then three dunes
    sway(img('ss-mesas', W / 2, 980, 4), P.mesasSway, 0.2);
    // three overlapping mesas per side at different depths (far = smaller, paler, hazier);
    // they stay out of the middle so the logo and the hero slime have room
    const mesa = (key, x, w, h, depth, amp, ph) => sway(img(key, x, 1060, depth).setDisplaySize(w, h), amp, ph);
    mesa('ss-mesa-l0', 150, 200, 480, 6, P.towersSway * 0.5, 1.1);
    mesa('ss-mesa-r0', 585, 200, 450, 6, P.towersSway * 0.5, 2.0);
    mesa('ss-mesa-l1', 62, 250, 610, 7, P.towersSway * 0.75, 0.5);
    mesa('ss-mesa-r1', 662, 250, 580, 7, P.towersSway * 0.75, 1.6);
    mesa('ss-mesa-l2', -22, 320, 740, 8, P.towersSway, 0.9);
    mesa('ss-mesa-r2', 744, 320, 700, 8, P.towersSway, 2.4);
    // (dunes are placed by their top edge)
    const dune = (i, topY, h, depth, amp, ph) => {
      const d = this.add.image(W / 2, topY, `ss-dune-${i}`).setOrigin(0.5, 0).setDisplaySize(W * 1.15, h).setDepth(depth);
      this.dunes.push(d);
      return sway(d, amp, ph);
    };
    dune(0, 760, 600, 10, P.dunesSway, 0.8);
    dune(1, 880, 560, 12, P.dunesSway * 1.3, 1.9);
    this.dune2 = dune(2, 1000, 520, 18, P.dunesSway * 1.6, 3.0);

    // sand below the lowest dune, so a tall screen has ground all the way down
    const px = this.textures.getPixel(Math.floor(this.textures.get('ss-dune-2').source[0].width / 2), this.textures.get('ss-dune-2').source[0].height - 3, 'ss-dune-2');
    this.below = this.add.rectangle(W / 2, 1500, W * 8, 6000, px ? Phaser.Display.Color.GetColor(px.red, px.green, px.blue) : 0xd9b36a).setOrigin(0.5, 0).setDepth(17.5);
    this.marginProps = [];

    // foreground props: cacti, flat rocks, dry grass; each with a long shadow to the right
    const shadowA = Math.min(1, S.light.shadowAlpha * 3);
    const prop = (key, x, ground, w, depth, opts = {}) => {
      const o = this.add.image(x, ground, key).setOrigin(0.5, 1).setDepth(depth);
      if (opts.margin) this.marginProps.push(o);
      const sc = w / o.width;
      o.setScale(sc * (opts.flip ? -1 : 1), sc);
      if (opts.tint) o.setTint(opts.tint);
      if (!opts.noShadow) {
        const sh = this.add.image(x + w * 0.42, ground - 4, 'ss-longshadow').setDisplaySize(w * 1.5, w * 0.34).setDepth(depth - 0.1).setAlpha(shadowA);
        sway(sh, P.foregroundSway, opts.phase ?? 0);
      }
      sway(o, P.foregroundSway, opts.phase ?? 0);
      return o;
    };
    prop('ss-rock-1', 150, 1175, 170, 19, { phase: 0.3 });       // hides the left peeker
    prop('ss-rock-0', 596, 1150, 150, 19, { phase: 0.9 });       // hides the right peeker
    prop('ss-cactus-tall', 38, 1400, 150, 20, { phase: 1.2 });
    prop('ss-rock-2', 200, 1385, 190, 20, { phase: 0.1 });
    prop('ss-cactus-round', 725, 1215, 170, 20, { phase: 2.1 });  // up and out of the way of the gear
    prop('ss-grass', 12, 1408, 190, 22, { noShadow: true, tint: 0xb8913a, phase: 0.5 });
    prop('ss-grass', 752, 1408, 150, 22, { noShadow: true, tint: 0xb8913a, flip: true, phase: 1.5 });
    prop('ss-grass', 330, 1146, 80, 21, { noShadow: true, tint: 0xd1ab50, phase: 2.4 });
    this.prop = prop;
  }

  // Lay the start screen out for the whole screen: the sky and the dunes reach every edge, extra
  // props stand in the side and bottom margins, the settings gear is at the top right (inside the safe
  // area) and the Play button keeps clear of the bottom of the screen. Runs again if the screen changes.
  layoutStart() {
    const W = this.W;
    const H = this.H;
    const wide = VIEW.right - VIEW.left;
    this.sky.setPosition(VIEW.left - 2, VIEW.top - 2).setDisplaySize(wide + 4, VIEW.bottom - VIEW.top + 4);
    this.dunes.forEach((d) => d.setDisplaySize(Math.max(W * 1.15, wide * 1.12), d.displayHeight));
    this.below.setSize(wide * 1.3 + W, 6000);
    // the gear: top right, inside the safe area
    // (the same numbers as the menus' header, so the gear never jumps when a menu opens)
    if (this.gear) {
      const M = menuMetrics();
      fitRound(this.gear, M.gearX, M.cy, M.size);
    }
    // the Play button: nothing tappable in the bottom 70 CSS px of the screen
    if (this.play) {
      const maxY = VIEW.bottom - SETTINGS.phoneFix2.view.bottomClearCssPx / VIEW.f - this.playSize / 2 - 6;
      const y = Math.min(H * this.S.playButton.centerYRatio, maxY);
      this.play.root.y = y;
      this.play.zone.y = y;
    }
    // extra props in the margins (outside the 720 x 1400 area), seeded so they stay put
    this.marginProps.forEach((o) => o.destroy());
    this.marginProps = [];
    const rnd = (() => { let a = 12345; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();
    const keys = ['ss-cactus-tall', 'ss-cactus-round', 'ss-rock-0', 'ss-rock-1', 'ss-rock-2', 'ss-grass', 'ss-grass'];
    const place = (x, y, depth) => {
      const key = keys[(rnd() * keys.length) | 0];
      const w = key === 'ss-grass' ? 90 + rnd() * 80 : 90 + rnd() * 90;
      const grass = key === 'ss-grass';
      this.prop(key, x, y, w, depth, { margin: true, noShadow: grass, tint: grass ? 0xb8913a : undefined, phase: rnd() * 3 });
    };
    const side = Math.min(Math.max(0, -VIEW.left), 900);
    if (side > 30) {
      const n = Math.min(6, Math.round(side / 90));
      for (let i = 0; i < n; i++) {
        const y = 1120 + rnd() * 270;
        place(-rnd() * side * 0.9 - 20, y, 19 + y / 10000);
        place(W + rnd() * side * 0.9 + 20, 1120 + rnd() * 270, 19.5);
      }
    }
    const down = Math.max(0, VIEW.bottom - H);
    if (down > 40) {
      const n = Math.min(10, 3 + Math.round(wide / 260));
      for (let i = 0; i < n; i++) place(VIEW.left + rnd() * wide, H + 6 + rnd() * down * 0.9, 20.5);
    }
  }

  // ── logo ───────────────────────────────────────────────────────────────────
  buildLogo() {
    const S = this.S;
    const Lg = S.logo;
    const W = this.W;
    const target = W * Lg.widthRatio;
    // Size the big word so it is the right width, with letters spaced by their real ink
    // (outlines never touch). The metrics scale linearly with the font size.
    const P2 = SETTINGS.polish2.logo;
    const tinyOutline = P2.tinyOutlineRatio;
    const w100 = wordMetrics('Turf', 100, { outlineRatio: Lg.outlineRatio, gapRatio: Lg.letterGapRatio }).width;
    const F = (target * 100) / w100;
    // 'Tiny' is sized so its width is tinyWidthShare of the width of 'Turf'
    const tinyW100 = wordMetrics('Tiny', 100, { outlineRatio: tinyOutline, gapRatio: Lg.letterGapRatio, fatRatio: P2.tinyFatRatio }).width;
    const tinyF = (target * P2.tinyWidthShare * 100) / tinyW100;
    const AL = SETTINGS.artPass.logo;
    const common = { outline: Lg.outline, innerOutline: Lg.innerOutline, gapRatio: Lg.letterGapRatio, sparkles: true, extrude: AL.extrude, extrudeColor: AL.extrudeColor };
    const turf = buildChunkyWord(this, 'logo-turf', 'Turf', { ...common, outlineRatio: Lg.outlineRatio, fontPx: F, fill: Lg.turfFill });
    const tiny = buildChunkyWord(this, 'logo-tiny', 'Tiny', { ...common, outlineRatio: tinyOutline, fontPx: tinyF, fill: AL.tinyFill, fatRatio: P2.tinyFatRatio });

    // positions relative to the logo's centre (so breathing scales about the middle)
    const cx = W / 2;
    const cy = this.H * Lg.centerYRatio;
    this.buildLogoGlow(cx, cy);
    this.logo = this.add.container(cx, cy).setDepth(30);
    this.letters = [];
    const place = (word, baselineY, tag, jitterSeed) => {
      const left = -word.width / 2;
      word.letters.forEach((l, i) => {
        const gx = left + l.origin + l.inkMid; // the letter's visible centre
        const gy = baselineY - word.capH / 2;
        const ox = (l.pad + l.inkMid) / l.w;
        const oy = (l.baseline - word.capH / 2) / l.h;
        const sign = (i + jitterSeed) % 2 ? 1 : -1;
        const body = this.add.image(0, 0, l.key).setOrigin(ox, oy);
        const shine = this.add.image(0, 0, l.shineKey).setOrigin(ox, oy).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0);
        this.logo.add([body, shine]);
        this.letters.push({
          tag, ch: l.ch, body, shine, x: gx, y: gy,
          rot: Phaser.Math.DegToRad(sign * rand(1.4, Lg.bounceDegrees)),
          size: 1 + rand(-Lg.sizeJitter, Lg.sizeJitter),
          dropY: -900, sqx: 0, sqy: 0, bounce: 0, alpha: 0, shineA: 0,
          capTop: gy - word.capH / 2, capH: word.capH, inkHalf: l.inkHalf, word,
        });
      });
    };
    // 'Turf' stands on baseline 0. 'Tiny' sits above it with a clear gap: its lowest point (the
    // tail of the y, with outline and shadow) ends tinyTurfGapPx above the top of 'Turf'.
    const turfTop = -(turf.ascent + turf.outer);
    const tinyBase = turfTop - Lg.tinyTurfGapPx - tiny.outer - tiny.descent - tiny.fontPx * 0.07 - tiny.ext;
    const tinyTop = tinyBase - tiny.ascent - tiny.outer;
    const turfBottom = turf.outer + turf.fontPx * 0.07 + turf.ext;
    place(tiny, tinyBase, 'tiny', 0);
    place(turf, 0, 'turf', 1);
    // the logo's own centre: the middle of both words
    const mid = (tinyTop + turfBottom) / 2;
    this.letters.forEach((l) => { l.y -= mid; });
    this.logoMidShift = mid;

    // tiny slimes: one on top of the T, one hanging on the right edge of the F
    const tL = this.letters.find((l) => l.tag === 'turf' && l.ch === 'T');
    const fL = this.letters.find((l) => l.tag === 'turf' && l.ch === 'f');
    const R = (Lg.perchedSlimeRatio * turf.capH) / 2;
    const outer = turf.outer;
    this.perched = [];
    const mk = (i, letter, dx, dy, rot, prefix) => {
      const sl = new SlimeSprite(this, 0, 0, { colorIndex: Lg.perchedColors[i], radius: R, depth: 0, prefix, scale: 3, shadow: false, blink: [1.6, 3.2], look: 0.14 });
      this.logo.add(sl.root);
      sl.root.setRotation(rot).setScale(0);
      this.perched.push({ sl, letter, dx, dy, rot, hop: { h: 0 } });
    };
    mk(0, tL, 0, -(tL.capH / 2 + outer * 0.55), 0, 'logo-a');
    mk(1, fL, fL.inkHalf + outer * 0.5, -fL.capH * 0.36, 0.5, 'logo-b');

    // drop-in, one letter after another, with squash and stretch: only the first time this page
    // is loaded. When you come back (from a match, the settings or the player picker) the logo is
    // simply already in place; its idle motions (the hop wave, the shine, the perched slimes)
    // still run. The flag lives in memory only: a reload plays the intro again.
    const drop = (this.S.logo.dropSeconds * 1000);
    const order = [...this.letters];
    if (this.skipIntro) {
      order.forEach((l) => { l.dropY = 0; l.alpha = 1; });
      this.perched.forEach((p) => p.sl.root.setScale(1));
    }
    if (!this.skipIntro) order.forEach((l, i) => {
      const delay = 250 + i * 85;
      this.tweens.add({
        targets: l, dropY: 0, duration: drop * 0.55, delay, ease: 'Quad.In',
        onStart: () => { l.alpha = 1; l.sqx = -0.15; l.sqy = 0.28; },
        onComplete: () => {
          this.runSteps(l, [
            { sqx: 0.26, sqy: -0.28, duration: drop * 0.14, ease: 'Quad.Out' },
            { sqx: 0, sqy: 0, duration: drop * 0.31, ease: 'Back.Out' },
          ]);
          if (l === tL || l === fL) {
            const p = this.perched.find((q) => q.letter === l);
            this.tweens.add({ targets: p.sl.root, scale: 1, duration: 320, ease: 'Back.Out', delay: 100 });
          }
        },
      });
    });
    // a wave of little hops along the letters, a glossy shine, and the tiny slimes hopping
    this.time.addEvent({ delay: Lg.bounceEverySeconds * 1000, loop: true, startAt: Lg.bounceEverySeconds * 1000 - 2400, callback: () => this.letterWave() });
    this.scheduleShine(3200);
    this.time.addEvent({
      delay: Lg.perchedHopEverySeconds * 1000, loop: true, startAt: 1200,
      callback: () => this.perched.forEach((p, i) => this.time.delayedCall(i * 700, () => {
        this.runSteps(p.hop, [{ h: R * 0.9, duration: 150, ease: 'Quad.Out' }, { h: 0, duration: 170, ease: 'Quad.In' }]);
      })),
    });
  }

  // A warm glow behind the logo, and a few very faint floating paint droplets in the four
  // player colours (like the little gems around a title-screen logo). Drawn once.
  buildLogoGlow(cx, cy) {
    // (a soft ROUND glow: the gradient fades to nothing before the edge of its square texture,
    // so there is no visible rectangle)
    if (!this.textures.exists('ss-logoglow')) {
      makeCanvasTexture(this, 'ss-logoglow', 512, 512, (c) => {
        const g = c.createRadialGradient(256, 256, 0, 256, 256, 250);
        g.addColorStop(0, 'rgba(255,240,190,0.7)');
        g.addColorStop(0.5, 'rgba(255,236,170,0.3)');
        g.addColorStop(0.8, 'rgba(255,236,170,0.08)');
        g.addColorStop(1, 'rgba(255,236,170,0)');
        c.fillStyle = g;
        c.fillRect(0, 0, 512, 512);
      }, 1);
    }
    this.logoGlow = this.add.image(cx, cy, 'ss-logoglow').setDepth(29).setScale(1.55, 1.05);
    this.floaters = [];
    const n = 7;
    for (let i = 0; i < n; i++) {
      const col = SETTINGS.colors.players[i % 4];
      const key = `ss-float-${i % 4}`;
      if (!this.textures.exists(key)) {
        makeCanvasTexture(this, key, 40, 40, (c) => {
          const r = 14;
          const rgb = [(col >> 16) & 255, (col >> 8) & 255, col & 255];
          const g = c.createRadialGradient(15, 14, 2, 20, 20, r);
          g.addColorStop(0, `rgb(${Math.min(255, rgb[0] + 90)},${Math.min(255, rgb[1] + 90)},${Math.min(255, rgb[2] + 90)})`);
          g.addColorStop(0.6, `rgb(${rgb})`);
          g.addColorStop(1, `rgb(${rgb[0] * 0.6 | 0},${rgb[1] * 0.6 | 0},${rgb[2] * 0.6 | 0})`);
          c.fillStyle = g;
          c.beginPath();
          c.arc(20, 20, r, 0, Math.PI * 2);
          c.fill();
          c.fillStyle = 'rgba(255,255,255,0.85)';
          c.beginPath();
          c.ellipse(15, 14, 4.5, 2.6, -0.6, 0, Math.PI * 2);
          c.fill();
        }, 2);
      }
      const side = i % 2 ? 1 : -1;
      const x = cx + side * (230 + rand(0, 70));
      const y = cy + rand(-130, 150);
      const img = this.add.image(x, y, key).setDepth(28).setAlpha(0.55).setDisplaySize(rand(16, 28), rand(16, 28));
      this.floaters.push({ img, x, y, ph: rand(0, TAU), sp: rand(0.5, 1) });
    }
  }

  letterWave() {
    this.letters.forEach((l, i) => {
      this.tweens.add({ targets: l, bounce: 1, duration: 170, yoyo: true, delay: i * 70, ease: 'Sine.Out' });
    });
  }

  scheduleShine(first) {
    const Lg = this.S.logo;
    this.time.delayedCall(first ?? rand(Lg.shineMinSeconds, Lg.shineMaxSeconds) * 1000, () => {
      const xs = this.letters.map((l) => l.x);
      const lo = Math.min(...xs);
      const span = Math.max(...xs) - lo || 1;
      this.letters.forEach((l) => {
        this.tweens.add({ targets: l, shineA: 0.75, duration: 150, yoyo: true, delay: ((l.x - lo) / span) * 520 + (l.tag === 'tiny' ? 0 : 60), ease: 'Sine.InOut' });
      });
      this.scheduleShine();
    });
  }

  // ── slimes ──────────────────────────────────────────────────────────────────
  buildSlimes() {
    const S = this.S;
    const W = this.W;
    const H = this.H;
    const heroR = (S.hero.sizeRatio * W) / 2;
    const ground = H * S.hero.yRatio + heroR * 0.95;
    this.heroGround = ground;
    this.hero = new SlimeSprite(this, W / 2, ground, { colorIndex: S.hero.colorIndex, radius: heroR, depth: 14, prefix: 'hero', scale: 2, look: 0.13, blink: [S.hero.blinkMinSeconds, S.hero.blinkMaxSeconds] });
    this.hd = { h: 0, sq: 0 };
    this.heroR = heroR;

    // tap the hero: happy jump and a little paint splash
    const zone = this.add.zone(W / 2, ground - heroR, heroR * 2.1, heroR * 2.1).setDepth(15);
    zone.setInteractive(new Phaser.Geom.Circle(heroR * 1.05, heroR * 1.05, heroR * 1.05), Phaser.Geom.Circle.Contains);
    zone.input.cursor = 'pointer';
    zone.on('pointerdown', () => {
      if (this.settingsMenu?.isOpen || this.leaving) return;
      this.jump(heroR * 2 * S.hero.tapJumpHeightRatio, true);
      this.splash(this.hero.x + rand(-0.9, 0.9) * heroR, ground + heroR * 0.1, this.hero.color);
    });

    // two peekers, each tucked behind a rock
    const pR = (S.peekers.sizeRatio * W) / 2;
    const spots = [[150, 1105], [596, 1085]];
    this.peekers = S.peekers.colorIndexes.map((ci, i) => {
      const sl = new SlimeSprite(this, spots[i][0], spots[i][1], { colorIndex: ci, radius: pR, depth: 13, prefix: `peek${i}`, scale: 2.5, look: 0.16, blink: [2.2, 4] });
      return { sl, baseY: spots[i][1], duck: 0, busy: false };
    });
    this.pR = pR;
  }

  // run tween steps one after another on one object
  runSteps(target, steps) {
    let i = 0;
    const next = () => {
      if (i >= steps.length) return;
      const { duration, ease, onDone, ...props } = steps[i++];
      this.tweens.add({ targets: target, ...props, duration, ease: ease || 'Sine.InOut', onComplete: () => { if (onDone) onDone(); next(); } });
    };
    next();
  }

  jump(height, happy = false) {
    const hd = this.hd;
    this.tweens.killTweensOf(hd);
    if (happy) this.hero.showExpression('happy', 1.1);
    this.runSteps(hd, [
      { sq: -0.2, duration: 110, ease: 'Quad.Out' },
      { h: height, sq: 0.13, duration: 300, ease: 'Quad.Out' },
      { h: 0, sq: 0.08, duration: 270, ease: 'Quad.In', onDone: () => this.landSparkle() },
      { sq: -0.2, duration: 80, ease: 'Quad.Out' },
      { sq: 0, duration: 260, ease: 'Back.Out' },
    ]);
  }

  scheduleHop() {
    const H = this.S.hero;
    this.time.delayedCall(rand(H.hopMinSeconds, H.hopMaxSeconds) * 1000, () => {
      if (!this.leaving && !this.settingsMenu?.isOpen) this.jump(this.heroR * 2 * H.hopHeightRatio, false);
      this.scheduleHop();
    });
  }

  schedulePeek(p, first) {
    const P = this.S.peekers;
    this.time.delayedCall(first ?? rand(P.duckMinSeconds, P.duckMaxSeconds) * 1000, () => {
      const depth = this.pR * 2 * P.hideDepthRatio;
      p.sl.showExpression('happy', 0.6);
      this.runSteps(p, [
        { duck: depth, duration: 320, ease: 'Quad.In' },
        { duck: depth, duration: 900, ease: 'Linear' },
        { duck: 0, duration: 420, ease: 'Back.Out', onDone: () => p.sl.showExpression('happy', 0.9) },
      ]);
      this.schedulePeek(p);
    });
  }

  landSparkle() {
    for (let i = 0; i < 5; i++) {
      const a = rand(Math.PI * 1.1, Math.PI * 1.9);
      const sp = this.add.image(this.hero.x + Math.cos(a) * this.heroR * 0.9, this.heroGround - 6, 'sparkle').setDepth(16)
        .setTint(0xfff3a0).setDisplaySize(26, 26).setAlpha(0.95);
      this.tweens.add({
        targets: sp, x: sp.x + Math.cos(a) * 60, y: sp.y + Math.sin(a) * 50, alpha: 0, rotation: rand(-1, 1), displayWidth: 6, displayHeight: 6,
        duration: 560, ease: 'Quad.Out', onComplete: () => sp.destroy(),
      });
    }
  }

  splash(x, y, color) {
    const R = this.heroR;
    const v = Phaser.Math.Between(0, 2);
    const s = this.add.image(x, y, `splat-${v}`).setTint(color).setDepth(13.5).setAlpha(0.9).setRotation(rand(0, TAU)).setDisplaySize(R * 0.1, R * 0.1);
    this.tweens.add({ targets: s, displayWidth: R * 1.1, displayHeight: R * 0.8, duration: 240, ease: 'Back.Out' });
    this.tweens.add({ targets: s, alpha: 0, delay: 1100, duration: 800, onComplete: () => s.destroy() });
    for (let i = 0; i < 7; i++) {
      const d = this.add.image(x, y - 10, 'droplet').setTint(color).setDepth(16).setDisplaySize(rand(10, 18), rand(10, 18));
      const a = rand(Math.PI * 1.15, Math.PI * 1.85);
      const dist = rand(0.5, 1.1) * R;
      this.tweens.add({ targets: d, x: x + Math.cos(a) * dist, duration: 520, ease: 'Quad.Out' });
      this.tweens.add({ targets: d, y: [y - 10 + Math.sin(a) * dist * 0.9, y + rand(-4, 14)], alpha: { from: 1, to: 0.2 }, duration: 560, ease: 'Sine.InOut', onComplete: () => d.destroy() });
    }
  }

  // ── buttons ──────────────────────────────────────────────────────────────────
  buildButtons() {
    const S = this.S;
    const W = this.W;
    const H = this.H;
    const px = this.scale.displayScale?.x || 1; // canvas px per css px (for the minimum touch size)
    const margin = S.safeMarginPx * (W / S.designWidth);

    const pb = S.playButton;
    const pSize = W * pb.sizeRatio;
    this.play = new RoundButton(this, W / 2, H * pb.centerYRatio, 'ss-play', pSize, 'ss-icon-play', {
      colors: roleColors('green'),
      depth: 40, sinkPx: pb.sinkPx, minHitPx: pb.minHitPx, pxPerCssPx: px, iconScale: 1.25,
      onClick: () => this.openPicker(),
    });
    this.playSize = pSize;

    const gb = S.gearButton;
    const gSize = W * gb.sizeRatio;
    this.gear = new RoundButton(this, W - margin - gSize / 2, margin + gSize / 2, 'ss-gear', gSize, 'ss-icon-gear', {
      colors: roleColors('orange'),
      depth: 40, sinkPx: gb.pressSinkPx, pressScale: gb.pressScale, minHitPx: gb.minHitPx, pxPerCssPx: px, iconScale: 0.72,
      onClick: () => this.openSettings(),
    });

    // a soft ring of light every few seconds
    this.time.addEvent({ delay: pb.ringEverySeconds * 1000, loop: true, startAt: pb.ringEverySeconds * 1000 - 1200, callback: () => this.playRing() });
  }

  playRing() {
    if (this.leaving || this.picker?.isOpen) return;
    const r = this.add.circle(this.play.root.x, this.play.root.y, this.playSize / 2, 0xffffff, 0).setStrokeStyle(8, 0xffffff, 0.8).setDepth(39);
    this.tweens.add({ targets: r, scale: 1.7, alpha: 0, duration: 1100, ease: 'Quad.Out', onComplete: () => r.destroy() });
  }

  openSettings() {
    if (!this.leaving && this.settingsMenu && !this.settingsMenu.isOpen) this.settingsMenu.open();
  }

  // the screen changed (resize, rotation, fullscreen, the browser bar): put every menu back where it belongs
  relayoutMenus() {
    if (!this.menuHeader) return;
    this.menuHeader.layout();
    if (this.picker) this.picker.relayout();
    if (this.setup) this.setup.relayout();
    if (this.coopUI) this.coopUI.relayout();
    if (this.settingsMenu) this.settingsMenu.relayout();
  }

  // Is some menu open? (then the Home screen's own characters and buttons may be hidden)
  menuOpen() {
    return !!((this.picker && this.picker.isOpen) || (this.setup && this.setup.isOpen) || (this.coopUI && this.coopUI.isOpen) || (this.settingsMenu && this.settingsMenu.isOpen));
  }

  // Safety net: if no menu is open, the Home screen must be showing (a menu that closed without giving the screen
  // back would otherwise leave only the desert on show), and an open menu must not be see-through.
  ensureMenuState() {
    if (this.leaving || this.menuLoading) return;
    if (!this.menuOpen()) { if (!this.logo.visible) this.showStartUi(true); return; }
    const fix = (c) => { if (c && c.root && c.isOpen) { if (!c.root.visible) c.root.setVisible(true); if (c.root.alpha < 1 && !this.tweens.isTweening(c.root)) c.root.setAlpha(1); } };
    fix(this.picker); fix(this.setup); fix(this.coopUI);
    if (this.coopUI && this.coopUI.lobby) fix(this.coopUI.lobby);
  }

  // (?debug=1) warn if anything on the Home screen is invisible, at zero scale or off the screen
  checkHome() {
    if (this.menuOpen() || this.leaving) return;
    checkMenu(this, 'home', { logo: this.logo, 'big slime': this.hero.root, 'Play button': this.play.root, gear: this.gear.root, sky: this.sky });
  }

  // Play was tapped: start audio (inside the tap) and show the player picker
  openPicker() {
    sound.unlock();
    // Play also asks for fullscreen, in this same tap (if it says no, or cannot, the game just carries on)
    if (SETTINGS.phoneFix2.fullscreenOn && !this.leaving) requestFullscreen();
    if (this.leaving || this.settingsMenu?.isOpen || this.picker.isOpen || this.setup.isOpen) return;
    this.jump(this.heroR * 2 * this.S.hero.tapJumpHeightRatio, true);
    this.showStartUi(false); // behind the picker only the desert scene shows
    this.picker.open(SETTINGS.match.botCount + 1);
  }

  // Show or hide the start screen's own characters and buttons (the logo, the hero and the
  // peekers, the play button and the gear), leaving just the desert scene: used while the
  // player picker is open.
  showStartUi(v) {
    if (v && this.menuHeader) this.menuHeader.hide();
    this.logo.setVisible(v);
    this.logoGlow.setVisible(v);
    this.hero.root.setVisible(v);
    this.peekers.forEach((p) => p.sl.root.setVisible(v));
    this.play.root.setVisible(v);
    this.gear.root.setVisible(v);
    this.floaters.forEach((f) => f.img.setVisible(v));
  }

  pickPlayers(n) {
    if (this.leaving) return;
    if (n === 'coop') { this.openCoop(); return; }
    SETTINGS.match.botCount = n - 1;
    const key = SETTINGS.settingsMenu.storageKey;
    saveJSON(key, { ...loadJSON(key, {}), playerCount: n }); // remember the choice
    this.picker.close();
    this.setup.open(); // next: rounds and your colour
  }

  // ── local co-op (its code is only downloaded when it is first used) ──
  async openCoopUI() {
    if (this.coopUI) return this.coopUI;
    // (made once per visit to this screen, even if it is asked for twice while the co-op code is still downloading)
    if (!this.coopUIPromise) {
      this.coopUIPromise = import('./CoopUI.js').then(({ CoopUI }) => {
        if (!this.coopUI) {
          this.coopUI = new CoopUI(this, {
            depth: 112,
            onBack: () => this.picker.open(SETTINGS.match.botCount + 1),
            onStartMatch: (session, cfg) => this.startCoopMatch(session, cfg),
          });
        }
        return this.coopUI;
      });
    }
    return this.coopUIPromise;
  }

  async openCoop() {
    this.picker.close();
    this.menuLoading = true; // (the Home screen stays hidden while the co-op code downloads)
    try {
      const ui = await this.openCoopUI();
      ui.openMenu();
    } finally { this.menuLoading = false; }
  }

  // a room link (?join=CODE) joins at once; coming back from a co-op match returns to the lobby
  async coopAuto(code, lobby) {
    this.showStartUi(false);
    this.menuLoading = true;
    try {
      const ui = await this.openCoopUI();
      if (code) { ui.joinGame(code); return; }
      const { coop } = await import('./coopSession.js');
      if (lobby && coop.session) { ui.open(); ui.enterLobby(coop.session); } else ui.openMenu();
      try { const u = new URL(window.location.href); if (u.searchParams.has('join')) { u.searchParams.delete('join'); window.history.replaceState(null, '', u.toString()); } } catch (e) { /* ignore */ }
    } finally { this.menuLoading = false; }
  }

  // the host started (or a joiner was told to start): set up the colours and go to the match
  async startCoopMatch(session, cfg) {
    if (this.leaving) return;
    const mod = await import('./coopMatch.js');
    mod.applyCoopSetup(cfg);
    if (this.coopUI) this.coopUI.close();
    this.startMatch({ coop: { session, cfg, Game: mod.default } });
  }

  // Ready: remember the choices, give the bots their colours, and start the match at once
  ready(choice) {
    if (this.leaving) return;
    SETTINGS.rounds.count = choice.rounds; // the existing round count: nothing else about the match changes
    const key = SETTINGS.settingsMenu.storageKey;
    try { saveJSON(key, { ...loadJSON(key, {}), roundCount: choice.rounds }); } catch (e) { /* ignore */ }
    saveColourId(choice.colourId);
    applyAssignment(assignColours(choice.colourId, 4));
    this.setup.close();
    this.startMatch();
  }

  startMatch(data) {
    if (this.leaving || this.settingsMenu?.isOpen) return;
    this.leaving = true;
    this.jump(this.heroR * 2 * this.S.hero.tapJumpHeightRatio, true);
    const cam = this.cameras.main;
    this.time.delayedCall(260, () => {
      const ms = this.S.transitionSeconds * 1000;
      let gone = false;
      const go = () => { if (!gone) { gone = true; this.scene.start('Game', data); } };
      cam.fadeEffect.reset(); // (a fade still running from this screen's own fade-in would block the fade-out)
      cam.fadeOut(ms, 0, 0, 0);
      cam.once('camerafadeoutcomplete', go);
      this.time.delayedCall(ms + 400, go); // safety net: never get stuck here
    });
  }

  // ── light and dust ──────────────────────────────────────────────────────────
  buildLightAndDust() {
    const L = this.S.light;
    // (the warm glow itself is baked into the sky texture)
    for (let i = 0; i < L.dustCount; i++) {
      const s = this.add.image(rand(0, this.W), rand(this.H * 0.45, this.H * 0.97), 'sparkle').setDepth(33).setTint(0xfff1c0);
      const size = rand(8, 20);
      s.setDisplaySize(size, size);
      this.dust.push({ img: s, vx: rand(0.5, 1) * L.dustSpeed, vy: -rand(0.1, 0.4) * L.dustSpeed, ph: rand(0, TAU), rate: rand(0.8, 2.2), size });
    }
  }

  // ── every frame ─────────────────────────────────────────────────────────────
  update(time, delta) {
    if (!this.hero) return;
    const dt = Math.min(delta, 50) / 1000;
    if (this.prebuild && time > this.prebuildAt && delta < 28 && ++this.prebuildTick % 3 === 0) {
      if (this.prebuild.next().done) this.prebuild = null;
    }
    const S = this.S;
    const t = time / 1000;

    // gentle sway of the layers
    const w = TAU / S.parallax.swaySeconds;
    for (const l of this.layers) l.obj.x = l.baseX + Math.sin(t * w + l.phase) * l.amp;

    // clouds drift and wrap
    for (const c of this.clouds) {
      c.img.x += c.speed * dt;
      const half = (c.img.displayWidth || 300) / 2;
      if (c.img.x - half > VIEW.right) c.img.x = VIEW.left - half;
    }

    // dust
    for (const d of this.dust) {
      d.img.x += d.vx * dt;
      d.img.y += d.vy * dt;
      if (d.img.x > VIEW.right + 20) d.img.x = VIEW.left - 20;
      if (d.img.y < this.H * 0.4) d.img.y = this.H * 0.97;
      const tw = 0.5 + 0.5 * Math.sin(t * d.rate + d.ph);
      d.img.setAlpha(0.15 + 0.6 * tw).setRotation(t * 0.3 + d.ph);
    }

    for (const f of this.floaters) { f.img.y = f.y + Math.sin(t * f.sp + f.ph) * 8; f.img.x = f.x + Math.cos(t * f.sp * 0.7 + f.ph) * 4; }

    // logo: breathing, letters, perched slimes
    const Lg = S.logo;
    const br = 1 + Lg.breathAmount * Math.sin((t * TAU) / Lg.breathSeconds);
    this.logo.setScale(br);
    for (const l of this.letters) {
      const k = 1 / CHUNKY_SCALE;
      const sy = k * l.size * (1 + l.sqy + l.bounce * 0.05);
      const sx = k * l.size * (1 + l.sqx - l.bounce * 0.03);
      const y = l.y + l.dropY - l.bounce * Lg.bounceHeightPx;
      const rot = l.rot + l.bounce * 0.06 * (l.rot > 0 ? 1 : -1);
      l.body.setPosition(l.x, y).setScale(sx, sy).setRotation(rot).setAlpha(l.alpha);
      l.shine.setPosition(l.x, y).setScale(sx, sy).setRotation(rot).setAlpha(l.alpha ? l.shineA : 0);
    }
    const heroLook = this.gaze ? [this.gaze.x, this.gaze.y] : [this.hero.x, this.hero.y - this.heroR];
    for (const p of this.perched) {
      const L = p.letter;
      p.sl.root.setPosition(L.x + p.dx + Math.sin(L.rot) * 0, L.y + L.dropY + p.dy - L.bounce * Lg.bounceHeightPx);
      // look toward the finger (in the logo's own coordinates)
      const lx = heroLook[0] - this.logo.x;
      const ly = heroLook[1] - this.logo.y;
      p.sl.lookAt(lx, ly);
      p.sl.setHop(p.hop.h);
      p.sl.update(time);
    }

    // hero: breathing squish, hop/jump, eyes follow the finger
    const H = S.hero;
    const b = H.breathAmount * Math.sin((t * TAU) / H.breathSeconds);
    const sq = this.hd.sq;
    this.hero.setSquash(1 - b * 0.6 - sq * 0.7, 1 + b + sq);
    this.hero.setHop(this.hd.h);
    if (this.gaze && time - this.gaze.t < 6000) this.hero.lookAt(this.gaze.x, this.gaze.y);
    else this.hero.lookAt(null);
    this.hero.update(time);

    // peekers: sink behind the rocks and dunes, and watch the finger (or the hero)
    for (const p of this.peekers) {
      p.sl.root.y = p.baseY + p.duck;
      const bb = 0.03 * Math.sin(t * 2.3 + p.baseY);
      p.sl.setSquash(1 - bb * 0.6, 1 + bb);
      if (this.gaze && time - this.gaze.t < 3000) p.sl.lookAt(this.gaze.x, this.gaze.y);
      else p.sl.lookAt(this.hero.x, this.hero.y - this.heroR);
      p.sl.update(time);
    }

    this.picker.update(time);
    if (time - this.healthAt > 500) { this.healthAt = time; this.ensureMenuState(); }

    // play button pulse
    const pb = S.playButton;
    const pulse = 1 + pb.pulseAmount * (0.5 - 0.5 * Math.cos((t * TAU) / pb.pulseSeconds));
    this.play.root.setScale(pulse);
  }
}
