import crypto from 'node:crypto';
import type {
  AlertLogEntry,
  ChartInterval,
  DailyReport,
  ExchangeId,
  PriceAlert,
  QuietHoursConfig,
  Ticker,
  VolatilityWindowMin,
} from '../src/types.ts';
import { loadStore, saveStore } from './store.ts';
import { fetchKlines, getCachedTickers, getCoinDisplayInfo } from './exchangeService.ts';

const lastQuietLogAt = new Map<string, number>();
const priceHistoryMap = new Map<string, Array<{ ts: number; price: number }>>();
const seededKlineAt = new Map<string, number>();

export function formatWindowLabel(minutes: number): string {
  if (minutes === 60) return '1시간';
  if (minutes === 240) return '4시간';
  if (minutes === 1440) return '24시간';
  return `${minutes}분`;
}

function recordTickPrice(exchange: ExchangeId, symbol: string, price: number, now: number): void {
  if (!Number.isFinite(price) || price <= 0) return;
  const key = `${exchange}:${symbol}`;
  let list = priceHistoryMap.get(key);
  if (!list) {
    list = [];
    priceHistoryMap.set(key, list);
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

async function getReferencePriceForWindow(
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

  const history = priceHistoryMap.get(key) ?? [];
  const hasOldEnoughTick = history.length > 0 && history[0].ts <= targetTs + 90_000;

  if (!hasOldEnoughTick) {
    const lastSeed = seededKlineAt.get(seedKey) ?? 0;
    if (now - lastSeed >= 30_000) {
      seededKlineAt.set(seedKey, now);
      try {
        const candles = await fetchKlines(exchange, symbol, interval);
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
          priceHistoryMap.set(key, sorted);
        }
      } catch {
        // Ignore transient kline error
      }
    }
  }

  const updated = priceHistoryMap.get(key) ?? [];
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

export function parseTimeMinutes(hhmm: string): number {
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(hhmm.trim());
  if (!match) return 0;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function isQuietHoursActive(quiet: QuietHoursConfig, nowMs = Date.now()): boolean {
  if (!quiet.enabled) return false;
  const startMin = parseTimeMinutes(quiet.startTime);
  const endMin = parseTimeMinutes(quiet.endTime);
  if (startMin === endMin) return false;

  // timezoneOffsetMin follows Date.getTimezoneOffset() convention: KST (UTC+9) = -540
  const localMs = nowMs - quiet.timezoneOffsetMin * 60_000;
  const d = new Date(localMs);
  const currentMin = d.getUTCHours() * 60 + d.getUTCMinutes();

  if (startMin < endMin) {
    return currentMin >= startMin && currentMin < endMin;
  }
  // Overnight window (e.g., 23:00 ~ 07:00)
  return currentMin >= startMin || currentMin < endMin;
}

export function formatLocalDateKey(nowMs: number, timezoneOffsetMin: number): string {
  const localMs = nowMs - timezoneOffsetMin * 60_000;
  const d = new Date(localMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatAlertPrice(price: number, exchange: ExchangeId): string {
  if (exchange === 'upbit') {
    if (price >= 100) return `${Math.round(price).toLocaleString('ko-KR')}원`;
    return `${price.toLocaleString('ko-KR', { maximumFractionDigits: 4 })}원`;
  }
  if (price >= 100) return `$${price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  if (price >= 1) return `$${price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
  return `$${price.toLocaleString('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 8 })}`;
}

export interface TriggeredEventPayload {
  alert: PriceAlert;
  log: AlertLogEntry;
  ticker: Ticker;
}

export async function evaluateAlertsForExchange(
  exchange: ExchangeId,
  tickers: Ticker[]
): Promise<TriggeredEventPayload[]> {
  if (tickers.length === 0) return [];
  const now = Date.now();
  for (const t of tickers) {
    recordTickPrice(exchange, t.symbol, t.price, now);
  }

  const store = loadStore();
  const tickerBySymbol = new Map(tickers.map((t) => [t.symbol, t]));
  const quietNow = isQuietHoursActive(store.settings.quietHours, now);

  const triggeredEvents: TriggeredEventPayload[] = [];
  let storeChanged = false;

  for (const alert of store.alerts) {
    if (!alert.enabled || alert.exchange !== exchange) continue;
    const ticker = tickerBySymbol.get(alert.symbol);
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
      const refPrice = await getReferencePriceForWindow(exchange, alert.symbol, windowMinutes, now);
      if (refPrice === null || refPrice <= 0) continue;

      const changePct = ((price - refPrice) / refPrice) * 100;
      hitHigh = (dirPref === 'both' || dirPref === 'up') && changePct >= threshold;
      hitLow = (dirPref === 'both' || dirPref === 'down') && changePct <= -threshold;

      if (hitHigh || hitLow) {
        direction = hitHigh ? 'high' : 'low';
        targetPrice = refPrice * (1 + (direction === 'high' ? threshold : -threshold) / 100);
        const windowLabel = formatWindowLabel(windowMinutes);
        const signedPct = `${changePct >= 0 ? '+' : ''}${changePct.toFixed(2)}%`;
        quietMsg = `[방해 금지 보류] ${ticker.nameKo}(${alert.symbol}) ${windowLabel} 대비 ${signedPct} (기준 ${formatAlertPrice(
          refPrice,
          exchange
        )} → 현재 ${formatAlertPrice(price, exchange)})`;
        const dirLabel =
          direction === 'high'
            ? `${windowLabel} 대비 ${signedPct} 급등`
            : `${windowLabel} 대비 ${signedPct} 급락`;
        sentMsg = `${ticker.nameKo}(${alert.symbol}) ${dirLabel} (기준 ${formatAlertPrice(
          refPrice,
          exchange
        )} → 현재 ${formatAlertPrice(price, exchange)} · 기준 ${direction === 'high' ? '+' : '-'}${threshold}%`;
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
        } ${formatAlertPrice(targetPrice, exchange)} 도달 (현재 ${formatAlertPrice(price, exchange)})`;
        const dirLabel = direction === 'high' ? '최고가 상향 돌파' : '최저가 하향 이탈';
        sentMsg = `${ticker.nameKo}(${alert.symbol}) ${dirLabel} · 목표 ${formatAlertPrice(
          targetPrice,
          exchange
        )} → 현재 ${formatAlertPrice(price, exchange)}`;
      }
    }

    if (!hitLow && !hitHigh) {
      // Price/volatility recovered into safe range; reset active repeat cycle so next breach triggers cleanly
      if (alert.repeatCount > 0 || alert.activeDirection !== null || alert.acknowledged) {
        alert.repeatCount = 0;
        alert.activeDirection = null;
        alert.acknowledged = false;
        alert.updatedAt = now;
        storeChanged = true;
      }
      continue;
    }

    if (quietNow) {
      const quietKey = `${alert.id}:${direction}`;
      const lastSuppressed = lastQuietLogAt.get(quietKey) ?? 0;
      if (now - lastSuppressed >= 15 * 60_000) {
        lastQuietLogAt.set(quietKey, now);
        const log: AlertLogEntry = {
          id: crypto.randomUUID(),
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
        storeChanged = true;
      }
      continue;
    }

    // If user already acknowledged this active breach, skip further repeats until condition clears or user re-arms
    if (alert.acknowledged && alert.activeDirection === direction) {
      continue;
    }

    const isNewDirection = alert.activeDirection !== direction;
    const intervalMs = Math.max(10, alert.repeatIntervalSec) * 1000;
    const dueForFirst = alert.repeatCount === 0 || isNewDirection;
    const dueForRepeat =
      !dueForFirst &&
      alert.repeatCount < alert.repeatMax &&
      alert.lastTriggeredAt !== null &&
      now - alert.lastTriggeredAt >= intervalMs;

    if (!dueForFirst && !dueForRepeat) {
      continue;
    }

    const nextRepeat = dueForFirst ? 1 : alert.repeatCount + 1;
    alert.repeatCount = nextRepeat;
    alert.activeDirection = direction;
    alert.lastTriggeredAt = now;
    alert.acknowledged = false;
    alert.updatedAt = now;

    const suffix = mode === 'percent' ? ` · ${nextRepeat}/${alert.repeatMax}회차)` : ` (${nextRepeat}/${alert.repeatMax}회차)`;
    const log: AlertLogEntry = {
      id: crypto.randomUUID(),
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
    storeChanged = true;
    triggeredEvents.push({ alert: { ...alert }, log, ticker });
  }

  if (storeChanged) {
    saveStore(store);
  }

  return triggeredEvents;
}

export function buildDailyReport(exchange: ExchangeId): DailyReport {
  const store = loadStore();
  const now = Date.now();
  const tzOffset = store.settings.quietHours.timezoneOffsetMin;
  const todayKey = formatLocalDateKey(now, tzOffset);
  const quietNow = isQuietHoursActive(store.settings.quietHours, now);

  const todaysLogs = store.logs.filter(
    (log) => formatLocalDateKey(log.timestamp, tzOffset) === todayKey
  );

  const pushSentCount = todaysLogs.filter((l) => l.status === 'sent').length;
  const suppressedQuietCount = todaysLogs.filter((l) => l.status === 'suppressed_quiet_hours').length;
  const acknowledgedCount = todaysLogs.filter((l) => l.status === 'acknowledged').length;
  const triggeredEventsCount = pushSentCount + suppressedQuietCount;

  const cachedTickers = getCachedTickers(exchange);
  const tickerBySymbol = new Map(cachedTickers.map((t) => [t.symbol, t]));

  const breakdownMap = new Map<
    string,
    { symbol: PriceAlert['symbol']; highHits: number; lowHits: number; suppressed: number }
  >();

  for (const log of todaysLogs) {
    if (log.status === 'acknowledged' || log.status === 'test') continue;
    const entry = breakdownMap.get(log.symbol) ?? {
      symbol: log.symbol,
      highHits: 0,
      lowHits: 0,
      suppressed: 0,
    };
    if (log.status === 'suppressed_quiet_hours') {
      entry.suppressed += 1;
    } else if (log.direction === 'high') {
      entry.highHits += 1;
    } else {
      entry.lowHits += 1;
    }
    breakdownMap.set(log.symbol, entry);
  }

  const coinBreakdown = Array.from(breakdownMap.values())
    .map((item) => {
      const info = getCoinDisplayInfo(item.symbol);
      const ticker = tickerBySymbol.get(item.symbol);
      return {
        symbol: item.symbol,
        nameKo: info.nameKo,
        highHits: item.highHits,
        lowHits: item.lowHits,
        suppressed: item.suppressed,
        currentPrice: ticker?.price ?? null,
        currency: (exchange === 'upbit' ? 'KRW' : 'USDT') as 'KRW' | 'USDT',
      };
    })
    .sort((a, b) => b.highHits + b.lowHits + b.suppressed - (a.highHits + a.lowHits + a.suppressed));

  const topMovers = [...cachedTickers]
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
