import fs from 'node:fs';
import path from 'node:path';
import type { AlertLogEntry, AlertSettings, PriceAlert } from '../src/types.ts';
import { DEFAULT_WATCHLIST } from '../src/types.ts';

export interface PersistentStore {
  alerts: PriceAlert[];
  settings: AlertSettings;
  logs: AlertLogEntry[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'orange-crypto-store.json');

const DEFAULT_SETTINGS: AlertSettings = {
  quietHours: {
    enabled: true,
    startTime: '23:00',
    endTime: '07:00',
    timezoneOffsetMin: -540, // KST (UTC+9)
  },
  soundEnabled: true,
  pushEnabled: true,
  vibrateEnabled: true,
  backgroundMonitorEnabled: true,
  lowBatteryStopEnabled: true,
  lowBatteryThreshold: 15,
  defaultExchange: 'upbit',
  watchlist: [...DEFAULT_WATCHLIST],
};

let memoryStore: PersistentStore | null = null;

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function loadStore(): PersistentStore {
  if (memoryStore) return memoryStore;
  ensureDataDir();

  if (fs.existsSync(STORE_PATH)) {
    try {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistentStore>;
      const watchlist =
        Array.isArray(parsed.settings?.watchlist) && parsed.settings.watchlist.length > 0
          ? parsed.settings.watchlist.filter((s): s is string => typeof s === 'string')
          : [...DEFAULT_WATCHLIST];

      memoryStore = {
        alerts: Array.isArray(parsed.alerts) ? parsed.alerts : [],
        settings: {
          ...DEFAULT_SETTINGS,
          ...(parsed.settings ?? {}),
          watchlist,
          quietHours: {
            ...DEFAULT_SETTINGS.quietHours,
            ...(parsed.settings?.quietHours ?? {}),
          },
        },
        logs: Array.isArray(parsed.logs) ? parsed.logs.slice(0, 500) : [],
      };
      return memoryStore;
    } catch (err) {
      console.error('[store] Failed to parse store file, initializing clean store:', err);
    }
  }

  memoryStore = {
    alerts: [],
    settings: {
      ...DEFAULT_SETTINGS,
      watchlist: [...DEFAULT_WATCHLIST],
      quietHours: { ...DEFAULT_SETTINGS.quietHours },
    },
    logs: [],
  };
  saveStore(memoryStore);
  return memoryStore;
}

export function saveStore(store: PersistentStore): void {
  ensureDataDir();
  memoryStore = store;
  const tempPath = `${STORE_PATH}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tempPath, STORE_PATH);
}
