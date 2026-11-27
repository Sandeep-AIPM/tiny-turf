// ─────────────────────────────────────────────────────────────────────────────
// Tiny Turf – every tunable number lives here.
// ─────────────────────────────────────────────────────────────────────────────
import { loadJSON } from './storage.js';

export const SETTINGS = {
  // ── Canvas (portrait, logical pixels; scaled to fit the screen) ────────────
  canvas: {
    width: 720,
    height: 1400,          // taller than before to make room for the 20-row board
  },

  // ── Board ───────────────────────────────────────────────────────────────────
  board: {
    gridWidth: 16,         // tiles across
    gridHeight: 20,        // tiles down (16 wide x 20 tall)
    tilePx: 35,            // size of one tile in px (the same as it has always been)
    topY: 360,             // px from canvas top to the rim's outer edge
    rimThickness: 24,      // px, visual wall drawn OUTSIDE the playable grid
  },

  // ── Slime / physics ─────────────────────────────────────────────────────────
  slime: {
    radiusTiles: 0.8,      // THE slime size: radius as a fraction of one tile. The drawn
                           //   slime, its collision circle and its smooth-mode brush width
                           //   all follow this one number (rounded to whole pixels).
    startTileFromCorner: 2,// start on the CENTRE of the tile this many tiles in from the
                           //   corner along each axis (0 = the corner tile itself)
    mass: 1,               // slime weight when shoving each other
    shoveBounce: 0.9,      // how bouncy slime-vs-slime contact is (1 = fully elastic)
    // (slime looks: accessories, faces and expressions are under `slimeLooks` below)
  },

  // Three independent launch-feel dials. Tuned so that on a 16x16 board a slime
  // travels about 2 board widths at 100% power and about 1 at 50% (path length,
  // averaged over many angles), stopping after roughly 4.5 seconds at full power.
  physics: {
    maxLaunchSpeed: 1165,  // px/s at 100% power (retuned for the 16 x 20 board: about
                           //   2 board widths at 100% power and 1 at 50%)
    powerCurve: 1.1,       // launch speed = maxLaunchSpeed * power ^ powerCurve
                           //   1 = linear, above 1 = gentler at low power
    friction: 0.4,         // velocity multiplier per second while sliding
                           //   (lower = stops sooner, higher = glides further)
    wallSpeedLoss: 0.10,   // fraction of speed lost on EVERY rim hit (0 = none)
    stopSpeed: 14,         // px/s below which a slime counts as stopped

    // Slime-vs-slime collisions (a shield only means the shielded slime is not pushed
    // and keeps its own velocity; it never adds energy):
    //  - after a collision, no non-shielded slime may be faster than the two slimes'
    //    COMBINED speed just before it, less this fraction (energy lost on impact)
    collisionEnergyLoss: 0.1,
    //  - ...and no slime may leave a collision faster than this, whatever else happens
    collisionSpeedCap: 1400,  // px/s (launch top speed is 1175; a speed pickup can exceed it)
    //  - slimes still touching within this long of their last contact are one continuous
    //    contact: only the first impact bounces, so being pinned never pumps up speed
    collisionContactSeconds: 0.12,
    //  - a slime hitting a SHIELDED slime bounces as off a wall: it loses wallSpeedLoss of its
    //    speed (never gains any), and the shielded slime is never pushed or slowed. A slime
    //    that was resting is only knocked back by this much:
    shieldRestKnockback: 90,  // px/s
  },

  // ── Aiming ──────────────────────────────────────────────────────────────────
  aim: {
    maxDragLength: 280,    // px of drag that equals 100% power (arrow max length)
    dragThreshold: 0.04,   // fraction of maxDragLength; shorter drags = "no shot"
    invertAim: true,       // true: slingshot (pull back, shot goes the opposite way).
                           // false: the shot goes the way you drag.
  },

  // ── Match & round flow ──────────────────────────────────────────────────────
  match: {
    botCount: 1,           // bots in the match (0 to 3). Total players = 1 + botCount. The
                           //   player picker after Play sets this (and remembers the choice).
                           //   One per corner: you (green) bottom-left, then purple top-right,
                           //   blue top-left, orange bottom-right.
    humanPlayer: 0,        // which player the touch controls drive
  },

  rounds: {
    count: 3,
    planningSeconds: 5,        // exactly this long, no early start
    revealSeconds: 0.6,        // after planning, every slime's locked-in aim arrow flashes
                               //   for this long just before the launch (0 = skip the reveal)
    summarySeconds: 1.8,       // pause after a round to show the new scores
    maxLaunchSeconds: 12,      // safety: force-stop slimes if a launch runs this long
    minLaunchSeconds: 0.25,    // a launch lasts at least this long before stop checks
    urgentSeconds: 2,          // timer number turns urgent-coloured in the last N seconds
    // The timer bar fades smoothly through these colours as time runs out:
    // full time = first colour, no time left = last colour.
    timerBarColors: [0xfff3d1, 0xffd23a, 0xe8503a], // cream -> yellow -> red
  },

  // ── Painting ────────────────────────────────────────────────────────────────
  paint: {
    // Two paint modes, switchable with the toggle at the bottom of the screen.
    // Both are always tracked in parallel from the same slime paths, so switching
    // never breaks scoring: the live count and result screen read whichever mode is on.
    defaultMode: 'smooth',  // 'blocky' | 'smooth'. Every launch starts in smooth: a saved paint
                            //   style is ignored. The settings menu can switch to blocky for
                            //   that session only. (Also: ?paint=blocky in the URL.)

    // BLOCKY: a tile flips only when the slime's CENTRE is inside it, or within this
    // radius of the tile's centre. At about a third of a tile a normal shot paints a
    // one-tile-wide trail; a grown slime widens it (radius x its paint scale).
    radiusTiles: 0.33,
    sampleStepTiles: 0.25,  // spacing of samples along each step, so no tile is skipped

    // SMOOTH: plain sand floor, a continuous soft-edged brush stroke along the path,
    // and a hidden fine grid under it that is used only for counting.
    smooth: {
      fineGridSize: 64,       // hidden counting grid: this many cells ACROSS the board; the
                              //   rows follow the board's shape (64 x 80 for a 16 x 20 board)
      brushWidthVsSlime: 0.75,// stroke width (to its half-way edge) as a fraction of the
                              //   slime's diameter, so the brush grows with slime size
      edgeSoftness: 0.5,      // 0 = crisp edge, 1 = very soft
      textureScale: 1.5,      // paint canvas resolution vs the board (higher = sharper)
      splashEveryCells: 12,   // a splash pops each time this many fine cells change owner

      // (the sand floor itself is set in artPass.floor)
    },
  },

  // Splash: a quick pop in the player's colour when a tile flips, then it settles
  // into the flat tile. Splat shapes and droplets are drawn in code.
  splash: {
    popStartScale: 0.35,    // splat starts at this fraction of its size...
    popPeakScale: 1.0,      // ...pops out to this (1 = about 1.9 tiles across)...
    popMs: 120,             // ...in this long...
    fadeMs: 260,            // ...then fades into the flat tile over this long
    sizeTiles: 1.9,         // splat width in tiles at peak scale
    dropletCount: 3,
    dropletSizeTiles: 0.2,  // droplet diameter in tiles
    dropletDistanceMin: 0.7,// how far droplets fly, in tiles (random between)
    dropletDistanceMax: 1.5,
    dropletMs: 320,
  },

  // ── Score bar ───────────────────────────────────────────────────────────────
  hud: {
    showLiveScore: true,    // false hides the live percentages AND the bar during play
                            //   (the end screen still shows everything). This is the
                            //   "Show live score" switch in the settings menu, which
                            //   remembers it between sessions.
    scoreBarEaseSpeed: 10,  // how fast the bar segments slide to new widths
  },

  // ── Start screen ────────────────────────────────────────────────────────────
  // A layered desert scene, the logo, a hero slime, two peeking slimes, a big round play
  // button and a gear. Everything is drawn in code. Sizes are ratios of the screen width
  // (ratio 0.36 = 36% of the width) or height, so it scales to any phone.
  startScreen: {
    transitionSeconds: 0.35,   // fade between the start screen and the match
    safeMarginPx: 24,          // keep important things this far in, measured on a 390 px wide phone
    designWidth: 390,

    sky: { top: 0x4db0f2, middle: 0x8cd0fa, horizon: 0xd6f0ff },  // bright day, not a sunset
    clouds: { count: 5, bigCount: 2, speedPxPerSec: 4.5, alpha: 0.97, underside: 0xc3d3e6 },

    // How far each layer sways, in px (far layers move least), and how long one sway takes.
    parallax: { mesasSway: 6, towersSway: 10, dunesSway: 4, foregroundSway: 6, swaySeconds: 11 },

    mesas: { color: 0xf2b58a, farColor: 0xf7d3b5, haze: 0xfff4d2, hazeAlpha: 0.6 },
    towers: { lit: 0xf6a55e, side: 0xe8823f, shadow: 0xc25f2c, strata: 0xb85a28 },
    dunes: { colors: [0xf7d98f, 0xefc775, 0xe3b35e], ripple: 0xd1a050, ridge: 0xfff1bd },
    rocks: { light: 0xb5533a, dark: 0x8e3f2e },
    cactus: { body: 0x56b04c, shade: 0x2f7d3c, spike: 0xfff3c4, flower: 0xff5d78 },
    light: {
      glowColor: 0xfff0c0, glowAlpha: 0.2,   // soft warm glow from the upper left
      shadowAlpha: 0.2,                      // long shadows to the right of rocks and cacti
      dustCount: 14, dustSpeed: 9,           // slow drifting dust sparkles
    },

    logo: {
      widthRatio: 0.8,                       // 'Turf' width / screen width
      centerYRatio: 0.215,                   // logo centre height / screen height
      tinyWidthShare: 0.55,                  // 'Tiny' width as a share of the 'Turf' width
      turfFill: [0xfff1c9, 0xffd97a],        // cream, fading to gold at the bottom
      tinyFill: [0x2bb5a8, 0x0f7f77],        // teal, a bit darker so it reads over the clouds
      tinyOutlineRatio: 0.17,                // 'Tiny' gets a thicker outline than 'Turf' (outlineRatio)
      tinyTurfGapPx: 16,                     // clear space between the tail of 'Tiny' and the top of 'Turf'
      letterGapRatio: 0.034,                 // clear space between neighbouring outlines (x font size, about 5 % of the letter height)
      outline: 0x5a3318,                     // thick dark outer outline
      innerOutline: 0x8b5a2b,                // thin lighter inner outline
      outlineRatio: 0.1,                     // outer outline thickness / letter height
      bounceDegrees: 3,                      // each letter is turned up to +/- this much
      sizeJitter: 0.04,                      // ...and sized up to +/- this much
      dropSeconds: 0.7,                      // drop-in with squash and stretch
      breathAmount: 0.015, breathSeconds: 3, // idle breathing (+/- 1.5% over 3 s)
      shineMinSeconds: 5, shineMaxSeconds: 6,// a glossy shine sweeps across every 5 to 6 s
      perchedSlimeRatio: 0.26,               // little perched slimes: body width as a share of the Turf letter height
      perchedColors: [3, 1],                 // their colours (orange on the T, purple on the F)
      bounceEverySeconds: 4, bounceHeightPx: 10,  // a little wave of hops runs along the letters
      perchedHopEverySeconds: 3.2,           // the tiny slimes hop now and then
    },

    hero: {
      sizeRatio: 0.30,                       // hero slime width / screen width
      yRatio: 0.62,                          // height of its centre / screen height (clear space above the play button)
      colorIndex: 0,                         // 0 = the green player colour
      breathSeconds: 2.6, breathAmount: 0.035,
      blinkMinSeconds: 3, blinkMaxSeconds: 5,
      hopMinSeconds: 8, hopMaxSeconds: 12, hopHeightRatio: 0.2,  // hop height / hero height
      tapJumpHeightRatio: 0.32,
    },
    peekers: {
      sizeRatio: 0.14,                       // each peeking slime's width / screen width
      colorIndexes: [1, 2],                  // purple (the bot colour) and blue
      duckMinSeconds: 6, duckMaxSeconds: 9,  // they duck out of sight and pop back this often
      hideDepthRatio: 1.1,                   // how far they sink when ducking (x their height)
    },

    playButton: {
      sizeRatio: 0.28, centerYRatio: 0.84,   // diameter / width, centre height / height
      top: 0x5be388, main: 0x2fc768, rim: 0x1b8f47, base: 0x126b34,
      pulseSeconds: 1.2, pulseAmount: 0.06,  // gentle pulse, 1.00 to 1.06
      ringEverySeconds: 3.5,                 // a soft ring of light expands now and then
      sinkPx: 6, minHitPx: 64,               // press feedback; smallest touch size on a phone
    },
    gearButton: {
      sizeRatio: 0.14,                       // gear diameter / screen width (was 0.11)
      pressScale: 0.92, pressSinkPx: 8,      // a clear press: the whole button shrinks and sinks
      main: 0xff8a1f, top: 0xffb347, rim: 0x9a4a08, base: 0x6b3205, icon: 0xfff3d6,
      minHitPx: 64,
    },
  },

  // ── Player picker (shown after Play) ────────────────────────────────────────
  playerPicker: {
    title: 'How many players?',
    overlayAlpha: 0.2,         // a light dim over the desert scene
    // three wide pill buttons, all the same bright green (the same family as every button):
    // about 70 % of the screen width and 64 px tall on a 390 px phone, 18 px apart
    buttonWidth: 504, buttonHeight: 118, buttonGap: 33,
    titleY: 0.22,              // the title strip's centre, as a share of the screen height
    firstButtonY: 0.4,         // the first button's centre, as a share of the screen height
    backMarginPx: 30,          // the Back button's margin from the top-left corner (about 16 px)
    bounceSeconds: 0.4,        // the buttons slide up and bounce in one after another, then stay still
    slideSeconds: 0.22,
  },

  // ── Match screen: pause gear and pause panel ────────────────────────────────
  pauseMenu: {
    gearSizeRatio: 0.085,     // gear button diameter / screen width (small)
    gearMarginPx: 14,         // distance from the right edge, in px on a 390 px wide phone
    gearBottomPx: 58,         // distance from the bottom edge (same units): the bottom-right corner,
                              //   above the cacti and clear of the board and the scenery
    gearMinHitPx: 64,         // smallest touch size on a phone
    overlayAlpha: 0.35,
    slideSeconds: 0.22,
    sliderStep: 0.01,
  },

  // ── Settings menu ───────────────────────────────────────────────────────────
  settingsMenu: {
    overlayAlpha: 0.35,        // a light dim (about 35 % black), so the scene behind keeps its colour
    slideSeconds: 0.25,        // the panel slides up and scales in
    panel: { fill: 0xfff3d6, border: 0x8b5a2b, title: 0x8b5a2b, shadowAlpha: 0.3 },
    close: { main: 0xff6a3d, top: 0xff9468, rim: 0xb83a14, base: 0x7d2509 },
    pill: { selected: 0x2fc768, selectedTop: 0x5be388, selectedRim: 0x1b8f47, sand: 0xf2dca6, sandRim: 0xc9a05a, label: 0x6b4313 },
    // What each choice is the first time (or if saved choices cannot be read):
    defaults: { botLevel: 'medium', paintStyle: 'smooth', showLiveScore: true, musicOn: true, soundOn: true, playerCount: 2 },
    storageKey: 'tinyturf.settings',
  },

  // ── How-to-play hand ────────────────────────────────────────────────────────
  // A hint that teaches the slingshot pull without words: a hand pulls back, the slime
  // shows where it would go, and a short line of text says what to do. It shows during
  // the first planning phase of the first match on a device (and again after "Replay").
  tutorial: {
    // On the first match the five-second timer (and the bots) wait while the hint plays. The
    // timer starts at the player's first touch, or after the hint has looped `maxLoops`
    // times, whichever comes first. One loop is loopSeconds + pauseSeconds.
    maxLoops: 2,               // at least 1
    loopSeconds: 3.2, pauseSeconds: 0.8,
    fadeInSeconds: 0.4, dragSeconds: 1.0, ghostSeconds: 1.2, textSeconds: 0.6,
    stopFadeSeconds: 0.15,     // how fast it vanishes when the player touches the screen
    handOpacity: 0.85,
    handScale: 1.0,
    dragFractionOfBoardWidth: 0.33,  // how far the hand pulls back
    ghostLaunchTiles: 6,             // how far the ghost slime slides along the arrow
    ghostTrailAlpha: 0.35,
    text: 'Pull back, then let go.',
    textSizePx: 44,
    seenKey: 'tinyturf.tutorialSeen',
    replayKey: 'tinyturf.tutorialReplay',
  },

  // ── Slime looks (visual only; sizes, mass and speed are unchanged) ──────────
  slimeLooks: {
    accessoriesOn: true,
    // Accessories per player colour (green, purple, blue, orange). Any of:
    //   'sprout' | 'crystals' | 'horns' | 'leaves' | 'ears' | 'tophat' | 'flame'
    // (set before every match from the palette: each colour has its own accessory, see setupScreen.palette)
    accessories: [
      ['sprout'],
      ['flame'],
      ['crystals'],
      ['bunny'],
    ],
    accessoryScale: [0.95, 0.9, 0.9, 0.9], // 1 = as drawn; smaller keeps slimes tidy
    // Expressions: neutral, happy, surprised, dizzy, smug, sad (all just visuals)
    surprisedSeconds: 0.5,     // after being bumped
    dizzySeconds: 0.8,         // after a hard collision
    dizzyThreshold: 650,       // px/s: a bump closing faster than this counts as hard
    happyHoldSeconds: 0.35,    // stays happy this long after painting something
    blinkMinSeconds: 3, blinkMaxSeconds: 5, blinkSeconds: 0.12,
    blendSeconds: 0.1,         // expressions fade into each other this fast
    cheeks: true,              // faint rosy cheeks on happy and smug faces
  },

  // ── Sound ───────────────────────────────────────────────────────────────────
  // Everything is made in code with Web Audio (no audio files). Browsers only allow sound
  // after a tap, so audio starts at the first tap on the start screen (Play included).
  // All volumes are 0..1 and multiply: master x (music or sfx) x the effect's own volume.
  audio: {
    musicOn: true,            // the Music and Sound switches in the settings menu are saved
    soundOn: true,            //   between sessions (these two are the starting values)
    masterVolume: 0.8,        // everything
    musicVolume: 0.5,         // the music bus, at the start screen
    sfxVolume: 0.9,           // the sound-effects bus
    musicMatchFactor: 0.45,   // during a match the music is this much of its start-screen volume
    musicFadeInSeconds: 2.5,  // fade in when the music first starts
    musicFadeSeconds: 0.9,    // fade between start-screen and match loudness
    musicBpm: 92,             // calm, cheerful desert loop (8 bars, then it repeats)
    // each effect's own volume
    sfx: { click: 0.45, paint: 0.22, launch: 0.5, pickup: 0.55, shield: 0.8, roundStart: 0.45, win: 0.6, lose: 0.6 },
    paintMinGapMs: 55,        // paint pops are thinned out so a long trail is not a buzz
    // power-up pickup chime pitch (Hz): a different note per type
    pickupPitch: { shield: 523.25, speed: 659.25, arrow: 783.99, grow: 392.0, paintBucket: 880.0 },
  },

  // ── Performance ─────────────────────────────────────────────────────────────
  performance: {
    maxFrameMs: 40,   // the game never advances more than this in one frame (25 fps), so after a
                      //   hitch it carries on at normal speed instead of racing to catch up
  },

  // ── Art pass ────────────────────────────────────────────────────────────────
  // Everything visual from the art pass: glossy slime goo, the splash-shaped bucket, the
  // desert floor and scenery, the button family, slime/pickup/HUD/result polish. All
  // colours, sizes, counts, strengths and durations live here. Gameplay is not affected.
  artPass: {
    // One warm light from the upper left: highlights sit up-left, shade and shadow fall
    // down-right.
    light: { x: -0.62, y: -0.78 },

    // ── trail texture: flat paint with a LIGHT slime texture on top ──
    // The trails and the splash are flat, soft-edged colour. This adds only a barely visible
    // slimy texture inside the paint: faint soft sheen patches, a few tiny bubbles and a very
    // slight mottling. At a glance (or as a thumbnail) the trails still look flat.
    trailTexture: {
      strength: 0.5,                // 0..1. At 0 the paint is exactly the flat original.
      quality: 'high',              // 'high' | 'low'. Low drops the bubbles and the mottling.
      autoQualityMs: 24,            // drop to 'low' if the average frame time over autoQualitySeconds
      autoQualitySeconds: 2,        //   is above this many milliseconds
      sheenOpacity: 0.22,           // each sheen patch, at strength 1 (about 0.11 at the default 0.5)
      sheenLighten: 0.55,           // a lighter tint of the same colour (mixed toward white)
      sheenSize: [0.3, 0.6],        // patch size, as a share of the brush width
      sheenEveryWidths: 3,          // about one patch per this many brush widths of length
      bubbleOpacity: 0.4,           // at strength 1 (about 0.2 at the default)
      bubbleSize: [0.02, 0.05],     // as a share of the brush width
      bubbleEveryWidths: 8,         // about one bubble per this many brush widths
      mottling: 0.07,               // lightness variation inside the colour, at strength 1 (about 3.5 % by default)
      mottleSize: [0.25, 0.5],      // as a share of the brush width
      mottleEveryWidths: 1.2,
    },

    // ── paint-bucket splash (an irregular splat; same area as the old circle; flat paint) ──
    splash: {
      lobes: [5, 9],
      fingers: [2, 4],
      droplets: [4, 8],
      radiusNoise: 0.25,            // edge radius varies by about this much
      fingerLength: 1.4,            // fingers reach about this many times the base radius
      fingerWidth: [0.13, 0.2],     // finger width (radians of the splash)
      burstSeconds: 0.4,            // (the reveal itself runs for powerUps.bucketSpreadSeconds)
      // (the droplets fly out, land and fade; they are decoration and are not claimed)
      dropletRadiusPx: [3, 7],
      dropletLifeSeconds: 1.3,
      areaTolerance: 0.02,          // the splat's area matches the circle's within this share
    },

    // ── desert floor (smooth mode) ──
    floor: {
      sandA: 0xf6e3b0, sandB: 0xefd497,   // a touch lighter and calmer, so the paint stands out
      variation: 0.03,              // large soft colour variation
      blotches: 12,
      grainDots: 5200, grainAlpha: 0.03,
      rippleCount: 8, rippleAlpha: 0.04,   // long soft wind ripples, mostly diagonal
      pebbles: [10, 16], pebbleSizePx: [6, 12], pebbleAlpha: 0.42,
      pebbleKeepFromCornerTiles: 3.5, pebbleKeepFromCentreTiles: 3,
      rimInnerShadow: 0.2,          // soft shadow just inside the raised rim
      rimHighlight: 0.22,           // a soft top highlight on the rim (not a hard bright line)
      blockyGrainAlpha: 0.025,       // blocky mode keeps its checker and gets only the grain
    },

    // ── scenery behind and beside the board ──
    scenery: {
      skyTop: 0x4db0f2, skyMid: 0x8cd0fa, skyHorizon: 0xd6f0ff,
      skyHeight: 420,               // the sky fades into the desert at about this y
      mesaColor: 0xf2b58a, mesaHaze: 0xfff4d2, hazeStrength: 0.62,
      duneColors: [0xf3d99a, 0xedcb84, 0xe5bc70],
      duneTops: [330, 560, 800],    // y of each dune band's top, back to front
      shadowLength: 1.0, shadowAlpha: 0.4,   // multiplies the old prop shadows
      swayDegrees: 0.9, swaySeconds: 6.5,    // palms rock very gently
      clouds: 3, cloudDriftPx: 5, cloudAlpha: 0.9,
    },

    // ── the button family (Cut-the-Rope style) ──
    buttons: {
      baseRatio: 0.12,              // thick base, as a share of the button height
      pressSinkPx: 6,
      glossAlpha: 0.8,
      green:  { top: 0x5be388, main: 0x2fc768, rim: 0x1b8f47, base: 0x126b34 },
      orange: { top: 0xffb04f, main: 0xffa23f, rim: 0xb8620f, base: 0x8e4a0b },
      teal:   { top: 0x4ed8d0, main: 0x2fbfb0, rim: 0x16968a, base: 0x0e6f66 },
      red:    { top: 0xff7a5c, main: 0xf2523a, rim: 0xb02c1a, base: 0x80200f },
      minTapPx: 44,
      homeSize: 96,                 // the round Home button: about as tall as the Play Again button
    },

    // ── logo ──
    logo: {
      extrude: 0.08,                // extruded base, as a share of the letter height
      extrudeColor: 0x5a3318,
      tinyFill: [0x2fbfb0, 0x16968a],
    },

    // ── slimes ──
    slimeLook: {
      topLight: 0.42,               // lighter top band
      bottomShade: 0.34,            // darker bottom band
      rimLight: 0.7,                // bright rim along the upper-left edge
      innerGlow: 0.2,
      cheekAlpha: 0.5,
      stretchAmount: 0.12,          // stretch along the velocity when fast (share)
      stretchSpeed: 900,            // the speed (px/s) that gives the full stretch
      squashAmount: 0.2, squashSeconds: 0.15,   // on a bump or a wall bounce
      wobbleSeconds: 0.4,           // a tiny wobble when it stops
      eyeHighlights: [0.34, 0.15],  // big and small eye highlights (share of the eye size)
    },

    // ── pickups ──
    pickups: {
      bobPx: 3, bobSeconds: 1.4,
      glowAlpha: 0.5, glowColor: 0xfff3d2,
      sparkleEverySeconds: 1.8,
      ringBurstRadiusTiles: 2.2, ringBurstSeconds: 0.45, burstSparkles: 7,
    },

    // ── HUD and menus ──
    hud: {
      outlineThickness: 10,
      glossStrength: 0.45,
      panelBorder: 0x8b5a2b, panelFill: 0xfff3d6,
      countdownPopScale: 1.28, countdownPopSeconds: 0.22,
      timerPulseSeconds: 2,         // the countdown number pulses in the last seconds
    },

    // ── result screen ──
    result: {
      confettiCount: 46, confettiSeconds: 2.0,
      shineSeconds: 1.1, shineEverySeconds: 3.2,
      previewScale: 0.2,            // mini picture of the final board
    },

    // ── small extras (P3) ──
    extras: {
      vignetteAlpha: 0.18,
    },
  },

  // ── Polish pass ─────────────────────────────────────────────────────────────
  // The match screen as a top-down sand arena, bigger pickups, the Home button, the logo intro,
  // the drag and bump sounds, and the win blast. Visual and sound only: gameplay is untouched.
  polishPass: {
    // ── the arena: the board is a panel inside a bigger desert ground, seen from above ──
    arena: {
      // the board's wall: a raised sandstone wall seen from above
      wallTop: 0xf3d8a0, wallFace: 0xb98a4c,
      wallFaceDepth: 8,             // the visible outer face, px
      wallShadow: 0.38,             // soft shadow on the ground to the lower right
      innerShadow: 0.3,             // soft shadow onto the board floor along the top and left
      cornerBlocks: true,
      // the prop shadows (long, soft, toward the lower right)
      propShadowAlpha: 0.34, propShadowLength: 1.0,
      // the outer ring kept clear of props, in px (around the board and its wall)
      clearMargin: 18,
    },

    // every pickup's visual size (icon, shadow, glow ring, sparkle and the badge chips above
    // slimes) times this. Collection, spacing, counts and effects are unchanged.
    pickupScale: 1.15,

    // the round Home button's icon
    homeButton: {
      iconRatio: 0.55,              // icon size, as a share of the button height
      white: 0xffffff,
      outline: 0x0e6f66,            // one thin dark-teal outline
      innerShadow: 0.3,             // the soft darker teal at the lower right of the icon
    },

    // the logo's letters drop in only the first time per page load (kept in memory, not saved)
    intro: {
      firstLaunchOnly: true,
      returnFadeSeconds: 0.2,       // the start screen appears with a quick fade when you come back
    },

    // the drag creak, the release snap and the bump boing-thud
    sound: {
      bumpVolume: 0.5,
      bumpPitchStart: 240, bumpPitchEnd: 110, bumpMs: 120,
      bumpPitchPerColour: 0.045,    // each colour is a few percent higher than the last
      bumpPitchWithSpeed: 0.25,     // a harder bump is a little higher
      bumpMinSpeed: 90,             // below this impact speed (px/s) it is silent
      bumpFullSpeed: 700,           // the impact speed that gives the full volume
      bumpMinGapMs: 80,             // at most one per colliding pair per this long
      bumpMaxAtOnce: 4,
      bumpShieldFactor: 0.3,        // a bump with a shield is only this loud (the shield thud plays too)
    },
    // the neutral (resting) slime face
    neutralFace: {
      eyeOpenness: 1,               // 1 = wide open round eyes, the whole white showing
    },
  },

  // ── Fix pass 2 ──────────────────────────────────────────────────────────────
  // The slingshot drag sound, the top HUD, the arena ground and props, the rounds picker and the
  // clearer selected state, and the visible win cannons. Looks and sound only; the one new
  // choice (3 or 5 rounds) just sets the existing rounds.count.
  fixPass2: {
    // ── the top HUD ──
    hud: {
      // the wooden sign behind the round banner, the timer, the score bar and the percentages
      panel: {
        top: 16, height: 322, sidePad: 20,            // px (sidePad: beyond the board's width on each side)
        radius: 18,
        fillTop: 0xffe9b8, fillBottom: 0xf2c477,
        border: 0x8b5a2b, borderWidth: 4, innerLine: 0xc58b4a, innerLineWidth: 2,
        shadowAlpha: 0.3, shadowOffset: 9,
        highlightAlpha: 0.55,                         // a light line along the top edge
        topBand: 0xb9803f, topBandHeight: 9,          // a slightly darker band at the very top
        rivets: true, rivetColor: 0xe0ac62, rivetRim: 0x6b4313, rivetRadius: 4.5,
      },
      // vertical positions (centres, px). The gaps between neighbours are at least 10 px.
      roundY: 68, numberY: 142, timerBarY: 206, timerBarH: 20, scoreBarY: 246, scoreBarH: 36, chipsY: 298, chipH: 36, chipGap: 8,
      text: { color: '#4A2A10', outline: '#FFF1CF', outlineThickness: 3 },
      // the two bars' track: dark warm brown with an inner shadow and a thin rim
      track: { color: 0x9a6a33, rim: 0x6b4313, innerShadow: 0.4 },
      // the percentage chips: the player's colour (a darker rim), white bold text with a dark outline
      chip: {
        textColor: '#ffffff', textOutline: '#2f1a08', textOutlinePx: 4,
        fontPx: [28, 24],           // for 2 to 3 players, and for 4 players (the chip text may shrink to minFontPx)
        minFontPx: 24, padPx: 8,
        uncoveredFill: 0xfff3d6, uncoveredRim: 0xc9a05a, uncoveredText: '#6b4313',
      },
    },

    // ── the arena ground: darker and warmer than the board, still sand ──
    ground: {
      base: 0xddb874, edge: 0xc99b58, vignette: 0xb98443,   // base in the middle, edge toward the corners, vignette at the screen edges
      vignetteStrength: 0.85,
      blotchCount: 44, blotchStrength: 0.065,               // big soft lighter and darker patches (about 5-8 % variation)
      rippleColor: 0xc49650, rippleAlpha: 0.35, rippleCount: 12,
      grainDots: 7000, grainAlpha: 0.05,
      pebbles: 30, grassTufts: 8,
      packedPatches: 7, dustyPatches: 6,                    // a few darker packed-sand and lighter dusty patches
    },

    // ── the props: random, asymmetric, pushed in from the screen edges ──
    props: {
      shadowAlpha: 0.34,
      offsetPx: 6, scaleJitter: 0.08, rotationDegrees: 12,   // small random changes added to the chosen layout
      // the clear radius of each type at scale 1 (used to keep every prop off the board, HUD, text and gear)
      radius: { palm: 100, cactus: 40, tallcactus: 62, rock: 66, bush: 46, tuft: 24 },
      gearClear: [-99999, -99999, -99998, -99998],                     // the pause gear's area, kept clear
      textClear: [90, 1160, 630, 1232],                     // the bottom hint text's area, kept clear
      // hand-tuned layouts; one is picked at random each match. Every one differs left to right, top to bottom.
      layouts: [
        // A
        [
          { type: 'rock', x: 6, y: 62, scale: 0.5, variant: 0 }, { type: 'rock', x: 712, y: 92, scale: 0.45, variant: 1 },
          { type: 'palm', x: 6, y: 470, scale: 0.32, variant: 0 }, { type: 'palm', x: 4, y: 545, scale: 0.26, variant: 1 },
          { type: 'cactus', x: 14, y: 700, scale: 0.5, variant: 0 }, { type: 'rock', x: 2, y: 860, scale: 0.4, variant: 2 },
          { type: 'tuft', x: 14, y: 960, scale: 0.9, variant: 0 },
          { type: 'rock', x: 714, y: 520, scale: 0.45, variant: 2 }, { type: 'palm', x: 714, y: 700, scale: 0.3, variant: 1 },
          { type: 'tallcactus', x: 712, y: 900, scale: 0.28, variant: 0 }, { type: 'bush', x: 706, y: 1010, scale: 0.5, variant: 0 },
          { type: 'palm', x: 95, y: 1320, scale: 0.62, variant: 0 }, { type: 'palm', x: 190, y: 1352, scale: 0.46, variant: 1 },
          { type: 'palm', x: 40, y: 1250, scale: 0.4, variant: 2 }, { type: 'cactus', x: 280, y: 1350, scale: 0.8, variant: 1 },
          { type: 'rock', x: -10, y: 1390, scale: 0.9, variant: 1 }, { type: 'bush', x: 345, y: 1300, scale: 0.7, variant: 0 },
          { type: 'tuft', x: 240, y: 1262, scale: 0.9, variant: 0 }, { type: 'tallcactus', x: 470, y: 1330, scale: 0.55, variant: 0 },
          { type: 'rock', x: 560, y: 1355, scale: 0.5, variant: 2 }, { type: 'bush', x: 420, y: 1385, scale: 0.6, variant: 1 },
          { type: 'palm', x: 660, y: 1385, scale: 0.4, variant: 2 },
        ],
        // B
        [
          { type: 'palm', x: 4, y: 70, scale: 0.34, variant: 1 }, { type: 'rock', x: 714, y: 50, scale: 0.4, variant: 0 },
          { type: 'rock', x: 2, y: 440, scale: 0.5, variant: 1 }, { type: 'palm', x: 8, y: 560, scale: 0.3, variant: 0 },
          { type: 'palm', x: 2, y: 620, scale: 0.24, variant: 2 }, { type: 'palm', x: 10, y: 690, scale: 0.28, variant: 1 },
          { type: 'tuft', x: 14, y: 800, scale: 0.8, variant: 0 }, { type: 'bush', x: 6, y: 880, scale: 0.5, variant: 1 },
          { type: 'cactus', x: 12, y: 1000, scale: 0.45, variant: 1 },
          { type: 'palm', x: 712, y: 430, scale: 0.3, variant: 2 }, { type: 'tallcactus', x: 714, y: 560, scale: 0.3, variant: 0 },
          { type: 'rock', x: 716, y: 700, scale: 0.4, variant: 2 }, { type: 'cactus', x: 708, y: 820, scale: 0.5, variant: 0 },
          { type: 'palm', x: 714, y: 920, scale: 0.28, variant: 1 }, { type: 'palm', x: 712, y: 990, scale: 0.22, variant: 0 },
          { type: 'tuft', x: 706, y: 1070, scale: 0.8, variant: 0 },
          { type: 'palm', x: 600, y: 1385, scale: 0.55, variant: 0 }, { type: 'palm', x: 520, y: 1340, scale: 0.42, variant: 2 },
          { type: 'rock', x: 400, y: 1340, scale: 0.6, variant: 2 }, { type: 'rock', x: 330, y: 1380, scale: 0.4, variant: 0 },
          { type: 'cactus', x: 120, y: 1320, scale: 0.7, variant: 0 }, { type: 'cactus', x: 180, y: 1360, scale: 0.5, variant: 1 },
          { type: 'tallcactus', x: 40, y: 1300, scale: 0.5, variant: 0 }, { type: 'bush', x: 260, y: 1310, scale: 0.6, variant: 1 },
          { type: 'tuft', x: 470, y: 1264, scale: 0.9, variant: 0 }, { type: 'tuft', x: 80, y: 1230, scale: 0.8, variant: 0 },
        ],
        // C
        [
          { type: 'cactus', x: 8, y: 60, scale: 0.5, variant: 0 }, { type: 'rock', x: 716, y: 70, scale: 0.42, variant: 0 },
          { type: 'palm', x: 8, y: 200, scale: 0.28, variant: 2 },
          { type: 'palm', x: 4, y: 455, scale: 0.3, variant: 1 }, { type: 'cactus', x: 10, y: 540, scale: 0.45, variant: 0 },
          { type: 'cactus', x: 6, y: 600, scale: 0.35, variant: 1 }, { type: 'rock', x: 4, y: 740, scale: 0.5, variant: 0 },
          { type: 'tuft', x: 14, y: 880, scale: 0.8, variant: 0 }, { type: 'palm', x: 8, y: 960, scale: 0.3, variant: 2 },
          { type: 'bush', x: 10, y: 1060, scale: 0.5, variant: 0 },
          { type: 'rock', x: 716, y: 440, scale: 0.5, variant: 2 }, { type: 'palm', x: 716, y: 560, scale: 0.3, variant: 0 },
          { type: 'palm', x: 720, y: 640, scale: 0.28, variant: 1 }, { type: 'palm', x: 712, y: 720, scale: 0.24, variant: 2 },
          { type: 'bush', x: 706, y: 820, scale: 0.5, variant: 1 }, { type: 'tallcactus', x: 714, y: 930, scale: 0.3, variant: 0 },
          { type: 'rock', x: 716, y: 1040, scale: 0.45, variant: 1 },
          { type: 'rock', x: 60, y: 1350, scale: 0.9, variant: 1 }, { type: 'rock', x: 150, y: 1385, scale: 0.55, variant: 0 },
          { type: 'palm', x: 240, y: 1330, scale: 0.55, variant: 2 }, { type: 'palm', x: 320, y: 1370, scale: 0.4, variant: 0 },
          { type: 'cactus', x: 400, y: 1340, scale: 0.7, variant: 1 }, { type: 'bush', x: 470, y: 1385, scale: 0.6, variant: 0 },
          { type: 'tallcactus', x: 540, y: 1320, scale: 0.5, variant: 0 }, { type: 'rock', x: 600, y: 1380, scale: 0.5, variant: 2 },
          { type: 'cactus', x: 680, y: 1380, scale: 0.6, variant: 0 }, { type: 'tuft', x: 70, y: 1240, scale: 0.9, variant: 0 },
          { type: 'tuft', x: 480, y: 1264, scale: 0.8, variant: 0 },
        ],
        // D
        [
          { type: 'palm', x: 4, y: 80, scale: 0.3, variant: 0 }, { type: 'bush', x: 714, y: 70, scale: 0.5, variant: 0 },
          { type: 'tuft', x: 20, y: 250, scale: 0.7, variant: 0 },
          { type: 'rock', x: 2, y: 430, scale: 0.45, variant: 2 }, { type: 'tuft', x: 18, y: 520, scale: 0.8, variant: 0 },
          { type: 'palm', x: 6, y: 640, scale: 0.32, variant: 2 }, { type: 'palm', x: 2, y: 710, scale: 0.25, variant: 0 },
          { type: 'cactus', x: 12, y: 830, scale: 0.5, variant: 1 }, { type: 'rock', x: 4, y: 950, scale: 0.42, variant: 0 },
          { type: 'bush', x: 10, y: 1060, scale: 0.5, variant: 1 },
          { type: 'palm', x: 714, y: 470, scale: 0.3, variant: 0 }, { type: 'palm', x: 716, y: 540, scale: 0.24, variant: 1 },
          { type: 'rock', x: 712, y: 650, scale: 0.42, variant: 1 }, { type: 'tuft', x: 706, y: 740, scale: 0.8, variant: 0 },
          { type: 'tallcactus', x: 714, y: 840, scale: 0.32, variant: 0 }, { type: 'cactus', x: 708, y: 960, scale: 0.5, variant: 1 },
          { type: 'palm', x: 714, y: 1060, scale: 0.28, variant: 2 },
          { type: 'palm', x: 70, y: 1290, scale: 0.5, variant: 1 }, { type: 'palm', x: 150, y: 1350, scale: 0.58, variant: 0 },
          { type: 'palm', x: 30, y: 1370, scale: 0.38, variant: 2 }, { type: 'cactus', x: 250, y: 1320, scale: 0.6, variant: 0 },
          { type: 'rock', x: 330, y: 1370, scale: 0.6, variant: 0 }, { type: 'bush', x: 400, y: 1320, scale: 0.6, variant: 0 },
          { type: 'tallcactus', x: 450, y: 1350, scale: 0.45, variant: 0 }, { type: 'cactus', x: 520, y: 1380, scale: 0.5, variant: 1 },
          { type: 'rock', x: 585, y: 1374, scale: 0.55, variant: 1 }, { type: 'palm', x: 680, y: 1385, scale: 0.4, variant: 0 },
        ],
      ],
    },

    // ── the rounds picker (after the player picker) ──
    rounds: {
      title: 'How many rounds?',
      options: [3, 5], default: 3,
      labels: { 3: { text: '3 Rounds', sub: 'Quick' }, 5: { text: '5 Rounds', sub: 'Long' } },
      colors: { top: 0x6fc3f5, main: 0x4aa8ec, rim: 0x2a7fc0, base: 0x1b5c94 },   // blue, Cut-the-Rope style
      subFontPx: 26,                  // the small second line on each button
    },

    // ── the selected button on both pickers: a cream-white border with a soft warm glow ──
    selected: {
      border: 0xfff8e0, borderWidth: 4,
      glowColor: 0xffc766, glowPx: 10, glowAlpha: 0.5,
      innerHighlightAlpha: 0.5,
    },
  },

  // ── Fix pass 3 ──────────────────────────────────────────────────────────────
  // The rubber-stretch drag sound and snap, softer UI/bump sounds behind a master compressor, and
  // the bigger win blast. Sound and visuals only; nothing here touches gameplay.
  fixPass3: {
    sound: {
      // ── drag: stretching thick rubber, tighter the further you pull (p = pull, 0..1) ──
      dragGain: 0.9,                // the whole drag voice (turn this down if it is too loud)
      smoothSeconds: 0.04,          // every parameter follows the finger with this time constant
      fadeInMs: 40, fadeOutMs: 80, stillMs: 100,   // fade in on the drag, fade out 80 ms after the finger has been still for 100 ms
      creak: {                      // the main layer: noise through a band-pass
        freqMin: 300, freqMax: 900, q: 6,
        flutterHz: 15, flutterDepth: 0.2,          // a slow amplitude flutter (never a pitch change)
        gainMax: 0.5,               // 0 at p=0 up to this at p=1
        makeup: 3,                  // a narrow band-pass is quiet; this brings it up to a clearly audible level
      },
      body: {                       // the weight underneath: a sine and a quiet triangle an octave up
        freqMin: 90, freqMax: 170, octaveLevel: 0.25, gainMax: 0.25, lowpass: 600,
      },
      ticks: {                      // tiny rubber ticks
        rateMin: 5, rateMax: 18, rateAtP: 0.1,     // per second: 5 at p=0.1 up to 18 at p=1
        jitter: 0.15, ms: 2, freq: 1500, level: 0.12,
      },
      // ── recorded slingshot sounds (src/assets/sfx): used for the drag and the release once they have
      //    loaded; the code-made creak and snap below are the fallback. Each recording has a stretch part
      //    (start = where playing begins; loop = the part that repeats while you keep pulling) and a
      //    release part [from, to], all in seconds. ──
      samples: {
        enabled: true,
        pick: 1,                    // which recording the drag uses: 1 or 2 (or 'random' for a different one each pull)
        // the drag plays the first second of the recording once, then HOLDS that sound (the last part, looped,
        // with its ends matched) for as long as you keep pulling
        rateMin: 1, rateMax: 1,     // playback speed (pitch): no pull -> full pull (1 and 1 = the sound as recorded)
        stretchGain: 2.0, gainAtZero: 0.7,   // the level, and its share at the smallest pull
        releaseSample: false,       // true = also play the recording's own release; false = the code-made snap
        releaseGain: 0.6, releaseGainMin: 0.5,   // (the recorded release's level, if used)
        variants: {
          1: { start: 0.05, loop: [0.72, 1.0], release: [1.74, 2.18] },
          2: { start: 0.06, loop: [0.72, 1.0], release: [1.66, 2.6] },
        },
      },
      // ── release: the slingshot snap (louder with a bigger pull) ──
      snap: {
        gainMin: 0.4, gainMax: 1.0, level: 0.5,
        burstMs: 25, burstFreq: 1200,
        sweepFrom: 400, sweepTo: 120, sweepMs: 140,
        thwipMs: 60, thwipHighpass: 2000,
      },
      // ── softer UI and bump sounds ──
      uiLowpass: 3500, uiLevel: 0.6,                 // click, picker, menu, result card, chimes: low-passed and 40 % quieter
      click: { from: 520, to: 380, ms: 70, level: 0.6 },   // a soft rounded pop (sine, no noise)
      bumpLowpass: 2500, bumpLevel: 0.7,             // the bump: low-passed and 30 % quieter
      minGapMs: 60,                 // at most one of the same sound per this long
      compressor: { threshold: -18, ratio: 4 },      // on the master output
      // ── the win blast's sounds ──
      blast: {
        level: 0.6, lowpass: 3500,
        popMs: 50, popFreq: 900, thumpFrom: 300, thumpTo: 80, thumpMs: 120,
        pings: [880, 1175, 1480, 1760], pingMs: 30, pingGapMs: 45, pingLevel: 0.25,
      },
    },

    // ── the win blast: two cannons at the screen edges fan up and in ──
    blast: {
      sideBlasts: true,             // switch the cannons on or off
      cannonHeight: 0.78,           // share of the screen height, at the left and right edges
      angleDegrees: [55, 125],      // the fan, from horizontal (90 = straight up; see foldOutward)
      foldOutward: true,            // angles that would lean off the screen are mirrored back inward
      speed: [700, 1300],           // px/s at a 1400 px tall screen (scaled with the screen height)
      gravity: 900, drag: 0.15,
      firstBurst: 60, laterBursts: 3, laterCount: 40, burstGapMs: 120,   // per cannon
      shapes: { confetti: 0.6, circle: 0.25, star: 0.15 },
      sizePx: [8, 18], lifeSeconds: [1.6, 2.4], fadeLast: 0.3, spinPerSecond: 9,
      gold: 0xffd84a,               // colours: the winner's, gold, white, then the other players'
      winnerShare: 0.3,             // the share of particles in the winner's colour
      poolSize: 420,                // never more than this many particles
      streamers: { perCannon: 12, lengthPx: 46, widthPx: 4, wobbleHz: 4, wobbleRad: 0.5 },
      flash: { ms: 150, scaleFrom: 0.5, scaleTo: 2.2, sizePx: 150, color: 0xfff1b0 },
      ring: { seconds: 0.4, scaleTo: 3, alphaFrom: 0.6, radiusPx: 40 },
      shake: { px: 6, ms: 180 },    // on the first burst only (skipped with reduce-motion)
      keepClearOfButtons: false,    // true = fade particles over the card's buttons, name and rows
      depthAboveCard: 10,           // drawn in front of the result card (and its buttons)
      slowFrameMs: 100,             // a frame slower than this thins the pool out
      softSparkles: 10,             // a bot win or a draw: a few slow soft sparkles, no blast
    },
  },

  // ── Phone fix 2 ─────────────────────────────────────────────────────────────
  // Fill the whole screen (the design area is fitted inside, never stretched; backgrounds and
  // props extend to every edge), the settings gear inside the top bar, more detail at the bottom,
  // readable hint text, and fullscreen. Looks and layout only; gameplay and sound design are untouched.
  phoneFix2: {
    view: {
      maxGamePx: 3600,              // the canvas is never wider or taller than this (game pixels)
      sandColor: '#c99b58',         // the page / frame colour: the ground's sand, so a stray edge never shows another colour
      bottomClearCssPx: 70,         // nothing you can tap in this much of the bottom of the screen
    },
    // the match ground is drawn this much (design px) beyond the 720 x 1400 area: at the sides, above, and below
    // (the match screen is pinned to the top of the screen, so the spare height on a tall phone is at the bottom)
    ground: { marginX: 480, marginTop: 120, marginBottom: 620 },
    // 'top' = the match screen (bar and board) sits at the top of the screen and the spare height goes to
    // the scenery at the bottom; 'center' = centred (the start screen and its pickers)
    layout: { match: 'top', menus: 'center', topGapCssPx: 0 },
    // floating labels (SPEED!, ARROW!, ...): dark outline, a shadow, and bigger text
    labels: { sizeScale: 1.15, outline: '#3a1f0c', outlinePx: 8, shadow: 'rgba(30,12,2,0.6)', shadowPx: 4 },
    // slimes at rest always have the open, friendly eyes (no blinking); the event faces (bump, happy, ...) are unchanged
    slimes: { blink: false },
    // extra props placed in the margins (outside the 720 x 1400 area) and in the bottom band
    props: {
      marginPer100kPx2: 1.1, marginMax: 46,   // how many extra props: per 100,000 design px^2 of margin, and at most this many
      bottomCount: 12,                        // extra small props in the band under the board
      bottomPer100px: 5, bottomMax: 40,       // ...plus this many for every 100 design px of spare height below the board area, at most this many in all
      bottomBandTop: 1226,                    // design y where that band starts
      minGapPx: 14,                           // clear space between any two props
      sizes: [0.3, 0.75],                     // scale range of the extra props
      types: ['palm', 'cactus', 'tallcactus', 'rock', 'bush', 'tuft', 'tuft', 'bush'],   // (tufts and bushes more often)
    },
    // detail drawn into the ground under the board (once, into the ground texture)
    bottomDetails: { y0: 1170, ripples: 14, footprints: 6, pebbles: 34, tufts: 14 },
    // the top bar (the wooden sign) with the settings gear at its right end
    hud: {
      sideMarginCssPx: 10,          // the bar stops this far from the screen edge (and from the notch)
      maxWidthPx: 780,              // the bar is never wider than this (design px), so it stays tidy on a wide window
      padPx: 20,                    // space inside the bar, left and right
      gearCssPx: 44,                // the gear's touch size (CSS px)
      gearGapCssPx: 8,              // space around the gear's slot
    },
    // the hint under the board and the power / angle readout while pulling
    text: {
      color: '#FFF8E0', outline: '#4A2A10', outlinePx: 3,
      shadow: 'rgba(40,20,5,0.55)',
      hintMinCssPx: 20, readoutMinCssPx: 18,
    },
    // fullscreen
    fullscreen: { default: true, hint: 'On iPhone: Share > Add to Home Screen to play fullscreen.' },
  },

  // ── Setup screen ────────────────────────────────────────────────────────────
  // Play -> player count -> SETUP (rounds + your colour) -> Ready -> match. The eight player colours
  // and their accessories live here; the old four colours are gone. Visual and set-up only.
  setupScreen: {
    title: 'Get ready',
    // Ordered light to dark, so players differ in lightness and not only in hue (colour-blind
    // friendly). `accessory` is each colour's second cue: worn by the slime, and shown beside its score.
    palette: [
      { id: 'pink',    name: 'Pink',    hex: 0xff9ec8, dark: 0xbd7594, accessory: 'bow' },
      { id: 'sky',     name: 'Sky',     hex: 0x7cc8f5, dark: 0x5c94b5, accessory: 'crystals' },
      { id: 'lime',    name: 'Lime',    hex: 0x9fdc2c, dark: 0x76a521, accessory: 'sprout' },
      { id: 'orange',  name: 'Orange',  hex: 0xf27a1a, dark: 0xb35b13, accessory: 'flame' },
      { id: 'purple',  name: 'Purple',  hex: 0xa06ae0, dark: 0x764ea6, accessory: 'bunny' },
      { id: 'crimson', name: 'Crimson', hex: 0xb8132f, dark: 0x890e22, accessory: 'sunglasses' },
      { id: 'navy',    name: 'Navy',    hex: 0x2a4a9e, dark: 0x1f3775, accessory: 'tophat' },
      { id: 'brown',   name: 'Brown',   hex: 0x4a2813, dark: 0x371d0e, accessory: 'acorn' },
    ],
    // the bots take the next free colours from this list (skipping yours)
    botPriority: ['orange', 'sky', 'purple', 'crimson', 'lime', 'pink', 'navy', 'brown'],
    // two warm colours of similar lightness are not put together when avoidable
    warm: ['pink', 'orange', 'crimson'], warmLightnessGap: 20,    // (lightness is CIE L*, 0..100)
    defaults: { rounds: 3, colour: 'lime' },
    accessoryScale: { bow: 0.95, crystals: 0.9, sprout: 0.95, flame: 0.9, bunny: 0.9, sunglasses: 0.95, tophat: 0.95, acorn: 0.95 },
    rounds: {
      options: [3, 5],
      labels: { 3: { text: '3 Rounds' }, 5: { text: '5 Rounds', sub: 'Chaotic' } },
      colors: { top: 0x6fc3f5, main: 0x4aa8ec, rim: 0x2a7fc0, base: 0x1b5c94 },   // blue
      subFontPx: 26,
    },
    layout: {
      titleY: 190, roundsY: 345, roundsW: 300, roundsH: 108, roundsGap: 28,
      gridTopY: 600, rowPitch: 270,          // the centre of the first row of slimes, and the distance to the second
      slimeWidthRatio: 0.18,                 // a slime's width, as a share of the screen width
      cellW: 168, cellH: 232,                // the selectable cell round each slime
      readyY: 1100, readyW: 540, readyH: 134,
      bounceSeconds: 0.35,
    },
    // the accessory icon beside each score (score chips and the result screen)
    icon: { px: 30, resultPx: 40, outline: 0xfff8e0, outlinePx: 3, renderPx: 96 },
  },

  // ── Polish 2: menu layout, the results screen, the Tiny word, the loading screen and the link card ──
  // (the loading screen itself is plain HTML/CSS in index.html so it shows before any code has loaded;
  // its fade-out time is here)
  polish2: {
    // menus: the content block is centred between the header and the bottom safe area, with a clear gap under the header
    layout: {
      centre: true,
      titleGapCssPx: 24,        // clear space between the header's title plaque and the first button
      joinUpperShare: 0.5,      // the room code box and Join stay above this share of the screen height (the keyboard needs the rest)
    },
    // the results screen: the old top bar is hidden; every row shows the player's whole slime, a bar and the share
    results: {
      hideTopBar: true,
      cardW: 560, headPx: 170, rowH: 112, rowPitch: 124, footPx: 150, buttonFromBottom: 82,
      slimeR: 40,               // the slime's body radius (about 50 % bigger than the old little face)
      nameFontPx: 32, pctFontPx: 46, barH: 22,
    },
    // the "Tiny" word on the start screen: as thick as "Turf"
    logo: { tinyWidthShare: 0.66, tinyOutlineRatio: 0.13, tinyFatRatio: 0.1 },
    // the loading screen fades into the home screen this long
    loading: { fadeMs: 500 },
  },

  // ── Menu fix: one header on every menu screen, one colour-slot look for the setup screen and the
  // co-op lobby, a calmer backdrop, and the menu health check (?debug=1) ────────────────────────
  menuFix: {
    // The Back button, the screen title and the settings gear: ONE place on every menu screen. Sizes are CSS px
    // (the same on every phone and window), measured from the real edges of the screen, inside the notch / safe area.
    // The Home screen's own gear uses the same numbers, so it never jumps when a menu opens.
    header: {
      buttonCssPx: 50,        // Back and gear: round, this wide
      marginCssPx: 12,        // from the top and from the left / right edge of the screen
      gapCssPx: 18,           // clear space between the header and the content below it
      minHitCssPx: 48,        // the touch area is never smaller than this
      titleHeightRatio: 1.3,  // the wooden title strip is this much taller than a button
      titleFontRatio: 0.46,   // the title's letter size, as a share of a button's size
      titleMinFontPx: 22,     // the title shrinks to fit between the two buttons, but not below this (design px)
    },
    // the calmer backdrop behind the setup screen and the lobby: a soft warm-grey wash over the desert
    backdrop: { color: 0x7a6a55, alpha: 0.66 },
    // the colour slots ("sockets") on the setup screen and in the lobby: solid warm sand, soft inner shadow
    socket: { face: 0xf0e0bb, rim: 0xc9ab74, lip: 0xe7d2a2, shade: 0x6b4718, radius: 30, takenTint: 0x8f897b, takenAlpha: 0.55 },
    grid: { cellW: 164, cellH: 188, gapX: 10, gapY: 18, slimeR: 50 },      // 4 x 2 slots (design px)
    // the buttons, the same size on the setup screen and in the lobby
    buttons: { roundsW: 280, roundsH: 84, readyW: 320, readyH: 108, pairGap: 24, totalW: 96, totalH: 60 },
    // vertical rhythm: blocks are stacked from the top of the content area; gaps grow (up to maxGap) on tall screens
    stack: { minGap: 12, maxGap: 44 },
    lobby: { panelW: 640, panelH: 196, slotW: 150, slotH: 80, slotGap: 14 },
    // (?debug=1) when a menu screen opens, warn about anything that is invisible, at zero scale or off the screen
    check: { on: true, edgePx: 60 },
  },

  // ── Local co-op ─────────────────────────────────────────────────────────────
  // Friends play one match together on the same Wi-Fi: one device hosts (and runs the whole game), the
  // others join with a QR code or a room code; bots fill the empty slots. Devices talk directly to each
  // other (WebRTC, through the free PeerJS cloud broker, which only introduces them). No paid server.
  coop: {
    snapshotHz: 20,               // how often the host sends the slimes' positions during a launch
    maxHumans: 4,
    roomCodeLength: 4,
    codeChars: 'ABCDEFGHJKMNPQRSTUVWXYZ23456789',   // no 0, O, 1, I or L
    joinTimeoutMs: 10000,         // give up connecting after this long
    clockSyncSamples: 5,          // ping rounds used to line a client's clock up with the host's
    hostHiddenWarnMs: 2000,       // tell the clients if the host's tab was hidden for more than this
    botTakeoverOnLeave: true,     // a player who leaves is replaced by a bot (same colour)
    signalling: {},               // PeerJS cloud (the default). Put { host, port, path, secure } here to use another broker
    iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }, { urls: 'stun:global.stun.twilio.com:3478' }],
    interpDelayMs: 100,           // clients draw the slimes this far behind the newest snapshot, so movement is smooth
    heartbeatMs: 1000,            // the host says "still here" this often when nothing else is being sent
    reconnectingAfterMs: 3000,    // a client shows "Reconnecting..." after this long with nothing from the host
    giveUpAfterMs: 10000,         // ...and gives up after this long
    pingEveryMs: 2000,
    lag: { delayMs: 150, lossPct: 5 },    // ?coopsim=lag on a client
    // (the lobby's layout is under menuFix: it shares its sizes with the setup screen)
    texts: {
      sameWifi: 'Everyone should be on the same Wi-Fi. Some public or school networks block device-to-device connections.',
      cantConnect: "Couldn't connect. Make sure everyone is on the same Wi-Fi and try again.",
      brokerDown: "Couldn't reach the matchmaking service. Check your connection and try again.",
      notFound: 'Room not found', full: 'Room is full', started: 'Match already started',
      hostLeft: 'The host left the game',
      reconnecting: 'Reconnecting...',
      hostHidden: 'The host paused the game (their tab is hidden)...',
    },
  },

  // ── Debug ───────────────────────────────────────────────────────────────────
  debug: {
    // One short console line each time a slime collides with a shielded slime (and when
    // the speed limits kick in), so the numbers can be checked. The last 100 entries are
    // also kept in window.__shieldLog.
    logShieldCollisions: true,
    // A line in the browser console (and window.__slowFrames) for every frame longer than
    // slowFrameMs: how long it took, which timed parts ran in it, and what the game was doing.
    logSlowFrames: true,
    slowFrameMs: 100,
  },

  // ── Desert scenery ──────────────────────────────────────────────────────────
  // Palms, cacti and rocks around the OUTSIDE of the board, drawn in code, each with a
  // soft shadow. Nothing is ever placed on the playable area. Positions are in canvas
  // pixels (720 x 1280); x, y is where the prop stands on the ground.
  // type: 'palm' | 'cactus' | 'saguaro' | 'rock'   variant picks a drawing (0, 1, 2)
  scenery: {
    enabled: true,
    shadowAlpha: 0.9,         // 0..1 strength of the soft ground shadows
    items: [
      // FEWER, BIGGER, GROUPED props that frame the board, like the start screen. They stand
      // outside the board, the HUD and the pause gear (and behind the board in depth).
      // left side: a palm group of three different heights (a rock tower stands behind it)
      { type: 'palm', x: -6, y: 790, scale: 0.78, variant: 0 },
      { type: 'palm', x: 14, y: 800, scale: 1.2, variant: 1 },
      { type: 'palm', x: 40, y: 812, scale: 0.9, variant: 0 },
      // right side: a palm group, mirrored and a little different
      { type: 'palm', x: 726, y: 700, scale: 0.8, variant: 1, flip: true },
      { type: 'palm', x: 706, y: 712, scale: 1.25, variant: 0, flip: true },
      { type: 'palm', x: 680, y: 722, scale: 0.88, variant: 1, flip: true },
      // lower left: two medium cacti with flowers and a flat rock
      { type: 'cactus', x: 76, y: 1262, scale: 0.95, variant: 0 },
      { type: 'cactus', x: 40, y: 1296, scale: 0.78, variant: 1 },
      { type: 'rock', x: 128, y: 1290, scale: 0.62, variant: 1 },
      // lower right: a cactus and a flat rock, kept clear of the pause gear
      { type: 'cactus', x: 566, y: 1340, scale: 0.9, variant: 0 },
      { type: 'rock', x: 628, y: 1366, scale: 0.6, variant: 2, flip: true },
      // foreground groups in the bottom corners, partly cropped by the screen edge
      { type: 'saguaro', x: 6, y: 1412, scale: 0.9, variant: 0 },
      { type: 'rock', x: 100, y: 1408, scale: 0.7, variant: 0 },
      { type: 'saguaro', x: 714, y: 1412, scale: 0.9, variant: 0, flip: true },
    ],
  },

  // ── Power-ups ───────────────────────────────────────────────────────────────
  // Pickups appear at the start of each planning phase (so you can see them while
  // aiming) and are collected by sliding over them. Effects apply the moment a
  // pickup is collected and last for the rest of that launch only.
  powerUps: {
    // How many pickups a round gets is random. Weights per player count (they need not add
    // up to 100): 2 players: 2 or 3 (about 40 / 60 %); 3 or 4 players: 2, 3 or 4 (about
    // 25 / 55 / 20 %). A round never has two of the same type, and the spacing and
    // corner-distance rules below always apply.
    countWeights: {
      2: { 2: 40, 3: 60 },
      3: { 2: 25, 3: 55, 4: 20 },
      4: { 2: 25, 3: 55, 4: 20 },
    },
    minSpacingTiles: 5.5,       // minimum distance between two pickups
    cornerClearanceTiles: 4,    // keep this far from all four corner start spots (shield, speed, arrow)
    // The rare types (grow, paint bucket) stay much farther from every slime's start
    // position, so nobody can grab them on the first move. A separate setting:
    rareTypes: ['grow', 'paintBucket'],
    rareCornerClearanceTiles: 6.5,
    slimeClearanceTiles: 2.5,   // ...and from wherever a slime is currently sitting
    wallMarginTiles: 1.5,       // ...and from the rim
    maxActivePerSlime: 2,       // a third pickup replaces the oldest active one
    // Weighted randomness: shield, speed and arrow are common; grow and paint bucket are
    // rare. A round never gets two pickups of the same type unless every type is
    // already in play (types are drawn without replacement).
    weights: { shield: 3, speed: 3, arrow: 3, grow: 1, paintBucket: 1 },

    sizeTiles: 1.6,             // drawn size of a pickup, in tiles
    collectOverlap: 0.5,        // 0..1 how far a slime must reach into a pickup to collect it

    growScales: [2, 2, 3],      // grow picks one of these at random: double or triple
    growMassExponent: 2,        // grown slime's mass = base mass x scale ^ this (shoves harder)
    paintBucketRadiusTiles: 3,  // radius of the paint bucket's circular splash
    speedMultiplier: 1.5,       // speed pickup multiplies the disc's current speed by this
    arrowStripeScale: 1,        // width of the arrow's stripe vs a normal trail
    arrowTravelSeconds: 0.5,    // the stripe paints outward over about this long
    bucketSpreadSeconds: 0.42,  // the bucket's paint spreads out to its radius over this long

    // A grown collector makes the bucket's splash and the arrow's stripe bigger:
    //   effect size = 1 + (slime scale - 1) x growEffectShare, never above growEffectMaxScale.
    // So with a share of 0.5, a x2 slime gives x1.5 and a x3 slime gives x2.
    growEffectShare: 0.5,
    growEffectMaxScale: 2,

    // Effect polish
    speedShakeMs: 150,          // screen shake when a speed pickup is collected
    speedShakeIntensity: 0.006, // (fraction of the screen; keep it small)
    shieldFlashMs: 260,         // how long the shield bubble flashes when hit
  },

  // ── Bots ────────────────────────────────────────────────────────────────────
  // Bots plan during the same five seconds as the player, with the same rules
  // (same drag-length cap, same power curve), and their aim is hidden from you.
  bots: {
    difficulty: 'medium',          // 'easy' | 'medium' | 'hard' for every bot...
    difficultyPerBot: [],          // ...or override per bot, e.g. ['hard', 'easy']
    debugShowTargets: false,       // true: draw each bot's chosen target during planning
                                   //   (also: add ?debug=1 to the page URL)

    // How a bot scores a candidate shot: the value of each tile it would flip.
    tileValue: { enemy: 1.5, unowned: 1.0 },
    thinkBudgetMs: 4,              // a bot works out its shot a few milliseconds per frame (all bots
                                   //   share this) instead of all at once, so no frame stalls
    candidateAngles: 36,           // directions a smart bot tries each round
    candidatePowers: [0.4, 0.55, 0.7, 0.85, 1.0],

    // What a power-up is worth to a bot, in tile-equivalents, when it decides whether a
    // shot that collects one is better. powerUpInterest (below) decides if it cares at all.
    powerUpValue: { grow: 10, speed: 6, shield: 6, arrow: 14, paintBucket: 16 },

    // The four dials, plus how long the bot "thinks" before committing.
    //   aimErrorDeg    spread (standard deviation, degrees) added to the angle
    //   smartTarget    0..1 chance of picking the shot that flips the most tiles
    //                  (otherwise it aims at a random tile)
    //   powerControl   0..1, how well the bot matches power to its target (1 = precise)
    //   powerUpInterest 0..1, the chance each round that the bot goes for a power-up on
    //                  purpose (0 = never, it may still grab one by accident)
    //   thinkMin/Max   random delay, in seconds after planning starts, before it commits
    presets: {
      easy:   { aimErrorDeg: 16, smartTarget: 0.0, powerControl: 0.35, powerUpInterest: 0.0, thinkMin: 1.5, thinkMax: 3.6 },
      medium: { aimErrorDeg: 8,  smartTarget: 0.5, powerControl: 0.7,  powerUpInterest: 0.5, thinkMin: 0.9, thinkMax: 2.8 },
      hard:   { aimErrorDeg: 3,  smartTarget: 1.0, powerControl: 0.92, powerUpInterest: 1.0, thinkMin: 0.5, thinkMax: 2.0 },
    },
  },

  // ── Colours ────────────────────────────────────────────────────────────────
  colors: {
    sandLight: 0xf8e8bb,
    sandDark: 0xf2dca6,
    gridLine: 0xb98d4a,
    gridLineAlpha: 0.14,
    rim: 0xd9b072,
    rimHighlight: 0xeacb92,
    rimShadow: 0xb98a4c,
    page: 0xeccb8a,
    // The colours of the (up to four) players in this match, by player slot: slot 0 is you, 1 to 3 the bots.
    // They are filled in from the eight-colour palette (setupScreen.palette) by src/palette.js before every
    // match, from your choice on the setup screen; everything else reads them from here. (These starting values
    // are the default: lime for you, then orange, sky blue and purple for the bots.)
    players: [0x9fdc2c, 0xf27a1a, 0x7cc8f5, 0xa06ae0],
    playerDark: [0x76a521, 0xb35b13, 0x5c94b5, 0x764ea6],   // each colour's darker shade (chips, rims)
    playerNames: ['Lime', 'Orange', 'Sky', 'Purple'],
    playerIds: ['lime', 'orange', 'sky', 'purple'],         // which palette colour each slot has
    scoreTrack: 0xe0c48a,
    // Main colour of each pickup. None may be a player colour.
    powerUps: {
      grow: 0x24d3bd,        // minty teal
      speed: 0x4639b8,       // deep indigo (with gold trim)
      shield: 0x2e3f94,      // navy (with cream quarters and a steel rim)
      paintBucket: 0xff4f9a, // hot pink paint
      arrow: 0xdc2f45,       // crimson
    },
  },
};

// The three choices in the settings menu are remembered between sessions. Read them at
// start-up (safe defaults if storage is unavailable) and apply them to the settings above.
{
  const D = SETTINGS.settingsMenu.defaults;
  const saved = loadJSON(SETTINGS.settingsMenu.storageKey, {});
  const level = SETTINGS.bots.presets[saved.botLevel] ? saved.botLevel : D.botLevel;
  const live = typeof saved.showLiveScore === 'boolean' ? saved.showLiveScore : D.showLiveScore;
  SETTINGS.bots.difficulty = level;
  SETTINGS.paint.defaultMode = 'smooth'; // always smooth at launch; the saved paint style is not used
  SETTINGS.audio.musicOn = typeof saved.musicOn === 'boolean' ? saved.musicOn : D.musicOn;
  SETTINGS.audio.soundOn = typeof saved.soundOn === 'boolean' ? saved.soundOn : D.soundOn;
  SETTINGS.hud.showLiveScore = live;
  // the last player count chosen in the picker (2 to 4 players = 1 to 3 bots)
  const pc = Number.isInteger(saved.playerCount) && saved.playerCount >= 2 && saved.playerCount <= 4 ? saved.playerCount : D.playerCount;
  SETTINGS.match.botCount = pc - 1;
  // fullscreen: on or off (remembered; on by default)
  SETTINGS.phoneFix2.fullscreenOn = typeof saved.fullscreen === 'boolean' ? saved.fullscreen : SETTINGS.phoneFix2.fullscreen.default;
  // the last round count chosen in the rounds picker (3 or 5)
  const R2 = SETTINGS.fixPass2.rounds;
  SETTINGS.rounds.count = R2.options.includes(saved.roundCount) ? saved.roundCount : R2.default;
  if (typeof saved.masterVolume === 'number' && saved.masterVolume >= 0 && saved.masterVolume <= 1) SETTINGS.audio.masterVolume = saved.masterVolume;
}

// Optional quick overrides from the page URL, handy for testing without editing this
// file:  ?bot=hard   ?bots=2   ?botdebug=1   ?score=0   ?paint=smooth   ?screen=game   ?lowfx=1
// (screen=game skips the start screen and goes straight to a match; ?debug=1 shows the phone
// debug overlay, see src/debugOverlay.js; ?lowfx=1 is the low-effects mode for slow phones)
if (typeof location !== 'undefined') {
  const q = new URLSearchParams(location.search);
  if (SETTINGS.bots.presets[q.get('bot')]) SETTINGS.bots.difficulty = q.get('bot');
  if (q.has('bots')) SETTINGS.match.botCount = Math.max(0, Math.min(3, parseInt(q.get('bots'), 10) || 0));
  if (q.get('botdebug') === '1') SETTINGS.bots.debugShowTargets = true;
  if (q.get('paint') === 'smooth' || q.get('paint') === 'blocky') SETTINGS.paint.defaultMode = q.get('paint');
  if (q.get('score') === '0') SETTINGS.hud.showLiveScore = false;
  // Low-effects mode for slow phones: half the particles, and no shadows or vignette.
  SETTINGS.lowfx = q.get('lowfx') === '1';
  if (SETTINGS.lowfx) {
    const half = (n) => Math.max(1, Math.round(n / 2));
    const B = SETTINGS.fixPass3.blast;
    B.firstBurst = half(B.firstBurst);
    B.laterCount = half(B.laterCount);
    B.poolSize = half(B.poolSize);
    B.streamers.perCannon = half(B.streamers.perCannon);
    B.softSparkles = half(B.softSparkles);
    SETTINGS.artPass.result.confettiCount = half(SETTINGS.artPass.result.confettiCount);
    SETTINGS.artPass.extras.vignetteAlpha = 0;             // no vignette
    SETTINGS.polishPass.arena.propShadowAlpha = 0;         // no prop shadows
    SETTINGS.polishPass.arena.wallShadow = 0;              // no wall shadow on the ground
  }
}
