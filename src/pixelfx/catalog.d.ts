export interface PixelFxFrame {
  w: number;
  h: number;
  ox: number;
  oy: number;
  color: Uint32Array;
  light: Uint32Array;
}

export interface PixelFxMeta {
  name?: string;
  size?: [number, number];
  origin?: [number, number];
  duration?: number;
  loop?: boolean;
  fps?: number;
  options?: Record<string, unknown>;
}

export interface PixelFxModule {
  meta?: PixelFxMeta;
  create?: (options: Record<string, unknown>) => unknown;
}

export interface PixelFxInstance {
  meta: PixelFxMeta;
  options: Record<string, unknown>;
  readonly t: number;
  update(dt: number): void;
  draw(frame: PixelFxFrame, layer?: 'back' | 'front'): void;
  stop(): void;
  done(): boolean;
}

export type StarwyrmPixelFxKind =
  | 'plasma'
  | 'crit'
  | 'firework'
  | 'spark'
  | 'dark'
  | 'shatter'
  | 'blast';

export function createFrame(w: number, h: number, ox?: number, oy?: number): PixelFxFrame;
export function clearFrame(frame: PixelFxFrame): PixelFxFrame;
export function createFx(mod: PixelFxModule, options?: Record<string, unknown>): PixelFxInstance;
export function composite(
  frame: PixelFxFrame,
  out: Uint8ClampedArray,
  bg?: number | Uint32Array | null,
  lightK?: number,
): void;

export const STARWYRM_FX: Record<StarwyrmPixelFxKind, PixelFxModule>;
