import type { LaserPowerKw, MaterialId } from '../types/duct';

export interface MaterialSpec {
  id: MaterialId;
  nameAr: string;
  nameEn: string;
  shortEn: string;
  densityKgM3: number;
  baseColorHex: string;
  metalness: number;
  roughness: number;
  minBendRadiusFactor: number;
  /** Default K-factor lookup based on thickness (mm) */
  getKFactor: (thicknessMm: number) => number;
  /** Recommended fiber laser kerf width (mm) by power and thickness */
  getKerfMm: (powerKw: LaserPowerKw, thicknessMm: number) => number;
  /** Typical seam overlap allowance suggestion (mm) */
  getDefaultSeamMm: (thicknessMm: number) => number;
}

export const MATERIAL_SPECS: Record<MaterialId, MaterialSpec> = {
  carbon_steel: {
    id: 'carbon_steel',
    nameAr: 'صاج أسود / كربوني',
    nameEn: 'Carbon / Black Steel',
    shortEn: 'CS',
    densityKgM3: 7850,
    baseColorHex: '#5a636e',
    metalness: 0.86,
    roughness: 0.36,
    minBendRadiusFactor: 1.5,
    getKFactor: (t) => {
      if (t < 1.5) return 0.48;
      if (t < 3) return 0.46;
      if (t < 6) return 0.44;
      if (t < 10) return 0.42;
      return 0.40;
    },
    getKerfMm: (kw, t) => {
      const base = kw === 6 ? 0.16 : 0.14;
      return Number((base + Math.min(t, 20) * (kw === 6 ? 0.018 : 0.025)).toFixed(2));
    },
    getDefaultSeamMm: (t) => (t >= 3 ? 0 : 10),
  },
  galvanized: {
    id: 'galvanized',
    nameAr: 'صاج مجلفن (HVAC)',
    nameEn: 'Galvanized Steel',
    shortEn: 'GI',
    densityKgM3: 7850,
    baseColorHex: '#9ba6b2',
    metalness: 0.88,
    roughness: 0.32,
    minBendRadiusFactor: 1.5,
    getKFactor: (t) => {
      if (t < 1.2) return 0.49;
      if (t < 2.5) return 0.47;
      return 0.45;
    },
    getKerfMm: (kw, t) => {
      const base = kw === 6 ? 0.14 : 0.12;
      return Number((base + Math.min(t, 12) * 0.02).toFixed(2));
    },
    getDefaultSeamMm: (t) => (t >= 2.5 ? 0 : 12),
  },
  stainless_304: {
    id: 'stainless_304',
    nameAr: 'ستانلس ستيل 304',
    nameEn: 'Stainless Steel 304',
    shortEn: 'SS304',
    densityKgM3: 8000,
    baseColorHex: '#c3cbd4',
    metalness: 0.94,
    roughness: 0.22,
    minBendRadiusFactor: 2.0,
    getKFactor: (t) => {
      if (t < 1.5) return 0.47;
      if (t < 3) return 0.45;
      if (t < 6) return 0.43;
      return 0.41;
    },
    getKerfMm: (kw, t) => {
      const base = kw === 6 ? 0.13 : 0.12;
      return Number((base + Math.min(t, 16) * (kw === 6 ? 0.016 : 0.022)).toFixed(2));
    },
    getDefaultSeamMm: (t) => (t >= 3 ? 0 : 8),
  },
  aluminum: {
    id: 'aluminum',
    nameAr: 'ألومنيوم 5052',
    nameEn: 'Aluminum 5052',
    shortEn: 'AL5052',
    densityKgM3: 2700,
    baseColorHex: '#d1d7de',
    metalness: 0.91,
    roughness: 0.26,
    minBendRadiusFactor: 1.8,
    getKFactor: (t) => {
      if (t < 2) return 0.45;
      if (t < 4) return 0.43;
      return 0.40;
    },
    getKerfMm: (kw, t) => {
      const base = kw === 6 ? 0.18 : 0.16;
      return Number((base + Math.min(t, 12) * 0.024).toFixed(2));
    },
    getDefaultSeamMm: (t) => (t >= 3 ? 0 : 10),
  },
};

export const MATERIAL_LIST: MaterialSpec[] = [
  MATERIAL_SPECS.carbon_steel,
  MATERIAL_SPECS.galvanized,
  MATERIAL_SPECS.stainless_304,
  MATERIAL_SPECS.aluminum,
];

export function directionToRollDeg(dir: 'right' | 'left' | 'up' | 'down' | 'custom', customRoll: number): number {
  switch (dir) {
    case 'right':
      return 0;
    case 'up':
      return 90;
    case 'left':
      return 180;
    case 'down':
      return 270;
    case 'custom':
    default:
      return customRoll;
  }
}
