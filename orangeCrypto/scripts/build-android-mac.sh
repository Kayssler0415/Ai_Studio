#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# 오렌지 트립토 (Orange Crypto) - macOS Android 빌드 & 무디버깅 전송 스크립트
# (스마트폰에서 USB 디버깅/개발자 옵션을 켜지 않아 금융·뱅킹 앱이 정상 동작합니다)
#
# 사용법:
#   chmod +x scripts/build-android-mac.sh
#   ./scripts/build-android-mac.sh --apk     (기본값: 서명된 Release APK 빌드 -> 바탕화면 복사)
#   ./scripts/build-android-mac.sh --serve   (APK 빌드 후 같은 Wi-Fi 폰으로 무선 다운로드 서버 실행)
#   ./scripts/build-android-mac.sh --aab     (Google Play Store 업로드용 Release AAB 빌드)
#   ./scripts/build-android-mac.sh --open    (웹 빌드 후 Android Studio 열기)
# ==============================================================================

MODE="${1:---apk}"
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT_DIR="$ROOT_DIR/dist-android"
DESKTOP_APK="$HOME/Desktop/OrangeCrypto.apk"
cd "$ROOT_DIR"

echo "🍊 [Orange Crypto] macOS Android 빌드 시작 (모드: $MODE)"
echo "ℹ️  폰의 개발자 옵션 / USB 디버깅은 끄신 상태로 진행하세요."

# 1. macOS 필수 도구 확인
if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "⚠️  이 스크립트는 macOS(Apple Silicon / Intel) 환경에 최적화되어 있습니다."
fi

for cmd in node npm java python3; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "❌ '$cmd'가 설치되어 있지 않습니다."
    echo "👉 Homebrew로 설치하세요: brew install node openjdk@17"
    exit 1
  fi
done

# ANDROID_HOME 자동 탐지 (macOS 기본 Android Studio SDK 경로)
if [[ -z "${ANDROID_HOME:-}" ]]; then
  if [[ -d "$HOME/Library/Android/sdk" ]]; then
    export ANDROID_HOME="$HOME/Library/Android/sdk"
  elif [[ -d "/opt/homebrew/share/android-commandlinetools" ]]; then
    export ANDROID_HOME="/opt/homebrew/share/android-commandlinetools"
  else
    echo "❌ ANDROID_HOME을 찾을 수 없습니다. Android Studio를 먼저 설치하고 SDK를 구성해 주세요."
    exit 1
  fi
fi
export PATH="$ANDROID_HOME/platform-tools:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
echo "✅ ANDROID_HOME: $ANDROID_HOME"

# 2. 의존성 및 Capacitor Android 패키지 확인
echo "📦 Node 의존성 확인 중..."
npm install --legacy-peer-deps

if ! node -e "require.resolve('@capacitor/android')" >/dev/null 2>&1; then
  echo "📲 Capacitor Android 및 로컬 푸시 알림 플러그인 설치 중..."
  npm install --legacy-peer-deps @capacitor/core @capacitor/android @capacitor/local-notifications
  npm install --legacy-peer-deps -D @capacitor/cli
fi

# 3. 프론트엔드 프로덕션 빌드
echo "🔨 Vite 프로덕션 웹 번들 빌드 중 (npm run build)..."
npm run build

# 4. Android 프로젝트 초기화 및 동기화
if [[ ! -d "$ROOT_DIR/android" ]]; then
  echo "🤖 Android 네이티브 프로젝트 생성 중..."
  npx cap add android
fi

echo "🔄 웹 자산 Android 네이티브 동기화 중 (npx cap sync android)..."
npx cap sync android

# Android 13+ 푸시 알림 및 백그라운드 감시(Foreground Service dataSync) 권한·서비스 자동 추가
MANIFEST_PATH="$ROOT_DIR/android/app/src/main/AndroidManifest.xml"
if [[ -f "$MANIFEST_PATH" ]]; then
  echo "🔔 AndroidManifest.xml에 알림·백그라운드 감시 권한 및 Foreground Service를 적용합니다..."
  python3 - "$MANIFEST_PATH" <<'PYEOF'
import pathlib, sys

p = pathlib.Path(sys.argv[1])
text = p.read_text()

required_perms = [
    "android.permission.POST_NOTIFICATIONS",
    "android.permission.VIBRATE",
    "android.permission.WAKE_LOCK",
    "android.permission.FOREGROUND_SERVICE",
    "android.permission.FOREGROUND_SERVICE_DATA_SYNC",
]
missing_perms = [
    f'    <uses-permission android:name="{perm}" />'
    for perm in required_perms
    if perm not in text
]
if missing_perms and "<application" in text:
    text = text.replace("<application", "\n".join(missing_perms) + "\n    <application", 1)

service_tag = (
    '        <service\n'
    '            android:name="com.orangecrypto.app.MonitorForegroundService"\n'
    '            android:enabled="true"\n'
    '            android:exported="false"\n'
    '            android:foregroundServiceType="dataSync" />'
)
if "com.orangecrypto.app.MonitorForegroundService" not in text and "</application>" in text:
    text = text.replace("</application>", service_tag + "\n    </application>", 1)

p.write_text(text)
PYEOF
fi

# Android 상단바 고정 감시 서비스(MonitorForegroundService.java) 및 JS 브릿지 + WindowInsets(MainActivity.java) 생성
JAVA_DIR="$ROOT_DIR/android/app/src/main/java/com/orangecrypto/app"
MAIN_ACTIVITY="$JAVA_DIR/MainActivity.java"
MONITOR_SERVICE="$JAVA_DIR/MonitorForegroundService.java"

if [[ -d "$JAVA_DIR" ]]; then
  echo "🛡️  MonitorForegroundService.java(상단바 감시 유지 · 저전력 자동 종료)를 생성합니다..."
  cat > "$MONITOR_SERVICE" <<'JAVAEOF'
package com.orangecrypto.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.Process;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;

public class MonitorForegroundService extends Service {
    public static final String ACTION_UPDATE = "com.orangecrypto.app.ACTION_MONITOR_UPDATE";
    public static final String ACTION_STOP_AND_EXIT = "com.orangecrypto.app.ACTION_MONITOR_STOP_AND_EXIT";
    public static final String ACTION_EXIT_APP = "com.orangecrypto.app.ACTION_EXIT_APP";

    private static final String CHANNEL_ID = "orange_crypto_monitor_channel";
    private static final String SHUTDOWN_CHANNEL_ID = "orange_crypto_battery_shutdown_channel";
    private static final int NOTIFICATION_ID = 41001;
    private static final int SHUTDOWN_NOTIFICATION_ID = 41002;
    private static final String PREFS_NAME = "orange_crypto_monitor";

    public static volatile boolean isRunning = false;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private PowerManager.WakeLock wakeLock;
    private boolean lowBatteryStopEnabled = true;
    private int lowBatteryThreshold = 15;
    private int activeAlertsCount = 0;
    private String statusText = "실시간 시세 감시 중";
    private boolean shuttingDown = false;

    private final Runnable checkRunnable = new Runnable() {
        @Override
        public void run() {
            if (!isRunning || shuttingDown) return;
            checkBatteryAndRefresh();
            handler.postDelayed(this, 15000L);
        }
    };

    private final BroadcastReceiver batteryReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (!isRunning || shuttingDown) return;
            checkBatteryAndRefresh();
        }
    };

    @Override
    public void onCreate() {
        super.onCreate();
        createChannels();
        acquirePartialWakeLock();
        try {
            ContextCompat.registerReceiver(
                this,
                batteryReceiver,
                new IntentFilter(Intent.ACTION_BATTERY_CHANGED),
                ContextCompat.RECEIVER_NOT_EXPORTED
            );
        } catch (Exception ignored) {
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP_AND_EXIT.equals(intent.getAction())) {
            performFullExit(null);
            return START_NOT_STICKY;
        }

        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        if (intent != null) {
            activeAlertsCount = intent.getIntExtra("activeAlertsCount", prefs.getInt("activeAlertsCount", 0));
            String nextStatus = intent.getStringExtra("statusText");
            if (nextStatus != null && !nextStatus.isEmpty()) {
                statusText = nextStatus;
            } else {
                statusText = prefs.getString("statusText", "실시간 시세 감시 중");
            }
            lowBatteryStopEnabled = intent.getBooleanExtra(
                "lowBatteryStopEnabled",
                prefs.getBoolean("lowBatteryStopEnabled", true)
            );
            lowBatteryThreshold = intent.getIntExtra(
                "lowBatteryThreshold",
                prefs.getInt("lowBatteryThreshold", 15)
            );
        } else {
            activeAlertsCount = prefs.getInt("activeAlertsCount", 0);
            statusText = prefs.getString("statusText", "실시간 시세 감시 중");
            lowBatteryStopEnabled = prefs.getBoolean("lowBatteryStopEnabled", true);
            lowBatteryThreshold = prefs.getInt("lowBatteryThreshold", 15);
        }

        isRunning = true;
        startForegroundWithNotification(buildOngoingNotification());
        handler.removeCallbacks(checkRunnable);
        handler.postDelayed(checkRunnable, 15000L);
        checkBatteryAndRefresh();
        return START_STICKY;
    }

    private void startForegroundWithNotification(Notification notification) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }
    }

    private void acquirePartialWakeLock() {
        try {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm != null && wakeLock == null) {
                wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "OrangeCrypto::MonitorWakeLock");
                wakeLock.setReferenceCounted(false);
            }
            if (wakeLock != null && !wakeLock.isHeld()) {
                wakeLock.acquire();
            }
        } catch (Exception ignored) {
        }
    }

    private void releaseWakeLock() {
        try {
            if (wakeLock != null && wakeLock.isHeld()) {
                wakeLock.release();
            }
        } catch (Exception ignored) {
        }
    }

    private int readBatteryPct() {
        try {
            BatteryManager bm = (BatteryManager) getSystemService(Context.BATTERY_SERVICE);
            if (bm != null) {
                int cap = bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY);
                if (cap >= 0 && cap <= 100) return cap;
            }
        } catch (Exception ignored) {
        }
        return -1;
    }

    private boolean isChargingNow() {
        try {
            Intent batteryStatus = registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
            if (batteryStatus != null) {
                int status = batteryStatus.getIntExtra(BatteryManager.EXTRA_STATUS, -1);
                return status == BatteryManager.BATTERY_STATUS_CHARGING
                    || status == BatteryManager.BATTERY_STATUS_FULL;
            }
        } catch (Exception ignored) {
        }
        return false;
    }

    private void checkBatteryAndRefresh() {
        if (shuttingDown) return;
        int batteryPct = readBatteryPct();
        boolean charging = isChargingNow();
        if (lowBatteryStopEnabled && !charging && batteryPct > 0 && batteryPct <= lowBatteryThreshold) {
            performFullExit(
                "배터리 " + batteryPct + "% 이하 (설정 " + lowBatteryThreshold + "%) 도달로 절전을 위해 시세 감시와 앱을 완전히 종료했습니다."
            );
            return;
        }
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null && isRunning) {
            nm.notify(NOTIFICATION_ID, buildOngoingNotification());
        }
    }

    private Notification buildOngoingNotification() {
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT
            | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_IMMUTABLE : 0);

        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent openPending = PendingIntent.getActivity(this, 10, openIntent, piFlags);

        Intent exitIntent = new Intent(this, MonitorForegroundService.class);
        exitIntent.setAction(ACTION_STOP_AND_EXIT);
        PendingIntent exitPending = PendingIntent.getService(this, 20, exitIntent, piFlags);

        int batteryPct = readBatteryPct();
        String batteryPart = batteryPct >= 0 ? (" · 배터리 " + batteryPct + "%") : "";
        String content = statusText + " · 감시 알림 " + activeAlertsCount + "개" + batteryPart;

        int smallIcon = getResources().getIdentifier("ic_stat_orange_crypto", "drawable", getPackageName());
        if (smallIcon == 0) {
            smallIcon = getApplicationInfo().icon;
        }

        return new NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("오렌지 트립토 · 백그라운드 시세 감시 중")
            .setContentText(content)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(content))
            .setSmallIcon(smallIcon)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setContentIntent(openPending)
            .addAction(0, "감시 중지 · 완전 종료", exitPending)
            .build();
    }

    private void performFullExit(String reasonNotice) {
        if (shuttingDown) return;
        shuttingDown = true;
        isRunning = false;
        handler.removeCallbacks(checkRunnable);
        releaseWakeLock();

        if (reasonNotice != null && !reasonNotice.isEmpty()) {
            try {
                NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
                if (nm != null) {
                    int smallIcon = getResources().getIdentifier("ic_stat_orange_crypto", "drawable", getPackageName());
                    if (smallIcon == 0) smallIcon = getApplicationInfo().icon;
                    Notification notice = new NotificationCompat.Builder(this, SHUTDOWN_CHANNEL_ID)
                        .setContentTitle("오렌지 트립토 · 절전 자동 종료")
                        .setContentText(reasonNotice)
                        .setStyle(new NotificationCompat.BigTextStyle().bigText(reasonNotice))
                        .setSmallIcon(smallIcon)
                        .setAutoCancel(true)
                        .build();
                    nm.notify(SHUTDOWN_NOTIFICATION_ID, notice);
                }
            } catch (Exception ignored) {
            }
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE);
        } else {
            stopForeground(true);
        }

        Intent exitBroadcast = new Intent(ACTION_EXIT_APP);
        exitBroadcast.setPackage(getPackageName());
        sendBroadcast(exitBroadcast);

        stopSelf();
        handler.postDelayed(() -> {
            Process.killProcess(Process.myPid());
            System.exit(0);
        }, 250L);
    }

    private void createChannels() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            NotificationChannel ongoingChannel = new NotificationChannel(
                CHANNEL_ID,
                "실시간 시세 백그라운드 감시",
                NotificationManager.IMPORTANCE_LOW
            );
            ongoingChannel.setDescription("화면이 꺼져 있어도 시세를 감시 중임을 상단 알림바에 표시합니다.");
            ongoingChannel.setShowBadge(false);
            nm.createNotificationChannel(ongoingChannel);

            NotificationChannel shutdownChannel = new NotificationChannel(
                SHUTDOWN_CHANNEL_ID,
                "배터리 절전 자동 종료 알림",
                NotificationManager.IMPORTANCE_DEFAULT
            );
            shutdownChannel.setDescription("배터리 잔량 부족으로 감시를 자동 종료할 때 안내합니다.");
            nm.createNotificationChannel(shutdownChannel);
        }
    }

    @Override
    public void onDestroy() {
        isRunning = false;
        handler.removeCallbacks(checkRunnable);
        releaseWakeLock();
        try {
            unregisterReceiver(batteryReceiver);
        } catch (Exception ignored) {
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
JAVAEOF
fi

if [[ -f "$MAIN_ACTIVITY" ]]; then
  echo "📐 MainActivity.java에 WindowInsets 및 백그라운드 감시 브릿지를 적용합니다..."
  cat > "$MAIN_ACTIVITY" <<'JAVAEOF'
package com.orangecrypto.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.Process;
import android.view.View;
import android.webkit.JavascriptInterface;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static final String PREFS_NAME = "orange_crypto_monitor";

    private final BroadcastReceiver exitReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                finishAndRemoveTask();
            } else {
                finish();
            }
        }
    };

    private class NativeMonitorBridge {
        @JavascriptInterface
        public void syncMonitorConfig(
            final boolean enabled,
            final int activeAlertsCount,
            final String statusText,
            final boolean lowBatteryStopEnabled,
            final int lowBatteryThreshold
        ) {
            runOnUiThread(() -> {
                SharedPreferences.Editor editor = getSharedPreferences(PREFS_NAME, MODE_PRIVATE).edit();
                editor.putBoolean("enabled", enabled);
                editor.putInt("activeAlertsCount", activeAlertsCount);
                editor.putString("statusText", statusText != null ? statusText : "실시간 시세 감시 중");
                editor.putBoolean("lowBatteryStopEnabled", lowBatteryStopEnabled);
                editor.putInt("lowBatteryThreshold", lowBatteryThreshold);
                editor.apply();

                Intent serviceIntent = new Intent(MainActivity.this, MonitorForegroundService.class);
                if (enabled) {
                    serviceIntent.setAction(MonitorForegroundService.ACTION_UPDATE);
                    serviceIntent.putExtra("activeAlertsCount", activeAlertsCount);
                    serviceIntent.putExtra("statusText", statusText);
                    serviceIntent.putExtra("lowBatteryStopEnabled", lowBatteryStopEnabled);
                    serviceIntent.putExtra("lowBatteryThreshold", lowBatteryThreshold);
                    ContextCompat.startForegroundService(MainActivity.this, serviceIntent);
                } else {
                    stopService(serviceIntent);
                }
            });
        }

        @JavascriptInterface
        public void stopAndExitApp() {
            runOnUiThread(() -> {
                stopService(new Intent(MainActivity.this, MonitorForegroundService.class));
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                    finishAndRemoveTask();
                } else {
                    finish();
                }
                new Handler(Looper.getMainLooper()).postDelayed(() -> {
                    Process.killProcess(Process.myPid());
                    System.exit(0);
                }, 150L);
            });
        }

        @JavascriptInterface
        public int getBatteryLevel() {
            try {
                BatteryManager bm = (BatteryManager) getSystemService(Context.BATTERY_SERVICE);
                if (bm != null) {
                    return bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY);
                }
            } catch (Exception ignored) {
            }
            return -1;
        }

        @JavascriptInterface
        public boolean isBatteryCharging() {
            try {
                Intent batteryStatus = registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
                if (batteryStatus != null) {
                    int status = batteryStatus.getIntExtra(BatteryManager.EXTRA_STATUS, -1);
                    return status == BatteryManager.BATTERY_STATUS_CHARGING
                        || status == BatteryManager.BATTERY_STATUS_FULL;
                }
            } catch (Exception ignored) {
            }
            return false;
        }

        @JavascriptInterface
        public boolean isMonitorServiceRunning() {
            return MonitorForegroundService.isRunning;
        }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        View root = findViewById(android.R.id.content);
        if (root != null) {
            root.setBackgroundColor(Color.parseColor("#0B0D12"));
            ViewCompat.setOnApplyWindowInsetsListener(root, (v, insets) -> {
                Insets bars = insets.getInsets(
                    WindowInsetsCompat.Type.systemBars()
                        | WindowInsetsCompat.Type.displayCutout()
                        | WindowInsetsCompat.Type.ime()
                );
                v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsetsCompat.CONSUMED;
            });
            ViewCompat.requestApplyInsets(root);
        }
        WindowInsetsControllerCompat controller =
            WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (controller != null) {
            controller.setAppearanceLightStatusBars(false);
            controller.setAppearanceLightNavigationBars(false);
        }

        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().addJavascriptInterface(new NativeMonitorBridge(), "OrangeCryptoNative");
        }

        try {
            ContextCompat.registerReceiver(
                this,
                exitReceiver,
                new IntentFilter(MonitorForegroundService.ACTION_EXIT_APP),
                ContextCompat.RECEIVER_NOT_EXPORTED
            );
        } catch (Exception ignored) {
        }
    }

    @Override
    public void onPause() {
        super.onPause();
        if (MonitorForegroundService.isRunning && getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().resumeTimers();
        }
    }

    @Override
    public void onDestroy() {
        try {
            unregisterReceiver(exitReceiver);
        } catch (Exception ignored) {
        }
        super.onDestroy();
    }
}
JAVAEOF
fi

# Android 앱 런처 아이콘 & 알림 아이콘 자동 적용 (macOS 내장 sips 사용)
ICON_SRC="$ROOT_DIR/src/assets/images/orange_crypto_icon_1796612789579.jpg"
BRAND_ICON_SRC="$ROOT_DIR/public/assets/aistudio/BrandIcon_1937414e.png"
RES_DIR="$ROOT_DIR/android/app/src/main/res"

if [[ -f "$ICON_SRC" ]] && command -v sips >/dev/null 2>&1 && [[ -d "$RES_DIR" ]]; then
  echo "🎨 Android 런처 앱 아이콘(mipmap-*)을 자동 생성 및 적용합니다..."
  TMP_ICON_DIR="$(mktemp -d)"
  sips -s format png "$ICON_SRC" --out "$TMP_ICON_DIR/base.png" >/dev/null
  sips -c 580 580 "$TMP_ICON_DIR/base.png" --out "$TMP_ICON_DIR/square.png" >/dev/null
  sips -z 296 296 "$TMP_ICON_DIR/square.png" --out "$TMP_ICON_DIR/fg_inner.png" >/dev/null
  sips --padToHeightWidth 432 432 --padColor 10192A "$TMP_ICON_DIR/fg_inner.png" --out "$TMP_ICON_DIR/fg_432.png" >/dev/null

  for spec in "mdpi:48:108" "hdpi:72:162" "xhdpi:96:216" "xxhdpi:144:324" "xxxhdpi:192:432"; do
    IFS=: read -r density icon_sz fg_sz <<< "$spec"
    MIPMAP_DIR="$RES_DIR/mipmap-${density}"
    mkdir -p "$MIPMAP_DIR"
    sips -z "$icon_sz" "$icon_sz" "$TMP_ICON_DIR/square.png" --out "$MIPMAP_DIR/ic_launcher.png" >/dev/null
    cp "$MIPMAP_DIR/ic_launcher.png" "$MIPMAP_DIR/ic_launcher_round.png"
    sips -z "$fg_sz" "$fg_sz" "$TMP_ICON_DIR/fg_432.png" --out "$MIPMAP_DIR/ic_launcher_foreground.png" >/dev/null
  done

  mkdir -p "$RES_DIR/values" "$RES_DIR/mipmap-anydpi-v26" "$RES_DIR/drawable"
  cat > "$RES_DIR/values/ic_launcher_background.xml" <<'EOF'
<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#10192A</color>
</resources>
EOF

  cat > "$RES_DIR/mipmap-anydpi-v26/ic_launcher.xml" <<'EOF'
<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background"/>
    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>
</adaptive-icon>
EOF
  cp "$RES_DIR/mipmap-anydpi-v26/ic_launcher.xml" "$RES_DIR/mipmap-anydpi-v26/ic_launcher_round.xml"

  if [[ -f "$BRAND_ICON_SRC" ]]; then
    sips -z 96 96 "$BRAND_ICON_SRC" --out "$RES_DIR/drawable/ic_stat_orange_crypto.png" >/dev/null
  else
    sips -z 96 96 "$TMP_ICON_DIR/square.png" --out "$RES_DIR/drawable/ic_stat_orange_crypto.png" >/dev/null
  fi

  rm -rf "$TMP_ICON_DIR"
  echo "✅ 앱 아이콘 및 알림 아이콘 적용 완료!"
fi

if [[ "$MODE" == "--open" ]]; then
  echo "🚀 Android Studio를 실행합니다..."
  npx cap open android
  exit 0
fi

# 5. 서명용 Keystore 자동 구성 (Release APK/AAB 서명)
KEYSTORE_FILE="$ROOT_DIR/android/orange-crypto-release.jks"
KEYSTORE_PROPS="$ROOT_DIR/android/keystore.properties"

if [[ ! -f "$KEYSTORE_FILE" ]]; then
  echo "🔐 설치용 서명 Keystore가 없어 새로 생성합니다..."
  read -r -s -p "새 Keystore 비밀번호 입력 (6자 이상): " KS_PASS
  echo ""
  if [[ ${#KS_PASS} -lt 6 ]]; then
    echo "❌ 비밀번호는 6자 이상이어야 합니다."
    exit 1
  fi
  keytool -genkey -v -keystore "$KEYSTORE_FILE" \
    -alias orange_crypto_key -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass "$KS_PASS" -keypass "$KS_PASS" \
    -dname "CN=Orange Crypto, O=OrangeCrypto, C=KR"
  cat > "$KEYSTORE_PROPS" <<EOF
storeFile=orange-crypto-release.jks
storePassword=$KS_PASS
keyAlias=orange_crypto_key
keyPassword=$KS_PASS
EOF
  echo "✅ Keystore 생성 완료 (Git에 커밋하지 마세요!)"
elif [[ -f "$KEYSTORE_PROPS" ]]; then
  # 기존 ../orange-crypto-release.jks 경로가 있다면 rootProject 기준으로 정규화
  sed -i.bak 's|storeFile=../orange-crypto-release.jks|storeFile=orange-crypto-release.jks|g' "$KEYSTORE_PROPS" && rm -f "${KEYSTORE_PROPS}.bak"
fi

# android/app/build.gradle에 release signingConfig 안전하게 연결 (기존 오류 자동 복구 포함)
APP_GRADLE="$ROOT_DIR/android/app/build.gradle"
if [[ -f "$APP_GRADLE" ]]; then
  echo "⚙️  android/app/build.gradle Release 서명 설정을 확인·적용합니다..."
  python3 - "$APP_GRADLE" <<'PYEOF'
import pathlib, re, sys

p = pathlib.Path(sys.argv[1])
text = p.read_text()

# 1) 이전에 잘못 들어간 설정이 있다면 깨끗하게 제거
text = re.sub(
    r"def keystorePropertiesFile = rootProject\.file\(\"keystore\.properties\"\)[\s\S]*?\n\}\s*\n+",
    "",
    text,
)
text = re.sub(
    r"\n\s*signingConfigs\s*\{[\s\S]*?\n    \}\n",
    "\n",
    text,
)
text = re.sub(
    r"^\s*signingConfig\s+signingConfigs\.release\s*\n",
    "",
    text,
    flags=re.MULTILINE,
)

header = """def keystorePropertiesFile = rootProject.file("keystore.properties")
def keystoreProperties = new Properties()
if (keystorePropertiesFile.exists()) {
    keystoreProperties.load(new FileInputStream(keystorePropertiesFile))
}

"""

signing_block = """    signingConfigs {
        release {
            if (keystorePropertiesFile.exists()) {
                storeFile rootProject.file(keystoreProperties.getProperty("storeFile"))
                storePassword keystoreProperties.getProperty("storePassword")
                keyAlias keystoreProperties.getProperty("keyAlias")
                keyPassword keystoreProperties.getProperty("keyPassword")
            }
        }
    }
"""

text = header + text
patched, count = re.subn(
    r"(    buildTypes\s*\{[\s\S]*?\n\s*release\s*\{)",
    signing_block + r"\1\n            signingConfig signingConfigs.release",
    text,
    count=1,
)
if count == 0:
    raise SystemExit("❌ android/app/build.gradle에서 buildTypes { release { ... } } 블록을 찾지 못했습니다.")

p.write_text(patched)
PYEOF
fi

# macOS 덮어쓰기/압축해제 중 생성된 공백 포함 중복 리소스(예: config 2.xml, ic_launcher_background 2.xml) 및 .DS_Store + 이전 build 캐시 자동 정리
for clean_dir in "$ROOT_DIR/android/app/src" "$ROOT_DIR/android/capacitor-cordova-android-plugins"; do
  if [[ -d "$clean_dir" ]]; then
    find "$clean_dir" -type f \( -name '* *' -o -name '.DS_Store' \) -delete
  fi
done
rm -rf "$ROOT_DIR/android/app/build" "$ROOT_DIR/android/capacitor-cordova-android-plugins/build"

cd "$ROOT_DIR/android"
chmod +x ./gradlew
mkdir -p "$OUT_DIR"

if [[ "$MODE" == "--apk" || "$MODE" == "--serve" ]]; then
  echo "📦 서명된 Release APK 빌드 중 (./gradlew assembleRelease)..."
  ./gradlew assembleRelease

  BUILT_APK="$ROOT_DIR/android/app/build/outputs/apk/release/app-release.apk"
  if [[ ! -f "$BUILT_APK" ]]; then
    echo "❌ APK 파일을 찾을 수 없습니다: $BUILT_APK"
    exit 1
  fi

  cp "$BUILT_APK" "$OUT_DIR/OrangeCrypto.apk"
  cp "$BUILT_APK" "$DESKTOP_APK"

  echo "✅ Release APK 생성 및 복사 완료!"
  echo "   - 프로젝트 폴더: $OUT_DIR/OrangeCrypto.apk"
  echo "   - 바탕화면 복사: $DESKTOP_APK"

  if [[ "$MODE" == "--serve" ]]; then
    LAN_IP=$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || echo "localhost")
    PORT=8088
    echo ""
    echo "📡 [무선 Wi-Fi 전송 서버 실행 중]"
    echo "👉 Mac과 같은 Wi-Fi에 연결된 Android 폰 브라우저(Chrome)에서 아래 주소를 입력하세요:"
    echo "   http://${LAN_IP}:${PORT}/OrangeCrypto.apk"
    echo ""
    echo "📥 다운로드 후 알림창에서 APK를 눌러 설치하세요. (종료하려면 Ctrl+C)"
    cd "$OUT_DIR"
    python3 -m http.server "$PORT" --bind 0.0.0.0
  else
    echo ""
    echo "📲 [폰으로 옮겨 설치하는 방법 (USB 디버깅 OFF 유지)]"
    echo "  1) 같은 Wi-Fi로 바로 받기: ./scripts/build-android-mac.sh --serve"
    echo "  2) 카카오톡 '나와의 채팅' 또는 Google Drive에 바탕화면 OrangeCrypto.apk 올린 뒤 폰에서 설치"
    echo "  3) USB 케이블 연결 시 폰에서 '파일 전송(MTP)'만 선택해 Download 폴더에 복사"
    open -R "$DESKTOP_APK" >/dev/null 2>&1 || true
  fi
elif [[ "$MODE" == "--aab" || "$MODE" == "--release" ]]; then
  echo "📦 Google Play Store 배포용 Signed Release AAB 빌드 중 (./gradlew bundleRelease)..."
  ./gradlew bundleRelease
  AAB_PATH="$ROOT_DIR/android/app/build/outputs/bundle/release/app-release.aab"
  cp "$AAB_PATH" "$OUT_DIR/OrangeCrypto.aab"
  echo "✅ Release AAB 생성 완료: $OUT_DIR/OrangeCrypto.aab"
  open -R "$OUT_DIR/OrangeCrypto.aab" >/dev/null 2>&1 || true
else
  echo "❌ 알 수 없는 옵션입니다: $MODE (--apk | --serve | --aab | --open 중 선택)"
  exit 1
fi
