import React, { useEffect, useState } from 'react';
import {
  Activity,
  BatteryWarning,
  Bell,
  BellOff,
  BellPlus,
  CheckCircle2,
  Moon,
  Pencil,
  Power,
  Send,
  ShieldCheck,
  Smartphone,
  Trash2,
  Volume2,
} from 'lucide-react';
import type { AlertSettings, CoinSymbol, ExchangeId, PriceAlert, Ticker } from '../types';
import { SUPPORTED_COINS, VOLATILITY_WINDOW_OPTIONS } from '../types';
import { getAndroidBatteryStatus } from '../services/clientAppEngine';
import { formatPrice } from '../utils/format';

interface AlertManagerProps {
  alerts: PriceAlert[];
  settings: AlertSettings;
  quietHoursActiveNow: boolean;
  tickersByExchange: Record<ExchangeId, Ticker[]>;
  notificationPermission: NotificationPermission | 'unsupported';
  isNativeApp: boolean;
  onRequestNotificationPermission: () => Promise<void>;
  onUpdateSettings: (next: Partial<AlertSettings>) => Promise<void>;
  onToggleAlert: (alert: PriceAlert) => Promise<void>;
  onEditAlert: (alert: PriceAlert) => void;
  onDeleteAlert: (id: string) => Promise<void>;
  onAcknowledgeAlert: (id: string) => Promise<void>;
  onTestAlert: (id: string) => Promise<void>;
  onOpenCreate: (symbol?: CoinSymbol) => void;
  onQuickSeedPresets: () => Promise<void>;
  onExitApp: () => void;
}

export const AlertManager: React.FC<AlertManagerProps> = ({
  alerts,
  settings,
  quietHoursActiveNow,
  tickersByExchange,
  notificationPermission,
  isNativeApp,
  onRequestNotificationPermission,
  onUpdateSettings,
  onToggleAlert,
  onEditAlert,
  onDeleteAlert,
  onAcknowledgeAlert,
  onTestAlert,
  onOpenCreate,
  onQuickSeedPresets,
  onExitApp,
}) => {
  const [confirmExitOpen, setConfirmExitOpen] = useState(false);
  const [webExitNotice, setWebExitNotice] = useState(false);
  const [batteryInfo, setBatteryInfo] = useState(() => getAndroidBatteryStatus());

  useEffect(() => {
    if (!isNativeApp) return;
    const refresh = () => setBatteryInfo(getAndroidBatteryStatus());
    refresh();
    const timer = setInterval(refresh, 5000);
    return () => clearInterval(timer);
  }, [isNativeApp, settings.backgroundMonitorEnabled]);

  const backgroundEnabled = settings.backgroundMonitorEnabled ?? true;
  const lowBatteryStopEnabled = settings.lowBatteryStopEnabled ?? true;
  const lowBatteryThreshold = settings.lowBatteryThreshold ?? 15;

  const getTicker = (exchange: ExchangeId, symbol: CoinSymbol): Ticker | undefined => {
    return (tickersByExchange[exchange] ?? []).find((t) => t.symbol === symbol);
  };

  return (
    <div className="space-y-6">
      {/* Top Grid: Quiet Hours (Sleep Time) & Push/Sound Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Quiet Hours Card */}
        <div className="lg:col-span-7 bg-white dark:bg-[#131722] border border-slate-200 dark:border-[#222736] rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/12 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <Moon className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  방해 금지 시간 (수면 제외)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  설정한 시간에는 푸시·반복 알림을 울리지 않고 로그에만 기록합니다.
                </p>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={settings.quietHours.enabled}
              onClick={() =>
                void onUpdateSettings({
                  quietHours: { ...settings.quietHours, enabled: !settings.quietHours.enabled },
                })
              }
              className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                settings.quietHours.enabled
                  ? 'bg-amber-500 text-white'
                  : 'bg-slate-100 dark:bg-[#0B0D12] text-slate-600 dark:text-slate-400'
              }`}
            >
              {settings.quietHours.enabled ? '방해 금지 켜짐' : '방해 금지 꺼짐'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                시작 시간 (취침)
              </label>
              <input
                type="time"
                value={settings.quietHours.startTime}
                disabled={!settings.quietHours.enabled}
                onChange={(e) =>
                  void onUpdateSettings({
                    quietHours: { ...settings.quietHours, startTime: e.target.value },
                  })
                }
                className="w-full min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-[#222736] text-sm font-mono-tabular text-slate-900 dark:text-white disabled:opacity-50"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                종료 시간 (기상)
              </label>
              <input
                type="time"
                value={settings.quietHours.endTime}
                disabled={!settings.quietHours.enabled}
                onChange={(e) =>
                  void onUpdateSettings({
                    quietHours: { ...settings.quietHours, endTime: e.target.value },
                  })
                }
                className="w-full min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-[#222736] text-sm font-mono-tabular text-slate-900 dark:text-white disabled:opacity-50"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-[#1E2332] text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-slate-500 dark:text-slate-400 mr-1">빠른 설정:</span>
              {[
                { label: '23:00 ~ 07:00', s: '23:00', e: '07:00' },
                { label: '00:00 ~ 08:00', s: '00:00', e: '08:00' },
                { label: '22:30 ~ 06:30', s: '22:30', e: '06:30' },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() =>
                    void onUpdateSettings({
                      quietHours: {
                        ...settings.quietHours,
                        enabled: true,
                        startTime: preset.s,
                        endTime: preset.e,
                      },
                    })
                  }
                  className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-[#0B0D12] hover:bg-slate-200 dark:hover:bg-[#1C2232] text-slate-700 dark:text-slate-300 font-mono-tabular transition-colors cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <span
              className={`font-medium ${
                quietHoursActiveNow
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {quietHoursActiveNow ? '현재 방해 금지 적용 중' : '현재 실시간 알림 수신 가능'}
            </span>
          </div>
        </div>

        {/* Device Push, Sound & Vibration Controls */}
        <div className="lg:col-span-5 bg-white dark:bg-[#131722] border border-slate-200 dark:border-[#222736] rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              푸시 및 반복 알림 수신 설정
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              목표가 돌파 지속 시 1분 단위로 최대 5회까지 알림을 보냅니다.
            </p>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-[#1E2332]">
              <div className="flex items-center gap-2.5 text-sm text-slate-800 dark:text-slate-200">
                <Bell className="w-4 h-4 text-orange-500" />
                <span>브라우저 · Android 푸시 알림</span>
              </div>
              {notificationPermission === 'granted' ? (
                <button
                  type="button"
                  onClick={() => void onUpdateSettings({ pushEnabled: !settings.pushEnabled })}
                  className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold cursor-pointer ${
                    settings.pushEnabled
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                      : 'bg-slate-100 dark:bg-[#0B0D12] text-slate-500'
                  }`}
                >
                  {settings.pushEnabled ? '허용됨' : '일시 중지'}
                </button>
              ) : notificationPermission === 'unsupported' ? (
                <span className="text-xs text-slate-400">미지원 환경</span>
              ) : (
                <button
                  type="button"
                  onClick={() => void onRequestNotificationPermission()}
                  className="min-h-[36px] px-3 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold cursor-pointer"
                >
                  권한 허용하기
                </button>
              )}
            </div>

            <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-[#1E2332]">
              <div className="flex items-center gap-2.5 text-sm text-slate-800 dark:text-slate-200">
                <Volume2 className="w-4 h-4 text-orange-500" />
                <span>알림 효과음 (웹/모바일 사운드)</span>
              </div>
              <button
                type="button"
                onClick={() => void onUpdateSettings({ soundEnabled: !settings.soundEnabled })}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold cursor-pointer ${
                  settings.soundEnabled
                    ? 'bg-orange-500 text-white'
                    : 'bg-slate-100 dark:bg-[#0B0D12] text-slate-500'
                }`}
              >
                {settings.soundEnabled ? '켜짐' : '꺼짐'}
              </button>
            </div>

            <div className="flex items-center justify-between py-1">
              <div className="flex items-center gap-2.5 text-sm text-slate-800 dark:text-slate-200">
                <Smartphone className="w-4 h-4 text-orange-500" />
                <span>진동 알림 (Android 기기)</span>
              </div>
              <button
                type="button"
                onClick={() => void onUpdateSettings({ vibrateEnabled: !settings.vibrateEnabled })}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold cursor-pointer ${
                  settings.vibrateEnabled
                    ? 'bg-orange-500 text-white'
                    : 'bg-slate-100 dark:bg-[#0B0D12] text-slate-500'
                }`}
              >
                {settings.vibrateEnabled ? '켜짐' : '꺼짐'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Background Foreground Service, Battery Protection & Full Exit Controls */}
      <div className="bg-white dark:bg-[#131722] border border-slate-200 dark:border-[#222736] rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  백그라운드 상시 감시 · 배터리 보호 (Android)
                </h2>
                {isNativeApp && batteryInfo.supported && (
                  <span
                    className={`px-2 py-0.5 rounded-md text-[11px] font-semibold font-mono-tabular ${
                      batteryInfo.serviceRunning
                        ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                        : 'bg-slate-100 dark:bg-[#0B0D12] text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {batteryInfo.serviceRunning ? '상단바 감시 실행 중' : '상단바 감시 꺼짐'}
                    {batteryInfo.level !== null
                      ? ` · 배터리 ${batteryInfo.level}%${batteryInfo.charging ? ' (충전 중)' : ''}`
                      : ''}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                화면을 끄거나 다른 앱을 쓰는 동안에도 Android 상단 알림바에 감시 상태를 고정 표시하고 시세를 계속 확인합니다.
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={backgroundEnabled}
            onClick={() =>
              void onUpdateSettings({ backgroundMonitorEnabled: !backgroundEnabled })
            }
            className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              backgroundEnabled
                ? 'bg-emerald-500 text-white'
                : 'bg-slate-100 dark:bg-[#0B0D12] text-slate-600 dark:text-slate-400'
            }`}
          >
            {backgroundEnabled ? '상시 감시 켜짐' : '상시 감시 꺼짐'}
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-2 border-t border-slate-100 dark:border-[#1E2332]">
          {/* Low Battery Auto-Shutdown */}
          <div className="lg:col-span-7 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-200">
                <BatteryWarning className="w-4 h-4 text-amber-500 shrink-0" />
                <span>배터리 부족 시 감시 및 앱 자동 완전 종료</span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={lowBatteryStopEnabled}
                onClick={() =>
                  void onUpdateSettings({ lowBatteryStopEnabled: !lowBatteryStopEnabled })
                }
                className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold cursor-pointer ${
                  lowBatteryStopEnabled
                    ? 'bg-amber-500 text-white'
                    : 'bg-slate-100 dark:bg-[#0B0D12] text-slate-500'
                }`}
              >
                {lowBatteryStopEnabled ? '자동 종료 켜짐' : '자동 종료 꺼짐'}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                충전 중이 아닐 때 기준 이하가 되면 완전 종료:
              </span>
              {[10, 15, 20, 30].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  disabled={!lowBatteryStopEnabled}
                  onClick={() => void onUpdateSettings({ lowBatteryThreshold: pct })}
                  className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold font-mono-tabular transition-colors cursor-pointer disabled:opacity-45 ${
                    lowBatteryThreshold === pct
                      ? 'bg-slate-900 dark:bg-orange-500 text-white'
                      : 'bg-slate-100 dark:bg-[#0B0D12] text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-[#1C2232]'
                  }`}
                >
                  {pct}% 이하
                </button>
              ))}
            </div>
          </div>

          {/* Instant Complete Exit Control */}
          <div className="lg:col-span-5 flex flex-col justify-center gap-2 lg:border-l lg:border-slate-100 dark:lg:border-[#1E2332] lg:pl-4">
            {!confirmExitOpen ? (
              <button
                type="button"
                onClick={() => {
                  setWebExitNotice(false);
                  setConfirmExitOpen(true);
                }}
                className="w-full min-h-[42px] px-4 rounded-xl border border-rose-500/35 bg-rose-500/8 hover:bg-rose-500/15 text-rose-600 dark:text-rose-400 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Power className="w-4 h-4" />
                <span>감시 중지 · 앱 완전 종료</span>
              </button>
            ) : (
              <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 space-y-2">
                <p className="text-xs font-medium text-rose-700 dark:text-rose-300">
                  상단바 감시 알림과 앱을 즉시 완전히 종료할까요?
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmExitOpen(false)}
                    className="flex-1 min-h-[36px] rounded-lg border border-slate-200 dark:border-[#2A3144] bg-white dark:bg-[#131722] text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
                  >
                    취소
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmExitOpen(false);
                      if (isNativeApp) {
                        onExitApp();
                      } else {
                        setWebExitNotice(true);
                        void onUpdateSettings({ backgroundMonitorEnabled: false });
                      }
                    }}
                    className="flex-1 min-h-[36px] rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    완전 종료 실행
                  </button>
                </div>
              </div>
            )}

            <p className="text-[11px] text-slate-400">
              {webExitNotice
                ? '웹 미리보기에서는 상시 감시 설정만 꺼집니다. Android 앱에서는 프로세스가 즉시 완전 종료됩니다.'
                : 'Android 상단 알림바의 [감시 중지 · 완전 종료] 버튼으로도 바로 종료할 수 있습니다.'}
            </p>
          </div>
        </div>
      </div>

      {/* Configured Alerts Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            내가 설정한 가격 알림 ({alerts.length})
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            활성 {alerts.filter((a) => a.enabled).length}건 · 확인 대기{' '}
            {alerts.filter((a) => a.repeatCount > 0 && !a.acknowledged).length}건
          </p>
        </div>

        <button
          type="button"
          onClick={() => onOpenCreate()}
          className="min-h-[44px] px-4 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <BellPlus className="w-4 h-4" />
          <span>새 가격 알림 추가</span>
        </button>
      </div>

      {/* Alert List or Empty State */}
      {alerts.length === 0 ? (
        <div className="bg-white dark:bg-[#131722] border border-slate-200 dark:border-[#222736] rounded-2xl p-8 sm:p-12 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-orange-500/10 text-orange-500 flex items-center justify-center mx-auto">
            <Bell className="w-6 h-6" />
          </div>
          <div className="max-w-md mx-auto space-y-1.5">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              아직 등록된 가격·변동률 알림이 없습니다
            </h3>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              원하는 코인의 최저·최고 목표가 또는 시간 기준 급등·급락 변동률(±N%)을 설정하면 1분 간격 최대 5회까지 즉시 푸시 알림을 보내드립니다.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => onOpenCreate()}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-sm font-semibold cursor-pointer"
            >
              직접 알림 등록하기
            </button>
            <button
              type="button"
              onClick={() => void onQuickSeedPresets()}
              className="min-h-[44px] px-5 py-2.5 rounded-xl border border-slate-200 dark:border-[#2A3144] text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1C2232] cursor-pointer"
            >
              BTC·ETH 현재가 기준 ±2% 자동 등록
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {alerts.map((alert) => {
            const meta = SUPPORTED_COINS.find((c) => c.symbol === alert.symbol);
            const ticker = getTicker(alert.exchange, alert.symbol);
            const isRinging = alert.enabled && alert.repeatCount > 0 && !alert.acknowledged;

            const lowDiffPct =
              ticker && alert.lowPrice !== null
                ? (((alert.lowPrice - ticker.price) / ticker.price) * 100).toFixed(2)
                : null;
            const highDiffPct =
              ticker && alert.highPrice !== null
                ? (((alert.highPrice - ticker.price) / ticker.price) * 100).toFixed(2)
                : null;

            const isPercentMode = (alert.mode ?? 'price') === 'percent';
            const windowLabel =
              VOLATILITY_WINDOW_OPTIONS.find((o) => o.value === (alert.windowMinutes ?? 60))?.label ??
              `${alert.windowMinutes ?? 60}분`;
            const pctThreshold = alert.percentThreshold ?? 5;
            const pctDir = alert.percentDirection ?? 'both';
            const pctPrefix = pctDir === 'up' ? '+' : pctDir === 'down' ? '-' : '±';

            return (
              <div
                key={alert.id}
                className={`bg-white dark:bg-[#131722] border rounded-2xl p-5 space-y-4 transition-colors ${
                  isRinging
                    ? 'border-orange-500 ring-1 ring-orange-500/30'
                    : 'border-slate-200 dark:border-[#222736]'
                } ${!alert.enabled ? 'opacity-65' : ''}`}
              >
                {/* Row 1: Coin & Actions */}
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-slate-900 dark:text-white">
                        {ticker?.nameKo ?? meta?.nameKo ?? alert.symbol} ({alert.symbol})
                      </h3>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        · {alert.exchange === 'upbit' ? '업비트 KRW' : '바이낸스 USDT'}
                      </span>
                      {isPercentMode && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-orange-600 dark:text-orange-400">
                          <Activity className="w-3 h-3" />
                          <span>변동률</span>
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular mt-1">
                      현재가 {ticker ? formatPrice(ticker.price, alert.exchange) : '조회 중...'}
                      {alert.note ? ` · ${alert.note}` : ''}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => void onToggleAlert(alert)}
                    aria-label={alert.enabled ? '알림 비활성화' : '알림 활성화'}
                    className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer ${
                      alert.enabled
                        ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                        : 'bg-slate-100 dark:bg-[#0B0D12] text-slate-500'
                    }`}
                  >
                    {alert.enabled ? <Bell className="w-3.5 h-3.5" /> : <BellOff className="w-3.5 h-3.5" />}
                    <span>{alert.enabled ? '감시 중' : '일시정지'}</span>
                  </button>
                </div>

                {/* Row 2: Target Prices or Volatility Rule */}
                {isPercentMode ? (
                  <div className="grid grid-cols-2 gap-3 py-3 border-y border-slate-100 dark:border-[#1E2332]">
                    <div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 font-medium mb-0.5">
                        ⏱ 비교 기준 시간
                      </div>
                      <div className="text-sm font-bold font-mono-tabular text-slate-900 dark:text-white">
                        최근 {windowLabel} 전
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {pctDir === 'up'
                          ? '상승 급등 감지'
                          : pctDir === 'down'
                            ? '하락 급락 감지'
                            : '상승·하락 양방향'}
                      </div>
                    </div>

                    <div>
                      <div className="text-xs text-orange-600 dark:text-orange-400 font-medium mb-0.5">
                        ⚡ 변동률 조건
                      </div>
                      <div
                        className={`text-sm font-bold font-mono-tabular ${
                          pctDir === 'up'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : pctDir === 'down'
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-orange-600 dark:text-orange-400'
                        }`}
                      >
                        {pctPrefix}
                        {pctThreshold}% 이상
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        기준가 대비 실시간 계산
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-3 py-3 border-y border-slate-100 dark:border-[#1E2332]">
                    <div>
                      <div className="text-xs text-rose-600 dark:text-rose-400 font-medium mb-0.5">
                        ▼ 최저 목표가
                      </div>
                      <div className="text-sm font-bold font-mono-tabular text-slate-900 dark:text-white">
                        {alert.lowPrice !== null ? formatPrice(alert.lowPrice, alert.exchange) : '설정 안 함'}
                      </div>
                      {lowDiffPct !== null && (
                        <div className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400 mt-0.5">
                          현재가 대비 {lowDiffPct}%
                        </div>
                      )}
                    </div>

                    <div>
                      <div className="text-xs text-emerald-600 dark:text-emerald-400 font-medium mb-0.5">
                        ▲ 최고 목표가
                      </div>
                      <div className="text-sm font-bold font-mono-tabular text-slate-900 dark:text-white">
                        {alert.highPrice !== null ? formatPrice(alert.highPrice, alert.exchange) : '설정 안 함'}
                      </div>
                      {highDiffPct !== null && (
                        <div className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400 mt-0.5">
                          현재가 대비 +{highDiffPct}%
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Row 3: Repeat Status & Action Buttons */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                    {isRinging ? (
                      <span className="text-orange-600 dark:text-orange-400 font-semibold">
                        도달 감지 ({alert.repeatCount}/{alert.repeatMax}회 발송 · 1분 주기)
                      </span>
                    ) : alert.acknowledged ? (
                      <span className="text-emerald-600 dark:text-emerald-400">
                        확인 완료 (시세 복귀 시 자동 재무장)
                      </span>
                    ) : (
                      <span>1분 간격 · 최대 {alert.repeatMax}회 반복</span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {isRinging && (
                      <button
                        type="button"
                        onClick={() => void onAcknowledgeAlert(alert.id)}
                        className="min-h-[38px] px-3 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>확인 (반복 중지)</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void onTestAlert(alert.id)}
                      title="즉시 테스트 푸시 알림 보내기"
                      className="min-h-[38px] px-2.5 rounded-xl border border-slate-200 dark:border-[#2A3144] text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1C2232] flex items-center gap-1 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>테스트</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onEditAlert(alert)}
                      aria-label="알림 수정"
                      className="min-w-[38px] min-h-[38px] rounded-xl border border-slate-200 dark:border-[#2A3144] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1C2232] flex items-center justify-center cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void onDeleteAlert(alert.id)}
                      aria-label="알림 삭제"
                      className="min-w-[38px] min-h-[38px] rounded-xl border border-slate-200 dark:border-[#2A3144] text-rose-500 hover:bg-rose-500/10 flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
