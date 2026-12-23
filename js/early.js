// Runs before the game itself has finished downloading: picks the graphics tier and sets the painters to work.
import {pickTier} from './quality.js';
import {prepareAll} from './painting.js';
let quality;try{quality=JSON.parse(localStorage.getItem('villageRacer.ui'))?.quality}catch{}
/** the tier the page opened with; wall textures are painted once, at its size */
export const firstTier=pickTier(quality);
prepareAll(firstTier.wallSkip);
