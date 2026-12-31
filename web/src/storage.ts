import type { GameSettings, LeaderboardEntry, LevelRecord } from './types';

const STORAGE_KEY = 'tura_oval_breakout_v1';

interface PersistedData {
  settings: GameSettings;
  leaderboard: LeaderboardEntry[];
  levelRecords: Record<number, LevelRecord>;
  stats: {
    totalBricks: number;
    gamesPlayed: number;
    bestCombo: number;
  };
}

const DEFAULT_SETTINGS: GameSettings = {
  mouseSensitivity: 1.0,
  invertDirection: false,
  cameraMode: 'angled',
  touchButtons: 'auto',
  sfxEnabled: true,
  musicEnabled: true,
  screenShake: true,
  playerName: 'Pelaaja',
};

const SEED_LEADERBOARD: LeaderboardEntry[] = [
  {
    id: 'seed-1',
    name: 'NOVA',
    score: 84500,
    timeSec: 542.4,
    levelReached: 15,
    completed: true,
    date: '2026-01-01',
  },
  {
    id: 'seed-2',
    name: 'ORBIT',
    score: 52300,
    timeSec: 398.1,
    levelReached: 11,
    completed: false,
    date: '2026-01-01',
  },
  {
    id: 'seed-3',
    name: 'PULSAR',
    score: 31800,
    timeSec: 264.7,
    levelReached: 7,
    completed: false,
    date: '2026-01-01',
  },
  {
    id: 'seed-4',
    name: 'PRISM',
    score: 16400,
    timeSec: 152.2,
    levelReached: 4,
    completed: false,
    date: '2026-01-01',
  },
  {
    id: 'seed-5',
    name: 'SPARK',
    score: 7200,
    timeSec: 78.5,
    levelReached: 2,
    completed: false,
    date: '2026-01-01',
  },
];

function createDefaultData(): PersistedData {
  return {
    settings: { ...DEFAULT_SETTINGS },
    leaderboard: SEED_LEADERBOARD.map((e) => ({ ...e })),
    levelRecords: {},
    stats: {
      totalBricks: 0,
      gamesPlayed: 0,
      bestCombo: 0,
    },
  };
}

class StorageManager {
  private data: PersistedData;

  constructor() {
    this.data = this.load();
  }

  private load(): PersistedData {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return createDefaultData();
      const parsed = JSON.parse(raw) as Partial<PersistedData>;
      return {
        settings: { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) },
        leaderboard: Array.isArray(parsed.leaderboard)
          ? parsed.leaderboard
          : SEED_LEADERBOARD.map((e) => ({ ...e })),
        levelRecords: parsed.levelRecords ?? {},
        stats: {
          totalBricks: parsed.stats?.totalBricks ?? 0,
          gamesPlayed: parsed.stats?.gamesPlayed ?? 0,
          bestCombo: parsed.stats?.bestCombo ?? 0,
        },
      };
    } catch {
      return createDefaultData();
    }
  }

  private save(): void {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      // Ignore quota / private browsing errors
    }
  }

  getSettings(): GameSettings {
    return { ...this.data.settings };
  }

  updateSettings(patch: Partial<GameSettings>): GameSettings {
    this.data.settings = { ...this.data.settings, ...patch };
    this.save();
    return this.getSettings();
  }

  getLeaderboard(): LeaderboardEntry[] {
    return [...this.data.leaderboard].sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.timeSec - b.timeSec;
    });
  }

  addLeaderboardEntry(
    name: string,
    score: number,
    timeSec: number,
    levelReached: number,
    completed: boolean
  ): { entry: LeaderboardEntry; rank: number } {
    const cleanName = name.trim().slice(0, 16) || 'Pelaaja';
    this.data.settings.playerName = cleanName;

    const entry: LeaderboardEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: cleanName,
      score: Math.round(score),
      timeSec: Math.round(timeSec * 10) / 10,
      levelReached,
      completed,
      date: new Date().toISOString().slice(0, 10),
    };

    this.data.leaderboard.push(entry);
    this.data.leaderboard.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.timeSec - b.timeSec;
    });
    this.data.leaderboard = this.data.leaderboard.slice(0, 12);
    this.save();

    const rank = this.data.leaderboard.findIndex((e) => e.id === entry.id) + 1;
    return { entry, rank };
  }

  qualifiesForLeaderboard(score: number): boolean {
    if (score <= 0) return false;
    const board = this.getLeaderboard();
    if (board.length < 12) return true;
    return score > board[board.length - 1].score;
  }

  getLevelRecord(levelId: number): LevelRecord | null {
    return this.data.levelRecords[levelId]
      ? { ...this.data.levelRecords[levelId] }
      : null;
  }

  getAllLevelRecords(): Record<number, LevelRecord> {
    return { ...this.data.levelRecords };
  }

  saveLevelResult(
    levelId: number,
    completed: boolean,
    score: number,
    timeSec: number,
    stars: number
  ): { isNewBestScore: boolean; isNewBestTime: boolean } {
    const prev = this.data.levelRecords[levelId];
    let isNewBestScore = false;
    let isNewBestTime = false;

    if (!prev) {
      isNewBestScore = score > 0;
      isNewBestTime = completed;
      this.data.levelRecords[levelId] = {
        bestScore: Math.round(score),
        bestTimeSec: completed ? Math.round(timeSec * 10) / 10 : null,
        stars: completed ? stars : 0,
        completed,
      };
    } else {
      if (score > prev.bestScore) {
        prev.bestScore = Math.round(score);
        isNewBestScore = true;
      }
      if (completed) {
        prev.completed = true;
        if (stars > prev.stars) prev.stars = stars;
        const roundedTime = Math.round(timeSec * 10) / 10;
        if (prev.bestTimeSec === null || roundedTime < prev.bestTimeSec) {
          prev.bestTimeSec = roundedTime;
          isNewBestTime = true;
        }
      }
    }

    this.save();
    return { isNewBestScore, isNewBestTime };
  }

  recordRunStats(bricks: number, maxCombo: number): void {
    this.data.stats.totalBricks += bricks;
    this.data.stats.gamesPlayed += 1;
    if (maxCombo > this.data.stats.bestCombo) {
      this.data.stats.bestCombo = maxCombo;
    }
    this.save();
  }

  getStats(): { totalBricks: number; gamesPlayed: number; bestCombo: number } {
    return { ...this.data.stats };
  }

  clearLeaderboard(): void {
    this.data.leaderboard = [];
    this.save();
  }
}

export const storage = new StorageManager();
