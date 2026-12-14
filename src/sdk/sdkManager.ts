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
      return {
        bestScore: Number(parsed.bestScore) || 0,
        bestLength: Number(parsed.bestLength) || 0,
        totalRuns: Number(parsed.totalRuns) || 0,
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
}
