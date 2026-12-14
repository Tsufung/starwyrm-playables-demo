import {
  ARENA_H,
  ARENA_HALF_H,
  ARENA_HALF_W,
  ARENA_W,
  BlackHole,
  CelestialFood,
  FloatingCallout,
  Particle,
  SolarFlare,
  SpaceMine,
  WormEntity,
} from './types';

interface StarDot {
  x: number;
  y: number;
  r: number;
  alpha: number;
  twinkle: number;
  depth: number;
  color: string;
}

interface NebulaCloud {
  x: number;
  y: number;
  rx: number;
  ry: number;
  color: string;
  depth: number;
}

export interface RenderWorldView {
  camX: number;
  camY: number;
  zoom: number;
  shakeX: number;
  shakeY: number;
  time: number;
  worms: WormEntity[];
  foods: CelestialFood[];
  mines: SpaceMine[];
  flares: SolarFlare[];
  blackHoles: BlackHole[];
  particles: Particle[];
  callouts: FloatingCallout[];
  player: WormEntity | null;
  crownHolder: WormEntity | null;
}

export class CosmicRenderer {
  private stars: StarDot[] = [];
  private nebulae: NebulaCloud[] = [];

  constructor() {
    const starColors = ['#ffffff', '#bae6fd', '#fde68a', '#f5d0fe', '#a7f3d0'];
    for (let i = 0; i < 240; i++) {
      this.stars.push({
        x: (Math.random() - 0.5) * ARENA_W * 1.45,
        y: (Math.random() - 0.5) * ARENA_H * 1.45,
        r: 0.9 + Math.random() * 2.1,
        alpha: 0.35 + Math.random() * 0.65,
        twinkle: Math.random() * Math.PI * 2,
        depth: 0.2 + Math.random() * 0.55,
        color: starColors[i % starColors.length],
      });
    }

    const nebColors = [
      'rgba(99, 102, 241, 0.14)',
      'rgba(236, 72, 153, 0.11)',
      'rgba(14, 165, 233, 0.12)',
      'rgba(168, 85, 247, 0.11)',
      'rgba(20, 184, 166, 0.09)',
    ];
    for (let i = 0; i < 12; i++) {
      this.nebulae.push({
        x: (Math.random() - 0.5) * ARENA_W * 1.15,
        y: (Math.random() - 0.5) * ARENA_H * 1.15,
        rx: 260 + Math.random() * 340,
        ry: 190 + Math.random() * 260,
        color: nebColors[i % nebColors.length],
        depth: 0.25 + (i % 3) * 0.15,
      });
    }
  }

  public render(ctx: CanvasRenderingContext2D, w: number, h: number, world: RenderWorldView): void {
    // 1. Deep space gradient backdrop
    const bg = ctx.createRadialGradient(w * 0.5, h * 0.45, 40, w * 0.5, h * 0.5, Math.max(w, h) * 0.85);
    bg.addColorStop(0, '#0f1636');
    bg.addColorStop(0.55, '#070b1e');
    bg.addColorStop(1, '#030510');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // 2. Parallax nebula clouds
    ctx.save();
    for (const neb of this.nebulae) {
      const sx = w * 0.5 + (neb.x - world.camX * neb.depth) * world.zoom;
      const sy = h * 0.5 + (neb.y - world.camY * neb.depth) * world.zoom;
      const r = neb.rx * world.zoom;
      if (sx + r < 0 || sx - r > w || sy + r < 0 || sy - r > h) continue;
      const g = ctx.createRadialGradient(sx, sy, r * 0.05, sx, sy, r);
      g.addColorStop(0, neb.color);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3. Parallax twinkling stars
    for (const st of this.stars) {
      const sx = w * 0.5 + (st.x - world.camX * st.depth) * world.zoom;
      const sy = h * 0.5 + (st.y - world.camY * st.depth) * world.zoom;
      if (sx < -6 || sx > w + 6 || sy < -6 || sy > h + 6) continue;
      const tw = 0.55 + 0.45 * Math.sin(world.time * 2.4 + st.twinkle);
      ctx.globalAlpha = st.alpha * tw;
      ctx.fillStyle = st.color;
      ctx.beginPath();
      ctx.arc(sx, sy, st.r * Math.max(0.7, world.zoom), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    // 4. World-space camera transform
    ctx.save();
    ctx.translate(w * 0.5 + world.shakeX, h * 0.5 + world.shakeY);
    ctx.scale(world.zoom, world.zoom);
    ctx.translate(-world.camX, -world.camY);

    this.drawArenaLanesAndBorder(ctx, world.time);
    this.drawBlackHoles(ctx, world.blackHoles, world.time);
    this.drawSolarFlares(ctx, world.flares, world.time);
    this.drawSpaceMines(ctx, world.mines, world.time);
    this.drawFoods(ctx, world.foods, world.time);

    // Draw smaller worms first, crown holder / player on top
    const sortedWorms = [...world.worms].sort((a, b) => {
      if (a.isPlayer !== b.isPlayer) return a.isPlayer ? 1 : -1;
      return a.mass - b.mass;
    });
    for (const worm of sortedWorms) {
      if (worm.alive) {
        this.drawWorm(ctx, worm, world.player, world.time);
      }
    }

    this.drawParticles(ctx, world.particles);
    this.drawCallouts(ctx, world.callouts);
    ctx.restore();

    // 5. Screen-space offscreen Crown Pointer + Compact Minimap
    if (world.player && world.player.alive) {
      if (world.crownHolder && world.crownHolder.alive && !world.crownHolder.isPlayer) {
        this.drawCrownIndicator(ctx, w, h, world.player, world.crownHolder);
      }
      this.drawMinimap(ctx, w, h, world);
    }
  }

  private drawArenaLanesAndBorder(ctx: CanvasRenderingContext2D, time: number): void {
    // Readable cosmic sector grid & star lanes
    ctx.save();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
    ctx.lineWidth = 2;
    const step = 160;
    ctx.beginPath();
    for (let x = -ARENA_HALF_W; x <= ARENA_HALF_W; x += step) {
      ctx.moveTo(x, -ARENA_HALF_H);
      ctx.lineTo(x, ARENA_HALF_H);
    }
    for (let y = -ARENA_HALF_H; y <= ARENA_HALF_H; y += step) {
      ctx.moveTo(-ARENA_HALF_W, y);
      ctx.lineTo(ARENA_HALF_W, y);
    }
    ctx.stroke();

    // Highlighted high-yield center nebula ring (risk-reward core lane!)
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.14)';
    ctx.lineWidth = 3;
    ctx.setLineDash([18, 14]);
    ctx.beginPath();
    ctx.arc(0, 0, 320, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Outer lethal neon hazard boundary
    const pulse = 0.7 + 0.3 * Math.sin(time * 4.5);
    ctx.strokeStyle = `rgba(244, 63, 94, ${0.22 * pulse})`;
    ctx.lineWidth = 24;
    ctx.strokeRect(-ARENA_HALF_W, -ARENA_HALF_H, ARENA_W, ARENA_H);

    ctx.strokeStyle = '#fb7185';
    ctx.lineWidth = 5;
    ctx.strokeRect(-ARENA_HALF_W, -ARENA_HALF_H, ARENA_W, ARENA_H);

    // Corner beacons
    const corners = [
      [-ARENA_HALF_W, -ARENA_HALF_H],
      [ARENA_HALF_W, -ARENA_HALF_H],
      [-ARENA_HALF_W, ARENA_HALF_H],
      [ARENA_HALF_W, ARENA_HALF_H],
    ];
    ctx.fillStyle = '#fda4af';
    for (const [cx, cy] of corners) {
      ctx.beginPath();
      ctx.arc(cx, cy, 12, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawBlackHoles(ctx: CanvasRenderingContext2D, holes: BlackHole[], time: number): void {
    for (const bh of holes) {
      ctx.save();
      ctx.translate(bh.x, bh.y);

      const isArming = bh.armTimer > 0;
      const alpha = isArming ? 0.45 + 0.35 * Math.sin(time * 16) : 1;
      ctx.globalAlpha = alpha;

      // Gravity pull field ring
      const pullGrad = ctx.createRadialGradient(0, 0, bh.coreRadius * 0.8, 0, 0, bh.pullRadius);
      pullGrad.addColorStop(0, 'rgba(139, 92, 246, 0.42)');
      pullGrad.addColorStop(0.55, 'rgba(168, 85, 247, 0.14)');
      pullGrad.addColorStop(1, 'rgba(168, 85, 247, 0)');
      ctx.fillStyle = pullGrad;
      ctx.beginPath();
      ctx.arc(0, 0, bh.pullRadius, 0, Math.PI * 2);
      ctx.fill();

      // Accretion spiral arcs
      ctx.rotate(bh.spin);
      ctx.strokeStyle = isArming ? '#e879f9' : '#c084fc';
      ctx.lineWidth = 3;
      for (let i = 0; i < 3; i++) {
        ctx.rotate((Math.PI * 2) / 3);
        ctx.beginPath();
        ctx.arc(0, 0, bh.coreRadius * 1.45, 0, Math.PI * 0.9);
        ctx.stroke();
      }

      // Event horizon lethal core
      if (!isArming) {
        ctx.fillStyle = '#02010a';
        ctx.beginPath();
        ctx.arc(0, 0, bh.coreRadius, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#f472b6';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(0, 0, bh.coreRadius, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.setLineDash([8, 6]);
        ctx.strokeStyle = '#f472b6';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, bh.coreRadius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();
    }
  }

  private drawSolarFlares(ctx: CanvasRenderingContext2D, flares: SolarFlare[], time: number): void {
    for (const fl of flares) {
      ctx.save();
      if (fl.phase === 'TELEGRAPH') {
        const blink = 0.4 + 0.45 * Math.abs(Math.sin(time * 14));
        ctx.fillStyle = `rgba(251, 146, 60, ${0.14 * blink})`;
        ctx.strokeStyle = `rgba(253, 186, 116, ${0.85 * blink})`;
        ctx.lineWidth = 3;
        ctx.setLineDash([20, 14]);
        if (fl.axis === 'H') {
          ctx.fillRect(-ARENA_HALF_W, fl.pos - fl.width / 2, ARENA_W, fl.width);
          ctx.strokeRect(-ARENA_HALF_W, fl.pos - fl.width / 2, ARENA_W, fl.width);
        } else {
          ctx.fillRect(fl.pos - fl.width / 2, -ARENA_HALF_H, fl.width, ARENA_H);
          ctx.strokeRect(fl.pos - fl.width / 2, -ARENA_HALF_H, fl.width, ARENA_H);
        }
        ctx.setLineDash([]);
      } else {
        const fade = fl.phase === 'FADING' ? Math.max(0, fl.timer / fl.maxTimer) : 1;
        const wNow = fl.width * (0.9 + 0.1 * Math.sin(time * 36)) * fade;
        ctx.globalAlpha = fade;
        if (fl.axis === 'H') {
          const grad = ctx.createLinearGradient(0, fl.pos - wNow / 2, 0, fl.pos + wNow / 2);
          grad.addColorStop(0, 'rgba(249, 115, 22, 0)');
          grad.addColorStop(0.25, 'rgba(249, 115, 22, 0.85)');
          grad.addColorStop(0.5, '#fef08a');
          grad.addColorStop(0.75, 'rgba(249, 115, 22, 0.85)');
          grad.addColorStop(1, 'rgba(249, 115, 22, 0)');
          ctx.fillStyle = grad;
          ctx.fillRect(-ARENA_HALF_W, fl.pos - wNow / 2, ARENA_W, wNow);
        } else {
          const grad = ctx.createLinearGradient(fl.pos - wNow / 2, 0, fl.pos + wNow / 2, 0);
          grad.addColorStop(0, 'rgba(249, 115, 22, 0)');
          grad.addColorStop(0.25, 'rgba(249, 115, 22, 0.85)');
          grad.addColorStop(0.5, '#fef08a');
          grad.addColorStop(0.75, 'rgba(249, 115, 22, 0.85)');
          grad.addColorStop(1, 'rgba(249, 115, 22, 0)');
          ctx.fillStyle = grad;
          ctx.fillRect(fl.pos - wNow / 2, -ARENA_HALF_H, wNow, ARENA_H);
        }
      }
      ctx.restore();
    }
  }

  private drawSpaceMines(ctx: CanvasRenderingContext2D, mines: SpaceMine[], time: number): void {
    for (const m of mines) {
      ctx.save();
      ctx.translate(m.x, m.y);
      const isArming = m.armTimer > 0;
      const pulse = 0.78 + 0.22 * Math.sin(time * 7 + m.pulse);

      // Danger aura
      ctx.fillStyle = isArming ? 'rgba(251, 113, 133, 0.14)' : `rgba(244, 63, 94, ${0.22 * pulse})`;
      ctx.beginPath();
      ctx.arc(0, 0, m.radius * 1.65, 0, Math.PI * 2);
      ctx.fill();

      if (isArming) {
        ctx.strokeStyle = '#fda4af';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.arc(0, 0, m.radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
        continue;
      }

      // Rotating spikes
      ctx.rotate(time * 0.9 + m.pulse);
      ctx.strokeStyle = '#fb7185';
      ctx.lineWidth = 3.5;
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * (m.radius * 0.65), Math.sin(a) * (m.radius * 0.65));
        ctx.lineTo(Math.cos(a) * (m.radius * 1.24), Math.sin(a) * (m.radius * 1.24));
        ctx.stroke();
      }

      // Armored core
      ctx.fillStyle = '#3b0764';
      ctx.beginPath();
      ctx.arc(0, 0, m.radius * 0.84, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#f43f5e';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // Blinking center eye
      ctx.fillStyle = pulse > 0.88 ? '#fef08a' : '#f43f5e';
      ctx.beginPath();
      ctx.arc(0, 0, m.radius * 0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawFoods(ctx: CanvasRenderingContext2D, foods: CelestialFood[], time: number): void {
    for (const f of foods) {
      ctx.save();
      ctx.translate(f.x, f.y);
      const pulse = 1 + 0.12 * Math.sin(time * 5 + f.pulsePhase);
      const r = f.radius * pulse;

      // Soft bloom glow
      ctx.fillStyle = f.glowColor;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.9, 0, Math.PI * 2);
      ctx.fill();

      if (f.kind === 'COMET') {
        // Comet streak tail
        const tailAngle = Math.atan2(-f.vy, -f.vx);
        ctx.save();
        ctx.rotate(tailAngle);
        const tg = ctx.createLinearGradient(0, 0, r * 4.5, 0);
        tg.addColorStop(0, 'rgba(56, 189, 248, 0.85)');
        tg.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = tg;
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.65);
        ctx.lineTo(r * 4.5, 0);
        ctx.lineTo(0, r * 0.65);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        ctx.fillStyle = '#e0f2fe';
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
      } else if (f.kind === 'ASTEROID') {
        ctx.rotate(f.rot);
        ctx.fillStyle = f.color;
        ctx.strokeStyle = '#fde68a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * Math.PI * 2;
          const rr = r * (i % 2 === 0 ? 1.05 : 0.78);
          if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
          else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (f.kind === 'MOON' || f.kind === 'NEBULA_CORE') {
        // Ringed celestial planet/moon
        ctx.strokeStyle = f.kind === 'NEBULA_CORE' ? '#fde047' : '#cbd5e1';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 1.6, r * 0.55, -0.35, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = f.color;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();

        // Highlight crescent
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        ctx.beginPath();
        ctx.arc(-r * 0.3, -r * 0.28, r * 0.35, 0, Math.PI * 2);
        ctx.fill();
      } else if (f.kind === 'BOUNTY_ORB') {
        // Diamond bounty gem
        ctx.rotate(time * 2.6 + f.pulsePhase);
        ctx.fillStyle = '#fde047';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(0, -r * 1.15);
        ctx.lineTo(r * 0.85, 0);
        ctx.lineTo(0, r * 1.15);
        ctx.lineTo(-r * 0.85, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else {
        // Glowing energy mote
        ctx.fillStyle = f.color;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(-r * 0.22, -r * 0.22, r * 0.35, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }
  }

  private drawWorm(
    ctx: CanvasRenderingContext2D,
    worm: WormEntity,
    player: WormEntity | null,
    time: number
  ): void {
    const segs = worm.segments;
    if (segs.length === 0) return;

    ctx.save();
    if (worm.invulnTimer > 0 && Math.floor(time * 18) % 2 === 0) {
      ctx.globalAlpha = 0.55;
    }

    // Luminous energy spine ribbon connecting segments
    ctx.strokeStyle = worm.palette.glow;
    ctx.lineWidth = Math.max(3, worm.radius * (worm.boosting ? 0.95 : 0.52));
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = worm.boosting ? 0.55 : 0.3;
    ctx.beginPath();
    for (let i = 0; i < segs.length; i++) {
      if (i === 0) ctx.moveTo(segs[i].x, segs[i].y);
      else ctx.lineTo(segs[i].x, segs[i].y);
    }
    ctx.stroke();
    ctx.globalAlpha = worm.invulnTimer > 0 ? 0.72 : 1;

    // Draw tail -> neck crystalline Star-Dragon armor plates (100% original silhouette!)
    for (let i = segs.length - 1; i >= 1; i--) {
      const s = segs[i];
      const prev = segs[i - 1];
      const segAngle = Math.atan2(prev.y - s.y, prev.x - s.x);
      const frac = 1 - i / Math.max(1, segs.length);
      const taper = 0.36 + 0.64 * Math.pow(frac, 0.58);
      const r = worm.radius * taper;
      const isAlt = i % 2 === 0;

      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(segAngle);

      // Swept side energy fins every 3rd plate
      if (i % 3 === 1 && i < segs.length - 2) {
        const finSpan = r * (1.75 + 0.18 * Math.sin(time * 8 - i * 0.6));
        ctx.fillStyle = worm.palette.glow;
        ctx.globalAlpha = worm.boosting ? 0.65 : 0.38;
        for (const sign of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(r * 0.35, sign * r * 0.55);
          ctx.lineTo(-r * 0.95, sign * finSpan);
          ctx.lineTo(-r * 0.8, sign * r * 0.35);
          ctx.closePath();
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }

      // Armored hexagonal/diamond crystal plate
      ctx.fillStyle = isAlt ? worm.palette.bodyA : worm.palette.bodyB;
      ctx.strokeStyle = 'rgba(255,255,255,0.42)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(r * 1.15, 0);
      ctx.lineTo(r * 0.25, r * 0.92);
      ctx.lineTo(-r * 0.95, r * 0.58);
      ctx.lineTo(-r * 1.15, 0);
      ctx.lineTo(-r * 0.95, -r * 0.58);
      ctx.lineTo(r * 0.25, -r * 0.92);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Inner glowing star-core ridge
      ctx.fillStyle = isAlt ? '#ffffff' : worm.palette.head;
      ctx.globalAlpha = 0.68;
      ctx.beginPath();
      ctx.moveTo(r * 0.55, 0);
      ctx.lineTo(0, r * 0.28);
      ctx.lineTo(-r * 0.55, 0);
      ctx.lineTo(0, -r * 0.28);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Draw original Star-Dragon / Cyber-Leviathan Head
    const head = segs[0];
    ctx.save();
    ctx.translate(head.x, head.y);
    ctx.rotate(worm.angle);

    const hr = worm.radius * 1.16;
    const biteOpen = worm.biteAnimTimer > 0 ? Math.sin((worm.biteAnimTimer / 0.24) * Math.PI) * 0.45 : 0.08;

    // Head glow aura
    ctx.fillStyle = worm.palette.glow;
    ctx.globalAlpha = worm.boosting ? 0.52 : 0.28;
    ctx.beginPath();
    ctx.arc(0, 0, hr * 1.75, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // Swept crystalline dragon horns
    ctx.fillStyle = '#fef08a';
    for (const sign of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(-hr * 0.25, sign * hr * 0.55);
      ctx.lineTo(-hr * 1.55, sign * hr * 1.25);
      ctx.lineTo(-hr * 0.85, sign * hr * 0.35);
      ctx.closePath();
      ctx.fill();
    }

    // Plasma fangs (snap open on bite!)
    ctx.fillStyle = '#ffffff';
    for (const sign of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(hr * 0.72, sign * hr * (0.28 + biteOpen * 0.35));
      ctx.lineTo(hr * 1.55, sign * hr * (0.12 + biteOpen * 0.45));
      ctx.lineTo(hr * 0.85, sign * hr * (0.58 + biteOpen * 0.35));
      ctx.closePath();
      ctx.fill();
    }

    // Angular armored star-dragon prow head
    ctx.fillStyle = worm.palette.head;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(hr * 1.32, 0);
    ctx.lineTo(hr * 0.35, hr * 0.92);
    ctx.lineTo(-hr * 0.82, hr * 0.78);
    ctx.lineTo(-hr * 1.05, 0);
    ctx.lineTo(-hr * 0.82, -hr * 0.78);
    ctx.lineTo(hr * 0.35, -hr * 0.92);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Glowing angular cyber-visor eyes (distinct from cartoon round eyes)
    ctx.fillStyle = '#fef08a';
    for (const sign of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(hr * 0.65, sign * hr * 0.22);
      ctx.lineTo(hr * 0.15, sign * hr * 0.62);
      ctx.lineTo(-hr * 0.12, sign * hr * 0.42);
      ctx.lineTo(hr * 0.28, sign * hr * 0.18);
      ctx.closePath();
      ctx.fill();
    }

    // Forehead crystal emblem
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(hr * 0.45, 0);
    ctx.lineTo(0, hr * 0.18);
    ctx.lineTo(-hr * 0.35, 0);
    ctx.lineTo(0, -hr * 0.18);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Golden Bounty Crown floating above current high-scorer!
    if (worm.hasCrown) {
      this.drawCrownBadge(ctx, head.x, head.y - worm.radius * 1.9 - Math.sin(time * 5) * 4, worm.radius * 0.95);
    }

    // Clear predator/prey scale + tactical TRAP indicator for rivals relative to player!
    if (!worm.isPlayer && player && player.alive) {
      const canBite = player.mass >= worm.mass * 1.08;
      const isThreat = worm.mass >= player.mass * 1.08;
      const isTrapping = worm.aiState === 'TRAP';
      if (isTrapping) {
        ctx.strokeStyle = 'rgba(244, 114, 182, 0.78)';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.arc(head.x, head.y, worm.radius * 1.7 + Math.sin(time * 12) * 3, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      const labelY = head.y + worm.radius * 1.85 + 8;
      ctx.font = '800 12px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = isTrapping ? '#f472b6' : canBite ? '#4ade80' : isThreat ? '#fb7185' : '#e2e8f0';
      const tag = isTrapping
        ? `TRAP! ${Math.round(worm.mass)}`
        : canBite
        ? `BITE! ${Math.round(worm.mass)}`
        : isThreat
        ? `DANGER ${Math.round(worm.mass)}`
        : `${worm.name} ${Math.round(worm.mass)}`;
      ctx.fillText(tag, head.x, labelY);
    }

    ctx.restore();
  }

  private drawCrownBadge(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = 'rgba(250, 204, 21, 0.3)';
    ctx.beginPath();
    ctx.arc(0, 0, size * 1.25, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#facc15';
    ctx.strokeStyle = '#fef9c3';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-size * 0.78, size * 0.45);
    ctx.lineTo(-size * 0.85, -size * 0.38);
    ctx.lineTo(-size * 0.32, size * 0.05);
    ctx.lineTo(0, -size * 0.62);
    ctx.lineTo(size * 0.32, size * 0.05);
    ctx.lineTo(size * 0.85, -size * 0.38);
    ctx.lineTo(size * 0.78, size * 0.45);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private drawParticles(ctx: CanvasRenderingContext2D, particles: Particle[]): void {
    for (const p of particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.alpha * (p.life / p.maxLife));
      if (p.ring) {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 3;
        const r = p.size * (1.8 - p.life / p.maxLife);
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(2, r), 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(1, p.size * (p.life / p.maxLife)), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawCallouts(ctx: CanvasRenderingContext2D, callouts: FloatingCallout[]): void {
    for (const c of callouts) {
      ctx.save();
      const alpha = Math.min(1, (c.life / c.maxLife) * 1.4);
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.font = `900 ${Math.round(16 * c.scale)}px system-ui, -apple-system, sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(3, 7, 18, 0.85)';
      ctx.strokeText(c.text, c.x, c.y);
      ctx.fillStyle = c.color;
      ctx.fillText(c.text, c.x, c.y);
      ctx.restore();
    }
  }

  private drawCrownIndicator(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    player: WormEntity,
    crownHolder: WormEntity
  ): void {
    const dx = crownHolder.x - player.x;
    const dy = crownHolder.y - player.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 380) return;

    // Pin Crown Pointer strictly to the outer viewport edge so it never looks like an arena pickup!
    const ang = Math.atan2(dy, dx);
    const padX = 32;
    const padY = 34;
    const halfW = w * 0.5 - padX;
    const halfH = h * 0.5 - padY;
    const cos = Math.cos(ang);
    const sin = Math.sin(ang);
    const scaleX = Math.abs(cos) > 0.001 ? halfW / Math.abs(cos) : Infinity;
    const scaleY = Math.abs(sin) > 0.001 ? halfH / Math.abs(sin) : Infinity;
    const edgeDist = Math.min(scaleX, scaleY);
    const ix = w * 0.5 + cos * edgeDist;
    const iy = h * 0.5 + sin * edgeDist;

    ctx.save();
    ctx.translate(ix, iy);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.rotate(ang);
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.moveTo(24, 0);
    ctx.lineTo(14, -6);
    ctx.lineTo(14, 6);
    ctx.closePath();
    ctx.fill();
    ctx.rotate(-ang);

    ctx.font = '800 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fde047';
    ctx.fillText('👑', 0, 1);
    ctx.restore();
  }

  private drawMinimap(ctx: CanvasRenderingContext2D, w: number, h: number, world: RenderWorldView): void {
    const mapW = w < 640 ? 96 : 128;
    const mapH = Math.round(mapW * (ARENA_H / ARENA_W));
    const mx = w - mapW - 14;
    const my = h < 500 ? 64 : 74;

    ctx.save();
    ctx.fillStyle = 'rgba(7, 11, 30, 0.74)';
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(mx, my, mapW, mapH, 8);
    ctx.fill();
    ctx.stroke();

    const toMapX = (wx: number) => mx + ((wx + ARENA_HALF_W) / ARENA_W) * mapW;
    const toMapY = (wy: number) => my + ((wy + ARENA_HALF_H) / ARENA_H) * mapH;

    // Black holes on minimap
    ctx.fillStyle = '#c084fc';
    for (const bh of world.blackHoles) {
      ctx.beginPath();
      ctx.arc(toMapX(bh.x), toMapY(bh.y), 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Worms
    for (const worm of world.worms) {
      if (!worm.alive) continue;
      ctx.fillStyle = worm.isPlayer ? '#38bdf8' : worm.hasCrown ? '#facc15' : '#fb7185';
      const r = worm.isPlayer ? 3.5 : worm.hasCrown ? 3.2 : 2.2;
      ctx.beginPath();
      ctx.arc(toMapX(worm.x), toMapY(worm.y), r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
