import Phaser from 'phaser';
import { SETTINGS } from './settings.js';
import { makeCanvasTexture, computeBoardLayout, drawBoard, drawBoardOverlay, createSplashTextures, createSmoothFloor, createSlimeTexture, createFaceTexture } from './art.js';
import Arena from './Arena.js';
import WinBlast from './WinBlast.js';
import PaintLayer from './PaintLayer.js';
import SmoothPaint from './SmoothPaint.js';
import Splash from './Splash.js';
import Slime from './Slime.js';
import Bot from './Bot.js';
import PowerUps from './PowerUps.js';
import Effects, { createFxTextures } from './Effects.js';
import { createPowerUpTextures } from './powerUpArt.js';
import SlimeLooks from './SlimeLooks.js';
import Tutorial, { shouldShowTutorial, markTutorialShown } from './Tutorial.js';
import { RoundButton, PillButton, roleColors, createIconTexture, createRoundButtonTextures, homeIconScale } from './ui.js';
import GameAudio from './GameAudio.js';
import { sound } from './audio.js';
import PauseMenu from './PauseMenu.js';
import { frameLog } from './frameLog.js';
import { makeSplash } from './goo.js';
import { titleKey, resultArtSteps } from './prebuild.js';
import { buildChunkyLine, CHUNKY_SCALE } from './chunky.js';
import { ensureFaceBadges } from './PlayerPicker.js';
import { VIEW, onView, textStyle, applyHintShadow, setVerticalAlign } from './view.js';
import { ensureAccessoryIcons, iconKey, byId } from './palette.js';
import { MenuHeader } from './menuKit.js';

const FONT = '"Trebuchet MS", "Segoe UI", Verdana, sans-serif';
const css = (hex) => '#' + hex.toString(16).padStart(6, '0');

// STAGE 3: bots, shoving, centre-of-tile painting.
//   planning (5 s, everyone aims, bots too) -> launch (all slimes together, until
//   all stop) -> summary (scores) -> next round ... -> result screen with Play Again.
export default class GameScene extends Phaser.Scene {
  constructor() {
    super('Game');
  }

  // co-op: the start screen hands over { coop: { session, cfg, Game } } (the room, the match setup, the co-op code)
  init(data) {
    this.coopData = data && data.coop ? data.coop : null;
  }

  create() {
    const S = SETTINGS;
    this.cameras.main.setBackgroundColor(S.fixPass2.ground.vignette); // (past the ground's edge: its darkest sand)
    this.leaving = false;
    this.gameMs = 0; // the game clock, in ms (see update)
    setVerticalAlign(S.phoneFix2.layout.match); // the bar and board sit at the top of the screen; spare height goes to the scenery below

    this.L = computeBoardLayout();
    const L = this.L;
    const cd = this.coopData;
    this.coop = !!cd;
    this.coopHost = !!cd && cd.session.isHost;
    this.coopClient = !!cd && !cd.session.isHost;
    this.playerCount = cd ? cd.cfg.total : 1 + Math.max(0, Math.min(3, S.match.botCount));
    this.human = cd ? Math.max(0, cd.cfg.humans.findIndex((h) => h.id === cd.session.myId)) : S.match.humanPlayer; // (in co-op: your own slot)
    this.humanSlots = cd ? cd.cfg.humans.map((h) => h.slot) : [this.human];

    this.arena = frameLog.section('create: arena', () => new Arena(this)); // the top-down sand ground and its props, drawn once
    this.board = frameLog.section('create: board', () => drawBoard(this, L));
    this.floor = frameLog.section('create: floor', () => createSmoothFloor(this, L)); // sand grain + pebbles, smooth mode only
    // Both paint modes track every slime path in parallel; the toggle just chooses
    // which one is shown and scored. Bots always plan against the blocky grid.
    this.blocky = frameLog.section('create: blocky layer', () => new PaintLayer(this, L, this.playerCount));
    this.smooth = frameLog.section('create: smooth paint', () => new SmoothPaint(this, L, this.playerCount));
    this.overlay = frameLog.section('create: overlay', () => drawBoardOverlay(this, L));
    this.mode = SETTINGS.paint.defaultMode === 'smooth' ? 'smooth' : 'blocky';
    if (!this.textures.exists('splat-0')) createSplashTextures(this);
    if (!this.textures.exists('pu-grow')) createPowerUpTextures(this);
    if (!this.textures.exists('sparkle')) createFxTextures(this);
    this.splash = new Splash(this, L);
    this.fx = new Effects(this, L, this.splash);
    this.stripes = []; // arrow stripes whose reveal animation is still running (visual only)
    this.blasts = []; // paint-bucket splashes whose reveal animation is still running (visual only)
    this.powerUps = new PowerUps(this, L);

    // The physics world is the playable grid, exactly (the rim is outside it).
    this.physics.world.setBounds(L.gridX, L.gridY, L.gridW, L.gridH);
    this.slimes = [];
    frameLog.section('create: slimes', () => { for (let i = 0; i < this.playerCount; i++) this.slimes.push(new Slime(this, i, L, !this.humanSlots.includes(i))); });

    // Bots: one per non-human slime, each with its own difficulty preset.
    this.bots = [];
    this.slimes.filter((s) => s.isBot && !this.coopClient).forEach((s, n) => { // (a co-op client has no bots: the host runs them)
      const diff = S.bots.difficultyPerBot[n] || S.bots.difficulty;
      this.bots.push(new Bot(s, S.bots.presets[diff] ? diff : 'medium'));
    });

    // Slimes shove each other on contact. The response is our own (mass-aware, so a
    // grown slime really does shove harder, and a shielded one is not pushed at all);
    // returning false tells the engine not to apply its own.
    for (let a = 0; a < this.slimes.length; a++) {
      for (let b = a + 1; b < this.slimes.length; b++) {
        const sa = this.slimes[a];
        const sb = this.slimes[b];
        this.physics.add.collider(sa.zone, sb.zone, null, () => { this.slimeContact(sa, sb); return false; }, this);
      }
    }

    // Every rim hit costs some speed (once per hit, so a corner counts as one).
    this.physics.world.on('worldbounds', (hitBody, up, down, left, right) => {
      hitBody.velocity.scale(1 - SETTINGS.physics.wallSpeedLoss);
      // (for the squash against the wall: a unit vector across the wall that was hit)
      const s = this.slimes.find((q) => q.body === hitBody);
      if (s) this.events.emit('slime:wall', { index: s.index, nx: left || right ? 1 : 0, ny: up || down ? 1 : 0 });
    });
    // Paint after every physics step, along the path from the last step's position.
    this.physTime = 0; // seconds of physics time, used to tell one contact from the next
    this.contacts = new Map(); // slime pair -> the contact currently going on between them
    this.shieldLog = [];
    window.__shieldLog = this.shieldLog;
    this.physics.world.on('worldstep', (delta) => {
      this.physTime += delta;
      frameLog.section('paint step', () => this.paintStep());
    });

    // aiming (touch/mouse) state
    this.dragging = false;
    this.dragOrigin = { x: 0, y: 0 };
    this.finger = null;
    this.dragPointerId = null;
    this.currentDrag = null;
    this.arrow = this.add.graphics().setDepth(20);
    this.debugG = this.add.graphics().setDepth(19);
    this.debugLabels = this.bots.map(() =>
      this.add.text(0, 0, '', { fontFamily: FONT, fontSize: '20px', fontStyle: 'bold', color: '#ffffff', stroke: '#000000', strokeThickness: 4 })
        .setOrigin(0.5, 1).setDepth(19).setVisible(false));

    this.input.on('pointerdown', this.onPointerDown, this);
    this.input.on('pointermove', this.onPointerMove, this);
    this.input.on('pointerup', this.onPointerUp, this);

    frameLog.section('create: hud', () => this.buildHud());
    this.modeApplied = false;
    this.setMode(this.mode);
    // slime faces react to what happens (visual only; the game just announces events)
    this.looks = new SlimeLooks(this);
    this.gameAudio = new GameAudio(this); // sound effects, also driven by events
    sound.setMusicMode('match');
    frameLog.section('create: pause menu', () => this.buildPause());
    frameLog.section('create: result art', () => this.prebuildResultArt());
    // a faint vignette round the edges of the screen (one static image)
    if (S.artPass.extras.vignetteAlpha > 0 && !this.textures.exists('vignette')) {
      makeCanvasTexture(this, 'vignette', 360, 700, (c) => {
        const g = c.createRadialGradient(180, 350, 190, 180, 350, 470);
        g.addColorStop(0, 'rgba(70,35,10,0)');
        g.addColorStop(1, 'rgba(70,35,10,1)');
        c.fillStyle = g;
        c.fillRect(0, 0, 360, 700);
      }, 1);
    }
    if (S.artPass.extras.vignetteAlpha > 0) {
      // a faint vignette round the edges of the whole screen (it follows the screen's size)
      const vig = this.add.image(0, 0, 'vignette').setOrigin(0, 0).setDepth(26).setAlpha(S.artPass.extras.vignetteAlpha);
      const fitVig = () => vig.setPosition(VIEW.left, VIEW.top).setDisplaySize(VIEW.right - VIEW.left, VIEW.bottom - VIEW.top);
      fitVig();
      const offVig = onView(fitVig);
      this.events.once('shutdown', offVig);
    }
    this.tutorial = null;
    // the start screen fades into the match
    this.cameras.main.fadeIn(S.startScreen.transitionSeconds * 1000, 0, 0, 0);
    if (cd) {
      // co-op: the host runs the game; a client only draws it. (Nobody can pause.)
      if (this.coopClient) this.physics.pause();
      this.coopGame = new cd.Game(this, cd.session, cd.cfg);
      this.startMatch(true);
      if (this.coopHost) this.coopGame.whenClientsReady(() => this.startPlanning()); // (a client's own 'plan' message starts its round)
    } else this.startMatch();
  }

  // ═══ match flow ════════════════════════════════════════════════════════════
  startMatch(wait = false) {
    if (this.resultUi) { this.resultUi.forEach((o) => o.destroy()); this.resultUi = null; }
    this.showTopBar(true);
    if (this.winBlast) { this.winBlast.destroy(); this.winBlast = null; } // (a new match: stop the celebration at once)
    this.arena.roll(); // a new random prop layout for each match
    this.blocky.reset();
    this.smooth.reset();
    this.powerUps.clear();
    this.contacts.clear();
    this.stripes = [];
    this.blasts.forEach((b) => b.ring.destroy());
    this.blasts = [];
    this.slimes.forEach((s) => { s.resetToHome(); s.splashAcc = 0; });
    this.shown = new Array(this.playerCount).fill(0);
    this.round = 1;
    this.events.emit('match:start');
    if (wait) {
      // co-op: wait until everyone's match screen is ready (the host then starts the first round)
      this.state = 'waiting';
      this.roundText.setText(`ROUND 1 / ${SETTINGS.rounds.count}`);
      this.timerText.setFontSize(44).setText('Get ready...').setColor('#fff7df');
      this.timerBar.clear();
      this.bottomText.setText('');
      return;
    }
    this.startPlanning();
  }

  startPlanning() {
    if (this.tutorial) { this.tutorial.destroy(); this.tutorial = null; }
    this.state = 'planning';
    // The planning clock starts on the first frame after this (null = "not started yet").
    // Reading the clock here would be wrong for round 1: building the match takes a while
    // (longer on a phone), and that time would be counted as planning time, leaving the
    // player almost none.
    this.planStart = null;
    this.planHeld = false;
    this.slimes.forEach((s) => { s.aim = null; });
    frameLog.section('round start sound', () => this.events.emit('round:start'));
    this.powerUps.spawnRound(this.slimes); // fresh pickups, visible while everyone aims
    this.bots.forEach((b) => b.beginRound());
    this.dragging = false;
    this.currentDrag = null;
    frameLog.section('round texts', () => {
      this.roundText.setText(`ROUND ${this.round} / ${SETTINGS.rounds.count}`);
      this.timerText.setFontSize(76);
      this.refreshStatus();
    });
    // The how-to-play hand: first match ever on this device, or after "Replay"; only in the
    // first planning phase of the match. (Only a picture: it never touches the game.)
    // While the hint plays the five-second timer is held and the bots wait; both start when
    // the player first touches the screen, or after the hint has looped twice. (The 'seen'
    // flag is saved later, at the player's first real launch.)
    if (this.round === 1 && !this.coop && shouldShowTutorial()) {
      this.planHeld = true;
      this.tutorial = new Tutorial(this);
      this.tutorial.start();
    }
  }

  // What the bots see: the tile grid, and where the pickups are.
  botContext() {
    return { L: this.L, paint: this.blocky, pickups: this.powerUps.targets(this.slimes[0].baseRadius) };
  }

  // Every frame of planning each bot works on its shot for a short slice of time (the
  // budget is shared, in real milliseconds, so a slow phone just takes a few more frames);
  // a bot commits once its think time is up. elapsed < 0: only think, do not commit.
  botsThink(elapsed) {
    if (!this.bots.length) return;
    const ctx = this.botContext();
    const deadline = performance.now() + SETTINGS.bots.thinkBudgetMs;
    for (const b of this.bots) b.update(elapsed, ctx, deadline);
  }

  // the hint is over: the planning clock (and the bots) start now
  releasePlanning() {
    this.planHeld = false;
    this.planStart = this.gameMs;
  }

  endPlanning() {
    // (a very slow device might not be done thinking: finish now so every bot has an aim)
    for (const b of this.bots) if (!b.committed) b.finishNow(this.botContext());
    // Whatever aim is set when time runs out is the shot, including a drag still in progress.
    if (this.dragging) {
      this.onPointerUp({ id: this.dragPointerId, x: this.finger.x, y: this.finger.y });
    }
    this.dragging = false;
    this.currentDrag = null;
    // Aim is hidden from other players during planning, so show everyone's locked-in aim
    // in a quick flash just before the launch. (Planning itself is still exactly 5 s.)
    if (SETTINGS.rounds.revealSeconds > 0 && this.slimes.some((s) => s.aim)) this.startReveal();
    else this.startLaunch();
  }

  startReveal() {
    this.state = 'reveal';
    this.revealStart = this.gameMs;
    if (this.coopHost) this.coopGame.reveal(this.slimes);
    this.timerText.setFontSize(56).setText('LOCKED IN!').setColor('#fff7df');
    this.timerBar.clear();
    this.bottomText.setText('');
  }

  startLaunch() {
    if (this.coopClient) return; // (a client launches when the host says so: see coopPhase)
    this.state = 'launch';
    if (this.coopHost) this.coopGame.launch();
    this.events.emit('round:launch');
    this.launchTime = 0;
    this.timerText.setFontSize(76).setText('GO!').setColor('#fff7df');
    this.timerBar.clear();
    this.bottomText.setText('');
    // the player's first real launch: only now is the how-to-play hint marked as seen
    if (this.slimes[this.human].aim) markTutorialShown();
    // everyone launches together; no aim means the slime does not move
    this.slimes.forEach((s) => {
      s.markPosition();
      s.splashAcc = 0;
      this.smooth.beginStroke(s.index); // each launch starts a fresh brush stroke
      s.launch();
    });
  }

  endRound() {
    this.state = 'summary';
    this.summaryStart = this.gameMs;
    this.slimes.forEach((s) => {
      s.body.setVelocity(0, 0);
      this.smooth.endStroke(s.index, s.x, s.y); // a goo puddle where the slime stopped (visual only)
      s.deactivateAll(); // power-up effects last one launch only
    });
    this.timerText.setFontSize(52).setText(`ROUND ${this.round} DONE`).setColor('#fff7df');
    if (this.coopHost) this.coopGame.roundEnd('sum', this.round, this.slimes, this);
  }

  nextAfterSummary() {
    if (this.round < SETTINGS.rounds.count) {
      this.round++;
      frameLog.section('start planning', () => this.startPlanning());
    } else {
      frameLog.section('result screen', () => this.showResult());
    }
  }

  // Paint every tile along each slime's path since the previous physics step.
  // Any slime that actually moved paints (including one that got shoved); a slime
  // that is standing still paints nothing.
  paintStep() {
    if (this.state !== 'launch') return;
    const P = SETTINGS.paint;
    for (const s of this.slimes) {
      const c = s.body.center;
      const moved = Math.hypot(c.x - s.prev.x, c.y - s.prev.y) > 0.01;
      if (moved) {
        // the same path feeds both modes, so toggling never loses or breaks a score
        const flipped = this.blocky.paintSegment(s.index, s.prev.x, s.prev.y, c.x, c.y, this.blockyRadius(s.paintRadiusScale));
        const cells = this.smooth.paintSegment(s.index, s.prev.x, s.prev.y, c.x, c.y, s.paintRadiusScale);
        if (flipped.length || cells) this.events.emit('slime:paint', { index: s.index }); // (for the happy face)
        // splash pops for the mode on screen
        if (this.mode === 'blocky') {
          for (const t of flipped) {
            const p = this.blocky.tileCenter(t.col, t.row);
            this.splash.pop(p.x, p.y, s.color);
          }
        } else {
          s.splashAcc += cells;
          if (s.splashAcc >= P.smooth.splashEveryCells) {
            s.splashAcc = 0;
            this.splash.pop(c.x, c.y, s.color);
          }
        }
        // power-ups: anything touched along this step's path is collected
        for (const item of this.powerUps.collect(s, s.prev.x, s.prev.y, c.x, c.y)) {
          this.collectPickup(s, item);
        }
      }
      // (a pickup such as grow can nudge the slime, so read the centre again)
      s.prev.x = s.body.center.x;
      s.prev.y = s.body.center.y;
    }
  }

  // Droplets of a splash fly out, land and fade (decoration only: they are not claimed).
  splatDroplets(s, x, y, shape) {
    const A = SETTINGS.artPass.splash;
    if (SETTINGS.artPass.trailTexture.quality === 'low') return;
    const key = this.smooth.beadKeys[s.index];
    const burst = A.burstSeconds * 1000;
    for (const d of shape.droplets) {
      const img = this.add.image(x, y, key).setDepth(3).setAlpha(0);
      const size = d.r * 2.3;
      img.setDisplaySize(size, size).setScale(img.scaleX * 0.3);
      const tx = x + Math.cos(d.a) * d.dist;
      const ty = y + Math.sin(d.a) * d.dist;
      const base = img.scaleX / 0.3;
      this.tweens.add({ targets: img, x: tx, y: ty, alpha: 1, scale: base, duration: burst * (0.7 + Math.random() * 0.4), delay: burst * 0.35, ease: 'Quad.Out',
        onComplete: () => {
          // land with a little squash, rest a moment, then fade
          this.tweens.add({ targets: img, scaleX: base * 1.25, scaleY: base * 0.8, duration: 90, yoyo: true });
          this.tweens.add({ targets: img, alpha: 0, delay: A.dropletLifeSeconds * 1000, duration: 400, onComplete: () => img.destroy() });
        } });
    }
  }

  // If a device cannot keep up, the trail texture drops to its simple look by itself (see the
  // artPass.trailTexture settings). Only frames while slimes are painting count.
  watchGooQuality() {
    const G = SETTINGS.artPass.trailTexture;
    if (G.quality !== 'high' || this.state !== 'launch') return;
    const raw = this.game.loop.rawDelta;
    if (!(raw > 0) || raw > 250) return; // a hitch or a throttled tab is not a slow device
    this.qAcc = (this.qAcc || 0) + raw;
    this.qN = (this.qN || 0) + 1;
    if (this.qAcc >= G.autoQualitySeconds * 1000) {
      if (this.qAcc / this.qN > G.autoQualityMs) {
        G.quality = 'low';
        // eslint-disable-next-line no-console
        console.warn(`[goo] average frame ${(this.qAcc / this.qN).toFixed(1)} ms: switching the trail texture to the low quality look`);
      }
      this.qAcc = 0;
      this.qN = 0;
    }
  }

  // Blocky brush radius in px. A normal slime paints a one-tile-wide trail (centre inside
  // the tile). A grown slime paints everything under its widened body, the same
  // footprint as the smooth brush, so growth looks alike in both modes.
  blockyRadius(scale) {
    return scale > 1 ? this.smooth.visRadius * scale : SETTINGS.paint.radiusTiles * this.L.tile;
  }

  // ═══ power-ups ═════════════════════════════════════════════════════════════
  collectPickup(s, item, forcedScale) {
    const P = SETTINGS.powerUps;
    const growScale = item.type === 'grow' ? (forcedScale || Phaser.Utils.Array.GetRandom(P.growScales)) : 0;
    if (this.coopHost) this.coopGame.collected(item.id, s.index, growScale);
    const labels = { grow: 'GROW!', speed: 'SPEED!', shield: 'SHIELD!', arrow: 'ARROW!', paintBucket: 'PAINT!' };
    this.floatText(item.x, item.y - 30, labels[item.type], s.color);
    this.fx.pickupBurst(item.x, item.y, SETTINGS.colors.powerUps[item.type] ?? 0xffffff); // ring + sparkles
    this.events.emit('powerup:pickup', { type: item.type, index: s.index }); // (for the chime)
    if (item.type === 'grow') {
      const scale = growScale;
      s.activate('grow', { scale });
      this.fx.growPop(s); // squash-and-stretch happens on the slime; this adds the sparkle ring
    } else if (item.type === 'speed') {
      s.activate('speed');
      this.fx.speedBurst(s); // streaks behind the slime, plus a short screen shake
    } else if (item.type === 'shield') {
      s.activate('shield'); // the bubble expands out from the slime
    } else if (item.type === 'paintBucket') {
      this.paintBucketBlast(s, item.x, item.y);
    } else if (item.type === 'arrow') {
      this.arrowStripe(s, item);
    }
  }

  // How much bigger the bucket's splash and the arrow's stripe get for a grown collector:
  // half of the slime's extra growth (so x2 gives x1.5, x3 gives x2), capped by a setting.
  effectScale(s) {
    const P = SETTINGS.powerUps;
    return Math.min(P.growEffectMaxScale, 1 + (s.paintRadiusScale - 1) * P.growEffectShare);
  }

  // Paint bucket: a circular splash of the collector's colour.
  //
  // OWNERSHIP is decided right here, at the instant of pickup, in both grids. The spreading
  // you then see is only a reveal of that finished paint, so a slime driving through it
  // can never change who owns the area, and the final picture always matches ownership.
  paintBucketBlast(s, x, y) {
    const L = this.L;
    const R = SETTINGS.powerUps.paintBucketRadiusTiles * L.tile * this.effectScale(s);
    const tiles = [];
    this.blocky.paintBrush(s.index, x, y, R, tiles, true); // owner now; picture revealed later
    const cover = this.smooth.beginCover(); // snapshot of the picture as it is right now
    // The splash is a splat shape with the same area as the old circle. The picture and the
    // claimed grid cells both come from this one outline, and it is the same for the same
    // pickup (the seed comes from the round and the spot).
    const seed = (this.round * 7919 + Math.floor(x) * 31 + Math.floor(y) * 17 + s.index * 101) >>> 0;
    const shape = makeSplash(seed, R);
    this.smooth.paintSplat(s.index, x, y, shape); // final paint + ownership, drawn under the cover
    this.smooth.registerCover(cover);
    for (const t of tiles) {
      const c = this.blocky.tileCenter(t.col, t.row);
      t.dist = Math.hypot(c.x - x, c.y - y);
    }
    // the ring is the leading edge of the reveal, flinging droplets as it goes
    this.blasts.push({ s, x, y, R, Rs: shape.maxR * 1.04, t: 0, tiles, cover, ring: this.fx.bucketRing(x, y, R, s.color) });
    this.splatDroplets(s, x, y, shape);
    const n = Math.min(26, Math.max(6, Math.round(((Math.PI * R * R) / (L.tile * L.tile)) * 0.45)));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = Math.sqrt(Math.random()) * R * 0.95;
      this.splash.pop(x + Math.cos(a) * d, y + Math.sin(a) * d, s.color, (d / R) * 240 + Math.random() * 70);
    }
  }

  // Arrow: a flash at the pickup, then paint appears to travel outward from it in both
  // directions along the arrow's angle until it reaches the board edge (about half a
  // second). As with the bucket, the whole stripe's OWNERSHIP is decided now, at pickup;
  // updateStripes() only reveals it. Stripe width follows a grown collector's size.
  arrowStripe(s, item) {
    const L = this.L;
    const P = SETTINGS.powerUps;
    const S = P.arrowStripeScale * this.effectScale(s);
    const dx = Math.cos(item.angle);
    const dy = Math.sin(item.angle);
    // distance along the line until it leaves the board, in each direction
    const reach = (sx, sy) => {
      let t = Infinity;
      if (sx > 0) t = Math.min(t, (L.gridX + L.gridW - item.x) / sx);
      if (sx < 0) t = Math.min(t, (L.gridX - item.x) / sx);
      if (sy > 0) t = Math.min(t, (L.gridY + L.gridH - item.y) / sy);
      if (sy < 0) t = Math.min(t, (L.gridY - item.y) / sy);
      return t;
    };
    const fwd = reach(dx, dy);
    const back = reach(-dx, -dy);
    this.fx.arrowFlash(item.x, item.y, item.angle, s.color);

    // ownership of the whole stripe, decided now, in both grids
    const a = { x: item.x - dx * back, y: item.y - dy * back };
    const b = { x: item.x + dx * fwd, y: item.y + dy * fwd };
    const tiles = this.blocky.paintSegment(s.index, a.x, a.y, b.x, b.y, this.blockyRadius(S), true);
    const cover = this.smooth.beginCover();
    this.smooth.paintLine(s.index, a.x, a.y, b.x, b.y, S);
    this.smooth.registerCover(cover);
    for (const t of tiles) {
      const c = this.blocky.tileCenter(t.col, t.row);
      t.along = (c.x - item.x) * dx + (c.y - item.y) * dy; // signed distance along the arrow
    }

    // both ends reveal at the same speed; the longer side takes arrowTravelSeconds
    this.stripes.push({
      s, S, x: item.x, y: item.y, dx, dy, tiles, cover,
      len: [fwd, back],
      head: [0, 0],
      speed: Math.max(fwd, back) / P.arrowTravelSeconds,
      eraseState: [{ first: true, carry: 0 }, { first: true, carry: 0 }],
      popAcc: [0, 0],
      dropAcc: [0, 0],
    });
  }

  // Reveal each bucket's finished paint outward with its ring (fast at first, then easing
  // out). This is purely visual: nothing here touches ownership.
  updateBlasts(dt) {
    if (!this.blasts.length) return;
    const dur = SETTINGS.powerUps.bucketSpreadSeconds;
    for (const b of this.blasts) {
      b.t = Math.min(1, b.t + dt / dur);
      const e = 1 - Math.pow(1 - b.t, 3);
      const r = Math.max(1, b.R * e);
      // the splat bursts out with a little overshoot; the fingers (the far edge) arrive last
      const back = 1 + 2.4 * Math.pow(b.t - 1, 3) + 1.4 * Math.pow(b.t - 1, 2);
      this.smooth.eraseDisc(b.cover, b.s.index, b.x, b.y, Math.max(1, b.Rs * back));
      this.blocky.revealTiles(b.tiles, (t) => t.dist <= r);
      b.ring.draw(r, b.t);
      if (b.t >= 1) {
        b.ring.destroy();
        this.blocky.revealTiles(b.tiles, () => true); // anything left catches up with ownership
        this.smooth.endCover(b.cover);
      }
    }
    this.blasts = this.blasts.filter((b) => b.t < 1);
  }

  // Advance every arrow stripe's reveal: uncover the next stretch at each leading edge
  // (both paint modes), pop splashes as it passes, and fling droplets off the leading
  // edges. Purely visual: ownership was already decided when the arrow was picked up.
  updateStripes(dt) {
    if (!this.stripes.length) return;
    const L = this.L;
    for (const st of this.stripes) {
      const adv = st.speed * dt;
      [1, -1].forEach((sign, i) => {
        const len = st.len[i];
        const h0 = st.head[i];
        if (h0 >= len) return;
        const h1 = Math.min(len, h0 + adv);
        const x0 = st.x + st.dx * sign * h0;
        const y0 = st.y + st.dy * sign * h0;
        const x1 = st.x + st.dx * sign * h1;
        const y1 = st.y + st.dy * sign * h1;
        this.smooth.eraseAlong(st.cover, st.s.index, x0, y0, x1, y1, st.S, st.eraseState[i]);
        const reach = h1 + L.tile * 0.5;
        this.blocky.revealTiles(st.tiles, (t) => (sign > 0 ? t.along >= 0 && t.along <= reach : t.along < 0 && -t.along <= reach));
        st.head[i] = h1;
        const heading = Math.atan2(st.dy * sign, st.dx * sign);
        st.popAcc[i] += h1 - h0;
        while (st.popAcc[i] >= L.tile * 1.1) {
          st.popAcc[i] -= L.tile * 1.1;
          this.splash.pop(x1, y1, st.s.color);
        }
        st.dropAcc[i] += h1 - h0;
        while (st.dropAcc[i] >= L.tile * 0.5) {
          st.dropAcc[i] -= L.tile * 0.5;
          this.splash.spray(x1, y1, st.s.color, 2, heading, 0.9, 16, 44, 1.2, 280);
        }
      });
    }
    for (const st of this.stripes) {
      if (st.head[0] >= st.len[0] && st.head[1] >= st.len[1]) {
        this.blocky.revealTiles(st.tiles, () => true); // anything left catches up with ownership
        this.smooth.endCover(st.cover);
      }
    }
    this.stripes = this.stripes.filter((st) => st.head[0] < st.len[0] || st.head[1] < st.len[1]);
  }

  floatText(x, y, label, color) {
    // (white text with a dark outline and a soft shadow, 15 % bigger, so it reads on any paint colour)
    const LB = SETTINGS.phoneFix2.labels;
    const t = this.add
      .text(x, y, label, { fontFamily: FONT, fontSize: `${Math.round(30 * LB.sizeScale)}px`, fontStyle: 'bold', color: '#ffffff', stroke: LB.outline, strokeThickness: LB.outlinePx })
      .setOrigin(0.5)
      .setShadow(0, LB.shadowPx, LB.shadow, 4)
      .setDepth(40);
    this.tweens.add({ targets: t, y: y - 46, alpha: 0, duration: 800, ease: 'Quad.Out', onComplete: () => t.destroy() });
  }

  // Elastic collision between two slimes, weighted by mass. A shielded slime counts as
  // infinitely heavy: it is not moved, keeps its velocity, and the other slime bounces
  // off it. (If both are shielded they just shove each other normally.)
  //
  // Rules that keep it fair (see physics.collision* in the settings):
  //  * A shield ONLY means the shielded slime is not pushed and keeps its own velocity.
  //    It adds no energy: the other slime is held to the same limits as in any collision.
  //  * After a collision no non-shielded slime may be faster than the two slimes' COMBINED
  //    speed just before it, less an energy loss; and none may exceed a hard speed cap.
  //  * Slimes that keep touching are one CONTACT. Only its first impact bounces; repeats
  //    only keep them apart. (Without this, a slime pinned between a shield and the rim
  //    was hit again every physics step and its speed ratcheted up.)
  slimeContact(sa, sb) {
    const P = SETTINGS.physics;
    const A = sa.body;
    const B = sb.body;
    const dx = B.center.x - A.center.x;
    const dy = B.center.y - A.center.y;
    const dist = Math.hypot(dx, dy) || 0.0001;
    const minDist = sa.radius + sb.radius;
    if (dist >= minDist) return;
    const nx = dx / dist;
    const ny = dy / dist;

    // Is this the start of a new contact, or the same one still going?
    const speedA0 = sa.speed();
    const speedB0 = sb.speed();
    const key = `${sa.index}-${sb.index}`;
    let contact = this.contacts.get(key);
    const fresh = !contact || this.physTime - contact.last > P.collisionContactSeconds;
    if (fresh) {
      contact = { budget: (speedA0 + speedB0) * (1 - P.collisionEnergyLoss), capLogged: false };
      this.contacts.set(key, contact);
    }
    contact.last = this.physTime;

    let invA = sa.shielded ? 0 : 1 / A.mass;
    let invB = sb.shielded ? 0 : 1 / B.mass;
    if (invA === 0 && invB === 0) { invA = 1 / A.mass; invB = 1 / B.mass; }
    const invSum = invA + invB;

    // push them apart in proportion to how light each one is
    const overlap = minDist - dist;
    this.nudge(sa, -nx * overlap * (invA / invSum), -ny * overlap * (invA / invSum));
    this.nudge(sb, nx * overlap * (invB / invSum), ny * overlap * (invB / invSum));
    // a slime pinned against the rim cannot be pushed out of the way: the other one gives
    // way by the leftover distance instead (position only; its velocity is untouched)
    const fixB = this.rimClamp(sb);
    const fixA = this.rimClamp(sa);
    if (fixB.x || fixB.y) this.nudge(sa, fixB.x, fixB.y);
    if (fixA.x || fixA.y) this.nudge(sb, fixA.x, fixA.y);
    this.rimClamp(sa);
    this.rimClamp(sb);

    // velocity exchange along the contact normal (only if they are closing in). Only the
    // first impact of a contact bounces; after that they just stop approaching.
    const vr = (B.velocity.x - A.velocity.x) * nx + (B.velocity.y - A.velocity.y) * ny;
    if (vr < 0 && sa.shielded !== sb.shielded) {
      // One slime is shielded: for the other it is exactly like hitting the rim. The
      // shielded slime keeps its own velocity (and is never pushed). The other one bounces
      // off along the contact normal and loses the same share of speed as on a rim hit
      // (physics.wallSpeedLoss), so it always leaves slower than it arrived, whatever the
      // shield was doing. A slime that was resting only gets a small knock-back.
      const sh = sa.shielded ? sa : sb;
      const o = sa.shielded ? sb : sa;
      const sx = sa.shielded ? nx : -nx; // from the shield toward the other slime
      const sy = sa.shielded ? ny : -ny;
      const v = o.body.velocity;
      const vn = v.x * sx + v.y * sy;
      if (fresh) {
        if (o.speed() < P.stopSpeed) {
          v.x = sx * P.shieldRestKnockback;
          v.y = sy * P.shieldRestKnockback;
        } else if (vn < 0) {
          v.x -= 2 * vn * sx;
          v.y -= 2 * vn * sy;
          v.scale(1 - P.wallSpeedLoss);
        }
        this.events.emit('slime:bump', { a: sa.index, b: sb.index, strength: Math.max(-vn, 0), nx, ny }); // (for the faces)
        this.events.emit('shield:hit', { strength: Math.max(-vn, 0) }); // (for the thud)
        sh.flashShield();
        this.fx.shieldHit(sh.body.center.x + sx * (sh.radius + 8), sh.body.center.y + sy * (sh.radius + 8), Math.atan2(sy, sx));
      } else if (vn < 0) {
        v.x -= vn * sx; // still touching: just stop pressing into the shield
        v.y -= vn * sy;
      }
    } else if (vr < 0) {
      const e = fresh ? SETTINGS.slime.shoveBounce : 0;
      const j = (-(1 + e) * vr) / invSum;
      A.velocity.x -= j * invA * nx;
      A.velocity.y -= j * invA * ny;
      B.velocity.x += j * invB * nx;
      B.velocity.y += j * invB * ny;
      if (fresh) {
        this.events.emit('slime:bump', { a: sa.index, b: sb.index, strength: -vr, nx, ny }); // (for the faces)
        // something bounced off a shield: flash the bubble and throw a ripple at the contact
        if (sa.shielded) {
          sa.flashShield();
          this.fx.shieldHit(A.center.x + nx * (sa.radius + 8), A.center.y + ny * (sa.radius + 8), Math.atan2(ny, nx));
        }
        if (sb.shielded) {
          sb.flashShield();
          this.fx.shieldHit(B.center.x - nx * (sb.radius + 8), B.center.y - ny * (sb.radius + 8), Math.atan2(-ny, -nx));
        }
      }
    }

    // speed limits (a shielded slime keeps its own velocity, so it is never rescaled)
    const limit = Math.min(contact.budget, P.collisionSpeedCap);
    let capped = false;
    for (const s of [sa, sb]) {
      if (s.shielded) continue;
      const sp = s.speed();
      if (sp > limit) {
        s.body.velocity.scale(limit / sp);
        capped = true;
      }
    }

    if ((sa.shielded || sb.shielded) && SETTINGS.debug.logShieldCollisions && (fresh || (capped && !contact.capLogged))) {
      this.logShield(sa, sb, fresh ? 'impact' : 'limit hit during contact', speedA0, speedB0, contact, capped);
    }
    if (capped) contact.capLogged = true;
  }

  // Shift a slime's body by (dx, dy) pixels.
  nudge(s, dx, dy) {
    s.body.position.x += dx;
    s.body.position.y += dy;
    s.body.updateCenter();
  }

  // Pull a slime back inside the rim if it is poking out. Returns the shift applied.
  rimClamp(s) {
    const L = this.L;
    const c = s.body.center;
    const x = Math.min(L.gridX + L.gridW - s.radius, Math.max(L.gridX + s.radius, c.x));
    const y = Math.min(L.gridY + L.gridH - s.radius, Math.max(L.gridY + s.radius, c.y));
    const shift = { x: x - c.x, y: y - c.y };
    if (shift.x || shift.y) this.nudge(s, shift.x, shift.y);
    return shift;
  }

  // Debug: one short line per collision that involves a shield, with the numbers.
  logShield(sa, sb, what, speedA0, speedB0, contact, capped) {
    const names = SETTINGS.colors.playerNames;
    const f = (n) => Math.round(n);
    const part = (s, before) => `${names[s.index]}${s.shielded ? ' (shield)' : ''} ${f(before)}${s.shielded ? ` -> ${f(s.speed())} (own velocity kept)` : ` -> ${f(s.speed())}`}`;
    const entry = {
      t: +this.physTime.toFixed(2),
      event: what,
      a: { name: names[sa.index], shielded: sa.shielded, before: f(speedA0), after: f(sa.speed()) },
      b: { name: names[sb.index], shielded: sb.shielded, before: f(speedB0), after: f(sb.speed()) },
      combinedBefore: f(speedA0 + speedB0),
      allowedAfter: f(contact.budget),
      hardCap: SETTINGS.physics.collisionSpeedCap,
      capApplied: capped,
    };
    this.shieldLog.push(entry);
    if (this.shieldLog.length > 100) this.shieldLog.shift();
    // eslint-disable-next-line no-console
    console.log(
      `[shield] ${entry.t}s ${what} | ${part(sa, speedA0)} | ${part(sb, speedB0)} px/s | ` +
      `combined before ${entry.combinedBefore}, allowed after ${entry.allowedAfter}, hard cap ${entry.hardCap}` +
      `${capped ? ' | CAP APPLIED' : ''}`,
    );
  }

  // The paint mode currently shown and scored.
  get paint() {
    return this.mode === 'smooth' ? this.smooth : this.blocky;
  }

  setMode(mode) {
    if (mode === this.mode && this.modeApplied) return;
    this.mode = mode;
    this.modeApplied = true;
    const smooth = mode === 'smooth';
    this.board.checker.setVisible(!smooth);
    this.board.plain.setVisible(smooth);
    this.floor.setVisible(smooth);
    this.floor.grain.setVisible(!smooth); // blocky keeps its checker and gets only the grain
    this.overlay.lines.setVisible(!smooth);
    this.blocky.g.setVisible(!smooth);
    this.blocky.gloss.setVisible(!smooth);
    this.smooth.setVisible(smooth);
    // snap the score bar to the new mode's counts (the two modes count in different units)
    if (this.shown) this.paint.counts.forEach((v, i) => { this.shown[i] = v; });
  }

  // ═══ HUD ═══════════════════════════════════════════════════════════════════
  // The top bar is the wooden sign: ROUND x / N, the countdown, the timer bar, the score bar and the
  // percentage chips, with the settings gear in its own slot at the right end. layoutHud() places
  // everything for the current screen (the bar stretches toward the screen corners, safe-area aware,
  // and the content fits in the space left of the gear), and runs again when the screen size changes.
  buildHud() {
    const W = SETTINGS.canvas.width;
    const L = this.L;
    const HX = SETTINGS.fixPass2.hud;
    const style = (size, color, stroke) => ({
      fontFamily: FONT, fontSize: `${size}px`, fontStyle: 'bold', color,
      ...(stroke ? { stroke, strokeThickness: Math.round(size / 6) } : {}),
    });
    this.hudStyle = style;

    // chunky rounded text with a thick dark-brown outline and a soft shadow (like the logo)
    const AH = SETTINGS.artPass.hud;
    const chunky = (size) => ({ fontFamily: FONT, fontSize: `${size}px`, fontStyle: 'bold', color: '#fff7df', stroke: '#5a3318', strokeThickness: Math.round(AH.outlineThickness * size / 60 + 3) });
    this.roundText = this.add.text(W / 2, HX.roundY, '', chunky(40)).setOrigin(0.5).setDepth(30).setShadow(0, 4, 'rgba(60,30,8,0.45)', 3);
    this.timerText = this.add.text(W / 2, HX.numberY, '', chunky(76)).setOrigin(0.5).setDepth(30).setShadow(0, 5, 'rgba(60,30,8,0.45)', 3);
    this.timerBar = this.add.graphics().setDepth(30);

    const showScore = SETTINGS.hud.showLiveScore;
    // "Show live score" (settings menu) hides both the percentages and the coloured bar
    this.scoreBar = this.add.graphics().setDepth(30).setVisible(showScore);
    // Live score: one small rounded chip per colour (its own colour, white text), then the
    // uncovered share (cream chip, brown text). Percentages only, never raw counts.
    this.chips = [];
    this.chipG = [];
    this.chipIcons = [];
    ensureAccessoryIcons(this);
    const slots = this.playerCount + 1;
    for (let i = 0; i < slots; i++) {
      this.chipG.push(this.add.graphics().setDepth(30).setVisible(showScore));
      const cover = i >= this.playerCount;
      // the colour's accessory, the second cue for colour-blind players (none on the uncovered chip)
      this.chipIcons.push(cover ? null : this.add.image(0, 0, iconKey(byId(SETTINGS.colors.playerIds[i]).accessory)).setDepth(31).setVisible(showScore));
      this.chips.push(this.add.text(0, 0, '0.0%', style(24, cover ? HX.chip.uncoveredText : HX.chip.textColor)).setOrigin(0.5).setDepth(31).setVisible(showScore));
    }

    // the hint under the board: cream with a thick dark-brown outline, big enough to read at a glance
    this.bottomText = applyHintShadow(this.add.text(W / 2, L.outerY + L.outerH + 60, '', textStyle('hint').style).setOrigin(0.5).setDepth(30));
    this.hudBox = { x0: 0, x1: W, cL: 0, cW: L.gridW, cC: W / 2 };
    this.layoutHud();
    this.offView = onView(() => this.layoutHud());
    this.events.once('shutdown', () => { if (this.offView) this.offView(); });
  }

  // Place the whole top bar for the current screen.
  layoutHud() {
    const W = SETTINGS.canvas.width;
    const L = this.L;
    const HX = SETTINGS.fixPass2.hud;
    const PF = SETTINGS.phoneFix2.hud;
    const f = VIEW.f;
    // the bar: as wide as the safe screen allows (never wider than maxWidthPx), centred
    const m = PF.sideMarginCssPx / f;
    const availL = VIEW.left + VIEW.safe.left + m;
    const availR = VIEW.right - VIEW.safe.right - m;
    const pw = Math.round(Math.min(PF.maxWidthPx, Math.max(560, availR - availL)));
    const mid = (availL + availR) / 2;
    const x0 = Math.round(mid - pw / 2);
    const x1 = x0 + pw;
    // The content (banner, number, bars, chips) is centred across the WHOLE bar with equal margins on both
    // sides. The gear stands in the right margin only, at the corner, above the bars (the banner and the
    // number are narrow and centred, so nothing ever runs under it).
    const gearSize = Math.round((PF.gearCssPx - 4) / f);
    const slot = gearSize + (2 * PF.gearGapCssPx) / f;
    const cL = x0 + PF.padPx;
    const cR = x1 - PF.padPx;
    const cW = cR - cL;
    const cC = (cL + cR) / 2;
    this.hudBox = { x0, x1, cL, cW, cC, gearSize, slot };
    if (this.arena) this.arena.layoutSign(x0, pw);
    this.roundText.setX(cC);
    this.timerText.setX(cC);
    // the percentage chips share the content width evenly; the text shrinks first (down to minFontPx)
    const C = HX.chip;
    const slots = this.chips.length;
    const chipW = (cW - HX.chipGap * (slots - 1)) / slots;
    let fs = slots <= 4 ? C.fontPx[0] : C.fontPx[1];
    const iconPx = SETTINGS.setupScreen.icon.px;
    const probe = this.add.text(0, 0, '100.0%', { ...this.hudStyle(fs, '#fff', C.textOutline), strokeThickness: C.textOutlinePx }).setVisible(false);
    while (fs > C.minFontPx && probe.width + C.padPx * 2 + iconPx + 4 > chipW) { fs--; probe.setFontSize(fs); }
    probe.destroy();
    const cy = HX.chipsY;
    for (let i = 0; i < slots; i++) {
      const cx = cL + chipW / 2 + i * (chipW + HX.chipGap);
      const g = this.chipG[i];
      g.clear();
      const cover = i >= this.playerCount;
      const face = cover ? C.uncoveredFill : SETTINGS.colors.players[i];
      const rim = cover ? C.uncoveredRim : SETTINGS.colors.playerDark[i];
      const x = cx - chipW / 2;
      const y = cy - HX.chipH / 2;
      g.fillStyle(0x3a2008, 0.25);
      g.fillRoundedRect(x, y + 3, chipW, HX.chipH, HX.chipH / 2);   // soft shadow
      g.fillStyle(rim, 1);
      g.fillRoundedRect(x, y, chipW, HX.chipH, HX.chipH / 2);        // the darker rim
      g.fillStyle(face, 1);
      g.fillRoundedRect(x + 3, y + 3, chipW - 6, HX.chipH - 7, (HX.chipH - 7) / 2);
      g.fillStyle(0xffffff, 0.3);
      g.fillRoundedRect(x + 10, y + 6, chipW - 20, 6, 3);            // a soft highlight
      const t = this.chips[i];
      const ic = this.chipIcons[i];
      if (ic) {
        // icon at the left of the chip, the percentage centred in the rest
        const ix = x + 8 + iconPx / 2;
        ic.setPosition(ix, cy - 1).setDisplaySize(iconPx, iconPx);
        t.setPosition((ix + iconPx / 2 + x + chipW - 4) / 2, cy - 1).setFontSize(fs);
      } else t.setPosition(cx, cy - 1).setFontSize(fs);
      if (cover) t.setStroke('#fff3d6', 3);
      else t.setStroke(C.textOutline, C.textOutlinePx);
    }
    // the settings gear, in its slot at the right end of the bar
    if (this.pauseBtn) {
      const gx = x1 - PF.padPx / 2 - slot / 2;
      const gy = HX.panel.top + PF.padPx / 2 + gearSize / 2 + PF.gearGapCssPx / f;
      const k = gearSize / this.pauseBtn.size;
      this.pauseBtn.root.setPosition(gx, gy).setScale(k);
      this.pauseBtn.zone.setPosition(gx, gy);
    }
    // the hint / readout text keeps a readable size on every screen
    if (this.bottomText) this.refreshHintSize();
  }

  // The hint ("Pull back anywhere to aim") is bigger than the power / angle readout.
  refreshHintSize(readout = this.readoutShown) {
    const T = textStyle(readout ? 'readout' : 'hint');
    this.bottomText.setFontSize(T.px).setStroke(T.style.stroke, T.style.strokeThickness);
  }

  // Change every bot's level. It takes effect the next time a bot plans a shot.
  setDifficulty(level) {
    if (!SETTINGS.bots.presets[level]) return;
    SETTINGS.bots.difficulty = level;
    this.bots.forEach((b) => { b.difficulty = level; });
  }

  // Timer bar colour for the fraction of time left: fades smoothly from the first colour
  // (full time) through the middle ones to the last (none left).
  timerBarColor(frac) {
    const stops = SETTINGS.rounds.timerBarColors;
    const p = Math.min(1, Math.max(0, 1 - frac)) * (stops.length - 1);
    const i = Math.min(stops.length - 2, Math.floor(p));
    return this.lerpColor(stops[i], stops[i + 1], p - i);
  }

  // The dark warm-brown track both bars sit on: a thin rim, an inner shadow along the top, a soft shadow below.
  drawTrack(g, x, y, w, h) {
    const T = SETTINGS.fixPass2.hud.track;
    g.fillStyle(0x3a2008, 0.22);
    g.fillRoundedRect(x, y + 3, w, h, h / 2);
    g.fillStyle(T.rim, 1);
    g.fillRoundedRect(x, y, w, h, h / 2);
    g.fillStyle(T.color, 1);
    g.fillRoundedRect(x + 2, y + 2, w - 4, h - 4, (h - 4) / 2);
    g.fillStyle(0x2a1405, T.innerShadow);
    g.fillRoundedRect(x + 4, y + 2, w - 8, Math.max(3, h * 0.2), 2);
  }

  drawTimerBar(frac) {
    const HX = SETTINGS.fixPass2.hud;
    const g = this.timerBar;
    g.clear();
    const x = this.hudBox.cL, h = HX.timerBarH, y = HX.timerBarY - h / 2, w = this.hudBox.cW;
    this.drawTrack(g, x, y, w, h);
    const fw = Math.max(0, (w - 4) * frac);
    if (fw > 1) {
      const col = this.timerBarColor(frac);
      const fh = h - 4;
      const ww = Math.max(fw, fh);
      g.fillStyle(this.lerpColor(col, 0x000000, 0.25), 1); // thin darker rim
      g.fillRoundedRect(x + 2, y + 2, ww, fh, fh / 2);
      g.fillStyle(col, 1);
      g.fillRoundedRect(x + 3, y + 3, ww - 2, fh - 2, (fh - 2) / 2);
      g.fillStyle(0xffffff, SETTINGS.artPass.hud.glossStrength * 0.7); // glossy highlight strip
      g.fillRoundedRect(x + 7, y + 5, Math.max(ww - 10, 1), 4, 2);
    }
  }

  drawScoreBar(dt) {
    const HX = SETTINGS.fixPass2.hud;
    if (!SETTINGS.hud.showLiveScore) return;
    const g = this.scoreBar;
    const total = this.paint.totalTiles;
    const ease = Math.min(1, dt * SETTINGS.hud.scoreBarEaseSpeed);
    const h = HX.scoreBarH, y = HX.scoreBarY - h / 2, w = this.hudBox.cW, x = this.hudBox.cL;

    g.clear();
    this.drawTrack(g, x, y, w, h);

    // the coloured segments sit inside the track's rim, each with a thin darker rim and a soft highlight
    const ix = x + 2, iw = w - 4, iy = y + 2, ih = h - 4;
    let cursor = ix;
    for (let i = 0; i < this.playerCount; i++) {
      this.shown[i] += (this.paint.counts[i] - this.shown[i]) * ease;
      const segW = (this.shown[i] / total) * iw;
      if (segW >= 1) {
        const rad = Math.min(ih / 2, segW / 2);
        g.fillStyle(SETTINGS.colors.playerDark[i], 1);
        g.fillRoundedRect(cursor, iy, Math.max(segW, 2), ih, rad);
        if (segW > 4) {
          g.fillStyle(SETTINGS.colors.players[i], 1);
          g.fillRoundedRect(cursor + 1.5, iy + 1.5, Math.max(segW - 3, 1), ih - 3, Math.min((ih - 3) / 2, (segW - 3) / 2));
          g.fillStyle(0xffffff, 0.22);
          g.fillRoundedRect(cursor + 4, iy + 4, Math.max(segW - 8, 1), 5, Math.min(2.5, Math.max(segW - 8, 1) / 2));
        }
      }
      cursor += segW;
    }
    // percentages are shown to one decimal; the cell/tile counts stay hidden underneath
    const shares = this.shareTenths();
    shares.forEach((t, i) => this.chips[i].setText(this.pctText(t)));
  }

  // Each colour's share of the board in tenths of a percent (273 = 27.3%), rounded
  // to the nearest tenth with exact integer maths, with the uncovered share last.
  // This is THE displayed number: the winner is decided from these same values.
  shareTenths(counts = this.paint.counts, total = this.paint.totalTiles) {
    const tenth = (c) => Math.floor((c * 2000 + total) / (2 * total)); // round half up
    const painted = counts.reduce((a, b) => a + b, 0);
    return [...counts.map(tenth), tenth(total - painted)];
  }

  pctText(tenths) {
    return `${(tenths / 10).toFixed(1)}%`;
  }

  // ═══ input (aiming) ════════════════════════════════════════════════════════
  onPointerDown(pointer, over) {
    if (this.paused || this.state !== 'planning' || over.length > 0 || this.dragging) return;
    this.dragging = true;
    this.dragPointerId = pointer.id;
    this.dragOrigin.x = pointer.x;
    this.dragOrigin.y = pointer.y;
    this.finger = { x: pointer.x, y: pointer.y };
    this.currentDrag = null;
  }

  onPointerMove(pointer) {
    if (!this.dragging || pointer.id !== this.dragPointerId) return;
    this.finger = { x: pointer.x, y: pointer.y };
    this.currentDrag = this.dragFromPointer(pointer);
    // (for the creak sound only: the drag counts as a shot, and how hard it is pulled)
    if (this.currentDrag.rawPower < SETTINGS.aim.dragThreshold) this.events.emit('aim:end');
    else this.events.emit('aim:drag', { power: this.currentDrag.power });
    this.refreshStatus();
  }

  onPointerUp(pointer) {
    if (!this.dragging || pointer.id !== this.dragPointerId) return;
    this.dragging = false;
    const drag = this.dragFromPointer(pointer);
    this.currentDrag = null;
    // A drag shorter than the threshold counts as "no shot" and clears the aim.
    this.slimes[this.human].aim = drag.rawPower < SETTINGS.aim.dragThreshold ? null : drag;
    if (this.coopClient && this.coopGame) this.coopGame.sendAim(this.slimes[this.human].aim); // (co-op: the host plays the round)
    this.events.emit('aim:end'); // (sound only: the creak stops, and a valid release snaps)
    if (this.slimes[this.human].aim) this.events.emit('aim:release', { power: drag.power });
    this.refreshStatus();
  }

  dragFromPointer(pointer) {
    const A = SETTINGS.aim;
    let dx = pointer.x - this.dragOrigin.x;
    let dy = pointer.y - this.dragOrigin.y;
    if (A.invertAim) { dx = -dx; dy = -dy; }
    const len = Math.hypot(dx, dy);
    return {
      angle: Math.atan2(dy, dx),
      power: Math.min(len / A.maxDragLength, 1),
      rawPower: len / A.maxDragLength,
    };
  }

  // The aim currently shown: live drag first, otherwise the locked-in aim.
  activeAim() {
    if (this.dragging && this.currentDrag) {
      return this.currentDrag.rawPower < SETTINGS.aim.dragThreshold ? null : this.currentDrag;
    }
    return this.slimes[this.human].aim;
  }

  refreshStatus() {
    if (this.state !== 'planning') return;
    const a = this.activeAim();
    let text;
    if (a) text = `Power ${Math.round(a.power * 100)}%   Angle ${Math.round(Phaser.Math.RadToDeg(a.angle))}°`;
    else text = this.dragging ? 'Keep pulling...' : 'Pull back anywhere to aim';
    const readout = !!a;
    if (readout !== this.readoutShown) { this.readoutShown = readout; this.refreshHintSize(readout); }
    this.bottomText.setText(text);
  }

  // ═══ per-frame ═════════════════════════════════════════════════════════════
  update(time, delta) {
    if (this.coopClient) { this.clientUpdate(time, delta); return; }
    if (this.paused) return; // paused: the timer, the physics and the bots all stand still
    // The game clock: it advances by the frame time the engine gives us, which main.js caps, so
    // a long frame never makes the timers (or anything else) jump ahead to catch up.
    this.gameMs += delta;
    const R = SETTINGS.rounds;
    const dt = delta / 1000;

    if (this.state === 'planning' && this.planHeld) {
      // the hint is playing: the timer shows a full 5, the bots do not aim, the player can
      // already aim (the first touch ends the hint and starts the clock)
      if (!this.tutorial || !this.tutorial.active || this.tutorial.stopping) {
        this.releasePlanning();
      } else {
        this.botsThink(-1); // the bots can already work out their shots while the hint plays
        this.timerText.setText(String(R.planningSeconds)).setColor('#fff7df');
        this.drawTimerBar(1, false);
      }
    } else if (this.state === 'planning') {
      if (this.planStart == null) {
        this.planStart = this.gameMs;
        this.planStartWall = performance.now();
        // co-op host: tell everyone the moment the real planning clock starts (on this clock)
        if (this.coopHost) this.coopGame.planning(this.round, this.powerUps.items, R.planningSeconds * 1000);
      }
      // (co-op host: the clock the clients count by is the real one, so slow frames cannot stretch the countdown)
      const elapsed = this.coopHost ? (performance.now() - this.planStartWall) / 1000 : (this.gameMs - this.planStart) / 1000;
      const remaining = R.planningSeconds - elapsed;
      // bots always read the tile grid; they also get to see where the pickups are
      this.botsThink(elapsed);
      if (remaining <= 0) {
        frameLog.section('end of planning', () => this.endPlanning());
      } else {
        this.showCountdown(remaining);
      }
    } else if (this.state === 'reveal') {
      if ((this.gameMs - this.revealStart) / 1000 >= R.revealSeconds) frameLog.section('launch', () => this.startLaunch());
    } else if (this.state === 'launch') {
      this.launchTime += dt;
      // a slime that has slowed to a crawl is stopped (no endless creeping)
      for (const s of this.slimes) {
        if (s.speed() < SETTINGS.physics.stopSpeed) s.body.setVelocity(0, 0);
      }
      const allStopped = this.slimes.every((s) => s.speed() < SETTINGS.physics.stopSpeed);
      // (bucket and arrow reveals are only visual, so the round need not wait for them)
      if ((this.launchTime > R.minLaunchSeconds && allStopped) || this.launchTime > R.maxLaunchSeconds) {
        frameLog.section('end of round', () => this.endRound());
      }
    } else if (this.state === 'summary') {
      if ((this.gameMs - this.summaryStart) / 1000 >= R.summarySeconds) frameLog.section('next round or result', () => this.nextAfterSummary());
    }

    // Arrow stripes and bucket splashes run on real elapsed time (not the engine's capped
    // frame step), so "about half a second" holds even if the device drops frames.
    const realDt = this.lastFxT == null ? 0 : Math.min(0.6, (time - this.lastFxT) / 1000);
    this.lastFxT = time;
    frameLog.section('stripes and blasts', () => { this.updateStripes(realDt); this.updateBlasts(realDt); });
    if (this.winBlast) this.winBlast.update(Math.max(0, delta));
    frameLog.section('paint redraw', () => { this.blocky.redraw(); this.smooth.redraw(); });
    this.watchGooQuality();
    frameLog.section('score bar', () => this.drawScoreBar(dt));
    frameLog.section('slime sync', () => { for (const s of this.slimes) s.sync(time, this.state !== 'launch'); });
    this.drawArrow();
    this.drawDebug();
    if (this.coopHost) {
      // stream to the clients: positions and scores during a launch, a heartbeat otherwise
      if (this.state === 'launch') this.coopGame.snapshot(this.slimes, this.paint.counts); else this.coopGame.heartbeat();
    }
    if (this.coop) this.drawYou();
    if (this.tutorial) {
      this.tutorial.update();
      if (!this.tutorial.active) this.tutorial = null;
    }
  }

  // the planning countdown: the big number (popping in each second) and the timer bar
  showCountdown(remaining) {
    const R = SETTINGS.rounds;
    const urgent = remaining <= R.urgentSeconds;
    const sec = Math.ceil(remaining);
    if (sec !== this.lastSec) {
      // the number pops in with a small bounce each second (a bigger one at the end)
      this.lastSec = sec;
      const AH = SETTINGS.artPass.hud;
      const big = remaining <= AH.timerPulseSeconds ? 1.15 : 1;
      this.timerText.setScale(AH.countdownPopScale * big);
      this.tweens.killTweensOf(this.timerText);
      this.tweens.add({ targets: this.timerText, scale: 1, duration: AH.countdownPopSeconds * 1000, ease: 'Back.Out' });
    }
    this.timerText.setText(String(sec)).setColor(urgent ? '#ffd9cf' : '#fff7df');
    this.drawTimerBar(remaining / R.planningSeconds, urgent);
  }

  // Debug option: show where each bot has chosen to aim (only during planning).
  // Normal play never shows bot aim: it is hidden from the player.
  drawDebug() {
    const g = this.debugG;
    g.clear();
    this.debugLabels.forEach((t) => t.setVisible(false));
    if (!SETTINGS.bots.debugShowTargets || this.state !== 'planning') return;
    this.bots.forEach((b, n) => {
      if (!b.debug) return;
      const t = b.debug.target;
      const s = b.slime;
      g.lineStyle(3, s.color, 0.75);
      const dx = t.x - s.x;
      const dy = t.y - s.y;
      const len = Math.hypot(dx, dy);
      for (let d = 0; d < len; d += 20) {
        const e = Math.min(d + 10, len);
        g.lineBetween(s.x + (dx * d) / len, s.y + (dy * d) / len, s.x + (dx * e) / len, s.y + (dy * e) / len);
      }
      g.lineStyle(5, 0xffffff, 1);
      g.strokeCircle(t.x, t.y, 15);
      g.lineStyle(4, s.color, 1);
      g.strokeCircle(t.x, t.y, 15);
      g.lineBetween(t.x - 9, t.y, t.x + 9, t.y);
      g.lineBetween(t.x, t.y - 9, t.x, t.y + 9);
      const label = this.debugLabels[n];
      const score = b.debug.score != null ? ` ${b.debug.score}` : '';
      label.setText(`${b.difficulty}: ${b.debug.kind}${score}`).setPosition(t.x, t.y - 20).setVisible(true);
    });
  }

  drawArrow() {
    const g = this.arrow;
    g.clear();
    if (this.state === 'reveal') { this.drawReveal(g); return; }
    if (this.state !== 'planning') return;
    const slime = this.slimes[this.human];

    // (no pull-back line and no anchor dot: only the aim arrow from the slime and the readout)
    const a = this.activeAim();
    if (!a) return;
    this.drawAimArrow(g, slime, a);
  }

  // The forward aim arrow from a slime. `grow` (0..1+) scales its length (used to pop it
  // in), `flash` (0..1) whitens it and thickens its glow (used by the reveal).
  drawAimArrow(g, slime, a, { grow = 1, flash = 0 } = {}) {
    const len = a.power * SETTINGS.aim.maxDragLength * grow;
    const cx = slime.x;
    const cy = slime.y;
    const dir = { x: Math.cos(a.angle), y: Math.sin(a.angle) };
    const nrm = { x: -dir.y, y: dir.x };

    const start = slime.radius * 0.9;
    const headLen = Math.min(46, Math.max(24, len * 0.35));
    const shaftEnd = Math.max(start + 4, start + len - headLen);
    const tip = Math.max(start + 10, start + len);
    const w0 = 7;   // shaft half-width at the base
    const w1 = 11;  // shaft half-width at the head
    const hw = 26;  // arrowhead half-width

    const P = (d, s) => ({ x: cx + dir.x * d + nrm.x * s, y: cy + dir.y * d + nrm.y * s });
    const pts = [
      P(start, -w0), P(shaftEnd, -w1), P(shaftEnd, -hw), P(tip, 0),
      P(shaftEnd, hw), P(shaftEnd, w1), P(start, w0),
    ];

    g.fillStyle(0x6b4313, 0.22);
    g.fillPoints(pts.map((p) => ({ x: p.x + 3, y: p.y + 5 })), true);
    if (flash > 0) {
      // a bright halo for the reveal flash
      g.lineStyle(7 + 16 * flash, 0xffffff, 0.45 * flash);
      g.strokePoints(pts, true, true);
    }
    g.lineStyle(7, 0xffffff, 1);
    g.strokePoints(pts, true, true);
    g.fillStyle(this.lerpColor(slime.color, 0xffffff, flash * 0.6), 1);
    g.fillPoints(pts, true);
  }

  // The reveal: just before launch every slime's locked-in arrow pops out and flashes.
  drawReveal(g) {
    const R = SETTINGS.rounds;
    const t = Math.min(1, (this.gameMs - this.revealStart) / (R.revealSeconds * 1000));
    const k = Math.min(1, t / 0.28); // pop-in progress
    const c1 = 1.70158;
    const grow = 1 + (c1 + 1) * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2); // ease out back
    const flash = Math.max(0, 1 - t / 0.45);
    for (const s of this.slimes) {
      if (s.aim) this.drawAimArrow(g, s, s.aim, { grow, flash });
    }
  }

  lerpColor(c1, c2, t) {
    const ch = (c, sh) => (c >> sh) & 255;
    const mix = (sh) => Math.round(ch(c1, sh) + (ch(c2, sh) - ch(c1, sh)) * t);
    return (mix(16) << 16) | (mix(8) << 8) | mix(0);
  }

  // ═══ result screen ═════════════════════════════════════════════════════════
  showResult() {
    this.state = 'over';
    ensureFaceBadges(this); // the little slime faces for the ranking rows
    this.timerText.setFontSize(52).setText('MATCH OVER').setColor('#fff7df');
    this.bottomText.setText('');
    this.showTopBar(false); // (the old top bar would sit under the shared header)

    const S = SETTINGS;
    const W = S.canvas.width;
    const H = S.canvas.height;
    const ui = [];
    const add = (o) => { ui.push(o); return o; };
    const D = 100;

    // The winner is decided by the DISPLAYED one-decimal percentage, never by the hidden
    // counts. Equal on screen (e.g. 28.8 and 28.8) is a draw; 28.9 beats 28.8.
    if (this.coopHost) this.coopGame.roundEnd('over', this.round, this.slimes, this);
    const counts = this.paint.counts;
    const shares = this.shareTenths(); // one value per colour, then uncovered last
    const tenths = shares.slice(0, this.playerCount);
    const order = [...counts.keys()].sort((a, b) => tenths[b] - tenths[a] || counts[b] - counts[a]);
    const best = tenths[order[0]];
    const leaders = order.filter((i) => tenths[i] === best);
    const tie = leaders.length > 1;
    const winner = leaders[0];
    // tell the slimes how it ended: the winner looks smug, everyone else sad (a draw: nobody)
    this.events.emit('match:end', {
      winners: tie ? [] : [winner],
      losers: tie ? [] : order.filter((i) => i !== winner),
      human: this.human,
    });

    let title;
    if (this.playerCount === 1) title = 'ROUND UP!';
    else if (tie) title = "IT'S A DRAW!";
    else if (winner === this.human) title = 'YOU WIN!';
    else title = `${S.colors.playerNames[winner]} WINS!`;

    const dim = add(this.add.rectangle(W / 2, H / 2, W * 5, H * 4, 0x3a2208, 0.55).setDepth(D).setInteractive());
    dim.setAlpha(0);
    this.tweens.add({ targets: dim, alpha: 1, duration: 250 });

    const RR = S.polish2.results;
    const pw = RR.cardW;
    const ph = RR.headPx + (this.playerCount + 1) * RR.rowPitch + RR.footPx; // one row per colour, plus uncovered
    const firstRow = RR.headPx + RR.rowH / 2 + 4;
    const px = (W - pw) / 2;
    const py = (H - ph) / 2 - 20;
    const panel = add(this.add.graphics().setDepth(D + 1));
    panel.fillStyle(0x000000, 0.25);
    panel.fillRoundedRect(px, py + 10, pw, ph, 36);
    panel.fillStyle(0xc99a55, 1);
    panel.fillRoundedRect(px, py + 6, pw, ph, 36);
    panel.fillStyle(0xfff1cf, 1);
    panel.fillRoundedRect(px, py, pw, ph, 36);

    this.resultTitle(add, title, W / 2, py + 70, D + 2, tie ? leaders : null);
    // Only a win by the player is celebrated: ribbons from the top and the two side cannons. When
    // a bot wins, or it is a draw, there is no blast: just a few slow soft sparkles.
    const humanWon = !tie && winner === this.human && this.playerCount > 1;
    if (this.winBlast) { this.winBlast.destroy(); this.winBlast = null; }
    if (this.playerCount > 1) {
      this.winBlast = new WinBlast(this, D + SETTINGS.fixPass3.blast.depthAboveCard); // in front of the whole result card
      if (humanWon) {
        this.confetti(add, D + 4);
        // the side particles never cover the banner, the sub line, the percentage rows or the two buttons
        const rowsN = this.playerCount + 1;
        const btnY0 = py + ph - RR.buttonFromBottom;
        const keep = [
          [W / 2 - 230, py + 14, 460, 110],
          [px + 30, py + 122, pw - 60, 30],
          ...Array.from({ length: rowsN }, (_, r) => [px + 30, py + firstRow + r * RR.rowPitch - RR.rowH / 2, pw - 60, RR.rowH]),
          [135 - 10, btnY0 - 62, 350, 124],
          [543 - 62, btnY0 - 62, 124, 124],
        ];
        this.winBlast.fire(keep, winner);
      } else {
        this.winBlast.softSparkles((tie ? leaders : [winner]).map((i) => S.colors.players[i]));
      }
    }

    let sub;
    if (this.playerCount === 1) sub = `You painted ${this.pctText(best)} of the board`; // no bots
    else sub = tie ? `Level on ${this.pctText(best)}` : `Highest share after ${['', 'one', 'two', 'three', 'four', 'five'][SETTINGS.rounds.count] || SETTINGS.rounds.count} rounds`;
    add(this.add.text(W / 2, py + 135, sub, {
      fontFamily: FONT, fontSize: '28px', color: '#8a5a1c',
    }).setOrigin(0.5).setDepth(D + 2));

    // One row per colour (highest share first), then the uncovered share. Percentages only.
    const rows = order.map((idx) => ({ idx, tenths: tenths[idx] }));
    rows.push({ idx: -1, tenths: shares[this.playerCount] });

    rows.forEach((r, row) => {
      const y = py + firstRow + row * RR.rowPitch;
      const isWinner = row === 0 && !tie && this.playerCount > 1;
      const rx = px + 30;
      const rw = pw - 60;
      const rowG = add(this.add.graphics().setDepth(D + 2));
      rowG.fillStyle(0x8a5a1c, 0.16);
      rowG.fillRoundedRect(rx, y - RR.rowH / 2 + 5, rw, RR.rowH, 30);
      rowG.fillStyle(isWinner ? 0xffe6a3 : 0xf6e2b4, 1);
      rowG.fillRoundedRect(rx, y - RR.rowH / 2, rw, RR.rowH, 30);
      rowG.fillStyle(0xffffff, 0.4);
      rowG.fillRoundedRect(rx + 14, y - RR.rowH / 2 + 7, rw - 28, 14, 7);
      const sx = rx + 70;
      let name = 'Uncovered';
      let fillCol = S.colors.sandLight;
      let rimCol = S.colors.rim;
      if (r.idx >= 0) {
        // the player's whole slime, exactly as in the colour grid (body, accessory and face), standing in the row
        const pal = byId(S.colors.playerIds[r.idx]);
        const sl = this.resultSlime(pal, isWinner);
        const sy = y + 12;
        const shadow = add(this.add.image(sx, sy + RR.slimeR * 0.78, 'shadow').setDisplaySize(RR.slimeR * 2.5, RR.slimeR * 1.3).setAlpha(0.6).setDepth(D + 3));
        const body = add(this.add.image(sx, sy - RR.slimeR * 0.0, sl.body).setDisplaySize(sl.size, sl.size).setDepth(D + 3));
        const face = add(this.add.image(sx, sy - RR.slimeR * 0.0, sl.face).setDisplaySize(sl.size, sl.size).setDepth(D + 4));
        if (isWinner) this.tweens.add({ targets: [body, face], y: sy - 9, duration: 280, yoyo: true, repeat: -1, ease: 'Quad.Out', repeatDelay: 380 });
        void shadow;
        if (isWinner) {
          const crown = add(this.add.graphics().setDepth(D + 5));
          crown.fillStyle(0xffd23d, 1);
          crown.lineStyle(3, 0x8a5a1c, 1);
          const cx = rx + 20;
          const cy = y - RR.rowH / 2 + 10;
          const pts = [[-15, 8], [-17, -8], [-8, 0], [0, -12], [8, 0], [17, -8], [15, 8]].map(([a, b]) => ({ x: cx + a, y: cy + b }));
          crown.fillPoints(pts, true);
          crown.strokePoints(pts, true, true);
        }
        name = S.colors.playerNames[r.idx] + (r.idx === this.human ? ' (you)' : '');
        fillCol = S.colors.players[r.idx];
        rimCol = S.colors.playerDark[r.idx];
      } else {
        rowG.fillStyle(S.colors.sandLight, 1); // uncovered: plain sand
        rowG.fillCircle(sx, y + 4, 30);
        rowG.lineStyle(4, S.colors.rim, 1);
        rowG.strokeCircle(sx, y + 4, 30);
      }
      const tx = rx + 134;
      add(this.add.text(tx, y - 20, name, { fontFamily: FONT, fontSize: `${RR.nameFontPx}px`, fontStyle: 'bold', color: '#6b4313' }).setOrigin(0, 0.5).setDepth(D + 2));
      // the percentage bar: this colour's share of the board
      const pctW = 150;
      const barW = rw - (tx - rx) - pctW - 12;
      const barY = y + 20;
      const barG = add(this.add.graphics().setDepth(D + 2));
      barG.fillStyle(0x8a5a1c, 0.28);
      barG.fillRoundedRect(tx, barY - RR.barH / 2, barW, RR.barH, RR.barH / 2);
      const frac = Math.min(1, Math.max(0, r.tenths / 1000));
      const fw = Math.max(frac > 0 ? RR.barH : 0, barW * frac);
      if (fw > 0) {
        barG.fillStyle(rimCol, 1);
        barG.fillRoundedRect(tx, barY - RR.barH / 2, fw, RR.barH, RR.barH / 2);
        barG.fillStyle(fillCol, 1);
        barG.fillRoundedRect(tx + 2, barY - RR.barH / 2 + 2, Math.max(fw - 4, 2), RR.barH - 5, (RR.barH - 5) / 2);
        barG.fillStyle(0xffffff, 0.3);
        barG.fillRoundedRect(tx + 8, barY - RR.barH / 2 + 4, Math.max(fw - 16, 2), 4, 2);
      }
      add(this.add.text(rx + rw - 22, y + 2, this.pctText(r.tenths), {
        fontFamily: FONT, fontSize: `${RR.pctFontPx}px`, fontStyle: 'bold', color: '#6b4313',
      }).setOrigin(1, 0.5).setDepth(D + 2));
    });

    const btnY = py + ph - RR.buttonFromBottom;
    // Play Again starts a new match straight away; the small round Home button goes back
    // to the start screen.
    const again = new PillButton(this, 300, btnY, 330, 96, 'PLAY AGAIN', {
      colors: roleColors('green'), depth: D + 3, fontSize: 40, pxPerCssPx: this.scale.displayScale?.x || 1, onClick: () => (this.coop ? this.coopBackToLobby() : this.startMatch()),
    });
    add(again.root);
    add(again.zone);
    createIconTexture(this, 'gm-icon-home', 'home', 0xffffff);
    const home = new RoundButton(this, 543, btnY - 4, 'gm-home', SETTINGS.artPass.buttons.homeSize, 'gm-icon-home', {
      colors: roleColors('teal'),
      depth: D + 3, sinkPx: 6, minHitPx: 64, pxPerCssPx: this.scale.displayScale?.x || 1, iconScale: homeIconScale(),
      onClick: () => this.goHome(),
    });
    add(home.root);
    add(home.zone);
    // the same header as every menu screen: Back (to Home) and the title, in the same place
    const hdr = new MenuHeader(this, { depth: D + 10 });
    hdr.show({ title: 'Results', onBack: () => this.goHome(), onGear: () => { if (!this.leaving) this.pauseMenu.open(); } });
    add({ destroy: () => hdr.destroy() });
    this.resultUi = ui;
  }

  // ═══ co-op ═════════════════════════════════════════════════════════════════
  // The host runs the game exactly as in solo play. A client only draws what the host says: it sends its
  // aim, and shows the slimes where the host's snapshots put them, with the same paint and effects.
  // (See coopMatch.js for the messages.)

  // host: a remote player's aim arrived (they can re-aim until the planning phase ends)
  coopAim(slot, m) {
    if (this.state !== 'planning') return;
    const s = this.slimes[slot];
    if (!s || s.isBot) return;
    s.aim = m.a == null ? null : { angle: m.a, power: m.p, rawPower: m.p };
  }

  // host: a joined player left: a bot takes over their slime (same colour) straight away
  coopPlayerLeft(slot) {
    if (!this.coopHost || !SETTINGS.coop.botTakeoverOnLeave) return;
    const s = this.slimes[slot];
    if (!s || s.isBot) return;
    s.isBot = true;
    s.aim = null;
    const diff = SETTINGS.bots.presets[SETTINGS.bots.difficulty] ? SETTINGS.bots.difficulty : 'medium';
    const bot = new Bot(s, diff);
    this.bots.push(bot);
    if (this.state === 'planning') bot.beginRound();
    this.floatText(SETTINGS.canvas.width / 2, this.L.gridY + 60, 'A bot took over', s.color);
  }

  // client: the host says a new phase has begun
  coopPhase(m) {
    if (this.state === 'dead') return;
    if (m.k === 'plan') {
      this.round = m.r;
      this.state = 'planning';
      this.planEndHost = m.h + m.ms; // when planning ends, on the host's clock
      this.lastSec = null;
      this.slimes.forEach((s) => { s.aim = null; });
      this.dragging = false;
      this.currentDrag = null;
      this.powerUps.clear();
      for (const [id, type, x, y, angle] of m.pu) this.powerUps.items.push(this.powerUps.makeItem(type, x, y, { id, angle }));
      this.events.emit('round:start');
      this.roundText.setText(`ROUND ${this.round} / ${SETTINGS.rounds.count}`);
      this.timerText.setFontSize(76);
      this.refreshStatus();
    } else if (m.k === 'rev') {
      for (const [i, angle, power] of m.a) if (this.slimes[i]) this.slimes[i].aim = { angle, power, rawPower: power };
      this.dragging = false;
      this.currentDrag = null;
      this.startReveal();
    } else if (m.k === 'go') {
      this.state = 'launch';
      this.launchTime = 0;
      this.events.emit('round:launch');
      this.timerText.setFontSize(76).setText('GO!').setColor('#fff7df');
      this.timerBar.clear();
      this.bottomText.setText('');
      this.slimes.forEach((s) => { s.markPosition(); s.splashAcc = 0; this.smooth.beginStroke(s.index); });
      this.coopGame.buf = [];
    } else if (m.k === 'sum' || m.k === 'over') {
      // where everyone stopped, and the host's scores and cell owners (so every screen agrees)
      m.p.forEach(([x, y], i) => { const s = this.slimes[i]; if (s) { s.body.reset(x, y); s.body.setVelocity(0, 0); s.markPosition(); } });
      this.coopGame.applyBoards(m, this);
      if (m.k === 'sum') {
        this.state = 'summary';
        this.slimes.forEach((s) => { this.smooth.endStroke(s.index, s.x, s.y); s.deactivateAll(); });
        this.timerText.setFontSize(52).setText(`ROUND ${this.round} DONE`).setColor('#fff7df');
      } else {
        this.showResult();
      }
    }
  }

  // client: the host collected a pickup for a slime: play the same effect here
  coopCollect(m) {
    const items = this.powerUps.items;
    const i = items.findIndex((it) => it.id === m.id);
    if (i < 0) return;
    const item = items[i];
    items.splice(i, 1);
    this.powerUps.destroyItem(item, true);
    const s = this.slimes[m.slot];
    if (s) this.collectPickup(s, item, m.sc);
  }

  // client: a position snapshot arrived (the scores and the little events)
  coopSnapshot(m) {
    if (this.state !== 'launch') return;
    m.c.forEach((c, i) => { this.paint.counts[i] = c; });
    for (const e of m.e) {
      if (e[0] === 'b') this.events.emit('slime:bump', { a: e[1], b: e[2], strength: e[3], nx: e[4], ny: e[5] });
      else if (e[0] === 'w') this.events.emit('slime:wall', { index: e[1], nx: e[2], ny: e[3] });
      else if (e[0] === 'h') this.events.emit('shield:hit', { strength: e[1] });
    }
  }

  // client: every frame
  clientUpdate(time, delta) {
    this.gameMs += delta;
    const dt = delta / 1000;
    const net = this.coopGame.net;
    if (this.state === 'planning') {
      const remaining = (this.planEndHost - net.hostNow()) / 1000;
      // the drag in progress is locked in just before the host closes planning
      if (remaining <= 0.12 && this.dragging) this.onPointerUp({ id: this.dragPointerId, x: this.finger.x, y: this.finger.y });
      this.showCountdown(Math.max(0.05, remaining));
    } else if (this.state === 'launch') {
      this.coopMove(dt);
    }
    this.coopWatch();
    const realDt = this.lastFxT == null ? 0 : Math.min(0.6, (time - this.lastFxT) / 1000);
    this.lastFxT = time;
    this.updateStripes(realDt);
    this.updateBlasts(realDt);
    if (this.winBlast) this.winBlast.update(Math.max(0, delta));
    this.blocky.redraw();
    this.smooth.redraw();
    this.watchGooQuality();
    this.drawScoreBar(dt);
    for (const s of this.slimes) s.sync(time, this.state !== 'launch');
    this.drawArrow();
    this.drawYou();
  }

  // client: put the slimes where the host's snapshots say (a moment ago, interpolated) and paint their path
  coopMove() {
    const pos = this.coopGame.positions();
    if (!pos) return;
    const P = SETTINGS.paint;
    const dtv = Math.max(0.001, this.game.loop.delta / 1000);
    this.slimes.forEach((s, i) => {
      const p = pos[i];
      if (!p) return;
      const vx = (p[0] - s.x) / dtv;
      const vy = (p[1] - s.y) / dtv;
      s.body.reset(p[0], p[1]);
      s.body.setVelocity(vx, vy); // (only for the squash and stretch: nothing moves by physics here)
      if (Math.hypot(p[0] - s.prev.x, p[1] - s.prev.y) > 0.01) {
        const flipped = this.blocky.paintSegment(i, s.prev.x, s.prev.y, p[0], p[1], this.blockyRadius(s.paintRadiusScale));
        const cells = this.smooth.paintSegment(i, s.prev.x, s.prev.y, p[0], p[1], s.paintRadiusScale);
        if (flipped.length || cells) this.events.emit('slime:paint', { index: i });
        if (this.mode === 'blocky') {
          for (const t of flipped) { const c = this.blocky.tileCenter(t.col, t.row); this.splash.pop(c.x, c.y, s.color); }
        } else {
          s.splashAcc += cells;
          if (s.splashAcc >= P.smooth.splashEveryCells) { s.splashAcc = 0; this.splash.pop(p[0], p[1], s.color); }
        }
      }
      s.prev.x = p[0];
      s.prev.y = p[1];
    });
  }

  // client: is the host still there? ("Reconnecting..." after a few seconds of silence, then give up)
  coopWatch() {
    if (this.state === 'dead') return;
    const C = SETTINGS.coop;
    const now = performance.now();
    const gap = now - this.coopGame.net.lastRx;
    let text = '';
    if (this.hostHidden && now - this.hostHiddenAt > C.hostHiddenWarnMs) text = C.texts.hostHidden;
    else if (gap > C.reconnectingAfterMs) text = C.texts.reconnecting;
    if (gap > C.giveUpAfterMs && !this.hostHidden) { this.coopHostLeft(); return; }
    if (text) {
      if (!this.coopMsg) {
        this.coopMsg = this.add.text(SETTINGS.canvas.width / 2, 700, '', { fontFamily: FONT, fontStyle: 'bold', fontSize: '40px', color: '#fff8e0', stroke: '#4a2a10', strokeThickness: 9, align: 'center', wordWrap: { width: 600 } }).setOrigin(0.5).setDepth(90);
      }
      this.coopMsg.setText(text).setVisible(true);
    } else if (this.coopMsg) this.coopMsg.setVisible(false);
  }

  coopHostHidden(hidden) {
    this.hostHidden = hidden;
    this.hostHiddenAt = performance.now();
  }

  // client: the host is gone: end the match for everyone with a clear message and a Home button
  coopHostLeft() {
    if (this.state === 'dead') return;
    this.state = 'dead';
    const W = SETTINGS.canvas.width;
    const H = SETTINGS.canvas.height;
    if (this.coopMsg) this.coopMsg.setVisible(false);
    if (this.resultUi) { this.resultUi.forEach((o) => o.destroy()); this.resultUi = null; }
    const D = 200;
    this.add.rectangle(W / 2, H / 2, W * 5, H * 4, 0x3a2208, 0.7).setDepth(D).setInteractive();
    this.add.text(W / 2, 560, SETTINGS.coop.texts.hostLeft, { fontFamily: FONT, fontStyle: 'bold', fontSize: '52px', color: '#fff8e0', stroke: '#4a2a10', strokeThickness: 11, align: 'center', wordWrap: { width: 600 } }).setOrigin(0.5).setDepth(D + 1);
    const home = new PillButton(this, W / 2, 760, 330, 96, 'HOME', {
      colors: roleColors('green'), depth: D + 2, fontSize: 44, pxPerCssPx: 1 / VIEW.f, onClick: () => this.goHome(),
    });
    home.root.setDepth(D + 2);
  }

  // a small "YOU" pointer over your own slime during the first planning phase
  drawYou() {
    const show = this.round === 1 && this.state === 'planning' && !!this.slimes[this.human];
    if (!this.youG) {
      this.youG = this.add.graphics().setDepth(21);
      this.youText = this.add.text(0, 0, 'YOU', { fontFamily: FONT, fontStyle: 'bold', fontSize: '30px', color: '#fff8e0', stroke: '#4a2a10', strokeThickness: 7 }).setOrigin(0.5).setDepth(21);
    }
    this.youG.clear();
    this.youText.setVisible(show);
    if (!show) return;
    const s = this.slimes[this.human];
    const bob = Math.sin(this.time.now / 220) * 5;
    const x = s.x;
    const y = s.y - s.radius * 1.9 - 34 + bob;
    this.youText.setPosition(x, y - 18);
    this.youG.fillStyle(0x4a2a10, 1);
    this.youG.fillTriangle(x - 17, y - 2, x + 17, y - 2, x, y + 24);
    this.youG.fillStyle(0xfff8e0, 1);
    this.youG.fillTriangle(x - 12, y + 1, x + 12, y + 1, x, y + 17);
  }

  // Play again in co-op: back to the lobby (the host decides when to start the next match)
  coopBackToLobby() {
    if (this.leaving) return;
    this.leaving = true;
    const s = this.coopGame.session;
    s.reopenLobby();
    this.coopGame.destroy();
    const cam = this.cameras.main;
    const ms = SETTINGS.startScreen.transitionSeconds * 1000;
    let gone = false;
    const go = () => { if (!gone) { gone = true; this.leaving = false; this.scene.start('Start', { coopLobby: true }); } };
    cam.fadeEffect.reset();
    cam.fadeOut(ms, 0, 0, 0);
    cam.once('camerafadeoutcomplete', go);
    this.time.delayedCall(ms + 400, go);
  }

  // Home in co-op: leave the room (a joiner's slime becomes a bot; the host leaving ends the match for everyone)
  coopLeave() {
    if (!this.coopGame) return;
    const s = this.coopGame.session;
    this.coopGame.destroy();
    s.leave();
  }

  // the wooden top bar (round text, countdown, bars, chips, gear): hidden while the results are shown
  showTopBar(v) {
    if (!SETTINGS.polish2.results.hideTopBar) return;
    const showScore = SETTINGS.hud.showLiveScore;
    this.arena.sign.setVisible(v);
    [this.roundText, this.timerText, this.timerBar].forEach((o) => o.setVisible(v));
    this.scoreBar.setVisible(v && showScore);
    this.chipG.forEach((o) => o.setVisible(v && showScore));
    this.chips.forEach((o) => o.setVisible(v && showScore));
    this.chipIcons.forEach((o) => { if (o) o.setVisible(v && showScore); });
    if (this.pauseBtn) {
      this.pauseBtn.root.setVisible(v);
      if (this.pauseBtn.zone.input) this.pauseBtn.zone.input.enabled = v;
    }
  }

  // one player's whole slime for a results row (the same body, accessory and face as in the colour grid)
  resultSlime(pal, happy) {
    const R = SETTINGS.polish2.results.slimeR;
    const body = `rs-body-${pal.id}`;
    const face = `rs-face-${pal.id}${happy ? '-happy' : ''}`;
    const k = SETTINGS.setupScreen.accessoryScale[pal.accessory] ?? 0.9;
    let size = Math.ceil(R * 2 + Math.ceil(R * 0.6) * 2);
    if (!this.textures.exists(body)) size = createSlimeTexture(this, body, pal.hex, R, [pal.accessory], 2, k);
    if (!this.textures.exists(face)) createFaceTexture(this, face, pal.hex, R, { expr: happy ? 'happy' : 'neutral', cheeks: !!happy }, 2);
    return { body, face, size };
  }

  // ═══ pause ═════════════════════════════════════════════════════════════════
  // A small round gear in the bottom-right corner (clear of the board and the scenery) pauses
  // the game and opens a panel with Music, Sound and Volume, plus Resume and Home.
  buildPause() {
    const S = SETTINGS;
    const PM = S.pauseMenu;
    const W = S.canvas.width;
    this.paused = false;
    createIconTexture(this, 'gm-icon-gear', 'gear', S.startScreen.gearButton.icon);
    // The gear lives INSIDE the top bar, in its own slot at the right end (placed by layoutHud); it is
    // never at the bottom of the screen, where the system bars are.
    const PF = S.phoneFix2.hud;
    const size = Math.round((PF.gearCssPx - 4) / VIEW.f);
    this.pauseBtn = new RoundButton(this, W - 60, 70, 'gm-gear', size, 'gm-icon-gear', {
      colors: roleColors('orange'),
      depth: 40, sinkPx: 4, pressScale: 0.92, minHitPx: PF.gearCssPx + 8, pxPerCssPx: 1 / VIEW.f, iconScale: 0.72,
      onClick: () => this.pauseGame(),
    });
    this.layoutHud();
    this.pauseMenu = new PauseMenu(this, { depth: 150, onResume: () => this.resumeGame(), onHome: () => this.homeFromPause() });
  }

  pauseGame() {
    if (this.coop) { if (!this.leaving) this.pauseMenu.open(); return; } // co-op: sound controls only, the game keeps running
    if (this.paused || this.leaving || this.state === 'over') return;
    this.paused = true;
    this.physics.pause();
    // a drag in progress is dropped (the aim stays as it was before the drag)
    this.dragging = false;
    this.currentDrag = null;
    this.pauseMenu.open();
  }

  // The game clock (gameMs) only runs while the game is not paused, so the planning timer,
  // the reveal and the summary carry on exactly where they stopped.
  resumeGame() {
    if (this.coop) { this.pauseMenu.close(); return; }
    if (!this.paused) { this.pauseMenu.close(); return; }
    this.lastFxT = null;
    this.paused = false;
    this.physics.resume();
    this.pauseMenu.close();
  }

  homeFromPause() {
    this.paused = false;
    if (this.coop) { this.pauseMenu.close(); this.goHome(); return; }
    this.physics.resume();
    this.pauseMenu.close();
    this.goHome();
  }

  titleKey(title) {
    return titleKey(title);
  }

  // The slow-to-draw parts of the result screen are normally built ahead of time (see
  // prebuild.js); this makes whatever is still missing.
  prebuildResultArt() {
    for (const _ of resultArtSteps(this, this.playerCount));
  }

  // The result banner: chunky gold lettering in the logo style that pops in, with a glossy
  // shine that sweeps across it now and then. A draw gets a calm banner and a strip split
  // between the tied colours.
  resultTitle(add, title, x, y, depth, leaders) {
    const R = SETTINGS.artPass.result;
    const line = buildChunkyLine(this, this.titleKey(title), title, {
      fontPx: 60, fill: [0xfff1c9, 0xffd97a], outline: SETTINGS.artPass.logo.extrudeColor, innerOutline: 0x8b5a2b, outlineRatio: 0.1,
    });
    const k = 1 / CHUNKY_SCALE;
    const img = add(this.add.image(x, y, line.key).setDepth(depth).setScale(k * 0.7).setAlpha(0));
    this.tweens.add({ targets: img, scale: k, alpha: 1, duration: 360, ease: 'Back.Out' });
    const shine = add(this.add.image(x, y, line.shineKey).setDepth(depth + 0.1).setScale(k).setAlpha(0.85));
    const W2 = line.w * CHUNKY_SCALE;
    const H2 = line.h * CHUNKY_SCALE;
    const cw = W2 * 0.2;
    const proxy = { u: 0 };
    const tw = this.tweens.add({
      targets: proxy, u: { from: 0, to: 1 }, duration: R.shineSeconds * 1000, delay: 700, repeat: -1, repeatDelay: R.shineEverySeconds * 1000,
      onUpdate: () => {
        if (!shine.active) { tw.remove(); return; }
        const left = Math.max(0, proxy.u * (W2 + cw) - cw);
        const right = Math.min(W2, proxy.u * (W2 + cw));
        if (right - left < 2) shine.setVisible(false);
        else shine.setVisible(true).setCrop(left, 0, right - left, H2);
      },
    });
    shine.setVisible(false);
    if (leaders) {
      // a draw: one calm strip, split between the colours that tied
      const g = add(this.add.graphics().setDepth(depth));
      const w = 300;
      const seg = w / leaders.length;
      leaders.forEach((idx, i) => {
        g.fillStyle(SETTINGS.colors.players[idx], 1);
        g.fillRoundedRect(x - w / 2 + i * seg, y + 52, seg + (i < leaders.length - 1 ? 2 : 0), 14, {
          tl: i === 0 ? 7 : 0, bl: i === 0 ? 7 : 0, tr: i === leaders.length - 1 ? 7 : 0, br: i === leaders.length - 1 ? 7 : 0,
        });
      });
      g.fillStyle(0xffffff, 0.35);
      g.fillRoundedRect(x - w / 2 + 4, y + 54, w - 8, 4, 2);
    }
  }

  // Small confetti in the player colours that falls once (about two seconds): cheap
  // rectangles that fall, sway and spin, then remove themselves.
  confetti(add, depth) {
    const R = SETTINGS.artPass.result;
    const W = SETTINGS.canvas.width;
    const H = SETTINGS.canvas.height;
    const cols = [...SETTINGS.colors.players, 0xffd23d];
    for (let i = 0; i < R.confettiCount; i++) {
      const w = 9 + Math.random() * 8;
      const r = add(this.add.rectangle(Math.random() * W, -30 - Math.random() * 160, w, w * 0.55, cols[i % cols.length]).setDepth(depth).setRotation(Math.random() * 3));
      const dur = R.confettiSeconds * 1000 * (0.75 + Math.random() * 0.4);
      this.tweens.add({ targets: r, y: H + 40, duration: dur, delay: Math.random() * 350, ease: 'Sine.In', onComplete: () => r.destroy() });
      this.tweens.add({ targets: r, x: r.x + (Math.random() - 0.5) * 140, rotation: r.rotation + (Math.random() - 0.5) * 10, duration: dur, ease: 'Sine.InOut', yoyo: false });
    }
  }

  // Back to the start screen (fades out first).
  goHome() {
    if (this.leaving) return;
    this.leaving = true;
    if (this.coop) this.coopLeave(); // (Home leaves the room)
    const cam = this.cameras.main;
    const ms = SETTINGS.startScreen.transitionSeconds * 1000;
    let gone = false;
    const go = () => { if (!gone) { gone = true; this.leaving = false; this.scene.start('Start'); } };
    cam.fadeEffect.reset(); // (a fade-in still running would block the fade-out)
    cam.fadeOut(ms, 0, 0, 0);
    cam.once('camerafadeoutcomplete', go);
    this.time.delayedCall(ms + 400, go); // safety net: never get stuck here
  }

  // Chunky button. Returns the objects it created so they can be destroyed together.
  makeButton(cx, cy, w, h, label, color, depth, onClick) {
    const made = [];
    const g = this.add.graphics().setDepth(depth);
    made.push(g);
    const draw = (pressed) => {
      g.clear();
      const dy = pressed ? 4 : 0;
      g.fillStyle(0x000000, 0.22);
      g.fillRoundedRect(cx - w / 2, cy - h / 2 + 8, w, h, 28);
      g.fillStyle(Phaser.Display.Color.ValueToColor(color).darken(28).color, 1);
      g.fillRoundedRect(cx - w / 2, cy - h / 2 + 6 - (pressed ? 2 : 0), w, h, 28);
      g.fillStyle(color, 1);
      g.fillRoundedRect(cx - w / 2, cy - h / 2 + dy, w, h - 6, 28);
      g.fillStyle(0xffffff, 0.28);
      g.fillRoundedRect(cx - w / 2 + 12, cy - h / 2 + dy + 6, w - 24, 14, 7);
    };
    draw(false);
    const text = this.add
      .text(cx, cy - 2, label, {
        fontFamily: FONT, fontSize: '40px', fontStyle: 'bold', color: '#ffffff',
        stroke: '#00000044', strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setDepth(depth + 1);
    const zone = this.add.zone(cx, cy, w, h).setInteractive({ useHandCursor: true }).setDepth(depth + 2);
    zone.on('pointerdown', () => { draw(true); text.y += 4; sound.click(); });
    zone.on('pointerout', () => { draw(false); text.y = cy - 2; });
    zone.on('pointerup', () => { draw(false); text.y = cy - 2; onClick(); });
    made.push(text, zone);
    return made;
  }
}
