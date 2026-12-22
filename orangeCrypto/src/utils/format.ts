import type { ExchangeId } from '../types';

export function formatPrice(price: number | null | undefined, exchange: ExchangeId): string {
  if (price === null || price === undefined || !Number.isFinite(price)) return '—';
  if (exchange === 'upbit') {
    if (price >= 1000) return `${Math.round(price).toLocaleString('ko-KR')}원`;
    if (price >= 10) return `${price.toLocaleString('ko-KR', { minimumFractionDigits: 0, maximumFractionDigits: 1 })}원`;
    return `${price.toLocaleString('ko-KR', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}원`;
  }
  if (price >= 1000) return `$${price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  if (price >= 1) return `$${price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
  if (price >= 0.001) return `$${price.toLocaleString('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 6 })}`;
  return `$${price.toLocaleString('en-US', { minimumFractionDigits: 6, maximumFractionDigits: 8 })}`;
}

export function formatCompactNumber(price: number, exchange: ExchangeId): string {
  if (!Number.isFinite(price)) return '—';
  if (exchange === 'upbit') {
    if (price >= 1_000_000) return `${(price / 10_000).toLocaleString('ko-KR', { maximumFractionDigits: 0 })}만`;
    if (price >= 100) return Math.round(price).toLocaleString('ko-KR');
    return price.toLocaleString('ko-KR', { maximumFractionDigits: 2 });
  }
  if (price >= 1000) return `$${price.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
  if (price >= 1) return `$${price.toFixed(2)}`;
  return `$${price.toFixed(5)}`;
}

export function formatVolume(volume: number, exchange: ExchangeId): string {
  if (!Number.isFinite(volume)) return '—';
  if (exchange === 'upbit') {
    if (volume >= 1_000_000_000_000) return `${(volume / 1_000_000_000_000).toFixed(2)}조원`;
    if (volume >= 100_000_000) return `${Math.round(volume / 100_000_000).toLocaleString('ko-KR')}억원`;
    return `${Math.round(volume / 10_000).toLocaleString('ko-KR')}만원`;
  }
  if (volume >= 1_000_000_000) return `$${(volume / 1_000_000_000).toFixed(2)}B`;
  if (volume >= 1_000_000) return `$${(volume / 1_000_000).toFixed(1)}M`;
  return `$${Math.round(volume).toLocaleString('en-US')}`;
}

export function formatDateTime(ts: number): string {
  return new Intl.DateTimeFormat('ko-KR', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(new Date(ts));
}

export function formatChartTime(ts: number, interval: string): string {
  const d = new Date(ts);
  if (interval === '1d' || interval === '1w') {
    return new Intl.DateTimeFormat('ko-KR', {
      month: '2-digit',
      day: '2-digit',
    }).format(d);
  }
  return new Intl.DateTimeFormat('ko-KR', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(d);
}

let sharedAudioCtx: AudioContext | null = null;

export function playAlertChime(direction: 'high' | 'low'): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      void sharedAudioCtx.resume();
    }
    const ctx = sharedAudioCtx;
    const now = ctx.currentTime;
    const freqs = direction === 'high' ? [587.33, 880, 1174.66] : [783.99, 523.25, 392.0];

    freqs.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.11);
      gain.gain.setValueAtTime(0.001, now + i * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.14, now + i * 0.11 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.11 + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.11);
      osc.stop(now + i * 0.11 + 0.3);
    });
  } catch {
    // Audio playback may be blocked until first user interaction
  }
}

export function triggerDevicePush(
  title: string,
  body: string,
  iconUrl: string,
  vibrateEnabled: boolean
): void {
  if (vibrateEnabled && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    try {
      navigator.vibrate([160, 80, 160]);
    } catch {
      // Ignore vibration errors on unsupported browsers
    }
  }

  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    try {
      new Notification(title, {
        body,
        icon: iconUrl,
        badge: iconUrl,
        tag: 'orange-crypto-price-alert',
      });
    } catch {
      // Ignore Notification constructor errors in restricted webviews
    }
  }
}
