import './styles.css';
import { StarwyrmEngine } from './game/gameEngine';
import { HudState, RunSummary } from './game/types';
import {
  ControlScheme,
  DEFAULT_KEY_BINDINGS,
  DEFAULT_SAVE,
  KeyBindings,
  SaveDataPayload,
  SDKManager,
} from './sdk/sdkManager';

function formatKeyCode(code: string): string {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Arrow')) return code.slice(5);
  if (code === 'Space') return 'SPACE';
  if (code === 'Escape') return 'ESC';
  return code;
}

class StarwyrmApp {
  private sdk = new SDKManager();
  private engine!: StarwyrmEngine;
  private save: SaveDataPayload = {
    ...DEFAULT_SAVE,
    highScores: [],
    settings: { ...DEFAULT_SAVE.settings, keyBindings: { ...DEFAULT_KEY_BINDINGS } },
  };

  private uiRoot!: HTMLElement;
  private hudLayer!: HTMLElement;
  private titleOverlay!: HTMLElement;
  private pauseOverlay!: HTMLElement;
  private settingsOverlay!: HTMLElement;
  private resultsOverlay!: HTMLElement;
  private touchControls!: HTMLElement;
  private firstHintEl!: HTMLElement;

  private hudScore!: HTMLElement;
  private hudLength!: HTMLElement;
  private hudMass!: HTMLElement;
  private hudCrown!: HTMLElement;
  private hudThreat!: HTMLElement;
  private hudBanner!: HTMLElement;
  private boostFill!: HTMLElement;
  private boostLabel!: HTMLElement;
  private btnMute!: HTMLButtonElement;

  private joyZone!: HTMLElement;
  private joyBase!: HTMLElement;
  private joyKnob!: HTMLElement;
  private touchBoostBtn!: HTMLButtonElement;
  private joyPointerId: number | null = null;
  private joyOrigin = { x: 78, y: 0 };

  private settingsReturnTo: 'TITLE' | 'PAUSED' = 'TITLE';
  private rebindingAction: keyof KeyBindings | null = null;
  private isTouchDevice = false;
  private firstHintTimer: number | null = null;
  private userMuted = false;

  constructor() {
    this.isTouchDevice =
      'ontouchstart' in window || navigator.maxTouchPoints > 0 || window.matchMedia('(pointer: coarse)').matches;

    this.uiRoot = document.getElementById('ui-root')!;
    this.mountDOM();

    const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
    this.engine = new StarwyrmEngine(canvas, this.save.settings, {
      onHud: (state) => this.updateHud(state),
      onRunEnd: (summary) => void this.handleRunEnd(summary),
      onFirstFrame: () => {
        this.sdk.firstFrameReady();
        this.sdk.gameReady();
      },
      onTogglePause: () => this.togglePause(),
    });

    this.engine.audio.setSystemAudioEnabled(this.sdk.isAudioEnabled());
    this.sdk.subscribeLifecycle({
      onAudioChange: (enabled) => {
        this.engine.audio.setSystemAudioEnabled(enabled && !this.userMuted);
        this.syncMuteIcon();
      },
      onPause: () => {
        if (this.engine.getPhase() === 'PLAYING') {
          this.openPause();
        } else {
          this.engine.audio.setPaused(true);
        }
      },
      onResume: () => {
        if (this.engine.getPhase() !== 'PAUSED') {
          this.engine.audio.setPaused(false);
        }
      },
    });

    void this.initSave();
  }

  private async initSave(): Promise<void> {
    this.save = await this.sdk.loadData();
    this.engine.setBestScore(this.save.bestScore);
    this.engine.applySettings(this.save.settings);
    this.renderTitleHighScores();
  }

  private mountDOM(): void {
    this.uiRoot.innerHTML = `
      <!-- IN-GAME HUD -->
      <div id="hud-layer" class="hud-layer hidden">
        <div class="hud-top-left">
          <div class="hud-score-row">
            <div id="hud-score" class="hud-pill score-pill">SCORE 0</div>
            <div id="hud-length" class="hud-pill">LEN 12</div>
            <div id="hud-mass" class="hud-pill">MASS 26</div>
          </div>
          <div class="hud-score-row">
            <div id="hud-crown" class="hud-pill crown-pill">👑 LEADER: —</div>
            <div id="hud-threat" class="hud-pill threat-pill">SECTOR 1</div>
          </div>
        </div>

        <div class="hud-top-right">
          <button id="btn-mute" class="hud-icon-btn" title="Mute / Unmute">🔊</button>
          <button id="btn-pause" class="hud-icon-btn" title="Pause">⏸</button>
        </div>

        <div id="hud-banner" class="hud-banner hidden"></div>

        <div id="first-hint" class="first-hint-toast hidden">
          <b>STEER:</b> WASD / Arrows / Mouse / Touch Stick &nbsp;•&nbsp; <b>BOOST:</b> SPACE / Click / Boost Button<br/>
          Eat celestials to grow • <span style="color:#4ade80">Slice smaller rivals</span> • Dodge Solar Flares, Black Holes & red giants!
        </div>

        <div class="boost-bar-wrap">
          <span id="boost-label" class="boost-label">⚡ BOOST</span>
          <div class="boost-track">
            <div id="boost-fill" class="boost-fill"></div>
          </div>
        </div>
      </div>

      <!-- MOBILE TOUCH CONTROLS -->
      <div id="touch-controls" class="touch-controls hidden">
        <div id="joy-zone" class="joy-zone">
          <div id="joy-base" class="joy-base">
            <div id="joy-knob" class="joy-knob"></div>
          </div>
        </div>
        <button id="touch-boost-btn" class="touch-boost-btn">⚡<span>BOOST</span></button>
      </div>

      <!-- TITLE SCREEN -->
      <div id="title-overlay" class="overlay-backdrop">
        <div class="modal-card title-card">
          <div style="text-align:center;">
            <div class="title-badge">COSMIC ARCADE ARENA</div>
            <h1 class="game-title">STARWYRM</h1>
            <p class="game-tagline">
              Devour glowing motes, comets & moons to grow your cosmic wyrm. Slice smaller rivals in half, steal the Bounty Crown, and outlive solar flares & black holes!
            </p>
          </div>

          <div class="quick-legend">
            <div class="legend-item"><b>⚡ BOOST</b>Thread tight gaps</div>
            <div class="legend-item"><b>🦷 BITE</b>Slice smaller rivals</div>
            <div class="legend-item"><b>👑 CROWN</b>1.5x score chase</div>
          </div>

          <div class="btn-stack">
            <button id="btn-play" class="btn primary">▶ PLAY NOW</button>
            <button id="btn-title-settings" class="btn secondary">⚙ SETTINGS & CONTROLS</button>
          </div>

          <div id="title-hs-box" class="hs-box">
            <div class="hs-title">🏆 GALAXY HIGH SCORES</div>
            <div id="title-hs-list"></div>
          </div>
        </div>
      </div>

      <!-- PAUSE OVERLAY -->
      <div id="pause-overlay" class="overlay-backdrop hidden">
        <div class="modal-card">
          <h2 class="game-title" style="font-size:26px;text-align:center;">PAUSED</h2>
          <p class="game-tagline" style="text-align:center;">Catch your breath in the starfield.</p>
          <div class="btn-stack">
            <button id="btn-resume" class="btn primary">▶ RESUME</button>
            <button id="btn-pause-restart" class="btn gold">↻ RESTART RUN</button>
            <button id="btn-pause-settings" class="btn secondary">⚙ SETTINGS & CONTROLS</button>
            <button id="btn-pause-title" class="btn secondary">⌂ TITLE SCREEN</button>
          </div>
        </div>
      </div>

      <!-- SETTINGS & KEY REBINDING OVERLAY -->
      <div id="settings-overlay" class="overlay-backdrop hidden">
        <div class="modal-card">
          <h2 class="game-title" style="font-size:24px;text-align:center;">SETTINGS & CONTROLS</h2>

          <div class="set-row">
            <span>Music Volume (<b id="lbl-bgm">55%</b>)</span>
            <input id="inp-bgm" type="range" min="0" max="100" value="55" />
          </div>
          <div class="set-row">
            <span>SFX Volume (<b id="lbl-sfx">80%</b>)</span>
            <input id="inp-sfx" type="range" min="0" max="100" value="80" />
          </div>
          <div class="set-row">
            <span>Desktop Steering</span>
            <select id="inp-scheme">
              <option value="AUTO">Auto (Keys + Mouse + Gamepad)</option>
              <option value="KEYBOARD">Keyboard + Gamepad Only</option>
              <option value="MOUSE">Mouse Cursor Follow</option>
            </select>
          </div>
          <div class="set-row">
            <span>Reduced Screen Shake</span>
            <input id="inp-shake" type="checkbox" />
          </div>

          <div style="margin-top:10px;font-size:11.5px;font-weight:800;color:#facc15;">
            KEY BINDINGS (CLICK ANY ACTION TO REBIND)
          </div>
          <div id="rebind-grid" class="rebind-grid"></div>

          <div class="btn-row">
            <button id="btn-reset-keys" class="btn secondary">Reset Defaults</button>
            <button id="btn-close-settings" class="btn primary">✔ SAVE & BACK</button>
          </div>
        </div>
      </div>

      <!-- RESULTS SUMMARY OVERLAY -->
      <div id="results-overlay" class="overlay-backdrop hidden">
        <div class="modal-card">
          <div style="text-align:center;">
            <div id="res-badge" class="title-badge">RUN COMPLETE</div>
            <h2 id="res-score" class="game-title" style="font-size:34px;">0 PTS</h2>
            <div id="res-cause" class="death-cause"></div>
          </div>

          <div class="summary-grid">
            <div class="stat-card"><div class="stat-label">Length</div><div id="res-len" class="stat-val">0</div></div>
            <div class="stat-card"><div class="stat-label">Mass</div><div id="res-mass" class="stat-val">0</div></div>
            <div class="stat-card"><div class="stat-label">Bounties</div><div id="res-bounties" class="stat-val gold">0</div></div>
            <div class="stat-card"><div class="stat-label">Crown Hold</div><div id="res-crown" class="stat-val gold">0.0s</div></div>
            <div class="stat-card"><div class="stat-label">Hazards Survived</div><div id="res-hazards" class="stat-val">0</div></div>
            <div class="stat-card"><div class="stat-label">Best Score</div><div id="res-best" class="stat-val gold">0</div></div>
          </div>

          <div class="btn-stack">
            <button id="btn-play-again" class="btn primary">↻ PLAY AGAIN (SPACE)</button>
            <button id="btn-res-title" class="btn secondary">⌂ TITLE & HIGH SCORES</button>
          </div>
        </div>
      </div>
    `;

    this.hudLayer = document.getElementById('hud-layer')!;
    this.titleOverlay = document.getElementById('title-overlay')!;
    this.pauseOverlay = document.getElementById('pause-overlay')!;
    this.settingsOverlay = document.getElementById('settings-overlay')!;
    this.resultsOverlay = document.getElementById('results-overlay')!;
    this.touchControls = document.getElementById('touch-controls')!;
    this.firstHintEl = document.getElementById('first-hint')!;

    this.hudScore = document.getElementById('hud-score')!;
    this.hudLength = document.getElementById('hud-length')!;
    this.hudMass = document.getElementById('hud-mass')!;
    this.hudCrown = document.getElementById('hud-crown')!;
    this.hudThreat = document.getElementById('hud-threat')!;
    this.hudBanner = document.getElementById('hud-banner')!;
    this.boostFill = document.getElementById('boost-fill')!;
    this.boostLabel = document.getElementById('boost-label')!;
    this.btnMute = document.getElementById('btn-mute') as HTMLButtonElement;

    this.joyZone = document.getElementById('joy-zone')!;
    this.joyBase = document.getElementById('joy-base')!;
    this.joyKnob = document.getElementById('joy-knob')!;
    this.touchBoostBtn = document.getElementById('touch-boost-btn') as HTMLButtonElement;

    this.bindUIEvents();
    this.bindTouchControls();
  }

  private bindUIEvents(): void {
    document.getElementById('btn-play')!.addEventListener('click', () => this.startPlay());
    document.getElementById('btn-play-again')!.addEventListener('click', () => this.startPlay());
    document.getElementById('btn-pause-restart')!.addEventListener('click', () => this.startPlay());

    document.getElementById('btn-pause')!.addEventListener('click', () => this.openPause());
    document.getElementById('btn-resume')!.addEventListener('click', () => this.closePause());

    this.btnMute.addEventListener('click', () => {
      this.userMuted = !this.userMuted;
      this.engine.audio.setSystemAudioEnabled(this.sdk.isAudioEnabled() && !this.userMuted);
      this.syncMuteIcon();
    });

    document.getElementById('btn-title-settings')!.addEventListener('click', () => this.openSettings('TITLE'));
    document.getElementById('btn-pause-settings')!.addEventListener('click', () => this.openSettings('PAUSED'));
    document.getElementById('btn-close-settings')!.addEventListener('click', () => this.closeSettings());

    document.getElementById('btn-pause-title')!.addEventListener('click', () => this.goTitle());
    document.getElementById('btn-res-title')!.addEventListener('click', () => this.goTitle());

    document.getElementById('btn-reset-keys')!.addEventListener('click', () => {
      this.save.settings.keyBindings = { ...DEFAULT_KEY_BINDINGS };
      this.engine.applySettings(this.save.settings);
      this.renderRebindGrid();
      void this.sdk.saveData(this.save);
    });

    const bgmInp = document.getElementById('inp-bgm') as HTMLInputElement;
    const sfxInp = document.getElementById('inp-sfx') as HTMLInputElement;
    const schemeSel = document.getElementById('inp-scheme') as HTMLSelectElement;
    const shakeChk = document.getElementById('inp-shake') as HTMLInputElement;

    bgmInp.addEventListener('input', () => {
      this.save.settings.bgmVolume = Number(bgmInp.value);
      document.getElementById('lbl-bgm')!.textContent = `${bgmInp.value}%`;
      this.engine.applySettings(this.save.settings);
    });
    sfxInp.addEventListener('input', () => {
      this.save.settings.sfxVolume = Number(sfxInp.value);
      document.getElementById('lbl-sfx')!.textContent = `${sfxInp.value}%`;
      this.engine.applySettings(this.save.settings);
    });
    schemeSel.addEventListener('change', () => {
      this.save.settings.controlScheme = schemeSel.value as ControlScheme;
      this.engine.applySettings(this.save.settings);
    });
    shakeChk.addEventListener('change', () => {
      this.save.settings.reducedShake = shakeChk.checked;
      this.engine.applySettings(this.save.settings);
    });

    // Global key listener for key rebinding & instant restart on Game Over
    window.addEventListener('keydown', (e) => {
      if (this.rebindingAction) {
        e.preventDefault();
        e.stopPropagation();
        this.save.settings.keyBindings[this.rebindingAction] = e.code;
        this.rebindingAction = null;
        this.engine.applySettings(this.save.settings);
        this.renderRebindGrid();
        void this.sdk.saveData(this.save);
        return;
      }
      if (!this.resultsOverlay.classList.contains('hidden') && (e.code === 'Space' || e.code === 'Enter')) {
        e.preventDefault();
        this.startPlay();
      }
    });
  }

  private bindTouchControls(): void {
    const maxRadius = 40;
    this.joyZone.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') return;
      this.isTouchDevice = true;
      this.joyPointerId = e.pointerId;
      this.joyZone.setPointerCapture(e.pointerId);
      const x = Math.max(66, Math.min(window.innerWidth * 0.36, e.clientX));
      const y = Math.max(120, Math.min(window.innerHeight - 66, e.clientY));
      this.joyOrigin = { x, y };
      this.joyBase.style.left = `${x}px`;
      this.joyBase.style.bottom = `${window.innerHeight - y}px`;
      this.joyKnob.style.transform = 'translate(0px, 0px)';
    });

    this.joyZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.joyPointerId) return;
      const dx = e.clientX - this.joyOrigin.x;
      const dy = e.clientY - this.joyOrigin.y;
      const dist = Math.hypot(dx, dy);
      const clamped = Math.min(maxRadius, dist);
      const ang = Math.atan2(dy, dx);
      const kx = Math.cos(ang) * clamped;
      const ky = Math.sin(ang) * clamped;
      this.joyKnob.style.transform = `translate(${kx}px, ${ky}px)`;
      this.engine.setTouchMove(kx / maxRadius, ky / maxRadius);
    });

    const resetJoy = (e: PointerEvent) => {
      if (e.pointerId !== this.joyPointerId) return;
      this.joyPointerId = null;
      this.joyKnob.style.transform = 'translate(0px, 0px)';
      this.engine.setTouchMove(0, 0);
    };
    this.joyZone.addEventListener('pointerup', resetJoy);
    this.joyZone.addEventListener('pointercancel', resetJoy);

    this.touchBoostBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.engine.audio.unlock();
      this.touchBoostBtn.classList.add('active');
      this.engine.setTouchBoost(true);
    });
    const endBoost = () => {
      this.touchBoostBtn.classList.remove('active');
      this.engine.setTouchBoost(false);
    };
    this.touchBoostBtn.addEventListener('pointerup', endBoost);
    this.touchBoostBtn.addEventListener('pointercancel', endBoost);
    this.touchBoostBtn.addEventListener('pointerleave', endBoost);
  }

  private startPlay(): void {
    this.engine.audio.playClick();
    this.titleOverlay.classList.add('hidden');
    this.pauseOverlay.classList.add('hidden');
    this.settingsOverlay.classList.add('hidden');
    this.resultsOverlay.classList.add('hidden');
    this.hudLayer.classList.remove('hidden');
    this.touchControls.classList.toggle('hidden', !this.isTouchDevice);

    if (this.save.settings.showFirstRunHint || this.save.totalRuns === 0) {
      this.firstHintEl.classList.remove('hidden');
      if (this.firstHintTimer !== null) clearTimeout(this.firstHintTimer);
      this.firstHintTimer = window.setTimeout(() => {
        this.firstHintEl.classList.add('hidden');
      }, 7000);
      this.save.settings.showFirstRunHint = false;
      void this.sdk.saveData(this.save);
    }

    this.engine.startRun();
  }

  private togglePause(): void {
    if (this.engine.getPhase() === 'PLAYING') this.openPause();
    else if (this.engine.getPhase() === 'PAUSED') this.closePause();
  }

  private openPause(): void {
    this.engine.setPaused(true);
    this.pauseOverlay.classList.remove('hidden');
    this.touchControls.classList.add('hidden');
  }

  private closePause(): void {
    this.engine.audio.playClick();
    this.pauseOverlay.classList.add('hidden');
    this.settingsOverlay.classList.add('hidden');
    this.touchControls.classList.toggle('hidden', !this.isTouchDevice);
    this.engine.setPaused(false);
  }

  private openSettings(returnTo: 'TITLE' | 'PAUSED'): void {
    this.engine.audio.playClick();
    this.settingsReturnTo = returnTo;
    this.rebindingAction = null;
    this.titleOverlay.classList.add('hidden');
    this.pauseOverlay.classList.add('hidden');

    (document.getElementById('inp-bgm') as HTMLInputElement).value = String(this.save.settings.bgmVolume);
    document.getElementById('lbl-bgm')!.textContent = `${this.save.settings.bgmVolume}%`;
    (document.getElementById('inp-sfx') as HTMLInputElement).value = String(this.save.settings.sfxVolume);
    document.getElementById('lbl-sfx')!.textContent = `${this.save.settings.sfxVolume}%`;
    (document.getElementById('inp-scheme') as HTMLSelectElement).value = this.save.settings.controlScheme;
    (document.getElementById('inp-shake') as HTMLInputElement).checked = this.save.settings.reducedShake;

    this.renderRebindGrid();
    this.settingsOverlay.classList.remove('hidden');
  }

  private closeSettings(): void {
    this.engine.audio.playClick();
    this.rebindingAction = null;
    this.settingsOverlay.classList.add('hidden');
    void this.sdk.saveData(this.save);
    if (this.settingsReturnTo === 'TITLE') {
      this.titleOverlay.classList.remove('hidden');
    } else {
      this.pauseOverlay.classList.remove('hidden');
    }
  }

  private renderRebindGrid(): void {
    const grid = document.getElementById('rebind-grid')!;
    const labels: { key: keyof KeyBindings; name: string }[] = [
      { key: 'up', name: 'Steer Up' },
      { key: 'down', name: 'Steer Down' },
      { key: 'left', name: 'Steer Left' },
      { key: 'right', name: 'Steer Right' },
      { key: 'boost', name: 'Boost' },
      { key: 'pause', name: 'Pause' },
    ];
    grid.innerHTML = labels
      .map((item) => {
        const listening = this.rebindingAction === item.key;
        const val = listening ? 'PRESS KEY...' : formatKeyCode(this.save.settings.keyBindings[item.key]);
        return `
          <button class="rebind-btn ${listening ? 'listening' : ''}" data-rebind="${item.key}">
            <span>${item.name}</span>
            <span class="rebind-key">${val}</span>
          </button>
        `;
      })
      .join('');

    grid.querySelectorAll<HTMLButtonElement>('[data-rebind]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.rebindingAction = btn.dataset.rebind as keyof KeyBindings;
        this.renderRebindGrid();
      });
    });
  }

  private goTitle(): void {
    this.engine.audio.playClick();
    this.pauseOverlay.classList.add('hidden');
    this.resultsOverlay.classList.add('hidden');
    this.hudLayer.classList.add('hidden');
    this.touchControls.classList.add('hidden');
    this.renderTitleHighScores();
    this.titleOverlay.classList.remove('hidden');
    this.engine.returnToTitle();
  }

  private syncMuteIcon(): void {
    const muted = this.userMuted || !this.sdk.isAudioEnabled();
    this.btnMute.textContent = muted ? '🔇' : '🔊';
  }

  private renderTitleHighScores(): void {
    const list = document.getElementById('title-hs-list')!;
    if (this.save.highScores.length === 0) {
      list.innerHTML = `<div class="hs-row"><span style="color:#94a3b8;">No runs recorded yet. Launch into the arena!</span></div>`;
      return;
    }
    list.innerHTML = this.save.highScores
      .slice(0, 5)
      .map(
        (h, i) => `
          <div class="hs-row">
            <span>#${i + 1} &nbsp; <b>${h.score.toLocaleString()} PTS</b></span>
            <span style="color:#94a3b8;">Len ${h.length} • Mass ${h.mass} • 👑 ${h.crownSec}s</span>
          </div>
        `
      )
      .join('');
  }

  private async handleRunEnd(summary: RunSummary): Promise<void> {
    this.touchControls.classList.add('hidden');
    this.save.totalRuns += 1;
    if (summary.score > this.save.bestScore) this.save.bestScore = summary.score;
    if (summary.length > this.save.bestLength) this.save.bestLength = summary.length;

    this.save.highScores.push({
      score: summary.score,
      length: summary.length,
      mass: summary.mass,
      bounties: summary.bountiesCollected,
      crownSec: summary.crownHoldSec,
      date: new Date().toISOString().slice(0, 10),
    });
    this.save.highScores.sort((a, b) => b.score - a.score);
    this.save.highScores = this.save.highScores.slice(0, 6);

    await this.sdk.saveData(this.save);
    await this.sdk.sendScore(summary.score);

    document.getElementById('res-badge')!.textContent = summary.isNewBest ? '★ NEW HIGH SCORE! ★' : 'RUN COMPLETE';
    document.getElementById('res-score')!.textContent = `${summary.score.toLocaleString()} PTS`;
    document.getElementById('res-cause')!.textContent = summary.causeOfDeath;
    document.getElementById('res-len')!.textContent = `${summary.length} segs`;
    document.getElementById('res-mass')!.textContent = `${summary.mass}`;
    document.getElementById('res-bounties')!.textContent = `${summary.bountiesCollected}`;
    document.getElementById('res-crown')!.textContent = `${summary.crownHoldSec.toFixed(1)}s`;
    document.getElementById('res-hazards')!.textContent = `${summary.hazardsSurvived}`;
    document.getElementById('res-best')!.textContent = `${summary.bestScore.toLocaleString()}`;

    this.resultsOverlay.classList.remove('hidden');
  }

  private updateHud(s: HudState): void {
    if (s.phase !== 'PLAYING') return;
    this.hudScore.textContent = `SCORE ${s.score.toLocaleString()}${s.comboCount >= 3 ? ` (x${s.comboCount})` : ''}`;
    this.hudLength.textContent = `LEN ${s.length}`;
    this.hudMass.textContent = `MASS ${s.mass}`;
    this.hudCrown.textContent = s.hasCrown ? `👑 CROWN HELD (${s.crownHoldSec.toFixed(0)}s)` : `👑 ${s.crownHolderName}`;
    this.hudThreat.textContent = `${s.threatLabel} • AI LV.${s.aiLevel}`;

    this.boostFill.style.width = `${s.boostEnergy}%`;
    this.boostFill.classList.toggle('exhausted', s.boostExhausted);
    this.boostLabel.textContent = s.boostExhausted ? '🔥 COOLING' : s.isBoosting ? '⚡ BOOSTING!' : '⚡ BOOST';

    if (s.bannerText) {
      this.hudBanner.textContent = s.bannerText;
      this.hudBanner.style.borderColor = s.bannerColor;
      this.hudBanner.style.color = s.bannerColor;
      this.hudBanner.classList.remove('hidden');
    } else {
      this.hudBanner.classList.add('hidden');
    }
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new StarwyrmApp();
});
