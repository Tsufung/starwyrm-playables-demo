import { WormPalette } from '../game/types';

export type DragonSkinId =
  | 'azure_wyrm'
  | 'solar_phoenix'
  | 'emerald_comet'
  | 'amethyst_void'
  | 'crimson_nova'
  | 'prismatic_apex';

export interface DragonSkinDef {
  id: DragonSkinId;
  name: string;
  desc: string;
  goldCost: number;
  scoreUnlock: number; // Auto-unlocks for free if player reaches this Best Score!
  palette: WormPalette;
}

export const DRAGON_SKINS: DragonSkinDef[] = [
  {
    id: 'azure_wyrm',
    name: 'Azure Starwyrm',
    desc: 'Classic crystalline sky-cyan star-dragon.',
    goldCost: 0,
    scoreUnlock: 0,
    palette: {
      id: 'azure_wyrm',
      name: 'Starwyrm',
      head: '#38bdf8',
      bodyA: '#0ea5e9',
      bodyB: '#22d3ee',
      glow: 'rgba(56, 189, 248, 0.85)',
      eye: '#0f172a',
    },
  },
  {
    id: 'solar_phoenix',
    name: 'Solar Phoenix',
    desc: 'Blazing amber armor forged in solar flares.',
    goldCost: 2500,
    scoreUnlock: 12000,
    palette: {
      id: 'solar_phoenix',
      name: 'Solar Phoenix',
      head: '#fde047',
      bodyA: '#f59e0b',
      bodyB: '#fb923c',
      glow: 'rgba(250, 204, 21, 0.88)',
      eye: '#451a03',
    },
  },
  {
    id: 'emerald_comet',
    name: 'Emerald Comet',
    desc: 'Jade-crystal hull with hyper-mint energy fins.',
    goldCost: 4500,
    scoreUnlock: 22000,
    palette: {
      id: 'emerald_comet',
      name: 'Emerald Comet',
      head: '#6ee7b7',
      bodyA: '#10b981',
      bodyB: '#34d399',
      glow: 'rgba(52, 211, 153, 0.88)',
      eye: '#022c22',
    },
  },
  {
    id: 'amethyst_void',
    name: 'Amethyst Void',
    desc: 'Deep nebula crystal dragon born from black holes.',
    goldCost: 7000,
    scoreUnlock: 35000,
    palette: {
      id: 'amethyst_void',
      name: 'Amethyst Void',
      head: '#e879f9',
      bodyA: '#9333ea',
      bodyB: '#c084fc',
      glow: 'rgba(192, 132, 252, 0.9)',
      eye: '#2e1065',
    },
  },
  {
    id: 'crimson_nova',
    name: 'Crimson Nova',
    desc: 'Molten supernova crimson scales for apex hunters.',
    goldCost: 10000,
    scoreUnlock: 55000,
    palette: {
      id: 'crimson_nova',
      name: 'Crimson Nova',
      head: '#fda4af',
      bodyA: '#e11d48',
      bodyB: '#fb7185',
      glow: 'rgba(244, 63, 94, 0.9)',
      eye: '#4c0519',
    },
  },
  {
    id: 'prismatic_apex',
    name: 'Prismatic Apex',
    desc: 'Radiant celestial white-gold legend of the galaxy.',
    goldCost: 15000,
    scoreUnlock: 85000,
    palette: {
      id: 'prismatic_apex',
      name: 'Prismatic Apex',
      head: '#ffffff',
      bodyA: '#e0f2fe',
      bodyB: '#fef08a',
      glow: 'rgba(254, 240, 138, 0.95)',
      eye: '#0f172a',
    },
  },
];

export function getDragonSkin(id: DragonSkinId): DragonSkinDef {
  return DRAGON_SKINS.find((s) => s.id === id) ?? DRAGON_SKINS[0];
}

export function getSkinUpgradeCost(currentLevel: number): number {
  return 1500 + (currentLevel - 1) * 1400;
}

export const MAX_SKIN_LEVEL = 5;
