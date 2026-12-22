import crypto from 'node:crypto';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import type {
  AlertLogEntry,
  AlertMode,
  ExchangeId,
  PercentDirection,
  PriceAlert,
  VolatilityWindowMin,
} from './src/types.ts';
import {
  fetchKlines,
  fetchTickers,
  getCachedTickers,
  getCoinDisplayInfo,
  isValidExchange,
  isValidInterval,
  isValidSymbol,
  refreshMarketCatalog,
} from './server/exchangeService.ts';
import {
  buildDailyReport,
  evaluateAlertsForExchange,
  formatAlertPrice,
  formatWindowLabel,
  isQuietHoursActive,
  parseTimeMinutes,
} from './server/alertEngine.ts';
import { loadStore, saveStore } from './server/store.ts';

const PORT = Number(process.env.PORT) || 3000;

interface SseClient {
  id: string;
  exchange: ExchangeId;
  res: express.Response;
}

const sseClients = new Map<string, SseClient>();

function sendSse(res: express.Response, event: string, data: unknown): void {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

function broadcastEvent(event: string, data: unknown, filterExchange?: ExchangeId): void {
  for (const client of sseClients.values()) {
    if (filterExchange && client.exchange !== filterExchange) continue;
    try {
      sendSse(client.res, event, data);
    } catch {
      sseClients.delete(client.id);
    }
  }
}

async function pollMarketAndAlerts(): Promise<void> {
  const exchanges: ExchangeId[] = ['upbit', 'binance'];
  await Promise.all(
    exchanges.map(async (exchange) => {
      const tickers = await fetchTickers(exchange, true);
      if (tickers.length > 0) {
        broadcastEvent('tickers', { exchange, tickers, ts: Date.now() }, exchange);
        const triggered = await evaluateAlertsForExchange(exchange, tickers);
        for (const payload of triggered) {
          broadcastEvent('alert', payload);
        }
      }
    })
  );
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  // Warm initial exchange catalog & ticker cache
  await refreshMarketCatalog(true);
  await Promise.all([fetchTickers('upbit', true), fetchTickers('binance', true)]);

  // Real-time background market & alert loop (every 2.5 seconds)
  setInterval(() => {
    void pollMarketAndAlerts();
  }, 2500);

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, time: Date.now() });
  });

  app.get('/api/markets', async (_req, res) => {
    const markets = await refreshMarketCatalog(false);
    res.json({ markets });
  });

  app.get('/api/tickers', async (req, res) => {
    const exchange = isValidExchange(req.query.exchange) ? req.query.exchange : 'upbit';
    const tickers = await fetchTickers(exchange);
    res.json({ exchange, tickers, updatedAt: Date.now() });
  });

  app.get('/api/klines', async (req, res) => {
    const exchange = isValidExchange(req.query.exchange) ? req.query.exchange : 'upbit';
    const symbol = isValidSymbol(req.query.symbol) ? req.query.symbol : 'BTC';
    const interval = isValidInterval(req.query.interval) ? req.query.interval : '5m';
    const candles = await fetchKlines(exchange, symbol, interval);
    res.json({ exchange, symbol, interval, candles });
  });

  app.get('/api/stream', (req, res) => {
    const exchange = isValidExchange(req.query.exchange) ? req.query.exchange : 'upbit';
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const id = crypto.randomUUID();
    sseClients.set(id, { id, exchange, res });

    const initialTickers = getCachedTickers(exchange);
    if (initialTickers.length > 0) {
      sendSse(res, 'tickers', { exchange, tickers: initialTickers, ts: Date.now() });
    }

    const heartbeat = setInterval(() => {
      try {
        res.write(': keepalive\n\n');
      } catch {
        clearInterval(heartbeat);
        sseClients.delete(id);
      }
    }, 20000);

    req.on('close', () => {
      clearInterval(heartbeat);
      sseClients.delete(id);
    });
  });

  app.get('/api/state', (_req, res) => {
    const store = loadStore();
    res.json({
      alerts: store.alerts,
      settings: store.settings,
      logs: store.logs,
      quietHoursActiveNow: isQuietHoursActive(store.settings.quietHours),
    });
  });

  const validWindow = (v: unknown): v is VolatilityWindowMin =>
    v === 15 || v === 30 || v === 60 || v === 240 || v === 1440;
  const validPercentDir = (v: unknown): v is PercentDirection =>
    v === 'both' || v === 'up' || v === 'down';

  app.post('/api/alerts', async (req, res) => {
    const body = req.body as Record<string, unknown>;
    const symbol = body.symbol;
    const exchange = body.exchange;
    const mode: AlertMode = body.mode === 'percent' ? 'percent' : 'price';

    if (!isValidSymbol(symbol)) {
      res.status(400).json({ error: '지원하지 않는 코인 심볼입니다.' });
      return;
    }
    if (!isValidExchange(exchange)) {
      res.status(400).json({ error: '지원하지 않는 거래소입니다.' });
      return;
    }

    let lowPrice: number | null = null;
    let highPrice: number | null = null;
    let windowMinutes: VolatilityWindowMin | undefined;
    let percentThreshold: number | null = null;
    let percentDirection: PercentDirection | undefined;

    if (mode === 'percent') {
      const wRaw = Number(body.windowMinutes ?? 60);
      if (!validWindow(wRaw)) {
        res.status(400).json({ error: '지원하지 않는 기준 시간입니다.' });
        return;
      }
      const pctRaw = Number(body.percentThreshold);
      if (!Number.isFinite(pctRaw) || pctRaw < 0.1 || pctRaw > 100) {
        res.status(400).json({ error: '변동률은 0.1% ~ 100% 사이여야 합니다.' });
        return;
      }
      windowMinutes = wRaw;
      percentThreshold = Number(pctRaw.toFixed(2));
      percentDirection = validPercentDir(body.percentDirection) ? body.percentDirection : 'both';
    } else {
      lowPrice =
        body.lowPrice !== null && body.lowPrice !== undefined && body.lowPrice !== ''
          ? Number(body.lowPrice)
          : null;
      highPrice =
        body.highPrice !== null && body.highPrice !== undefined && body.highPrice !== ''
          ? Number(body.highPrice)
          : null;

      if (lowPrice !== null && (!Number.isFinite(lowPrice) || lowPrice <= 0)) {
        res.status(400).json({ error: '최저 목표가는 0보다 큰 숫자여야 합니다.' });
        return;
      }
      if (highPrice !== null && (!Number.isFinite(highPrice) || highPrice <= 0)) {
        res.status(400).json({ error: '최고 목표가는 0보다 큰 숫자여야 합니다.' });
        return;
      }
      if (lowPrice === null && highPrice === null) {
        res.status(400).json({ error: '최저가 또는 최고가 중 최소 하나를 입력해 주세요.' });
        return;
      }
      if (lowPrice !== null && highPrice !== null && lowPrice >= highPrice) {
        res.status(400).json({ error: '최저 목표가는 최고 목표가보다 낮아야 합니다.' });
        return;
      }
    }

    const repeatMaxRaw = Number(body.repeatMax ?? 5);
    const repeatMax = Number.isFinite(repeatMaxRaw)
      ? Math.min(5, Math.max(1, Math.round(repeatMaxRaw)))
      : 5;

    const repeatIntervalRaw = Number(body.repeatIntervalSec ?? 60);
    const repeatIntervalSec = Number.isFinite(repeatIntervalRaw)
      ? Math.min(300, Math.max(30, Math.round(repeatIntervalRaw)))
      : 60;

    const note = typeof body.note === 'string' ? body.note.trim().slice(0, 80) : undefined;
    const now = Date.now();

    const alert: PriceAlert = {
      id: crypto.randomUUID(),
      symbol,
      exchange,
      mode,
      lowPrice,
      highPrice,
      windowMinutes,
      percentThreshold,
      percentDirection,
      enabled: body.enabled !== false,
      repeatMax,
      repeatIntervalSec,
      repeatCount: 0,
      activeDirection: null,
      lastTriggeredAt: null,
      acknowledged: false,
      note,
      createdAt: now,
      updatedAt: now,
    };

    const store = loadStore();
    store.alerts.unshift(alert);
    saveStore(store);

    // Evaluate immediately against current cached prices
    const tickers = getCachedTickers(exchange);
    const triggered = await evaluateAlertsForExchange(exchange, tickers);
    for (const payload of triggered) {
      broadcastEvent('alert', payload);
    }

    const updated = loadStore().alerts.find((a) => a.id === alert.id) ?? alert;
    res.status(201).json({ alert: updated });
  });

  app.patch('/api/alerts/:id', (req, res) => {
    const store = loadStore();
    const alert = store.alerts.find((a) => a.id === req.params.id);
    if (!alert) {
      res.status(404).json({ error: '알림을 찾을 수 없습니다.' });
      return;
    }

    const body = req.body as Record<string, unknown>;
    if (body.mode === 'percent' || body.mode === 'price') {
      alert.mode = body.mode;
    }
    const effectiveMode = alert.mode ?? 'price';

    if (typeof body.enabled === 'boolean') {
      alert.enabled = body.enabled;
      if (body.enabled) {
        alert.repeatCount = 0;
        alert.activeDirection = null;
        alert.acknowledged = false;
      }
    }

    if (effectiveMode === 'percent') {
      if ('windowMinutes' in body) {
        const w = Number(body.windowMinutes);
        if (!validWindow(w)) {
          res.status(400).json({ error: '지원하지 않는 기준 시간입니다.' });
          return;
        }
        alert.windowMinutes = w;
        alert.repeatCount = 0;
        alert.activeDirection = null;
        alert.acknowledged = false;
      }
      if ('percentThreshold' in body) {
        const pct = Number(body.percentThreshold);
        if (!Number.isFinite(pct) || pct < 0.1 || pct > 100) {
          res.status(400).json({ error: '변동률은 0.1% ~ 100% 사이여야 합니다.' });
          return;
        }
        alert.percentThreshold = Number(pct.toFixed(2));
        alert.repeatCount = 0;
        alert.activeDirection = null;
        alert.acknowledged = false;
      }
      if ('percentDirection' in body && validPercentDir(body.percentDirection)) {
        alert.percentDirection = body.percentDirection;
        alert.repeatCount = 0;
        alert.activeDirection = null;
        alert.acknowledged = false;
      }
      alert.lowPrice = null;
      alert.highPrice = null;
      if (!alert.windowMinutes) alert.windowMinutes = 60;
      if (!alert.percentThreshold) alert.percentThreshold = 5;
      if (!alert.percentDirection) alert.percentDirection = 'both';
    } else {
      if ('lowPrice' in body) {
        const val = body.lowPrice === null || body.lowPrice === '' ? null : Number(body.lowPrice);
        if (val !== null && (!Number.isFinite(val) || val <= 0)) {
          res.status(400).json({ error: '유효하지 않은 최저가입니다.' });
          return;
        }
        alert.lowPrice = val;
        alert.repeatCount = 0;
        alert.acknowledged = false;
      }
      if ('highPrice' in body) {
        const val = body.highPrice === null || body.highPrice === '' ? null : Number(body.highPrice);
        if (val !== null && (!Number.isFinite(val) || val <= 0)) {
          res.status(400).json({ error: '유효하지 않은 최고가입니다.' });
          return;
        }
        alert.highPrice = val;
        alert.repeatCount = 0;
        alert.acknowledged = false;
      }
      if (alert.lowPrice === null && alert.highPrice === null) {
        res.status(400).json({ error: '최저가 또는 최고가 중 하나는 반드시 설정되어야 합니다.' });
        return;
      }
      if (alert.lowPrice !== null && alert.highPrice !== null && alert.lowPrice >= alert.highPrice) {
        res.status(400).json({ error: '최저가는 최고가보다 낮아야 합니다.' });
        return;
      }
    }

    if (typeof body.repeatMax === 'number' && Number.isFinite(body.repeatMax)) {
      alert.repeatMax = Math.min(5, Math.max(1, Math.round(body.repeatMax)));
    }
    if (typeof body.note === 'string') {
      alert.note = body.note.trim().slice(0, 80);
    }

    alert.updatedAt = Date.now();
    saveStore(store);
    res.json({ alert });
  });

  app.post('/api/alerts/:id/acknowledge', (req, res) => {
    const store = loadStore();
    const alert = store.alerts.find((a) => a.id === req.params.id);
    if (!alert) {
      res.status(404).json({ error: '알림을 찾을 수 없습니다.' });
      return;
    }

    const now = Date.now();
    const ticker = getCachedTickers(alert.exchange).find((t) => t.symbol === alert.symbol);
    const dir =
      alert.activeDirection ??
      (alert.mode === 'percent'
        ? alert.percentDirection === 'down'
          ? 'low'
          : 'high'
        : alert.highPrice !== null
          ? 'high'
          : 'low');
    const targetPrice =
      alert.mode === 'percent'
        ? ticker?.price ?? 0
        : dir === 'high'
          ? alert.highPrice ?? 0
          : alert.lowPrice ?? 0;
    const info = getCoinDisplayInfo(alert.symbol);

    alert.acknowledged = true;
    alert.updatedAt = now;

    const log: AlertLogEntry = {
      id: crypto.randomUUID(),
      alertId: alert.id,
      symbol: alert.symbol,
      exchange: alert.exchange,
      direction: dir,
      targetPrice,
      actualPrice: ticker?.price ?? targetPrice,
      repeatIndex: alert.repeatCount || 1,
      repeatMax: alert.repeatMax,
      status: 'acknowledged',
      message: `${info.nameKo}(${alert.symbol}) 알림 확인 완료 · 추가 반복 알림을 중지했습니다.`,
      timestamp: now,
    };

    store.logs.unshift(log);
    if (store.logs.length > 500) store.logs.length = 500;
    saveStore(store);

    res.json({ alert, log });
  });

  app.post('/api/alerts/:id/test', (req, res) => {
    const store = loadStore();
    const alert = store.alerts.find((a) => a.id === req.params.id);
    if (!alert) {
      res.status(404).json({ error: '알림을 찾을 수 없습니다.' });
      return;
    }

    const now = Date.now();
    const ticker = getCachedTickers(alert.exchange).find((t) => t.symbol === alert.symbol);
    const info = getCoinDisplayInfo(alert.symbol);
    const isPct = (alert.mode ?? 'price') === 'percent';
    const direction: 'low' | 'high' = isPct
      ? alert.percentDirection === 'down'
        ? 'low'
        : 'high'
      : alert.highPrice !== null
        ? 'high'
        : 'low';
    const targetPrice = isPct
      ? ticker?.price ?? 0
      : direction === 'high'
        ? alert.highPrice ?? ticker?.price ?? 0
        : alert.lowPrice ?? ticker?.price ?? 0;
    const actualPrice = ticker?.price ?? targetPrice;

    const conditionText = isPct
      ? `${formatWindowLabel(alert.windowMinutes ?? 60)} 기준 ${
          alert.percentDirection === 'up' ? '+' : alert.percentDirection === 'down' ? '-' : '±'
        }${alert.percentThreshold ?? 5}% 변동률`
      : `현재 ${formatAlertPrice(actualPrice, alert.exchange)}`;

    const log: AlertLogEntry = {
      id: crypto.randomUUID(),
      alertId: alert.id,
      symbol: alert.symbol,
      exchange: alert.exchange,
      direction,
      targetPrice,
      actualPrice,
      repeatIndex: 1,
      repeatMax: alert.repeatMax,
      status: 'test',
      message: `[테스트 발송] ${info.nameKo}(${alert.symbol}) ${conditionText} · 1분 간격 최대 ${alert.repeatMax}회 반복 설정 확인`,
      timestamp: now,
    };

    store.logs.unshift(log);
    if (store.logs.length > 500) store.logs.length = 500;
    saveStore(store);

    if (ticker) {
      broadcastEvent('alert', { alert, log, ticker });
    }
    res.json({ log });
  });

  app.delete('/api/alerts/:id', (req, res) => {
    const store = loadStore();
    const before = store.alerts.length;
    store.alerts = store.alerts.filter((a) => a.id !== req.params.id);
    if (store.alerts.length === before) {
      res.status(404).json({ error: '알림을 찾을 수 없습니다.' });
      return;
    }
    saveStore(store);
    res.json({ deleted: true });
  });

  app.put('/api/settings', async (req, res) => {
    const store = loadStore();
    const body = req.body as Record<string, unknown>;

    if (typeof body.soundEnabled === 'boolean') store.settings.soundEnabled = body.soundEnabled;
    if (typeof body.pushEnabled === 'boolean') store.settings.pushEnabled = body.pushEnabled;
    if (typeof body.vibrateEnabled === 'boolean') store.settings.vibrateEnabled = body.vibrateEnabled;
    if (typeof body.backgroundMonitorEnabled === 'boolean') {
      store.settings.backgroundMonitorEnabled = body.backgroundMonitorEnabled;
    }
    if (typeof body.lowBatteryStopEnabled === 'boolean') {
      store.settings.lowBatteryStopEnabled = body.lowBatteryStopEnabled;
    }
    if (typeof body.lowBatteryThreshold === 'number' && Number.isFinite(body.lowBatteryThreshold)) {
      store.settings.lowBatteryThreshold = Math.min(50, Math.max(5, Math.round(body.lowBatteryThreshold)));
    }
    if (isValidExchange(body.defaultExchange)) store.settings.defaultExchange = body.defaultExchange;

    let watchlistUpdated = false;
    if (Array.isArray(body.watchlist)) {
      await refreshMarketCatalog(false);
      const unique: string[] = [];
      const seen = new Set<string>();
      for (const rawSym of body.watchlist) {
        if (typeof rawSym !== 'string') continue;
        const sym = rawSym.trim().toUpperCase();
        if (!seen.has(sym) && isValidSymbol(sym)) {
          seen.add(sym);
          unique.push(sym);
          if (unique.length >= 40) break;
        }
      }
      if (unique.length === 0) {
        res.status(400).json({ error: '관심 종목은 최소 1개 이상 선택해야 합니다.' });
        return;
      }
      store.settings.watchlist = unique;
      watchlistUpdated = true;
    }

    if (body.quietHours && typeof body.quietHours === 'object') {
      const q = body.quietHours as Record<string, unknown>;
      if (typeof q.enabled === 'boolean') store.settings.quietHours.enabled = q.enabled;
      if (typeof q.startTime === 'string' && /^\d{1,2}:\d{2}$/.test(q.startTime)) {
        const mins = parseTimeMinutes(q.startTime);
        if (mins >= 0 && mins < 1440) store.settings.quietHours.startTime = q.startTime;
      }
      if (typeof q.endTime === 'string' && /^\d{1,2}:\d{2}$/.test(q.endTime)) {
        const mins = parseTimeMinutes(q.endTime);
        if (mins >= 0 && mins < 1440) store.settings.quietHours.endTime = q.endTime;
      }
      if (typeof q.timezoneOffsetMin === 'number' && Number.isFinite(q.timezoneOffsetMin)) {
        store.settings.quietHours.timezoneOffsetMin = Math.max(-840, Math.min(840, q.timezoneOffsetMin));
      }
    }

    saveStore(store);
    if (watchlistUpdated) {
      await pollMarketAndAlerts();
    }

    res.json({
      settings: store.settings,
      quietHoursActiveNow: isQuietHoursActive(store.settings.quietHours),
    });
  });

  app.get('/api/logs', (_req, res) => {
    const store = loadStore();
    res.json({ logs: store.logs });
  });

  app.delete('/api/logs', (_req, res) => {
    const store = loadStore();
    store.logs = [];
    saveStore(store);
    res.json({ cleared: true });
  });

  app.get('/api/reports/daily', async (req, res) => {
    const exchange = isValidExchange(req.query.exchange) ? req.query.exchange : 'upbit';
    await fetchTickers(exchange);
    const report = buildDailyReport(exchange);
    res.json({ report });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Orange Crypto server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
