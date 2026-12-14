import { clearFrame, composite, createFrame, createFx } from './core/index.js';
import * as plasmaExplosion from './fx/explosions/plasma-explosion.js';
import * as fireworkBurst from './fx/explosions/firework-burst.js';
import * as smallExplosion from './fx/explosions/small-explosion.js';
import * as critHit from './fx/impacts/crit-hit.js';
import * as hitSpark from './fx/impacts/hit-spark.js';
import * as darkExplosion from './fx/shadow/dark-explosion.js';
import * as shatterDeath from './fx/spawn/shatter-death.js';

export { clearFrame, composite, createFrame, createFx };

export const STARWYRM_FX = {
  plasma: plasmaExplosion,
  crit: critHit,
  firework: fireworkBurst,
  spark: hitSpark,
  dark: darkExplosion,
  shatter: shatterDeath,
  blast: smallExplosion,
};
