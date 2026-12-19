/** Палитра и константы 3D-сцены. */
export const PALETTE = {
  space: 0x05070a,
  horizon: 0x0d1a24,
  grass: 0x2b4430,
  grassDark: 0x233a26,
  dirt: 0x453a2c,
  dirtDark: 0x39301f,
  road: 0x22262b,
  metal: 0x37424c,
  floor: 0x2a323a,
  wood: 0x6b4a2a,
  rock: 0x4a4a4a,
  treeTrunk: 0x3a2a1c,
  treeCrown: 0x2e5a34,
  treeCrownLight: 0x3d7040,
  xcomBody: 0x46565f,
  xcomArmor: 0x5e7382,
  xcomVisor: 0x39e0ff,
  alienSkin: 0x9aa7a3,
  alienEye: 0x0a0a0a,
  alienImplant: 0xb46bff,
  bruteArmor: 0x6a3b3b,
  bruteVisor: 0xff5a3c,
  accent: 0x3ee6c4,
  accentWarm: 0xffb347,
  danger: 0xff4d5e,
  tracerXcom: 0x9ff6ff,
  tracerAlien: 0xff8a5c,
  fire: 0xff8a2b,
  smoke: 0x8a8f95
} as const;

export const TILE = 1;
export const LEVEL_HEIGHT = 0.17;

/** Качество графики: автоопределение по FPS. */
export type Quality = 'high' | 'medium' | 'low';
