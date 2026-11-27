// Plays the match's sound effects. Like SlimeLooks it only LISTENS to events the game
// announces, so it cannot change how the game plays.
//   round:start  round:launch  powerup:pickup { type }  shield:hit  slime:paint  match:end
import { sound } from './audio.js';
import { SETTINGS } from './settings.js';

export default class GameAudio {
  constructor(scene) {
    this.scene = scene;
    const ev = scene.events;
    this.h = {
      'round:start': () => sound.roundStart(),
      'round:launch': () => sound.launch(),
      'powerup:pickup': ({ type }) => sound.pickup(type),
      'shield:hit': () => sound.shield(),
      // the boing-thud when two slimes hit (soft when a shield is involved: the shield thud plays too)
      'slime:bump': ({ a, b, strength }) => {
        const sl = scene.slimes || [];
        const shield = (sl[a] && sl[a].shielded) || (sl[b] && sl[b].shielded);
        sound.bump({ strength, a, b, soft: shield ? SETTINGS.polishPass.sound.bumpShieldFactor : 1 });
      },
      // the creak while pulling back to aim, and the snap when a valid shot is released
      'aim:drag': ({ power }) => sound.dragCreak(power),
      'aim:end': () => sound.dragStop(),
      'aim:release': (d) => sound.snap(d ? d.power : 1),
      'slime:paint': () => sound.paint(),
      'match:end': ({ winners, losers, human }) => {
        if (winners.includes(human)) sound.win();
        else if (losers.includes(human)) sound.lose();
      },
    };
    for (const [name, fn] of Object.entries(this.h)) ev.on(name, fn);
    ev.once('shutdown', () => { for (const [name, fn] of Object.entries(this.h)) ev.off(name, fn); });
  }
}
