import type { DragonSkinId } from '../data/skins';

export interface KeyBindings {
  up: string;
  down: string;
  left: string;
  right: string;
  boost: string;
  pause: string;
}

export type ControlScheme = 'AUTO' | 'KEYBOARD' | 'MOUSE';

export interface PlayerSettings {
  bgmVolume: number; // 0..100
  sfxVolume: number; // 0..100
  controlScheme: ControlScheme;
  reducedShake: boolean;
  showFirstRunHint: boolean;
  keyBindings: KeyBindings;
}

export interface HighScoreEntry {
  score: number;
  length: number;
  mass: number;
  bounties: number;
  crownSec: number;
  date: string;
}

export interface SaveDataPayload {
  bestScore: number;
  bestLength: number;
  totalRuns: number;
  gold: number;
  ownedSkins: DragonSkinId[];
  equippedSkin: DragonSkinId;
  skinLevels: Record<string, number>;
  highScores: HighScoreEntry[];
  settings: PlayerSettings;
}

export const DEFAULT_KEY_BINDINGS: KeyBindings = {
  up: 'KeyW',
  down: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
  boost: 'Space',
  pause: 'Escape',
};

export const DEFAULT_SETTINGS: PlayerSettings = {
  bgmVolume: 55,
  sfxVolume: 80,
  controlScheme: 'AUTO',
  reducedShake: false,
  showFirstRunHint: true,
  keyBindings: { ...DEFAULT_KEY_BINDINGS },
};

export const DEFAULT_SAVE: SaveDataPayload = {
  bestScore: 0,
  bestLength: 0,
  totalRuns: 0,
  gold: 100,
  ownedSkins: ['azure_wyrm'],
  equippedSkin: 'azure_wyrm',
  skinLevels: { azure_wyrm: 1 },
  highScores: [],
  settings: { ...DEFAULT_SETTINGS, keyBindings: { ...DEFAULT_KEY_BINDINGS } },
};

interface YTGameAPI {
  IN_PLAYABLES_ENV?: boolean;
  game?: {
    firstFrameReady?: () => void;
    gameReady?: () => void;
    saveData?: (data: string) => Promise<void>;
    loadData?: () => Promise<string>;
  };
  system?: {
    isAudioEnabled?: () => boolean;
    onAudioEnabledChange?: (cb: (isAudioEnabled: boolean) => void) => () => void;
    onPause?: (cb: () => void) => () => void;
    onResume?: (cb: () => void) => () => void;
  };
  engagement?: {
    sendScore?: (score: { value: number }) => Promise<void>;
  };
}

declare global {
  interface Window {
    ytgame?: YTGameAPI;
  }
}

const LOCAL_KEY = 'starwyrm_cosmic_arena_save_v1';

export class SDKManager {
  private firstFrameSent = false;
  private gameReadySent = false;

  public get isYouTubeEnv(): boolean {
    return Boolean(window.ytgame && window.ytgame.IN_PLAYABLES_ENV);
  }

  public firstFrameReady(): void {
    if (this.firstFrameSent) return;
    this.firstFrameSent = true;
    try {
      window.ytgame?.game?.firstFrameReady?.();
    } catch {
      // Safe fallback in local mode
    }
  }

  public gameReady(): void {
    if (this.gameReadySent) return;
    this.gameReadySent = true;
    try {
      window.ytgame?.game?.gameReady?.();
    } catch {
      // Safe fallback in local mode
    }
  }

  public isAudioEnabled(): boolean {
    try {
      if (window.ytgame?.system?.isAudioEnabled) {
        return Boolean(window.ytgame.system.isAudioEnabled());
      }
    } catch {
      // fallback
    }
    return true;
  }

  public subscribeLifecycle(handlers: {
    onAudioChange: (enabled: boolean) => void;
    onPause: () => void;
    onResume: () => void;
  }): void {
    try {
      window.ytgame?.system?.onAudioEnabledChange?.((enabled) => {
        handlers.onAudioChange(Boolean(enabled));
      });
      window.ytgame?.system?.onPause?.(() => {
        handlers.onPause();
      });
      window.ytgame?.system?.onResume?.(() => {
        handlers.onResume();
      });
    } catch {
      // local mock mode
    }

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) handlers.onPause();
      else handlers.onResume();
    });
  }

  public async loadData(): Promise<SaveDataPayload> {
    let raw = '';
    try {
      if (window.ytgame?.game?.loadData) {
        raw = (await window.ytgame.game.loadData()) || '';
      }
    } catch {
      raw = '';
    }
    if (!raw) {
      try {
        raw = localStorage.getItem(LOCAL_KEY) || '';
      } catch {
        raw = '';
      }
    }
    if (!raw) {
      return {
        ...DEFAULT_SAVE,
        highScores: [],
        settings: { ...DEFAULT_SETTINGS, keyBindings: { ...DEFAULT_KEY_BINDINGS } },
      };
    }
    try {
      const parsed = JSON.parse(raw) as Partial<SaveDataPayload>;
      const owned: DragonSkinId[] = Array.isArray(parsed.ownedSkins)
        ? (parsed.ownedSkins as DragonSkinId[])
        : ['azure_wyrm'];
      if (!owned.includes('azure_wyrm')) owned.unshift('azure_wyrm');
      const equipped: DragonSkinId =
        parsed.equippedSkin && owned.includes(parsed.equippedSkin as DragonSkinId)
          ? (parsed.equippedSkin as DragonSkinId)
          : 'azure_wyrm';
      return {
        bestScore: Number(parsed.bestScore) || 0,
        bestLength: Number(parsed.bestLength) || 0,
        totalRuns: Number(parsed.totalRuns) || 0,
        gold: typeof parsed.gold === 'number' ? Math.max(0, Math.round(parsed.gold)) : 100,
        ownedSkins: owned,
        equippedSkin: equipped,
        skinLevels:
          parsed.skinLevels && typeof parsed.skinLevels === 'object'
            ? { azure_wyrm: 1, ...parsed.skinLevels }
            : { azure_wyrm: 1 },
        highScores: Array.isArray(parsed.highScores) ? parsed.highScores.slice(0, 8) : [],
        settings: {
          ...DEFAULT_SETTINGS,
          ...(parsed.settings || {}),
          keyBindings: {
            ...DEFAULT_KEY_BINDINGS,
            ...(parsed.settings?.keyBindings || {}),
          },
        },
      };
    } catch {
      return {
        ...DEFAULT_SAVE,
        highScores: [],
        settings: { ...DEFAULT_SETTINGS, keyBindings: { ...DEFAULT_KEY_BINDINGS } },
      };
    }
  }

  public async saveData(payload: SaveDataPayload): Promise<void> {
    const serialized = JSON.stringify(payload);
    try {
      localStorage.setItem(LOCAL_KEY, serialized);
    } catch {
      // ignore storage quota
    }
    try {
      if (window.ytgame?.game?.saveData) {
        await window.ytgame.game.saveData(serialized);
      }
    } catch {
      // ignore in local mock mode
    }
  }

  public async sendScore(score: number): Promise<void> {
    const value = Math.max(0, Math.round(score));
    try {
      if (window.ytgame?.engagement?.sendScore) {
        await window.ytgame.engagement.sendScore({ value });
      }
    } catch {
      // local mock mode
    }
  }

  /**
   * Rewarded Ad flow compliant with YouTube Playables.
   * - GOLD_BONUS: standard 5s rewarded ad (+150 Gold).
   * - HIGH_SCORE_REVIVE: extended 15s high-value rewarded ad to revive & keep full High Score!
   */
  public showRewardedAd(
    kind: 'GOLD_BONUS' | 'HIGH_SCORE_REVIVE',
    rewardTitle: string
  ): Promise<boolean> {
    const durationSec = kind === 'HIGH_SCORE_REVIVE' ? 15 : 5;
    return new Promise((resolve) => {
      const overlay = document.createElement('div');
      overlay.className = 'ad-modal-backdrop';
      overlay.innerHTML = `
        <div class="ad-modal-card">
          <div class="ad-badge">${kind === 'HIGH_SCORE_REVIVE' ? 'EXTENDED REWARDED AD (15s)' : 'REWARDED AD (5s)'}</div>
          <div class="ad-title">${rewardTitle}</div>
          <div class="ad-sub">Watching sponsor preview to unlock your cosmic reward...</div>
          <div class="ad-progress-track"><div class="ad-progress-fill" style="width:0%"></div></div>
          <div class="ad-countdown">Reward unlocks in <b>${durationSec}s</b></div>
          <button class="btn secondary ad-cancel-btn" style="margin-top:12px;width:100%;">Cancel (No Reward)</button>
        </div>
      `;
      document.body.appendChild(overlay);

      const fill = overlay.querySelector('.ad-progress-fill') as HTMLElement;
      const cdEl = overlay.querySelector('.ad-countdown') as HTMLElement;
      const cancelBtn = overlay.querySelector('.ad-cancel-btn') as HTMLButtonElement;

      let finished = false;
      const startTs = performance.now();
      const totalMs = durationSec * 1000;

      const cleanup = (granted: boolean) => {
        if (finished) return;
        finished = true;
        clearInterval(timer);
        overlay.remove();
        resolve(granted);
      };

      cancelBtn.addEventListener('click', () => cleanup(false));

      const timer = window.setInterval(() => {
        const elapsed = performance.now() - startTs;
        const pct = Math.min(100, (elapsed / totalMs) * 100);
        const rem = Math.max(0, Math.ceil((totalMs - elapsed) / 1000));
        fill.style.width = `${pct.toFixed(1)}%`;
        cdEl.innerHTML = rem > 0 ? `Reward unlocks in <b>${rem}s</b>` : `<b style="color:#4ade80;">Reward Granted!</b>`;
        if (elapsed >= totalMs) {
          cleanup(true);
        }
      }, 100);
    });
  }
}
