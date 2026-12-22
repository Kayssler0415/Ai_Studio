import type {
  Candle,
  ChartInterval,
  CoinSymbol,
  ExchangeId,
  MarketCatalogItem,
  Ticker,
} from '../src/types.ts';
import { DEFAULT_WATCHLIST, SUPPORTED_COINS } from '../src/types.ts';
import { loadStore } from './store.ts';

const DEFAULT_META_MAP = new Map(SUPPORTED_COINS.map((c) => [c.symbol, c]));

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

const tickerCache: Record<ExchangeId, { data: Ticker[]; fetchedAt: number }> = {
  upbit: { data: [], fetchedAt: 0 },
  binance: { data: [], fetchedAt: 0 },
};

const klineCache = new Map<string, { data: Candle[]; fetchedAt: number }>();

const SYMBOL_REGEX = /^[A-Z0-9]{1,12}$/;

export function isValidExchange(val: unknown): val is ExchangeId {
  return val === 'upbit' || val === 'binance';
}

export function isValidInterval(val: unknown): val is ChartInterval {
  return val === '1m' || val === '5m' || val === '30m' || val === '60m' || val === '1d' || val === '1w';
}

export function isValidSymbol(val: unknown): val is CoinSymbol {
  if (typeof val !== 'string') return false;
  const upper = val.trim().toUpperCase();
  return SYMBOL_REGEX.test(upper) && catalogMap.has(upper);
}

export function getCoinDisplayInfo(symbol: string): { nameKo: string; nameEn: string } {
  const item = catalogMap.get(symbol) ?? DEFAULT_META_MAP.get(symbol);
  return {
    nameKo: item?.nameKo ?? symbol,
    nameEn: item?.nameEn ?? symbol,
  };
}

async function fetchWithTimeout(url: string, timeoutMs = 5000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'OrangeCrypto/1.0',
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function refreshMarketCatalog(force = false): Promise<MarketCatalogItem[]> {
  const now = Date.now();
  if (!force && catalogFetchedAt > 0 && now - catalogFetchedAt < 10 * 60_000) {
    return getSortedCatalog();
  }

  try {
    const [upbitRes, binanceRes] = await Promise.allSettled([
      fetchWithTimeout('https://api.upbit.com/v1/market/all?isDetails=false', 6000),
      fetchWithTimeout('https://api.binance.com/api/v3/ticker/price', 6000),
    ]);

    const upbitSymbols = new Map<string, { nameKo: string; nameEn: string }>();
    if (upbitRes.status === 'fulfilled' && upbitRes.value.ok) {
      const rows = (await upbitRes.value.json()) as Array<{
        market: string;
        korean_name: string;
        english_name: string;
      }>;
      for (const r of rows) {
        if (!r.market.startsWith('KRW-')) continue;
        const sym = r.market.slice(4).toUpperCase();
        if (!SYMBOL_REGEX.test(sym)) continue;
        upbitSymbols.set(sym, { nameKo: r.korean_name, nameEn: r.english_name });
      }
    }

    const binanceSymbols = new Set<string>();
    if (binanceRes.status === 'fulfilled' && binanceRes.value.ok) {
      const rows = (await binanceRes.value.json()) as Array<{ symbol: string }>;
      for (const r of rows) {
        if (!r.symbol.endsWith('USDT')) continue;
        const sym = r.symbol.slice(0, -4).toUpperCase();
        if (!SYMBOL_REGEX.test(sym)) continue;
        binanceSymbols.add(sym);
      }
    }

    if (upbitSymbols.size > 0 || binanceSymbols.size > 0) {
      const allSyms = new Set<string>([
        ...DEFAULT_WATCHLIST,
        ...upbitSymbols.keys(),
        ...binanceSymbols.keys(),
      ]);

      for (const sym of allSyms) {
        const up = upbitSymbols.get(sym);
        const def = DEFAULT_META_MAP.get(sym);
        const existing = catalogMap.get(sym);
        const upbitSupported = upbitSymbols.size > 0 ? upbitSymbols.has(sym) : Boolean(existing?.upbitSupported);
        const binanceSupported = binanceSymbols.size > 0 ? binanceSymbols.has(sym) : Boolean(existing?.binanceSupported);

        if (!upbitSupported && !binanceSupported) continue;

        catalogMap.set(sym, {
          symbol: sym,
          nameKo: up?.nameKo ?? def?.nameKo ?? existing?.nameKo ?? sym,
          nameEn: up?.nameEn ?? def?.nameEn ?? existing?.nameEn ?? sym,
          upbitSupported,
          binanceSupported,
        });
      }
      catalogFetchedAt = now;
    }
  } catch (err) {
    console.error('[exchangeService] refreshMarketCatalog error:', err instanceof Error ? err.message : err);
  }

  return getSortedCatalog();
}

function getSortedCatalog(): MarketCatalogItem[] {
  const defaultOrder = new Map(DEFAULT_WATCHLIST.map((s, idx) => [s, idx]));
  return Array.from(catalogMap.values()).sort((a, b) => {
    const aDef = defaultOrder.get(a.symbol);
    const bDef = defaultOrder.get(b.symbol);
    if (aDef !== undefined && bDef !== undefined) return aDef - bDef;
    if (aDef !== undefined) return -1;
    if (bDef !== undefined) return 1;
    // Prioritize coins listed on both exchanges, especially Upbit Korean markets
    const aScore = (a.upbitSupported ? 2 : 0) + (a.binanceSupported ? 1 : 0);
    const bScore = (b.upbitSupported ? 2 : 0) + (b.binanceSupported ? 1 : 0);
    if (aScore !== bScore) return bScore - aScore;
    return a.symbol.localeCompare(b.symbol);
  });
}

function getActiveSymbolsForExchange(exchange: ExchangeId): string[] {
  const store = loadStore();
  const wanted = new Set<string>();

  for (const sym of store.settings.watchlist) {
    const upper = sym.toUpperCase();
    const item = catalogMap.get(upper);
    if (!item) continue;
    if (exchange === 'upbit' && item.upbitSupported) wanted.add(upper);
    if (exchange === 'binance' && item.binanceSupported) wanted.add(upper);
  }

  // Always include symbols with active alerts so alert monitoring never misses them
  for (const alert of store.alerts) {
    if (!alert.enabled || alert.exchange !== exchange) continue;
    const item = catalogMap.get(alert.symbol);
    if (!item) continue;
    if (exchange === 'upbit' && item.upbitSupported) wanted.add(alert.symbol);
    if (exchange === 'binance' && item.binanceSupported) wanted.add(alert.symbol);
  }

  if (wanted.size === 0) {
    return [...DEFAULT_WATCHLIST];
  }
  return Array.from(wanted);
}

export async function fetchTickers(exchange: ExchangeId, force = false): Promise<Ticker[]> {
  if (catalogFetchedAt === 0) {
    await refreshMarketCatalog();
  }

  const cached = tickerCache[exchange];
  const now = Date.now();
  if (!force && cached.data.length > 0 && now - cached.fetchedAt < 2000) {
    return cached.data;
  }

  const symbolsToFetch = getActiveSymbolsForExchange(exchange);
  const store = loadStore();
  const watchlistOrder = new Map(store.settings.watchlist.map((s, idx) => [s, idx]));

  try {
    if (exchange === 'upbit') {
      const markets = symbolsToFetch.map((s) => `KRW-${s}`).join(',');
      const res = await fetchWithTimeout(`https://api.upbit.com/v1/ticker?markets=${encodeURIComponent(markets)}`);
      if (!res.ok) throw new Error(`Upbit ticker HTTP ${res.status}`);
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

      const bySymbol = new Map(rows.map((r) => [r.market.replace(/^KRW-/, ''), r]));
      const tickers: Ticker[] = [];
      for (const sym of symbolsToFetch) {
        const row = bySymbol.get(sym);
        if (!row) continue;
        const info = getCoinDisplayInfo(sym);
        tickers.push({
          symbol: sym,
          nameKo: info.nameKo,
          nameEn: info.nameEn,
          exchange: 'upbit',
          currency: 'KRW',
          price: Number(row.trade_price),
          change24h: Number((row.signed_change_rate * 100).toFixed(2)),
          changePrice24h: Number(row.signed_change_price),
          high24h: Number(row.high_price),
          low24h: Number(row.low_price),
          volume24h: Number(row.acc_trade_price_24h),
          updatedAt: Number(row.timestamp) || now,
        });
      }
      tickers.sort((a, b) => (watchlistOrder.get(a.symbol) ?? 999) - (watchlistOrder.get(b.symbol) ?? 999));
      if (tickers.length > 0) {
        tickerCache.upbit = { data: tickers, fetchedAt: now };
        return tickers;
      }
    } else {
      const symbolsParam = JSON.stringify(symbolsToFetch.map((s) => `${s}USDT`));
      const res = await fetchWithTimeout(
        `https://api.binance.com/api/v3/ticker/24hr?symbols=${encodeURIComponent(symbolsParam)}`
      );
      if (!res.ok) throw new Error(`Binance ticker HTTP ${res.status}`);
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

      const bySymbol = new Map(rows.map((r) => [r.symbol.replace(/USDT$/, ''), r]));
      const tickers: Ticker[] = [];
      for (const sym of symbolsToFetch) {
        const row = bySymbol.get(sym);
        if (!row) continue;
        const info = getCoinDisplayInfo(sym);
        tickers.push({
          symbol: sym,
          nameKo: info.nameKo,
          nameEn: info.nameEn,
          exchange: 'binance',
          currency: 'USDT',
          price: Number(row.lastPrice),
          change24h: Number(Number(row.priceChangePercent).toFixed(2)),
          changePrice24h: Number(row.priceChange),
          high24h: Number(row.highPrice),
          low24h: Number(row.lowPrice),
          volume24h: Number(row.quoteVolume),
          updatedAt: Number(row.closeTime) || now,
        });
      }
      tickers.sort((a, b) => (watchlistOrder.get(a.symbol) ?? 999) - (watchlistOrder.get(b.symbol) ?? 999));
      if (tickers.length > 0) {
        tickerCache.binance = { data: tickers, fetchedAt: now };
        return tickers;
      }
    }
  } catch (err) {
    console.error(`[exchangeService] fetchTickers(${exchange}) error:`, err instanceof Error ? err.message : err);
  }

  return cached.data;
}

export async function fetchKlines(
  exchange: ExchangeId,
  symbol: CoinSymbol,
  interval: ChartInterval
): Promise<Candle[]> {
  if (!isValidSymbol(symbol)) return [];
  const item = catalogMap.get(symbol);
  if (!item) return [];
  if (exchange === 'upbit' && !item.upbitSupported) return [];
  if (exchange === 'binance' && !item.binanceSupported) return [];

  const cacheKey = `${exchange}:${symbol}:${interval}`;
  const ttl = interval === '1m' || interval === '5m' ? 8000 : 25000;
  const cached = klineCache.get(cacheKey);
  const now = Date.now();

  if (cached && now - cached.fetchedAt < ttl) {
    return cached.data;
  }

  try {
    let candles: Candle[] = [];
    if (exchange === 'upbit') {
      const market = `KRW-${symbol}`;
      let path = '';
      if (interval === '1m') path = `/v1/candles/minutes/1?market=${market}&count=100`;
      else if (interval === '5m') path = `/v1/candles/minutes/5?market=${market}&count=100`;
      else if (interval === '30m') path = `/v1/candles/minutes/30?market=${market}&count=100`;
      else if (interval === '60m') path = `/v1/candles/minutes/60?market=${market}&count=100`;
      else if (interval === '1d') path = `/v1/candles/days?market=${market}&count=90`;
      else path = `/v1/candles/weeks?market=${market}&count=60`;

      const res = await fetchWithTimeout(`https://api.upbit.com${path}`);
      if (!res.ok) throw new Error(`Upbit klines HTTP ${res.status}`);
      const rows = (await res.json()) as Array<{
        candle_date_time_utc: string;
        opening_price: number;
        high_price: number;
        low_price: number;
        trade_price: number;
        candle_acc_trade_volume: number;
      }>;

      candles = rows
        .map((r) => ({
          time: Date.parse(`${r.candle_date_time_utc}Z`),
          open: Number(r.opening_price),
          high: Number(r.high_price),
          low: Number(r.low_price),
          close: Number(r.trade_price),
          volume: Number(r.candle_acc_trade_volume),
        }))
        .reverse();
    } else {
      const binanceSymbol = `${symbol}USDT`;
      const binanceIntervalMap: Record<ChartInterval, string> = {
        '1m': '1m',
        '5m': '5m',
        '30m': '30m',
        '60m': '1h',
        '1d': '1d',
        '1w': '1w',
      };
      const limit = interval === '1d' ? 90 : interval === '1w' ? 60 : 100;
      const url = `https://api.binance.com/api/v3/klines?symbol=${encodeURIComponent(
        binanceSymbol
      )}&interval=${binanceIntervalMap[interval]}&limit=${limit}`;
      const res = await fetchWithTimeout(url);
      if (!res.ok) throw new Error(`Binance klines HTTP ${res.status}`);
      const rows = (await res.json()) as Array<[number, string, string, string, string, string]>;
      candles = rows.map((r) => ({
        time: Number(r[0]),
        open: Number(r[1]),
        high: Number(r[2]),
        low: Number(r[3]),
        close: Number(r[4]),
        volume: Number(r[5]),
      }));
    }

    if (candles.length > 0) {
      klineCache.set(cacheKey, { data: candles, fetchedAt: now });
      return candles;
    }
  } catch (err) {
    console.error(`[exchangeService] fetchKlines(${cacheKey}) error:`, err instanceof Error ? err.message : err);
  }

  return cached?.data ?? [];
}

export function getCachedTickers(exchange: ExchangeId): Ticker[] {
  return tickerCache[exchange].data;
}
