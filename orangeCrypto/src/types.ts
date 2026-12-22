export type ExchangeId = 'upbit' | 'binance';

export type ChartInterval = '1m' | '5m' | '30m' | '60m' | '1d' | '1w';

export type CoinSymbol = string;

export interface CoinMeta {
  symbol: CoinSymbol;
  nameKo: string;
  nameEn: string;
  upbitMarket?: string;
  binanceSymbol?: string;
  decimalsKrw: number;
  decimalsUsd: number;
  accentColor: string;
}

export interface MarketCatalogItem {
  symbol: string;
  nameKo: string;
  nameEn: string;
  upbitSupported: boolean;
  binanceSupported: boolean;
}

export interface Ticker {
  symbol: CoinSymbol;
  nameKo: string;
  nameEn: string;
  exchange: ExchangeId;
  currency: 'KRW' | 'USDT';
  price: number;
  change24h: number;
  changePrice24h: number;
  high24h: number;
  low24h: number;
  volume24h: number;
  updatedAt: number;
}

export interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export type AlertMode = 'price' | 'percent';

export type PercentDirection = 'both' | 'up' | 'down';

export type VolatilityWindowMin = 15 | 30 | 60 | 240 | 1440;

export const VOLATILITY_WINDOW_OPTIONS: Array<{ value: VolatilityWindowMin; label: string }> = [
  { value: 15, label: '15분' },
  { value: 30, label: '30분' },
  { value: 60, label: '1시간' },
  { value: 240, label: '4시간' },
  { value: 1440, label: '24시간' },
];

export interface PriceAlert {
  id: string;
  symbol: CoinSymbol;
  exchange: ExchangeId;
  mode?: AlertMode;
  lowPrice: number | null;
  highPrice: number | null;
  windowMinutes?: VolatilityWindowMin;
  percentThreshold?: number | null;
  percentDirection?: PercentDirection;
  enabled: boolean;
  repeatMax: number;
  repeatIntervalSec: number;
  repeatCount: number;
  activeDirection: 'low' | 'high' | null;
  lastTriggeredAt: number | null;
  acknowledged: boolean;
  note?: string;
  createdAt: number;
  updatedAt: number;
}

export interface QuietHoursConfig {
  enabled: boolean;
  startTime: string; // HH:mm
  endTime: string;   // HH:mm
  timezoneOffsetMin: number; // e.g. -540 for KST
}

export interface AlertSettings {
  quietHours: QuietHoursConfig;
  soundEnabled: boolean;
  pushEnabled: boolean;
  vibrateEnabled: boolean;
  backgroundMonitorEnabled?: boolean;
  lowBatteryStopEnabled?: boolean;
  lowBatteryThreshold?: number;
  defaultExchange: ExchangeId;
  watchlist: string[];
}

export type AlertLogStatus = 'sent' | 'suppressed_quiet_hours' | 'acknowledged' | 'test';

export interface AlertLogEntry {
  id: string;
  alertId: string;
  symbol: CoinSymbol;
  exchange: ExchangeId;
  direction: 'low' | 'high';
  targetPrice: number;
  actualPrice: number;
  repeatIndex: number;
  repeatMax: number;
  status: AlertLogStatus;
  message: string;
  timestamp: number;
}

export interface DailyReportCoinBreakdown {
  symbol: CoinSymbol;
  nameKo: string;
  highHits: number;
  lowHits: number;
  suppressed: number;
  currentPrice: number | null;
  currency: 'KRW' | 'USDT';
}

export interface DailyReport {
  date: string;
  generatedAt: number;
  exchange: ExchangeId;
  quietHoursActiveNow: boolean;
  totalAlertsConfigured: number;
  activeAlertsCount: number;
  triggeredEventsCount: number;
  pushSentCount: number;
  suppressedQuietCount: number;
  acknowledgedCount: number;
  coinBreakdown: DailyReportCoinBreakdown[];
  topMovers: Array<{
    symbol: CoinSymbol;
    nameKo: string;
    change24h: number;
    price: number;
    currency: 'KRW' | 'USDT';
  }>;
  summaryText: string;
}

export const DEFAULT_WATCHLIST: string[] = [
  'BTC',
  'ETH',
  'XRP',
  'SOL',
  'DOGE',
  'ADA',
  'AVAX',
  'LINK',
  'DOT',
  'TRX',
  'SUI',
  'SHIB',
];

export const SUPPORTED_COINS: CoinMeta[] = [
  { symbol: 'BTC', nameKo: '비트코인', nameEn: 'Bitcoin', upbitMarket: 'KRW-BTC', binanceSymbol: 'BTCUSDT', decimalsKrw: 0, decimalsUsd: 2, accentColor: '#F7931A' },
  { symbol: 'ETH', nameKo: '이더리움', nameEn: 'Ethereum', upbitMarket: 'KRW-ETH', binanceSymbol: 'ETHUSDT', decimalsKrw: 0, decimalsUsd: 2, accentColor: '#627EEA' },
  { symbol: 'XRP', nameKo: '리플', nameEn: 'XRP', upbitMarket: 'KRW-XRP', binanceSymbol: 'XRPUSDT', decimalsKrw: 1, decimalsUsd: 4, accentColor: '#23292F' },
  { symbol: 'SOL', nameKo: '솔라나', nameEn: 'Solana', upbitMarket: 'KRW-SOL', binanceSymbol: 'SOLUSDT', decimalsKrw: 0, decimalsUsd: 2, accentColor: '#14F195' },
  { symbol: 'DOGE', nameKo: '도지코인', nameEn: 'Dogecoin', upbitMarket: 'KRW-DOGE', binanceSymbol: 'DOGEUSDT', decimalsKrw: 1, decimalsUsd: 5, accentColor: '#C2A633' },
  { symbol: 'ADA', nameKo: '에이다', nameEn: 'Cardano', upbitMarket: 'KRW-ADA', binanceSymbol: 'ADAUSDT', decimalsKrw: 1, decimalsUsd: 4, accentColor: '#0033AD' },
  { symbol: 'AVAX', nameKo: '아발란체', nameEn: 'Avalanche', upbitMarket: 'KRW-AVAX', binanceSymbol: 'AVAXUSDT', decimalsKrw: 0, decimalsUsd: 2, accentColor: '#E84142' },
  { symbol: 'LINK', nameKo: '체인링크', nameEn: 'Chainlink', upbitMarket: 'KRW-LINK', binanceSymbol: 'LINKUSDT', decimalsKrw: 0, decimalsUsd: 2, accentColor: '#2A5ADA' },
  { symbol: 'DOT', nameKo: '폴카닷', nameEn: 'Polkadot', upbitMarket: 'KRW-DOT', binanceSymbol: 'DOTUSDT', decimalsKrw: 0, decimalsUsd: 3, accentColor: '#E6007A' },
  { symbol: 'TRX', nameKo: '트론', nameEn: 'TRON', upbitMarket: 'KRW-TRX', binanceSymbol: 'TRXUSDT', decimalsKrw: 1, decimalsUsd: 4, accentColor: '#FF060A' },
  { symbol: 'SUI', nameKo: '수이', nameEn: 'Sui', upbitMarket: 'KRW-SUI', binanceSymbol: 'SUIUSDT', decimalsKrw: 0, decimalsUsd: 4, accentColor: '#4DA2FF' },
  { symbol: 'SHIB', nameKo: '시바이누', nameEn: 'Shiba Inu', upbitMarket: 'KRW-SHIB', binanceSymbol: 'SHIBUSDT', decimalsKrw: 4, decimalsUsd: 8, accentColor: '#FFA409' },
];

export const CHART_INTERVALS: Array<{ value: ChartInterval; label: string }> = [
  { value: '1m', label: '1분' },
  { value: '5m', label: '5분' },
  { value: '30m', label: '30분' },
  { value: '60m', label: '60분' },
  { value: '1d', label: '일' },
  { value: '1w', label: '주' },
];
