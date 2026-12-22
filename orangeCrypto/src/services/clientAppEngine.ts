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
  QuietHoursConfig,
  Ticker,
  VolatilityWindowMin,
} from '../types';
import { DEFAULT_WATCHLIST, SUPPORTED_COINS } from '../types';
import { formatPrice } from '../utils/format';

const STORAGE_KEY = 'orange_crypto_native_store_v1';
const SYMBOL_REGEX = /^[A-Z0-9]{1,12}$/;

interface NativeStore {
  alerts: PriceAlert[];
  settings: AlertSettings;
  logs: AlertLogEntry[];
}

const DEFAULT_NATIVE_SETTINGS: AlertSettings = {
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

const catalogMap = new Map<string, MarketCatalogItem>();
for (const c of SUPPORTED_COINS) {
  catalogMap.set(c.symbol, {
    symbol: c.symbol,
    nameKo: c.nameKo,
    nameEn: c.nameEn,
    upbitSupported: true,
    binanceSupported: true,
  });
}

let catalogFetchedAt = 0;
const tickerCache: Record<ExchangeId, Ticker[]> = { upbit: [], binance: [] };
const lastQuietLogAt = new Map<string, number>();
const nativePriceHistory = new Map<string, Array<{ ts: number; price: number }>>();
const nativeSeededKlineAt = new Map<string, number>();

export function formatNativeWindowLabel(minutes: number): string {
  if (minutes === 60) return '1시간';
  if (minutes === 240) return '4시간';
  if (minutes === 1440) return '24시간';
  return `${minutes}분`;
}

function recordNativeTickPrice(exchange: ExchangeId, symbol: string, price: number, now: number): void {
  if (!Number.isFinite(price) || price <= 0) return;
  const key = `${exchange}:${symbol}`;
  let list = nativePriceHistory.get(key);
  if (!list) {
    list = [];
    nativePriceHistory.set(key, list);
  }
  const last = list[list.length - 1];
  if (!last || now - last.ts >= 1500) {
    list.push({ ts: now, price });
    const cutoff = now - 25 * 60 * 60_000;
    while (list.length > 0 && list[0].ts < cutoff) {
      list.shift();
    }
  }
}

async function getNativeReferencePrice(
  exchange: ExchangeId,
  symbol: string,
  windowMinutes: VolatilityWindowMin,
  now: number
): Promise<number | null> {
  const targetTs = now - windowMinutes * 60_000;
  const key = `${exchange}:${symbol}`;
  const interval: ChartInterval =
    windowMinutes <= 60 ? '1m' : windowMinutes <= 240 ? '5m' : '30m';
  const seedKey = `${key}:${interval}`;

  const history = nativePriceHistory.get(key) ?? [];
  const hasOldEnoughTick = history.length > 0 && history[0].ts <= targetTs + 90_000;

  if (!hasOldEnoughTick) {
    const lastSeed = nativeSeededKlineAt.get(seedKey) ?? 0;
    if (now - lastSeed >= 30_000) {
      nativeSeededKlineAt.set(seedKey, now);
      try {
        const candles = await fetchNativeKlines(exchange, symbol, interval);
        if (candles.length > 0) {
          const merged = new Map<number, number>();
          for (const c of candles) {
            if (c.open > 0) merged.set(c.time, c.open);
          }
          for (const pt of history) {
            merged.set(pt.ts, pt.price);
          }
          const cutoff = now - 25 * 60 * 60_000;
          const sorted = Array.from(merged.entries())
            .filter(([ts]) => ts >= cutoff)
            .sort((a, b) => a[0] - b[0])
            .map(([ts, price]) => ({ ts, price }));
          nativePriceHistory.set(key, sorted);
        }
      } catch {
        // Ignore transient kline error
      }
    }
  }

  const updated = nativePriceHistory.get(key) ?? [];
  if (updated.length === 0) return null;
  const maxAllowedGapMs = Math.max(2 * 60_000, windowMinutes * 60_000 * 0.25);
  if (updated[0].ts > targetTs + maxAllowedGapMs) {
    return null;
  }

  let best = updated[0];
  let bestDiff = Math.abs(updated[0].ts - targetTs);
  for (const pt of updated) {
    const diff = Math.abs(pt.ts - targetTs);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = pt;
    }
  }
  return best.price > 0 ? best.price : null;
}

function makeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function loadNativeStore(): NativeStore {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<NativeStore>;
      const watchlist =
        Array.isArray(parsed.settings?.watchlist) && parsed.settings.watchlist.length > 0
          ? parsed.settings.watchlist.filter((s): s is string => typeof s === 'string')
          : [...DEFAULT_WATCHLIST];
      return {
        alerts: Array.isArray(parsed.alerts) ? parsed.alerts : [],
        settings: {
          ...DEFAULT_NATIVE_SETTINGS,
          ...(parsed.settings ?? {}),
          watchlist,
          quietHours: {
            ...DEFAULT_NATIVE_SETTINGS.quietHours,
            ...(parsed.settings?.quietHours ?? {}),
          },
        },
        logs: Array.isArray(parsed.logs) ? parsed.logs.slice(0, 500) : [],
      };
    }
  } catch {
    // Ignore parse error
  }
  return {
    alerts: [],
    settings: {
      ...DEFAULT_NATIVE_SETTINGS,
      watchlist: [...DEFAULT_WATCHLIST],
      quietHours: { ...DEFAULT_NATIVE_SETTINGS.quietHours },
    },
    logs: [],
  };
}

export function saveNativeStore(store: NativeStore): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore quota errors
  }
}

function parseMinutes(hhmm: string): number {
  const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(hhmm.trim());
  if (!m) return 0;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function isNativeQuietHoursActive(quiet: QuietHoursConfig, nowMs = Date.now()): boolean {
  if (!quiet.enabled) return false;
  const startMin = parseMinutes(quiet.startTime);
  const endMin = parseMinutes(quiet.endTime);
  if (startMin === endMin) return false;
  const localMs = nowMs - quiet.timezoneOffsetMin * 60_000;
  const d = new Date(localMs);
  const currentMin = d.getUTCHours() * 60 + d.getUTCMinutes();
  if (startMin < endMin) return currentMin >= startMin && currentMin < endMin;
  return currentMin >= startMin || currentMin < endMin;
}

function formatLocalDateKey(nowMs: number, timezoneOffsetMin: number): string {
  const localMs = nowMs - timezoneOffsetMin * 60_000;
  const d = new Date(localMs);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(
    d.getUTCDate()
  ).padStart(2, '0')}`;
}

export function getNativeCoinNameKo(symbol: string): string {
  return catalogMap.get(symbol)?.nameKo ?? symbol;
}

export async function refreshNativeCatalog(force = false): Promise<MarketCatalogItem[]> {
  const now = Date.now();
  if (!force && catalogFetchedAt > 0 && now - catalogFetchedAt < 10 * 60_000) {
    return getSortedNativeCatalog();
  }

  try {
    const [upbitRes, binanceRes] = await Promise.allSettled([
      fetch('https://api.upbit.com/v1/market/all?isDetails=false'),
      fetch('https://api.binance.com/api/v3/ticker/price'),
    ]);

    const upbitMap = new Map<string, { nameKo: string; nameEn: string }>();
    if (upbitRes.status === 'fulfilled' && upbitRes.value.ok) {
      const rows = (await upbitRes.value.json()) as Array<{
        market: string;
        korean_name: string;
        english_name: string;
      }>;
      for (const r of rows) {
        if (!r.market?.startsWith('KRW-')) continue;
        const sym = r.market.slice(4).toUpperCase();
        if (SYMBOL_REGEX.test(sym)) {
          upbitMap.set(sym, { nameKo: r.korean_name, nameEn: r.english_name });
        }
      }
    }

    const binanceSet = new Set<string>();
    if (binanceRes.status === 'fulfilled' && binanceRes.value.ok) {
      const rows = (await binanceRes.value.json()) as Array<{ symbol: string }>;
      for (const r of rows) {
        if (!r.symbol?.endsWith('USDT')) continue;
        const sym = r.symbol.slice(0, -4).toUpperCase();
        if (SYMBOL_REGEX.test(sym)) binanceSet.add(sym);
      }
    }

    if (upbitMap.size > 0 || binanceSet.size > 0) {
      const allSyms = new Set<string>([
        ...DEFAULT_WATCHLIST,
        ...upbitMap.keys(),
        ...binanceSet.keys(),
      ]);
      for (const sym of allSyms) {
        const up = upbitMap.get(sym);
        const existing = catalogMap.get(sym);
        const upbitSupported = upbitMap.size > 0 ? upbitMap.has(sym) : Boolean(existing?.upbitSupported);
        const binanceSupported = binanceSet.size > 0 ? binanceSet.has(sym) : Boolean(existing?.binanceSupported);
        if (!upbitSupported && !binanceSupported) continue;
        catalogMap.set(sym, {
          symbol: sym,
          nameKo: up?.nameKo ?? existing?.nameKo ?? sym,
          nameEn: up?.nameEn ?? existing?.nameEn ?? sym,
          upbitSupported,
          binanceSupported,
        });
      }
      catalogFetchedAt = now;
    }
  } catch {
    // Keep default catalog on network error
  }

  return getSortedNativeCatalog();
}

function getSortedNativeCatalog(): MarketCatalogItem[] {
  const defaultOrder = new Map(DEFAULT_WATCHLIST.map((s, idx) => [s, idx]));
  return Array.from(catalogMap.values()).sort((a, b) => {
    const aDef = defaultOrder.get(a.symbol);
    const bDef = defaultOrder.get(b.symbol);
    if (aDef !== undefined && bDef !== undefined) return aDef - bDef;
    if (aDef !== undefined) return -1;
    if (bDef !== undefined) return 1;
    const aScore = (a.upbitSupported ? 2 : 0) + (a.binanceSupported ? 1 : 0);
    const bScore = (b.upbitSupported ? 2 : 0) + (b.binanceSupported ? 1 : 0);
    if (aScore !== bScore) return bScore - aScore;
    return a.symbol.localeCompare(b.symbol);
  });
}

export async function fetchNativeTickers(exchange: ExchangeId): Promise<Ticker[]> {
  if (catalogFetchedAt === 0) {
    await refreshNativeCatalog();
  }
  const store = loadNativeStore();
  const wanted = new Set<string>();

  for (const sym of store.settings.watchlist) {
    const item = catalogMap.get(sym);
    if (!item) continue;
    if (exchange === 'upbit' && item.upbitSupported) wanted.add(sym);
    if (exchange === 'binance' && item.binanceSupported) wanted.add(sym);
  }
  for (const alert of store.alerts) {
    if (!alert.enabled || alert.exchange !== exchange) continue;
    const item = catalogMap.get(alert.symbol);
    if (!item) continue;
    if (exchange === 'upbit' && item.upbitSupported) wanted.add(alert.symbol);
    if (exchange === 'binance' && item.binanceSupported) wanted.add(alert.symbol);
  }

  const symbols = wanted.size > 0 ? Array.from(wanted) : [...DEFAULT_WATCHLIST];
  const order = new Map(store.settings.watchlist.map((s, idx) => [s, idx]));
  const now = Date.now();

  if (exchange === 'upbit') {
    const markets = symbols.map((s) => `KRW-${s}`).join(',');
    const res = await fetch(`https://api.upbit.com/v1/ticker?markets=${encodeURIComponent(markets)}`);
    if (!res.ok) throw new Error(`Upbit HTTP ${res.status}`);
    const rows = (await res.json()) as Array<{
      market: string;
      trade_price: number;
      signed_change_rate: number;
      signed_change_price: number;
      high_price: number;
      low_price: number;
      acc_trade_price_24h: number;
      timestamp: number;
    }>;

    const bySym = new Map(rows.map((r) => [r.market.replace(/^KRW-/, ''), r]));
    const tickers: Ticker[] = [];
    for (const sym of symbols) {
      const r = bySym.get(sym);
      if (!r) continue;
      const cat = catalogMap.get(sym);
      tickers.push({
        symbol: sym,
        nameKo: cat?.nameKo ?? sym,
        nameEn: cat?.nameEn ?? sym,
        exchange: 'upbit',
        currency: 'KRW',
        price: Number(r.trade_price),
        change24h: Number((r.signed_change_rate * 100).toFixed(2)),
        changePrice24h: Number(r.signed_change_price),
        high24h: Number(r.high_price),
        low24h: Number(r.low_price),
        volume24h: Number(r.acc_trade_price_24h),
        updatedAt: Number(r.timestamp) || now,
      });
    }
    tickers.sort((a, b) => (order.get(a.symbol) ?? 999) - (order.get(b.symbol) ?? 999));
    tickerCache.upbit = tickers;
    return tickers;
  }

  const symbolsParam = JSON.stringify(symbols.map((s) => `${s}USDT`));
  const res = await fetch(
    `https://api.binance.com/api/v3/ticker/24hr?symbols=${encodeURIComponent(symbolsParam)}`
  );
  if (!res.ok) throw new Error(`Binance HTTP ${res.status}`);
  const rows = (await res.json()) as Array<{
    symbol: string;
    lastPrice: string;
    priceChangePercent: string;
    priceChange: string;
    highPrice: string;
    lowPrice: string;
    quoteVolume: string;
    closeTime: number;
  }>;

  const bySym = new Map(rows.map((r) => [r.symbol.replace(/USDT$/, ''), r]));
  const tickers: Ticker[] = [];
  for (const sym of symbols) {
    const r = bySym.get(sym);
    if (!r) continue;
    const cat = catalogMap.get(sym);
    tickers.push({
      symbol: sym,
      nameKo: cat?.nameKo ?? sym,
      nameEn: cat?.nameEn ?? sym,
      exchange: 'binance',
      currency: 'USDT',
      price: Number(r.lastPrice),
      change24h: Number(Number(r.priceChangePercent).toFixed(2)),
      changePrice24h: Number(r.priceChange),
      high24h: Number(r.highPrice),
      low24h: Number(r.lowPrice),
      volume24h: Number(r.quoteVolume),
      updatedAt: Number(r.closeTime) || now,
    });
  }
  tickers.sort((a, b) => (order.get(a.symbol) ?? 999) - (order.get(b.symbol) ?? 999));
  tickerCache.binance = tickers;
  return tickers;
}

export async function fetchNativeKlines(
  exchange: ExchangeId,
  symbol: CoinSymbol,
  interval: ChartInterval
): Promise<Candle[]> {
  const upper = symbol.toUpperCase();
  if (!SYMBOL_REGEX.test(upper)) return [];

  if (exchange === 'upbit') {
    const market = `KRW-${upper}`;
    let path = '';
    if (interval === '1m') path = `/v1/candles/minutes/1?market=${market}&count=100`;
    else if (interval === '5m') path = `/v1/candles/minutes/5?market=${market}&count=100`;
    else if (interval === '30m') path = `/v1/candles/minutes/30?market=${market}&count=100`;
    else if (interval === '60m') path = `/v1/candles/minutes/60?market=${market}&count=100`;
    else if (interval === '1d') path = `/v1/candles/days?market=${market}&count=90`;
    else path = `/v1/candles/weeks?market=${market}&count=60`;

    const res = await fetch(`https://api.upbit.com${path}`);
    if (!res.ok) return [];
    const rows = (await res.json()) as Array<{
      candle_date_time_utc: string;
      opening_price: number;
      high_price: number;
      low_price: number;
      trade_price: number;
      candle_acc_trade_volume: number;
    }>;

    return rows
      .map((r) => ({
        time: Date.parse(`${r.candle_date_time_utc}Z`),
        open: Number(r.opening_price),
        high: Number(r.high_price),
        low: Number(r.low_price),
        close: Number(r.trade_price),
        volume: Number(r.candle_acc_trade_volume),
      }))
      .reverse();
  }

  const binanceIntervalMap: Record<ChartInterval, string> = {
    '1m': '1m',
    '5m': '5m',
    '30m': '30m',
    '60m': '1h',
    '1d': '1d',
    '1w': '1w',
  };
  const limit = interval === '1d' ? 90 : interval === '1w' ? 60 : 100;
  const res = await fetch(
    `https://api.binance.com/api/v3/klines?symbol=${encodeURIComponent(
      `${upper}USDT`
    )}&interval=${binanceIntervalMap[interval]}&limit=${limit}`
  );
  if (!res.ok) return [];
  const rows = (await res.json()) as Array<[number, string, string, string, string, string]>;
  return rows.map((r) => ({
    time: Number(r[0]),
    open: Number(r[1]),
    high: Number(r[2]),
    low: Number(r[3]),
    close: Number(r[4]),
    volume: Number(r[5]),
  }));
}

export async function evaluateNativeAlerts(
  exchange: ExchangeId,
  tickers: Ticker[]
): Promise<Array<{ alert: PriceAlert; log: AlertLogEntry; ticker: Ticker }>> {
  if (tickers.length === 0) return [];
  const now = Date.now();
  for (const t of tickers) {
    recordNativeTickPrice(exchange, t.symbol, t.price, now);
  }

  const store = loadNativeStore();
  const bySym = new Map(tickers.map((t) => [t.symbol, t]));
  const quietNow = isNativeQuietHoursActive(store.settings.quietHours, now);
  const triggered: Array<{ alert: PriceAlert; log: AlertLogEntry; ticker: Ticker }> = [];
  let changed = false;

  for (const alert of store.alerts) {
    if (!alert.enabled || alert.exchange !== exchange) continue;
    const ticker = bySym.get(alert.symbol);
    if (!ticker) continue;

    const price = ticker.price;
    const mode = alert.mode ?? 'price';

    let hitLow = false;
    let hitHigh = false;
    let direction: 'low' | 'high' = 'high';
    let targetPrice = price;
    let quietMsg = '';
    let sentMsg = '';

    if (mode === 'percent') {
      const windowMinutes: VolatilityWindowMin = alert.windowMinutes ?? 60;
      const threshold = alert.percentThreshold ?? 5;
      const dirPref = alert.percentDirection ?? 'both';
      const refPrice = await getNativeReferencePrice(exchange, alert.symbol, windowMinutes, now);
      if (refPrice === null || refPrice <= 0) continue;

      const changePct = ((price - refPrice) / refPrice) * 100;
      hitHigh = (dirPref === 'both' || dirPref === 'up') && changePct >= threshold;
      hitLow = (dirPref === 'both' || dirPref === 'down') && changePct <= -threshold;

      if (hitHigh || hitLow) {
        direction = hitHigh ? 'high' : 'low';
        targetPrice = refPrice * (1 + (direction === 'high' ? threshold : -threshold) / 100);
        const windowLabel = formatNativeWindowLabel(windowMinutes);
        const signedPct = `${changePct >= 0 ? '+' : ''}${changePct.toFixed(2)}%`;
        quietMsg = `[방해 금지 보류] ${ticker.nameKo}(${alert.symbol}) ${windowLabel} 대비 ${signedPct} (기준 ${formatPrice(
          refPrice,
          exchange
        )} → 현재 ${formatPrice(price, exchange)})`;
        const dirLabel =
          direction === 'high'
            ? `${windowLabel} 대비 ${signedPct} 급등`
            : `${windowLabel} 대비 ${signedPct} 급락`;
        sentMsg = `${ticker.nameKo}(${alert.symbol}) ${dirLabel} (기준 ${formatPrice(
          refPrice,
          exchange
        )} → 현재 ${formatPrice(price, exchange)} · 기준 ${direction === 'high' ? '+' : '-'}${threshold}%`;
      }
    } else {
      hitLow = alert.lowPrice !== null && price <= alert.lowPrice;
      hitHigh = alert.highPrice !== null && price >= alert.highPrice;

      if (hitHigh || hitLow) {
        direction = hitHigh ? 'high' : 'low';
        targetPrice =
          direction === 'high' ? (alert.highPrice as number) : (alert.lowPrice as number);
        quietMsg = `[방해 금지 보류] ${ticker.nameKo}(${alert.symbol}) ${
          direction === 'high' ? '최고가' : '최저가'
        } ${formatPrice(targetPrice, exchange)} 도달 (현재 ${formatPrice(price, exchange)})`;
        const dirLabel = direction === 'high' ? '최고가 상향 돌파' : '최저가 하향 이탈';
        sentMsg = `${ticker.nameKo}(${alert.symbol}) ${dirLabel} · 목표 ${formatPrice(
          targetPrice,
          exchange
        )} → 현재 ${formatPrice(price, exchange)}`;
      }
    }

    if (!hitLow && !hitHigh) {
      if (alert.repeatCount > 0 || alert.activeDirection !== null || alert.acknowledged) {
        alert.repeatCount = 0;
        alert.activeDirection = null;
        alert.acknowledged = false;
        alert.updatedAt = now;
        changed = true;
      }
      continue;
    }

    if (quietNow) {
      const qKey = `${alert.id}:${direction}`;
      const lastSup = lastQuietLogAt.get(qKey) ?? 0;
      if (now - lastSup >= 15 * 60_000) {
        lastQuietLogAt.set(qKey, now);
        const log: AlertLogEntry = {
          id: makeId(),
          alertId: alert.id,
          symbol: alert.symbol,
          exchange: alert.exchange,
          direction,
          targetPrice,
          actualPrice: price,
          repeatIndex: alert.repeatCount || 1,
          repeatMax: alert.repeatMax,
          status: 'suppressed_quiet_hours',
          message: quietMsg,
          timestamp: now,
        };
        store.logs.unshift(log);
        if (store.logs.length > 500) store.logs.length = 500;
        changed = true;
      }
      continue;
    }

    if (alert.acknowledged && alert.activeDirection === direction) continue;

    const isNewDir = alert.activeDirection !== direction;
    const intervalMs = Math.max(10, alert.repeatIntervalSec) * 1000;
    const dueFirst = alert.repeatCount === 0 || isNewDir;
    const dueRepeat =
      !dueFirst &&
      alert.repeatCount < alert.repeatMax &&
      alert.lastTriggeredAt !== null &&
      now - alert.lastTriggeredAt >= intervalMs;

    if (!dueFirst && !dueRepeat) continue;

    const nextRepeat = dueFirst ? 1 : alert.repeatCount + 1;
    alert.repeatCount = nextRepeat;
    alert.activeDirection = direction;
    alert.lastTriggeredAt = now;
    alert.acknowledged = false;
    alert.updatedAt = now;

    const suffix =
      mode === 'percent'
        ? ` · ${nextRepeat}/${alert.repeatMax}회차)`
        : ` (${nextRepeat}/${alert.repeatMax}회차)`;
    const log: AlertLogEntry = {
      id: makeId(),
      alertId: alert.id,
      symbol: alert.symbol,
      exchange: alert.exchange,
      direction,
      targetPrice,
      actualPrice: price,
      repeatIndex: nextRepeat,
      repeatMax: alert.repeatMax,
      status: 'sent',
      message: `${sentMsg}${suffix}`,
      timestamp: now,
    };

    store.logs.unshift(log);
    if (store.logs.length > 500) store.logs.length = 500;
    changed = true;
    triggered.push({ alert: { ...alert }, log, ticker });
  }

  if (changed) saveNativeStore(store);
  return triggered;
}

export function buildNativeDailyReport(exchange: ExchangeId): DailyReport {
  const store = loadNativeStore();
  const now = Date.now();
  const tzOffset = store.settings.quietHours.timezoneOffsetMin;
  const todayKey = formatLocalDateKey(now, tzOffset);
  const quietNow = isNativeQuietHoursActive(store.settings.quietHours, now);

  const todaysLogs = store.logs.filter(
    (log) => formatLocalDateKey(log.timestamp, tzOffset) === todayKey
  );

  const pushSentCount = todaysLogs.filter((l) => l.status === 'sent').length;
  const suppressedQuietCount = todaysLogs.filter((l) => l.status === 'suppressed_quiet_hours').length;
  const acknowledgedCount = todaysLogs.filter((l) => l.status === 'acknowledged').length;
  const triggeredEventsCount = pushSentCount + suppressedQuietCount;

  const cached = tickerCache[exchange];
  const bySym = new Map(cached.map((t) => [t.symbol, t]));

  const breakdownMap = new Map<
    string,
    { symbol: string; highHits: number; lowHits: number; suppressed: number }
  >();
  for (const log of todaysLogs) {
    if (log.status === 'acknowledged' || log.status === 'test') continue;
    const entry = breakdownMap.get(log.symbol) ?? {
      symbol: log.symbol,
      highHits: 0,
      lowHits: 0,
      suppressed: 0,
    };
    if (log.status === 'suppressed_quiet_hours') entry.suppressed += 1;
    else if (log.direction === 'high') entry.highHits += 1;
    else entry.lowHits += 1;
    breakdownMap.set(log.symbol, entry);
  }

  const coinBreakdown = Array.from(breakdownMap.values()).map((item) => ({
    symbol: item.symbol,
    nameKo: getNativeCoinNameKo(item.symbol),
    highHits: item.highHits,
    lowHits: item.lowHits,
    suppressed: item.suppressed,
    currentPrice: bySym.get(item.symbol)?.price ?? null,
    currency: (exchange === 'upbit' ? 'KRW' : 'USDT') as 'KRW' | 'USDT',
  }));

  const topMovers = [...cached]
    .sort((a, b) => Math.abs(b.change24h) - Math.abs(a.change24h))
    .slice(0, 4)
    .map((t) => ({
      symbol: t.symbol,
      nameKo: t.nameKo,
      change24h: t.change24h,
      price: t.price,
      currency: t.currency,
    }));

  const activeAlertsCount = store.alerts.filter((a) => a.enabled).length;
  const totalAlertsConfigured = store.alerts.length;
  let summaryText = '';
  if (totalAlertsConfigured === 0) {
    summaryText = '현재 등록된 가격 알림이 없습니다. 관심 코인의 최저·최고 목표가를 등록하면 실시간 감시 및 일일 요약을 제공합니다.';
  } else if (triggeredEventsCount === 0) {
    summaryText = `오늘 감시 중인 ${activeAlertsCount}개 알림 중 목표가에 도달한 코인은 아직 없습니다. 모든 시세가 설정 구간 내에서 안정적으로 움직이고 있습니다.`;
  } else {
    summaryText = `오늘 총 ${triggeredEventsCount}건의 목표가 도달이 감지되어 ${pushSentCount}회 푸시 알림을 전송했으며, 수면 방해 금지 시간 동안 ${suppressedQuietCount}건이 보류되었습니다.`;
  }

  return {
    date: todayKey,
    generatedAt: now,
    exchange,
    quietHoursActiveNow: quietNow,
    totalAlertsConfigured,
    activeAlertsCount,
    triggeredEventsCount,
    pushSentCount,
    suppressedQuietCount,
    acknowledgedCount,
    coinBreakdown,
    topMovers,
    summaryText,
  };
}

export async function triggerCapacitorLocalNotification(title: string, body: string): Promise<void> {
  try {
    const cap = (
      window as unknown as {
        Capacitor?: {
          Plugins?: {
            LocalNotifications?: {
              checkPermissions?: () => Promise<{ display: string }>;
              requestPermissions?: () => Promise<{ display: string }>;
              schedule?: (opts: {
                notifications: Array<{
                  id: number;
                  title: string;
                  body: string;
                  smallIcon?: string;
                }>;
              }) => Promise<void>;
            };
          };
        };
      }
    ).Capacitor;
    const localNotifs = cap?.Plugins?.LocalNotifications;
    if (!localNotifs?.schedule) return;

    if (localNotifs.checkPermissions && localNotifs.requestPermissions) {
      const perm = await localNotifs.checkPermissions();
      if (perm.display !== 'granted') {
        await localNotifs.requestPermissions();
      }
    }

    await localNotifs.schedule({
      notifications: [
        {
          id: Math.floor(Date.now() % 1_000_000_000),
          title,
          body,
          smallIcon: 'ic_stat_orange_crypto',
        },
      ],
    });
  } catch {
    // Ignore native plugin errors
  }
}

export function createNativeId(): string {
  return makeId();
}

interface OrangeCryptoNativeBridge {
  syncMonitorConfig?: (
    enabled: boolean,
    activeAlertsCount: number,
    statusText: string,
    lowBatteryStopEnabled: boolean,
    lowBatteryThreshold: number
  ) => void;
  stopAndExitApp?: () => void;
  getBatteryLevel?: () => number;
  isBatteryCharging?: () => boolean;
  isMonitorServiceRunning?: () => boolean;
}

function getNativeBridge(): OrangeCryptoNativeBridge | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as { OrangeCryptoNative?: OrangeCryptoNativeBridge };
  return win.OrangeCryptoNative ?? null;
}

export function hasAndroidNativeMonitorBridge(): boolean {
  return typeof getNativeBridge()?.syncMonitorConfig === 'function';
}

export function syncAndroidMonitorService(params: {
  enabled: boolean;
  activeAlertsCount: number;
  statusText: string;
  lowBatteryStopEnabled: boolean;
  lowBatteryThreshold: number;
}): void {
  try {
    getNativeBridge()?.syncMonitorConfig?.(
      params.enabled,
      params.activeAlertsCount,
      params.statusText,
      params.lowBatteryStopEnabled,
      params.lowBatteryThreshold
    );
  } catch {
    // Ignore when running outside packaged Android APK
  }
}

export function exitAndroidAppCompletely(): boolean {
  const bridge = getNativeBridge();
  if (typeof bridge?.stopAndExitApp === 'function') {
    bridge.stopAndExitApp();
    return true;
  }
  return false;
}

export function getAndroidBatteryStatus(): {
  supported: boolean;
  level: number | null;
  charging: boolean;
  serviceRunning: boolean;
} {
  const bridge = getNativeBridge();
  if (!bridge || typeof bridge.getBatteryLevel !== 'function') {
    return { supported: false, level: null, charging: false, serviceRunning: false };
  }
  try {
    const level = bridge.getBatteryLevel();
    const charging = bridge.isBatteryCharging?.() ?? false;
    const serviceRunning = bridge.isMonitorServiceRunning?.() ?? false;
    return {
      supported: true,
      level: Number.isFinite(level) && level >= 0 ? level : null,
      charging,
      serviceRunning,
    };
  } catch {
    return { supported: false, level: null, charging: false, serviceRunning: false };
  }
}

