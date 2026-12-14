/**
 * PixelFX Canvas2D Overlay Bridge for Starwyrm: Cosmic Arena
 * Powered by patch-gg/pixelfx (MIT License, Copyright (c) 2026 Patch).
 *
 * Renders crisp software-composited pixel-art VFX into pooled offscreen
 * canvases at 30 FPS and blits them into the 60 FPS world with nearest-neighbor
 * scaling (`imageSmoothingEnabled = false`) for razor-sharp arcade impact.
 */
import {
  clearFrame,
  composite,
  createFrame,
  createFx,
  STARWYRM_FX,
  type PixelFxFrame,
  type PixelFxInstance,
  type StarwyrmPixelFxKind,
} from '../pixelfx/catalog';

export type { StarwyrmPixelFxKind };

const FX_CATALOG = STARWYRM_FX;

interface ActivePixelFx {
  fx: PixelFxInstance;
  frame: PixelFxFrame;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  imgData: ImageData;
  w: number;
  h: number;
  ox: number;
  oy: number;
  x: number;
  y: number;
  scale: number;
  renderAccum: number;
  renderStep: number;
  dirty: boolean;
}

const MAX_ACTIVE_FX = 8;

export class PixelFxOverlay {
  private active: ActivePixelFx[] = [];
  private seedCounter = 1;

  public clear(): void {
    this.active.length = 0;
  }

  public spawn(
    kind: StarwyrmPixelFxKind,
    x: number,
    y: number,
    scale = 1.6,
    extraOptions: Record<string, unknown> = {},
  ): void {
    const mod = FX_CATALOG[kind];
    if (!mod) return;

    if (this.active.length >= MAX_ACTIVE_FX) {
      this.active.shift();
    }

    const meta = mod.meta ?? {};
    const [w, h] = meta.size ?? [128, 128];
    const [ox, oy] = meta.origin ?? [Math.floor(w / 2), Math.floor(h / 2)];

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const frame = createFrame(w, h, 0, 0);
    const imgData = ctx.createImageData(w, h);
    const fx = createFx(mod, {
      x: ox,
      y: oy,
      seed: this.seedCounter++,
      light: 1.15,
      ...extraOptions,
    });

    const fps = Math.min(30, meta.fps ?? 24);
    const item: ActivePixelFx = {
      fx,
      frame,
      canvas,
      ctx,
      imgData,
      w,
      h,
      ox,
      oy,
      x,
      y,
      scale,
      renderAccum: 0,
      renderStep: 1 / fps,
      dirty: true,
    };

    // Rasterize first frame immediately so frame 0 impact pops on the exact hit tick
    this.rasterize(item);
    this.active.push(item);
  }

  public update(dt: number): void {
    if (this.active.length === 0) return;
    const stepDt = Math.min(dt, 0.05);
    let writeIdx = 0;

    for (let i = 0; i < this.active.length; i++) {
      const item = this.active[i];
      item.fx.update(stepDt);
      if (item.fx.done()) continue;

      item.renderAccum += stepDt;
      if (item.renderAccum >= item.renderStep) {
        item.renderAccum %= item.renderStep;
        item.dirty = true;
      }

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
      if (item.dirty) {
        this.rasterize(item);
      }
      ctx.drawImage(
        item.canvas,
        item.x - item.ox * item.scale,
        item.y - item.oy * item.scale,
        item.w * item.scale,
        item.h * item.scale,
      );
    }

    ctx.restore();
  }

  private rasterize(item: ActivePixelFx): void {
    clearFrame(item.frame);
    item.fx.draw(item.frame);
    composite(item.frame, item.imgData.data, null, 1.15);
    item.ctx.putImageData(item.imgData, 0, 0);
    item.dirty = false;
  }
}
