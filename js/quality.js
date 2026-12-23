// Graphics tiers. 'pretty' is the full desktop picture; 'fast' is for phones and tablets.
export const TIERS={
 pretty:{name:'pretty',maxRatio:1.75,minRatio:.75,post:'high',far:3500,shadowMap:2048,shadowHalf:60,softShadows:true,rain:3000,octaves:5,particles:1,
  wallSkip:1,lod:1,aniso:8,reach:1,mirrorW:512,mirrorH:170,mirrorEvery:2,pools:{trees:[420,170],ivy:[90,90],sprigs:[950,110],grass:[2600,75],weeds:[800,90]}},
 fast:{name:'fast',maxRatio:1.25,minRatio:.7,post:'low',far:2200,shadowMap:1024,shadowHalf:40,softShadows:false,rain:1200,octaves:4,particles:.5,
  wallSkip:2,lod:.65,aniso:4,reach:.65,mirrorW:256,mirrorH:85,mirrorEvery:4,pools:{trees:[180,110],ivy:[30,50],sprigs:[420,70],grass:[900,45],weeds:[250,55]}},
};
/** setting: 'auto' | 'fast' | 'pretty'. Auto means fast where the main pointer is a finger. */
export function pickTier(setting){
 if(TIERS[setting])return TIERS[setting];
 return TIERS[globalThis.matchMedia?.('(pointer:coarse)').matches?'fast':'pretty'];
}
