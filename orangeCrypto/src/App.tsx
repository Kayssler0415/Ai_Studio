import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Bell,
  BellPlus,
  CheckCircle2,
  FileText,
  History,
  Moon,
  Smartphone,
  Sun,
  X,
} from 'lucide-react';
import type {
  AlertLogEntry,
  AlertSettings,
  Candle,
  ChartInterval,
  CoinSymbol,
  DailyReport,
  ExchangeId,
  MarketCatalogItem,
  PriceAlert,
  Ticker,
} from './types';
import { DEFAULT_WATCHLIST } from './types';
import {
  formatPrice,
  playAlertChime,
  triggerDevicePush,
} from './utils/format';
import { MarketDashboard } from './components/MarketDashboard';
import { AlertManager } from './components/AlertManager';
import { AlertModal, type AlertSavePayload } from './components/AlertModal';
import { WatchlistModal } from './components/WatchlistModal';
import { AlertLogsView } from './components/AlertLogsView';
import { DailyReportView } from './components/DailyReportView';
import { AndroidBuildGuideView } from './components/AndroidBuildGuideView';
import {
  buildNativeDailyReport,
  createNativeId,
  evaluateNativeAlerts,
  exitAndroidAppCompletely,
  fetchNativeKlines,
  fetchNativeTickers,
  formatNativeWindowLabel,
  getNativeCoinNameKo,
  isNativeQuietHoursActive,
  loadNativeStore,
  refreshNativeCatalog,
  saveNativeStore,
  syncAndroidMonitorService,
  triggerCapacitorLocalNotification,
} from './services/clientAppEngine';

const BRAND_ICON_URL = '/assets/aistudio/BrandIcon_1937414e.png';

type AppTab = 'market' | 'alerts' | 'logs' | 'report' | 'android';

function isPackagedAndroidApp(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as unknown as {
    Capacitor?: { isNativePlatform?: () => boolean };
  };
  if (win.Capacitor?.isNativePlatform?.()) return true;
  if (window.location.protocol === 'capacitor:' || window.location.protocol === 'file:') {
    return true;
  }
  const ua = navigator.userAgent || '';
  const isAndroidWebView =
    /Android/i.test(ua) && (/; wv\)/i.test(ua) || window.location.hostname === 'localhost');
  const isStandaloneAndroid =
    /Android/i.test(ua) &&
    Boolean(window.matchMedia?.('(display-mode: standalone)').matches);
  return isAndroidWebView || isStandaloneAndroid;
}

interface LiveBanner {
  id: string;
  alertId: string;
  title: string;
  message: string;
  direction: 'low' | 'high';
  repeatIndex: number;
  repeatMax: number;
}

const DEFAULT_SETTINGS: AlertSettings = {
  quietHours: {
    enabled: true,
    startTime: '23:00',
    endTime: '07:00',
    timezoneOffsetMin: -540,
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

const BASE_NAV_TABS: Array<{ id: AppTab; label: string; mobileLabel: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'market', label: '시세 & 차트', mobileLabel: '시세', icon: Activity },
  { id: 'alerts', label: '내 알림', mobileLabel: '알림', icon: Bell },
  { id: 'logs', label: '알림 로그', mobileLabel: '로그', icon: History },
  { id: 'report', label: '일일 리포트', mobileLabel: '리포트', icon: FileText },
  { id: 'android', label: 'Android 빌드', mobileLabel: '빌드', icon: Smartphone },
];

export default function App() {
  const isNativeApp = useMemo(() => isPackagedAndroidApp(), []);
  const navTabs = useMemo(
    () => (isNativeApp ? BASE_NAV_TABS.filter((t) => t.id !== 'android') : BASE_NAV_TABS),
    [isNativeApp]
  );
  const [activeTab, setActiveTab] = useState<AppTab>('market');
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    if (typeof document !== 'undefined') {
      return document.documentElement.classList.contains('dark');
    }
    return false;
  });

  const [exchange, setExchange] = useState<ExchangeId>('upbit');
  const [selectedSymbol, setSelectedSymbol] = useState<CoinSymbol>('BTC');
  const [interval, setIntervalState] = useState<ChartInterval>('5m');

  const [tickersByExchange, setTickersByExchange] = useState<Record<ExchangeId, Ticker[]>>({
    upbit: [],
    binance: [],
  });
  const [streamConnected, setStreamConnected] = useState(false);

  const [candles, setCandles] = useState<Candle[]>([]);
  const [candlesLoading, setCandlesLoading] = useState(true);

  const [alerts, setAlerts] = useState<PriceAlert[]>([]);
  const [settings, setSettings] = useState<AlertSettings>(DEFAULT_SETTINGS);
  const [quietHoursActiveNow, setQuietHoursActiveNow] = useState(false);
  const [logs, setLogs] = useState<AlertLogEntry[]>([]);

  const [dailyReport, setDailyReport] = useState<DailyReport | null>(null);
  const [reportLoading, setReportLoading] = useState(false);

  const [catalog, setCatalog] = useState<MarketCatalogItem[]>([]);
  const [watchlistModalOpen, setWatchlistModalOpen] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [modalSymbol, setModalSymbol] = useState<CoinSymbol>('BTC');
  const [editingAlert, setEditingAlert] = useState<PriceAlert | null>(null);

  const [liveBanner, setLiveBanner] = useState<LiveBanner | null>(null);
  const [notificationPermission, setNotificationPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() => {
    if (typeof Notification === 'undefined') return 'unsupported';
    return Notification.permission;
  });

  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const tickersRef = useRef(tickersByExchange);
  tickersRef.current = tickersByExchange;

  const notifyAlertHit = useCallback(
    (payload: { alert: PriceAlert; log: AlertLogEntry; ticker: Ticker }) => {
      const currentSettings = settingsRef.current;
      const isPct = (payload.alert.mode ?? 'price') === 'percent';
      const dirText = isPct
        ? payload.log.direction === 'high'
          ? `${formatNativeWindowLabel(payload.alert.windowMinutes ?? 60)} 급등 감지`
          : `${formatNativeWindowLabel(payload.alert.windowMinutes ?? 60)} 급락 감지`
        : payload.log.direction === 'high'
          ? '최고가 도달'
          : '최저가 도달';
      const title = `오렌지 트립토 · ${payload.ticker.nameKo}(${payload.log.symbol}) ${dirText}`;
      const body = `${formatPrice(payload.log.actualPrice, payload.log.exchange)} (${payload.log.repeatIndex}/${payload.log.repeatMax}회차)`;

      if (currentSettings.soundEnabled) {
        playAlertChime(payload.log.direction);
      }
      if (currentSettings.pushEnabled) {
        if (isNativeApp) {
          void triggerCapacitorLocalNotification(title, body);
        }
        triggerDevicePush(title, body, BRAND_ICON_URL, currentSettings.vibrateEnabled);
      }

      setLiveBanner({
        id: payload.log.id,
        alertId: payload.alert.id,
        title,
        message: payload.log.message,
        direction: payload.log.direction,
        repeatIndex: payload.log.repeatIndex,
        repeatMax: payload.log.repeatMax,
      });
    },
    [isNativeApp]
  );

  // Sync Android native notification permission on packaged APK
  useEffect(() => {
    if (!isNativeApp) return;
    const cap = (
      window as unknown as {
        Capacitor?: {
          Plugins?: {
            LocalNotifications?: {
              checkPermissions?: () => Promise<{ display: string }>;
            };
          };
        };
      }
    ).Capacitor;
    const checkNativePerm = cap?.Plugins?.LocalNotifications?.checkPermissions;
    if (!checkNativePerm) return;
    void checkNativePerm()
      .then((res) => {
        if (res.display === 'granted') setNotificationPermission('granted');
        else if (res.display === 'denied') setNotificationPermission('denied');
        else setNotificationPermission('default');
      })
      .catch(() => {
        // Keep browser fallback permission
      });
  }, [isNativeApp]);

  const lastNativeMonitorKeyRef = useRef<string>('');
  const lastNativeMonitorSyncAtRef = useRef<number>(0);

  // Sync Android Foreground Service & low-battery auto-stop configuration
  useEffect(() => {
    if (!isNativeApp) return;
    const enabled = settings.backgroundMonitorEnabled ?? true;
    const lowBatteryStopEnabled = settings.lowBatteryStopEnabled ?? true;
    const lowBatteryThreshold = settings.lowBatteryThreshold ?? 15;
    const activeAlertsCount = alerts.filter((a) => a.enabled).length;
    const activeList = tickersByExchange[exchange] ?? [];
    const selectedTicker =
      activeList.find((t) => t.symbol === selectedSymbol) ??
      activeList.find((t) => t.symbol === 'BTC') ??
      activeList[0];

    const statusText = selectedTicker
      ? `${exchange === 'upbit' ? '업비트' : '바이낸스'} ${selectedTicker.symbol} ${formatPrice(
          selectedTicker.price,
          exchange
        )}`
      : streamConnected
        ? '실시간 시세 감시 중'
        : '시세 연결 대기 중';

    const configKey = `${enabled}|${activeAlertsCount}|${lowBatteryStopEnabled}|${lowBatteryThreshold}`;
    const now = Date.now();
    const configChanged = configKey !== lastNativeMonitorKeyRef.current;

    if (configChanged || now - lastNativeMonitorSyncAtRef.current >= 15_000) {
      lastNativeMonitorKeyRef.current = configKey;
      lastNativeMonitorSyncAtRef.current = now;
      syncAndroidMonitorService({
        enabled,
        activeAlertsCount,
        statusText,
        lowBatteryStopEnabled,
        lowBatteryThreshold,
      });
    }
  }, [
    isNativeApp,
    settings.backgroundMonitorEnabled,
    settings.lowBatteryStopEnabled,
    settings.lowBatteryThreshold,
    alerts,
    tickersByExchange,
    exchange,
    selectedSymbol,
    streamConnected,
  ]);

  const handleExitApp = useCallback(() => {
    exitAndroidAppCompletely();
  }, []);

  // Toggle dark class on <html>
  const toggleTheme = () => {
    setDarkMode((prev) => {
      const next = !prev;
      if (next) {
        document.documentElement.classList.add('dark');
        localStorage.setItem('orange_crypto_theme', 'dark');
      } else {
        document.documentElement.classList.remove('dark');
        localStorage.setItem('orange_crypto_theme', 'light');
      }
      return next;
    });
  };

  // Load initial app state (alerts, settings, logs)
  const fetchState = useCallback(async () => {
    if (isNativeApp) {
      const store = loadNativeStore();
      setAlerts(store.alerts);
      setSettings(store.settings);
      setLogs(store.logs);
      setQuietHoursActiveNow(isNativeQuietHoursActive(store.settings.quietHours));
      return;
    }
    try {
      const res = await fetch('/api/state');
      if (!res.ok) return;
      const data = (await res.json()) as {
        alerts: PriceAlert[];
        settings: AlertSettings;
        logs: AlertLogEntry[];
        quietHoursActiveNow: boolean;
      };
      setAlerts(data.alerts);
      setSettings(data.settings);
      setLogs(data.logs);
      setQuietHoursActiveNow(data.quietHoursActiveNow);
    } catch (err) {
      console.error('Failed to load state:', err);
    }
  }, [isNativeApp]);

  const fetchCatalog = useCallback(async () => {
    if (isNativeApp) {
      const markets = await refreshNativeCatalog(false);
      setCatalog(markets);
      return;
    }
    try {
      const res = await fetch('/api/markets');
      if (!res.ok) return;
      const data = (await res.json()) as { markets: MarketCatalogItem[] };
      setCatalog(data.markets);
    } catch {
      // Ignore transient failure
    }
  }, [isNativeApp]);

  // Load initial tickers for both exchanges so switching or modal reference works immediately
  const fetchAllTickers = useCallback(async () => {
    if (isNativeApp) {
      const results = await Promise.allSettled(
        (['upbit', 'binance'] as ExchangeId[]).map(async (ex) => ({
          ex,
          tickers: await fetchNativeTickers(ex),
        }))
      );
      let activeOk = false;
      for (const r of results) {
        if (r.status === 'fulfilled') {
          const { ex, tickers } = r.value;
          setTickersByExchange((prev) => ({ ...prev, [ex]: tickers }));
          if (ex === exchange && tickers.length > 0) activeOk = true;
        }
      }
      setStreamConnected(activeOk);
      return;
    }
    await Promise.all(
      (['upbit', 'binance'] as ExchangeId[]).map(async (ex) => {
        try {
          const res = await fetch(`/api/tickers?exchange=${ex}`);
          if (!res.ok) return;
          const data = (await res.json()) as { tickers: Ticker[] };
          setTickersByExchange((prev) => ({ ...prev, [ex]: data.tickers }));
        } catch {
          // Ignore transient fetch failure
        }
      })
    );
  }, [isNativeApp, exchange]);

  const fetchCandles = useCallback(
    async (ex: ExchangeId, sym: CoinSymbol, iv: ChartInterval) => {
      setCandlesLoading(true);
      try {
        if (isNativeApp) {
          const nativeCandles = await fetchNativeKlines(ex, sym, iv);
          setCandles(nativeCandles);
          return;
        }
        const res = await fetch(
          `/api/klines?exchange=${encodeURIComponent(ex)}&symbol=${encodeURIComponent(
            sym
          )}&interval=${encodeURIComponent(iv)}`
        );
        if (!res.ok) return;
        const data = (await res.json()) as { candles: Candle[] };
        setCandles(data.candles);
      } catch (err) {
        console.error('Failed to fetch candles:', err);
      } finally {
        setCandlesLoading(false);
      }
    },
    [isNativeApp]
  );

  const fetchDailyReport = useCallback(
    async (ex: ExchangeId) => {
      setReportLoading(true);
      try {
        if (isNativeApp) {
          setDailyReport(buildNativeDailyReport(ex));
          return;
        }
        const res = await fetch(`/api/reports/daily?exchange=${encodeURIComponent(ex)}`);
        if (!res.ok) return;
        const data = (await res.json()) as { report: DailyReport };
        setDailyReport(data.report);
      } finally {
        setReportLoading(false);
      }
    },
    [isNativeApp]
  );

  useEffect(() => {
    void fetchState();
    void fetchCatalog();
    void fetchAllTickers();
  }, [fetchState, fetchCatalog, fetchAllTickers]);

  useEffect(() => {
    void fetchCandles(exchange, selectedSymbol, interval);
    const timer = setInterval(() => {
      void fetchCandles(exchange, selectedSymbol, interval);
    }, 15000);
    return () => clearInterval(timer);
  }, [exchange, selectedSymbol, interval, fetchCandles]);

  useEffect(() => {
    if (activeTab === 'report') {
      void fetchDailyReport(exchange);
    }
  }, [activeTab, exchange, fetchDailyReport]);

  // Real-time stream (SSE in Web Preview, direct CapacitorHttp live exchange polling in Android APK)
  useEffect(() => {
    if (isNativeApp) {
      let cancelled = false;
      const pollNative = async () => {
        const results = await Promise.allSettled(
          (['upbit', 'binance'] as ExchangeId[]).map(async (ex) => ({
            ex,
            tickers: await fetchNativeTickers(ex),
          }))
        );
        if (cancelled) return;

        let activeOk = false;
        const triggeredAll: Array<{ alert: PriceAlert; log: AlertLogEntry; ticker: Ticker }> = [];

        for (const r of results) {
          if (r.status !== 'fulfilled') continue;
          const { ex, tickers } = r.value;
          setTickersByExchange((prev) => ({ ...prev, [ex]: tickers }));
          if (ex === exchange && tickers.length > 0) activeOk = true;
          const hits = await evaluateNativeAlerts(ex, tickers);
          if (cancelled) return;
          triggeredAll.push(...hits);
        }

        setStreamConnected(activeOk);

        const latestStore = loadNativeStore();
        setQuietHoursActiveNow(isNativeQuietHoursActive(latestStore.settings.quietHours));
        if (triggeredAll.length > 0) {
          setAlerts(latestStore.alerts);
          setLogs(latestStore.logs);
          for (const hit of triggeredAll) {
            notifyAlertHit(hit);
          }
        }
      };

      void pollNative();
      const timer = setInterval(() => {
        void pollNative();
      }, 2500);
      return () => {
        cancelled = true;
        clearInterval(timer);
      };
    }

    const es = new EventSource(`/api/stream?exchange=${exchange}`);

    es.onopen = () => {
      setStreamConnected(true);
    };

    es.onerror = () => {
      setStreamConnected(false);
    };

    es.addEventListener('tickers', (ev) => {
      try {
        const payload = JSON.parse((ev as MessageEvent).data) as {
          exchange: ExchangeId;
          tickers: Ticker[];
        };
        setTickersByExchange((prev) => ({
          ...prev,
          [payload.exchange]: payload.tickers,
        }));
      } catch {
        // Ignore parse errors
      }
    });

    es.addEventListener('alert', (ev) => {
      try {
        const payload = JSON.parse((ev as MessageEvent).data) as {
          alert: PriceAlert;
          log: AlertLogEntry;
          ticker: Ticker;
        };

        setLogs((prev) => [payload.log, ...prev].slice(0, 500));
        setAlerts((prev) => {
          const exists = prev.some((a) => a.id === payload.alert.id);
          if (!exists) return prev;
          return prev.map((a) => (a.id === payload.alert.id ? payload.alert : a));
        });

        notifyAlertHit(payload);
      } catch {
        // Ignore parse errors
      }
    });

    return () => {
      es.close();
      setStreamConnected(false);
    };
  }, [exchange, isNativeApp, notifyAlertHit]);

  const handleRequestNotificationPermission = async () => {
    if (isNativeApp) {
      const cap = (
        window as unknown as {
          Capacitor?: {
            Plugins?: {
              LocalNotifications?: {
                requestPermissions?: () => Promise<{ display: string }>;
              };
            };
          };
        }
      ).Capacitor;
      const reqNative = cap?.Plugins?.LocalNotifications?.requestPermissions;
      if (reqNative) {
        try {
          const res = await reqNative();
          const mapped: NotificationPermission =
            res.display === 'granted' ? 'granted' : res.display === 'denied' ? 'denied' : 'default';
          setNotificationPermission(mapped);
          if (mapped === 'granted') {
            await handleUpdateSettings({ pushEnabled: true });
          }
          return;
        } catch {
          // Fall through to Web Notification API
        }
      }
    }
    if (typeof Notification === 'undefined') return;
    try {
      const perm = await Notification.requestPermission();
      setNotificationPermission(perm);
      if (perm === 'granted') {
        await handleUpdateSettings({ pushEnabled: true });
      }
    } catch {
      // Ignore permission rejection errors
    }
  };

  const handleUpdateSettings = async (next: Partial<AlertSettings>) => {
    if (isNativeApp) {
      const store = loadNativeStore();
      const updatedSettings: AlertSettings = {
        ...store.settings,
        ...next,
        quietHours: {
          ...store.settings.quietHours,
          ...(next.quietHours ?? {}),
        },
        watchlist: Array.isArray(next.watchlist) && next.watchlist.length > 0
          ? next.watchlist.slice(0, 40)
          : store.settings.watchlist,
      };
      store.settings = updatedSettings;
      saveNativeStore(store);
      setSettings(updatedSettings);
      setQuietHoursActiveNow(isNativeQuietHoursActive(updatedSettings.quietHours));
      if (next.watchlist) {
        await fetchAllTickers();
        if (
          !updatedSettings.watchlist.includes(selectedSymbol) &&
          updatedSettings.watchlist.length > 0
        ) {
          setSelectedSymbol(updatedSettings.watchlist[0]);
        }
      }
      return;
    }

    const res = await fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(next),
    });
    const data = (await res.json()) as {
      settings?: AlertSettings;
      quietHoursActiveNow?: boolean;
      error?: string;
    };
    if (!res.ok || !data.settings) {
      throw new Error(data.error ?? '설정을 저장할 수 없습니다.');
    }
    setSettings(data.settings);
    if (typeof data.quietHoursActiveNow === 'boolean') {
      setQuietHoursActiveNow(data.quietHoursActiveNow);
    }
    if (next.watchlist) {
      await fetchAllTickers();
      if (!data.settings.watchlist.includes(selectedSymbol) && data.settings.watchlist.length > 0) {
        setSelectedSymbol(data.settings.watchlist[0]);
      }
    }
  };

  const handleSaveWatchlist = async (nextWatchlist: string[]) => {
    await handleUpdateSettings({ watchlist: nextWatchlist });
  };

  const handleSaveAlert = async (payload: AlertSavePayload) => {
    if (isNativeApp) {
      const store = loadNativeStore();
      const now = Date.now();
      if (payload.id) {
        const target = store.alerts.find((a) => a.id === payload.id);
        if (!target) throw new Error('알림을 찾을 수 없습니다.');
        target.mode = payload.mode;
        target.lowPrice = payload.lowPrice;
        target.highPrice = payload.highPrice;
        target.windowMinutes = payload.windowMinutes;
        target.percentThreshold = payload.percentThreshold;
        target.percentDirection = payload.percentDirection;
        target.repeatMax = Math.min(5, Math.max(1, Math.round(payload.repeatMax || 5)));
        target.note = payload.note?.trim().slice(0, 80);
        target.repeatCount = 0;
        target.activeDirection = null;
        target.lastTriggeredAt = null;
        target.acknowledged = false;
        target.updatedAt = now;
        saveNativeStore(store);
        const hits = await evaluateNativeAlerts(
          target.exchange,
          tickersRef.current[target.exchange] ?? []
        );
        const latest = loadNativeStore();
        setAlerts(latest.alerts);
        setLogs(latest.logs);
        for (const hit of hits) notifyAlertHit(hit);
      } else {
        const alert: PriceAlert = {
          id: createNativeId(),
          symbol: payload.symbol,
          exchange: payload.exchange,
          mode: payload.mode,
          lowPrice: payload.lowPrice,
          highPrice: payload.highPrice,
          windowMinutes: payload.windowMinutes,
          percentThreshold: payload.percentThreshold,
          percentDirection: payload.percentDirection,
          enabled: true,
          repeatMax: Math.min(5, Math.max(1, Math.round(payload.repeatMax || 5))),
          repeatIntervalSec: Math.min(300, Math.max(30, Math.round(payload.repeatIntervalSec || 60))),
          repeatCount: 0,
          activeDirection: null,
          lastTriggeredAt: null,
          acknowledged: false,
          note: payload.note?.trim().slice(0, 80),
          createdAt: now,
          updatedAt: now,
        };
        store.alerts.unshift(alert);
        saveNativeStore(store);
        const hits = await evaluateNativeAlerts(
          alert.exchange,
          tickersRef.current[alert.exchange] ?? []
        );
        const latest = loadNativeStore();
        setAlerts(latest.alerts);
        setLogs(latest.logs);
        for (const hit of hits) notifyAlertHit(hit);
      }
      return;
    }

    if (payload.id) {
      const res = await fetch(`/api/alerts/${payload.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: payload.mode,
          lowPrice: payload.lowPrice,
          highPrice: payload.highPrice,
          windowMinutes: payload.windowMinutes,
          percentThreshold: payload.percentThreshold,
          percentDirection: payload.percentDirection,
          repeatMax: payload.repeatMax,
          note: payload.note,
        }),
      });
      const data = (await res.json()) as { alert?: PriceAlert; error?: string };
      if (!res.ok || !data.alert) throw new Error(data.error ?? '알림 수정에 실패했습니다.');
      setAlerts((prev) => prev.map((a) => (a.id === data.alert!.id ? data.alert! : a)));
    } else {
      const res = await fetch('/api/alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { alert?: PriceAlert; error?: string };
      if (!res.ok || !data.alert) throw new Error(data.error ?? '알림 등록에 실패했습니다.');
      setAlerts((prev) => [data.alert!, ...prev]);
    }
  };

  const handleToggleAlert = async (alert: PriceAlert) => {
    if (isNativeApp) {
      const store = loadNativeStore();
      const target = store.alerts.find((a) => a.id === alert.id);
      if (!target) return;
      target.enabled = !alert.enabled;
      if (target.enabled) {
        target.repeatCount = 0;
        target.activeDirection = null;
        target.acknowledged = false;
      }
      target.updatedAt = Date.now();
      saveNativeStore(store);
      setAlerts(store.alerts);
      return;
    }

    const res = await fetch(`/api/alerts/${alert.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: !alert.enabled }),
    });
    if (!res.ok) return;
    const data = (await res.json()) as { alert: PriceAlert };
    setAlerts((prev) => prev.map((a) => (a.id === data.alert.id ? data.alert : a)));
  };

  const handleDeleteAlert = async (id: string) => {
    if (isNativeApp) {
      const store = loadNativeStore();
      store.alerts = store.alerts.filter((a) => a.id !== id);
      saveNativeStore(store);
      setAlerts(store.alerts);
      return;
    }

    const res = await fetch(`/api/alerts/${id}`, { method: 'DELETE' });
    if (!res.ok) return;
    setAlerts((prev) => prev.filter((a) => a.id !== id));
  };

  const handleAcknowledgeAlert = async (id: string) => {
    if (isNativeApp) {
      const store = loadNativeStore();
      const target = store.alerts.find((a) => a.id === id);
      if (!target) return;
      target.acknowledged = true;
      target.updatedAt = Date.now();
      const ticker = (tickersRef.current[target.exchange] ?? []).find(
        (t) => t.symbol === target.symbol
      );
      const isPct = (target.mode ?? 'price') === 'percent';
      const direction =
        target.activeDirection ??
        (isPct
          ? target.percentDirection === 'down'
            ? 'low'
            : 'high'
          : target.highPrice
            ? 'high'
            : 'low');
      const targetPrice = isPct
        ? ticker?.price ?? 0
        : direction === 'high'
          ? target.highPrice ?? ticker?.price ?? 0
          : target.lowPrice ?? ticker?.price ?? 0;
      const actualPrice = ticker?.price ?? targetPrice;
      const log: AlertLogEntry = {
        id: createNativeId(),
        alertId: target.id,
        symbol: target.symbol,
        exchange: target.exchange,
        direction,
        targetPrice,
        actualPrice,
        repeatIndex: target.repeatCount || 1,
        repeatMax: target.repeatMax,
        status: 'acknowledged',
        message: `[확인 완료] ${getNativeCoinNameKo(target.symbol)}(${target.symbol}) 반복 알림을 중지했습니다.`,
        timestamp: Date.now(),
      };
      store.logs.unshift(log);
      if (store.logs.length > 500) store.logs.length = 500;
      saveNativeStore(store);
      setAlerts(store.alerts);
      setLogs(store.logs);
      if (liveBanner?.alertId === id) setLiveBanner(null);
      return;
    }

    const res = await fetch(`/api/alerts/${id}/acknowledge`, { method: 'POST' });
    if (!res.ok) return;
    const data = (await res.json()) as { alert: PriceAlert; log: AlertLogEntry };
    setAlerts((prev) => prev.map((a) => (a.id === data.alert.id ? data.alert : a)));
    setLogs((prev) => [data.log, ...prev].slice(0, 500));
    if (liveBanner?.alertId === id) setLiveBanner(null);
  };

  const handleTestAlert = async (id: string) => {
    if (isNativeApp) {
      const store = loadNativeStore();
      const target = store.alerts.find((a) => a.id === id);
      if (!target) return;
      const ticker: Ticker = (tickersRef.current[target.exchange] ?? []).find(
        (t) => t.symbol === target.symbol
      ) ?? {
        symbol: target.symbol,
        nameKo: getNativeCoinNameKo(target.symbol),
        nameEn: target.symbol,
        exchange: target.exchange,
        currency: target.exchange === 'upbit' ? 'KRW' : 'USDT',
        price: target.highPrice ?? target.lowPrice ?? 0,
        change24h: 0,
        changePrice24h: 0,
        high24h: 0,
        low24h: 0,
        volume24h: 0,
        updatedAt: Date.now(),
      };
      const isPct = (target.mode ?? 'price') === 'percent';
      const direction: 'low' | 'high' = isPct
        ? target.percentDirection === 'down'
          ? 'low'
          : 'high'
        : target.highPrice
          ? 'high'
          : 'low';
      const targetPrice = isPct
        ? ticker.price
        : target.highPrice ?? target.lowPrice ?? ticker.price;
      const conditionText = isPct
        ? `${formatNativeWindowLabel(target.windowMinutes ?? 60)} 기준 ${
            target.percentDirection === 'up' ? '+' : target.percentDirection === 'down' ? '-' : '±'
          }${target.percentThreshold ?? 5}% 변동률`
        : `목표가 ${formatPrice(targetPrice, target.exchange)}`;
      const log: AlertLogEntry = {
        id: createNativeId(),
        alertId: target.id,
        symbol: target.symbol,
        exchange: target.exchange,
        direction,
        targetPrice,
        actualPrice: ticker.price,
        repeatIndex: 1,
        repeatMax: target.repeatMax,
        status: 'test',
        message: `[테스트 알림] ${ticker.nameKo}(${target.symbol}) ${conditionText} 푸시 연결 확인`,
        timestamp: Date.now(),
      };
      store.logs.unshift(log);
      if (store.logs.length > 500) store.logs.length = 500;
      saveNativeStore(store);
      setLogs(store.logs);
      notifyAlertHit({ alert: target, log, ticker });
      return;
    }

    await fetch(`/api/alerts/${id}/test`, { method: 'POST' });
  };

  const handleClearLogs = async () => {
    if (isNativeApp) {
      const store = loadNativeStore();
      store.logs = [];
      saveNativeStore(store);
      setLogs([]);
      return;
    }

    const res = await fetch('/api/logs', { method: 'DELETE' });
    if (res.ok) setLogs([]);
  };

  const handleQuickSeedPresets = async () => {
    const list = tickersByExchange[exchange];
    const btc = list.find((t) => t.symbol === 'BTC');
    const eth = list.find((t) => t.symbol === 'ETH');
    const targets = [btc, eth].filter((t): t is Ticker => Boolean(t));

    for (const t of targets) {
      const round = (v: number) =>
        exchange === 'upbit' ? Math.round(v) : Number(v.toFixed(2));
      await handleSaveAlert({
        symbol: t.symbol,
        exchange,
        mode: 'price',
        lowPrice: round(t.price * 0.98),
        highPrice: round(t.price * 1.02),
        repeatMax: 5,
        repeatIntervalSec: 60,
        note: '현재가 ±2% 자동 감시',
      });
    }
  };

  const openCreateModal = (sym?: CoinSymbol) => {
    setEditingAlert(null);
    setModalSymbol(sym ?? selectedSymbol);
    setModalOpen(true);
  };

  const openEditModal = (alert: PriceAlert) => {
    setEditingAlert(alert);
    setModalSymbol(alert.symbol);
    setModalOpen(true);
  };

  const activeTickers = useMemo(() => {
    const raw = tickersByExchange[exchange] ?? [];
    const order = new Map(settings.watchlist.map((s, idx) => [s, idx]));
    return raw
      .filter((t) => order.has(t.symbol))
      .sort((a, b) => (order.get(a.symbol) ?? 999) - (order.get(b.symbol) ?? 999));
  }, [tickersByExchange, exchange, settings.watchlist]);
  const ringingCount = useMemo(
    () => alerts.filter((a) => a.enabled && a.repeatCount > 0 && !a.acknowledged).length,
    [alerts]
  );

  return (
    <div className="h-[100dvh] md:h-auto md:min-h-screen flex flex-col overflow-hidden md:overflow-visible bg-[#F8F9FB] dark:bg-[#0B0D12] text-slate-900 dark:text-slate-100">
      {/* Top Bar Contract: [Brand wordmark] — [nav links] — [1 primary CTA] (Android systemBars insets handled natively in MainActivity) */}
      <header className="shrink-0 md:sticky md:top-0 z-40 h-14 bg-white/95 dark:bg-[#0B0D12]/95 backdrop-blur-md border-b border-slate-200 dark:border-[#1E2332]">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4 sm:gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('market')}
            className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 flex items-center gap-2 cursor-pointer"
          >
            <img
              src={BRAND_ICON_URL}
              alt="Orange Crypto"
              referrerPolicy="no-referrer"
              className="w-7 h-7 object-contain shrink-0 -translate-y-[1px]"
            />
            <span className="translate-y-[3px] leading-none">Orange Crypto</span>
          </button>

          {/* Zone 2: Desktop Single-Line Navigation Links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            {navTabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'text-orange-600 dark:text-orange-400 font-semibold'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <span>{tab.label}</span>
                  {tab.id === 'alerts' && ringingCount > 0 && (
                    <span className="ml-1.5 font-mono-tabular text-xs text-orange-500">
                      ({ringingCount})
                    </span>
                  )}
                  {active && (
                    <span className="absolute left-0 right-0 -bottom-[15px] h-0.5 bg-orange-500 rounded-full" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => openCreateModal()}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <BellPlus className="w-4 h-4" />
              <span>알림 추가</span>
            </button>
          </div>
        </div>
      </header>

      {/* Workspace Utility Strip (Single-row: Exchange switcher, Live status, Quiet Hours desktop, Icon-only Theme toggle) */}
      <div className="shrink-0 border-b border-slate-200/80 dark:border-[#1B202E] bg-white/60 dark:bg-[#0E1118]">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2 flex items-center justify-between gap-2 flex-nowrap">
          <div className="flex items-center gap-2 sm:gap-3 text-xs min-w-0 flex-1">
            {/* Exchange Segmented Switch */}
            <div className="flex items-center gap-0.5 p-0.5 sm:p-1 bg-slate-100 dark:bg-[#131722] border border-slate-200/70 dark:border-[#222736] rounded-xl shrink-0">
              <button
                type="button"
                onClick={() => setExchange('upbit')}
                className={`px-2.5 sm:px-3 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  exchange === 'upbit'
                    ? 'bg-white dark:bg-[#1E2538] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                업비트
              </button>
              <button
                type="button"
                onClick={() => setExchange('binance')}
                className={`px-2.5 sm:px-3 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  exchange === 'binance'
                    ? 'bg-white dark:bg-[#1E2538] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                바이낸스
              </button>
            </div>

            {/* Real Live Stream Indicator */}
            <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 min-w-0">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  streamConnected ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
              />
              <span className="truncate whitespace-nowrap">
                {streamConnected ? '실시간 시세 수신 중' : '시세 재연결 중'}
              </span>
            </div>

            <span className="hidden md:inline text-slate-300 dark:text-slate-700 shrink-0" aria-hidden="true">
              ·
            </span>

            {/* Quiet Hours Summary Link (Desktop only so mobile toolbar stays single-line) */}
            <button
              type="button"
              onClick={() => setActiveTab('alerts')}
              className="hidden md:inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-400 hover:text-orange-500 transition-colors shrink-0 cursor-pointer"
            >
              <Moon className="w-3.5 h-3.5 text-amber-500" />
              <span className="font-mono-tabular whitespace-nowrap">
                {settings.quietHours.enabled
                  ? `방해 금지 ${settings.quietHours.startTime}–${settings.quietHours.endTime}${
                      quietHoursActiveNow ? ' (적용 중)' : ''
                    }`
                  : '방해 금지 꺼짐'}
              </span>
            </button>
          </div>

          {/* Dark / Light Theme Toggle (Icon-only) */}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={darkMode ? '라이트 모드로 전환' : '다크 모드로 전환'}
            title={darkMode ? '라이트 모드로 전환' : '다크 모드로 전환'}
            className="w-9 h-9 rounded-xl border border-slate-200 dark:border-[#222736] bg-white dark:bg-[#131722] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1C2232] flex items-center justify-center shrink-0 cursor-pointer"
          >
            {darkMode ? <Sun className="w-4 h-4 text-orange-400" /> : <Moon className="w-4 h-4 text-slate-600" />}
          </button>
        </div>
      </div>

      {/* Live Push Alert Banner (when a threshold hits or test is sent) */}
      {liveBanner && (
        <div className="shrink-0 max-w-7xl w-full mx-auto px-4 sm:px-6 pt-3 sm:pt-4">
          <div className="rounded-2xl border border-orange-500/40 bg-orange-50 dark:bg-orange-500/12 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5 min-w-0">
              <div className="text-sm font-bold text-orange-700 dark:text-orange-300">
                {liveBanner.title}
              </div>
              <div className="text-xs text-slate-700 dark:text-slate-200">
                {liveBanner.message}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleAcknowledgeAlert(liveBanner.alertId)}
                className="min-h-[38px] px-3.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>확인 (반복 중지)</span>
              </button>
              <button
                type="button"
                onClick={() => setLiveBanner(null)}
                aria-label="배너 닫기"
                className="min-w-[38px] min-h-[38px] rounded-xl text-slate-500 hover:bg-black/5 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area (sole vertical scroller on mobile between fixed header and fixed bottom nav) */}
      <main className="flex-1 min-h-0 overflow-y-auto md:overflow-visible overscroll-contain max-w-7xl w-full mx-auto px-4 sm:px-6 py-4 sm:py-6 pb-8 md:pb-10">
        {activeTab === 'market' && (
          <MarketDashboard
            exchange={exchange}
            tickers={activeTickers}
            catalog={catalog}
            selectedSymbol={selectedSymbol}
            onSelectSymbol={setSelectedSymbol}
            interval={interval}
            onIntervalChange={setIntervalState}
            candles={candles}
            candlesLoading={candlesLoading}
            alerts={alerts}
            onOpenCreateAlert={(sym) => openCreateModal(sym)}
            onOpenWatchlistSettings={() => setWatchlistModalOpen(true)}
          />
        )}

        {activeTab === 'alerts' && (
          <AlertManager
            alerts={alerts}
            settings={settings}
            quietHoursActiveNow={quietHoursActiveNow}
            tickersByExchange={tickersByExchange}
            notificationPermission={notificationPermission}
            isNativeApp={isNativeApp}
            onRequestNotificationPermission={handleRequestNotificationPermission}
            onUpdateSettings={handleUpdateSettings}
            onToggleAlert={handleToggleAlert}
            onEditAlert={openEditModal}
            onDeleteAlert={handleDeleteAlert}
            onAcknowledgeAlert={handleAcknowledgeAlert}
            onTestAlert={handleTestAlert}
            onOpenCreate={openCreateModal}
            onQuickSeedPresets={handleQuickSeedPresets}
            onExitApp={handleExitApp}
          />
        )}

        {activeTab === 'logs' && (
          <AlertLogsView logs={logs} onClearLogs={handleClearLogs} />
        )}

        {activeTab === 'report' && (
          <DailyReportView
            report={dailyReport}
            loading={reportLoading}
            exchange={exchange}
            onRefresh={() => fetchDailyReport(exchange)}
          />
        )}

        {!isNativeApp && activeTab === 'android' && <AndroidBuildGuideView />}
      </main>

      {/* Desktop Quiet Footer */}
      <footer className="hidden md:block border-t border-slate-200 dark:border-[#1E2332] py-5">
        <div className="max-w-7xl mx-auto px-6 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>오렌지 트립토 (Orange Crypto) · 실시간 거래소(Upbit · Binance) 시세 기반 가격 알림</span>
          {!isNativeApp ? (
            <button
              type="button"
              onClick={() => setActiveTab('android')}
              className="hover:text-orange-500 transition-colors cursor-pointer"
            >
              Mac에서 Android APK / Play Store AAB 빌드 가이드 보기
            </button>
          ) : (
            <span>실시간 시세 및 푸시 알림 감시</span>
          )}
        </div>
      </footer>

      {/* Mobile Bottom Navigation Bar (Docked natively above system bar) */}
      <nav
        aria-label="하단 메뉴"
        className="md:hidden shrink-0 z-40 bg-white/95 dark:bg-[#0B0D12]/95 backdrop-blur-md border-t border-slate-200 dark:border-[#1E2332] pb-safe"
      >
        <div className={`grid ${isNativeApp ? 'grid-cols-4' : 'grid-cols-5'} h-16 items-center`}>
          {navTabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`h-full flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                  active
                    ? 'text-orange-500'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <div className="relative">
                  <Icon className="w-5 h-5" />
                  {tab.id === 'alerts' && ringingCount > 0 && (
                    <span className="absolute -top-1 -right-2 w-2 h-2 rounded-full bg-orange-500" />
                  )}
                </div>
                <span className="text-[10px] font-medium tracking-tight whitespace-nowrap">
                  {tab.mobileLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Create / Edit Alert Modal */}
      <AlertModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        editingAlert={editingAlert}
        initialSymbol={modalSymbol}
        initialExchange={exchange}
        tickersByExchange={tickersByExchange}
        watchlist={settings.watchlist}
        catalog={catalog}
        onSave={handleSaveAlert}
      />

      {/* Custom Watchlist Coin Selection Modal */}
      <WatchlistModal
        open={watchlistModalOpen}
        onClose={() => setWatchlistModalOpen(false)}
        watchlist={settings.watchlist}
        catalog={catalog}
        exchange={exchange}
        onSaveWatchlist={handleSaveWatchlist}
      />
    </div>
  );
}
