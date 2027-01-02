// What the buggy is made of.
import { paint } from 'kiln';

const used = { worn: 0.35, dusty: 0.75 };
export const body = paint('#a83a12', { rough: 0.45, coat: 1, dusty: 1.2 }); // the body colour, under clear coat
export const steel = paint('#26282b', { ...used, rough: 0.48 }); // painted tubes
export const grey = paint('#3b3e42', { ...used, rough: 0.5 }); // painted barrels, covers and the seat shells
export const silver = paint('#a9a7a0', { ...used, rough: 0.42, metal: 0.3 }); // painted wheel discs
export const yellow = paint('#dd9a0c', { ...used, rough: 0.38 }); // the springs
export const bare = paint('#a5a6a8', { rough: 0.34, metal: 1, dusty: 0.5 }); // turned and drilled metal
export const cast = paint('#75777a', { rough: 0.58, metal: 0.9, dusty: 0.6, grain: 0.0003 }); // rough cast metal
export const zinc = paint('#b9b5a4', { rough: 0.36, metal: 1, dusty: 0.5 }); // bolts and nuts
export const chrome = paint('#dadcdf', { rough: 0.07, metal: 1 });
export const rust = paint('#6b4630', { rough: 0.8, metal: 0.4, dusty: 0.5, grain: 0.0002 }); // the hot exhaust
export const rubber = paint('#171718', { rough: 0.82, dusty: 0.9, grain: 0.0002 });
export const vinyl = paint('#1d1c1b', { rough: 0.62, dusty: 0.7, grain: 0.0002 }); // seat covers and grips
export const glass = paint('#45555a', { rough: 0.03, seeThrough: 0.8 });
export const light = paint('#ffe9bd', { glow: 2.5 });
