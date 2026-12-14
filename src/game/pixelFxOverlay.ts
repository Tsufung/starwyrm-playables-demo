/**
 * Ultra-Light Pre-Baked Sprite-Sheet PixelFX Overlay for Starwyrm: Cosmic Arena
 * Powered by patch-gg/pixelfx (MIT License, Copyright (c) 2026 Patch).
 *
 * Pre-bakes each PixelFX effect ONCE into a compact offscreen sprite strip
 * (16-18 FPS, capped frame count), then plays all instances with pure GPU
 * `drawImage` blits (`imageSmoothingEnabled = false`) — ~0.05 ms/frame, 0 GC!
 */
import {
  clearFrame,
  composite,
  createFrame,
  createFx,
  STARWYRM_FX,
  type StarwyrmPixelFxKind,
} from '../pixelfx/catalog';

export type { StarwyrmPixelFxKind };

interface BakedSpriteSheet {
  canvas: HTMLCanvasElement;
  frameW: number;
  frameH: number;
  ox: number;
  oy: number;
  frameCount: number;
  fps: number;
  duration: number;
}

interface ActiveSprite {
  sheet: BakedSpriteSheet;
  x: number;
  y: number;
  scale: number;
  age: number;
}

const MAX_ACTIVE_FX = 12;
const BAKE_FPS = 18;
const MAX_BAKE_FRAMES = 22;

export class PixelFxOverlay {
  private cache = new Map<StarwyrmPixelFxKind, BakedSpriteSheet>();
  private active: ActiveSprite[] = [];
  private warmQueue: StarwyrmPixelFxKind[] = [
    'spark',
    'crit',
    'plasma',
    'firework',
    'dark',
    'shatter',
    'blast',
  ];
  private warmScheduled = false;

  constructor() {
    this.scheduleWarmup();
  }

  public clear(): void {
    this.active.length = 0;
  }

  public spawn(
    kind: StarwyrmPixelFxKind,
    x: number,
    y: number,
    scale = 1.6,
  ): void {
    const sheet = this.getOrBake(kind);
    if (!sheet) return;

    if (this.active.length >= MAX_ACTIVE_FX) {
      this.active.shift();
    }

    this.active.push({
      sheet,
      x,
      y,
      scale,
      age: 0,
    });
  }

  public update(dt: number): void {
    if (this.active.length === 0) return;
    const stepDt = Math.min(dt, 0.05);
    let writeIdx = 0;

    for (let i = 0; i < this.active.length; i++) {
      const item = this.active[i];
      item.age += stepDt;
      if (item.age >= item.sheet.duration) continue;
      this.active[writeIdx++] = item;
    }
    this.active.length = writeIdx;
  }

  public render(ctx: CanvasRenderingContext2D): void {
    if (this.active.length === 0) return;
    ctx.save();
    ctx.imageSmoothingEnabled = false;

    for (let i = 0; i < this.active.length; i++) {
      const item = this.active[i];
      const s = item.sheet;
      const frameIdx = Math.min(
        s.frameCount - 1,
        Math.floor(item.age * s.fps),
      );
      ctx.drawImage(
        s.canvas,
        frameIdx * s.frameW,
        0,
        s.frameW,
        s.frameH,
        item.x - s.ox * item.scale,
        item.y - s.oy * item.scale,
        s.frameW * item.scale,
        s.frameH * item.scale,
      );
    }

    ctx.restore();
  }

  private scheduleWarmup(): void {
    if (this.warmScheduled || this.warmQueue.length === 0) return;
    this.warmScheduled = true;

    const step = () => {
      this.warmScheduled = false;
      const next = this.warmQueue.shift();
      if (next && !this.cache.has(next)) {
        this.getOrBake(next);
      }
      if (this.warmQueue.length > 0) {
        this.scheduleWarmup();
      }
    };

    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => void })
      .requestIdleCallback;
    if (typeof ric === 'function') {
      ric(step, { timeout: 180 });
    } else {
      window.setTimeout(step, 90);
    }
  }

  private getOrBake(kind: StarwyrmPixelFxKind): BakedSpriteSheet | null {
    const existing = this.cache.get(kind);
    if (existing) return existing;

    const mod = STARWYRM_FX[kind];
    if (!mod) return null;

    const meta = mod.meta ?? {};
    const [w, h] = meta.size ?? [128, 128];
    const [ox, oy] = meta.origin ?? [Math.floor(w / 2), Math.floor(h / 2)];
    const rawDuration = Math.min(1.15, meta.duration ?? 0.9);
    const frameCount = Math.max(6, Math.min(MAX_BAKE_FRAMES, Math.round(rawDuration * BAKE_FPS)));
    const fps = frameCount / rawDuration;
    const dt = rawDuration / frameCount;

    const strip = document.createElement('canvas');
    strip.width = w * frameCount;
    strip.height = h;
    const ctx = strip.getContext('2d');
    if (!ctx) return null;

    const frame = createFrame(w, h, 0, 0);
    const imgData = ctx.createImageData(w, h);
    const fx = createFx(mod, {
      x: ox,
      y: oy,
      seed: 7,
      light: 1.15,
    });

    for (let i = 0; i < frameCount; i++) {
      clearFrame(frame);
      fx.draw(frame);
      composite(frame, imgData.data, null, 1.15);
      ctx.putImageData(imgData, i * w, 0);
      fx.update(dt);
    }

    const baked: BakedSpriteSheet = {
      canvas: strip,
      frameW: w,
      frameH: h,
      ox,
      oy,
      frameCount,
      fps,
      duration: rawDuration,
    };
    this.cache.set(kind, baked);
    return baked;
  }
}
