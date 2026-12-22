import React, { useState } from 'react';
import { Check, Copy, Download, Laptop, Smartphone, Wifi } from 'lucide-react';
import appIconUrl from '../assets/images/orange_crypto_icon_1796612789579.jpg';

const MAC_SCRIPT_TEXT = `#!/usr/bin/env bash
set -euo pipefail

MODE="\${1:---apk}"
ROOT_DIR="$(cd "$(dirname "\${BASH_SOURCE[0]}")/.." && pwd)"
OUT_DIR="$ROOT_DIR/dist-android"
DESKTOP_APK="$HOME/Desktop/OrangeCrypto.apk"
cd "$ROOT_DIR"

echo "🍊 [Orange Crypto] macOS Android 빌드 시작 ($MODE)"
echo "ℹ️  폰의 개발자 옵션 / USB 디버깅은 끄신 상태로 진행하세요."

if [[ -z "\${ANDROID_HOME:-}" ]] && [[ -d "$HOME/Library/Android/sdk" ]]; then
  export ANDROID_HOME="$HOME/Library/Android/sdk"
fi
export PATH="$ANDROID_HOME/platform-tools:$PATH"

npm install --legacy-peer-deps
if ! node -e "require.resolve('@capacitor/android')" >/dev/null 2>&1; then
  npm install --legacy-peer-deps @capacitor/core @capacitor/android @capacitor/local-notifications
  npm install --legacy-peer-deps -D @capacitor/cli
fi

npm run build
[[ ! -d "$ROOT_DIR/android" ]] && npx cap add android
npx cap sync android

MANIFEST_PATH="$ROOT_DIR/android/app/src/main/AndroidManifest.xml"
if [[ -f "$MANIFEST_PATH" ]]; then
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
missing_perms = [f'    <uses-permission android:name="{perm}" />' for perm in required_perms if perm not in text]
if missing_perms and "<application" in text:
    text = text.replace("<application", "\\n".join(missing_perms) + "\\n    <application", 1)
service_tag = (
    '        <service\\n'
    '            android:name="com.orangecrypto.app.MonitorForegroundService"\\n'
    '            android:enabled="true"\\n'
    '            android:exported="false"\\n'
    '            android:foregroundServiceType="dataSync" />'
)
if "com.orangecrypto.app.MonitorForegroundService" not in text and "</application>" in text:
    text = text.replace("</application>", service_tag + "\\n    </application>", 1)
p.write_text(text)
PYEOF
fi

JAVA_DIR="$ROOT_DIR/android/app/src/main/java/com/orangecrypto/app"
MAIN_ACTIVITY="$JAVA_DIR/MainActivity.java"
MONITOR_SERVICE="$JAVA_DIR/MonitorForegroundService.java"

if [[ -d "$JAVA_DIR" ]]; then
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
            ContextCompat.registerReceiver(this, batteryReceiver, new IntentFilter(Intent.ACTION_BATTERY_CHANGED), ContextCompat.RECEIVER_NOT_EXPORTED);
        } catch (Exception ignored) {}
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
            statusText = (nextStatus != null && !nextStatus.isEmpty()) ? nextStatus : prefs.getString("statusText", "실시간 시세 감시 중");
            lowBatteryStopEnabled = intent.getBooleanExtra("lowBatteryStopEnabled", prefs.getBoolean("lowBatteryStopEnabled", true));
            lowBatteryThreshold = intent.getIntExtra("lowBatteryThreshold", prefs.getInt("lowBatteryThreshold", 15));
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
            if (wakeLock != null && !wakeLock.isHeld()) wakeLock.acquire();
        } catch (Exception ignored) {}
    }

    private void releaseWakeLock() {
        try { if (wakeLock != null && wakeLock.isHeld()) wakeLock.release(); } catch (Exception ignored) {}
    }

    private int readBatteryPct() {
        try {
            BatteryManager bm = (BatteryManager) getSystemService(Context.BATTERY_SERVICE);
            if (bm != null) {
                int cap = bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY);
                if (cap >= 0 && cap <= 100) return cap;
            }
        } catch (Exception ignored) {}
        return -1;
    }

    private boolean isChargingNow() {
        try {
            Intent batteryStatus = registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
            if (batteryStatus != null) {
                int status = batteryStatus.getIntExtra(BatteryManager.EXTRA_STATUS, -1);
                return status == BatteryManager.BATTERY_STATUS_CHARGING || status == BatteryManager.BATTERY_STATUS_FULL;
            }
        } catch (Exception ignored) {}
        return false;
    }

    private void checkBatteryAndRefresh() {
        if (shuttingDown) return;
        int batteryPct = readBatteryPct();
        boolean charging = isChargingNow();
        if (lowBatteryStopEnabled && !charging && batteryPct > 0 && batteryPct <= lowBatteryThreshold) {
            performFullExit("배터리 " + batteryPct + "% 이하 (설정 " + lowBatteryThreshold + "%) 도달로 절전을 위해 시세 감시와 앱을 완전히 종료했습니다.");
            return;
        }
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null && isRunning) nm.notify(NOTIFICATION_ID, buildOngoingNotification());
    }

    private Notification buildOngoingNotification() {
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_IMMUTABLE : 0);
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
        if (smallIcon == 0) smallIcon = getApplicationInfo().icon;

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
            } catch (Exception ignored) {}
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) stopForeground(STOP_FOREGROUND_REMOVE);
        else stopForeground(true);
        Intent exitBroadcast = new Intent(ACTION_EXIT_APP);
        exitBroadcast.setPackage(getPackageName());
        sendBroadcast(exitBroadcast);
        stopSelf();
        handler.postDelayed(() -> { Process.killProcess(Process.myPid()); System.exit(0); }, 250L);
    }

    private void createChannels() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            NotificationChannel ongoingChannel = new NotificationChannel(CHANNEL_ID, "실시간 시세 백그라운드 감시", NotificationManager.IMPORTANCE_LOW);
            ongoingChannel.setShowBadge(false);
            nm.createNotificationChannel(ongoingChannel);
            NotificationChannel shutdownChannel = new NotificationChannel(SHUTDOWN_CHANNEL_ID, "배터리 절전 자동 종료 알림", NotificationManager.IMPORTANCE_DEFAULT);
            nm.createNotificationChannel(shutdownChannel);
        }
    }

    @Override
    public void onDestroy() {
        isRunning = false;
        handler.removeCallbacks(checkRunnable);
        releaseWakeLock();
        try { unregisterReceiver(batteryReceiver); } catch (Exception ignored) {}
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }
}
JAVAEOF
fi

if [[ -f "$MAIN_ACTIVITY" ]]; then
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
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) finishAndRemoveTask();
            else finish();
        }
    };

    private class NativeMonitorBridge {
        @JavascriptInterface
        public void syncMonitorConfig(final boolean enabled, final int activeAlertsCount, final String statusText, final boolean lowBatteryStopEnabled, final int lowBatteryThreshold) {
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
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) finishAndRemoveTask();
                else finish();
                new Handler(Looper.getMainLooper()).postDelayed(() -> { Process.killProcess(Process.myPid()); System.exit(0); }, 150L);
            });
        }

        @JavascriptInterface
        public int getBatteryLevel() {
            try {
                BatteryManager bm = (BatteryManager) getSystemService(Context.BATTERY_SERVICE);
                if (bm != null) return bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY);
            } catch (Exception ignored) {}
            return -1;
        }

        @JavascriptInterface
        public boolean isBatteryCharging() {
            try {
                Intent batteryStatus = registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
                if (batteryStatus != null) {
                    int status = batteryStatus.getIntExtra(BatteryManager.EXTRA_STATUS, -1);
                    return status == BatteryManager.BATTERY_STATUS_CHARGING || status == BatteryManager.BATTERY_STATUS_FULL;
                }
            } catch (Exception ignored) {}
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
                Insets bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime());
                v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsetsCompat.CONSUMED;
            });
            ViewCompat.requestApplyInsets(root);
        }
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (controller != null) {
            controller.setAppearanceLightStatusBars(false);
            controller.setAppearanceLightNavigationBars(false);
        }
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().addJavascriptInterface(new NativeMonitorBridge(), "OrangeCryptoNative");
        }
        try {
            ContextCompat.registerReceiver(this, exitReceiver, new IntentFilter(MonitorForegroundService.ACTION_EXIT_APP), ContextCompat.RECEIVER_NOT_EXPORTED);
        } catch (Exception ignored) {}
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
        try { unregisterReceiver(exitReceiver); } catch (Exception ignored) {}
        super.onDestroy();
    }
}
JAVAEOF
fi

ICON_SRC="$ROOT_DIR/src/assets/images/orange_crypto_icon_1796612789579.jpg"
BRAND_ICON_SRC="$ROOT_DIR/public/assets/aistudio/BrandIcon_1937414e.png"
RES_DIR="$ROOT_DIR/android/app/src/main/res"
if [[ -f "$ICON_SRC" ]] && command -v sips >/dev/null 2>&1 && [[ -d "$RES_DIR" ]]; then
  echo "🎨 Android 런처 앱 아이콘(mipmap-*) 자동 적용 중..."
  TMP_ICON_DIR="$(mktemp -d)"
  sips -s format png "$ICON_SRC" --out "$TMP_ICON_DIR/base.png" >/dev/null
  sips -c 580 580 "$TMP_ICON_DIR/base.png" --out "$TMP_ICON_DIR/square.png" >/dev/null
  sips -z 296 296 "$TMP_ICON_DIR/square.png" --out "$TMP_ICON_DIR/fg_inner.png" >/dev/null
  sips --padToHeightWidth 432 432 --padColor 10192A "$TMP_ICON_DIR/fg_inner.png" --out "$TMP_ICON_DIR/fg_432.png" >/dev/null
  for spec in "mdpi:48:108" "hdpi:72:162" "xhdpi:96:216" "xxhdpi:144:324" "xxxhdpi:192:432"; do
    IFS=: read -r density icon_sz fg_sz <<< "$spec"
    MIPMAP_DIR="$RES_DIR/mipmap-\${density}"
    mkdir -p "$MIPMAP_DIR"
    sips -z "$icon_sz" "$icon_sz" "$TMP_ICON_DIR/square.png" --out "$MIPMAP_DIR/ic_launcher.png" >/dev/null
    cp "$MIPMAP_DIR/ic_launcher.png" "$MIPMAP_DIR/ic_launcher_round.png"
    sips -z "$fg_sz" "$fg_sz" "$TMP_ICON_DIR/fg_432.png" --out "$MIPMAP_DIR/ic_launcher_foreground.png" >/dev/null
  done
  mkdir -p "$RES_DIR/values" "$RES_DIR/mipmap-anydpi-v26" "$RES_DIR/drawable"
  printf '<?xml version="1.0" encoding="utf-8"?><resources><color name="ic_launcher_background">#10192A</color></resources>\n' > "$RES_DIR/values/ic_launcher_background.xml"
  printf '<?xml version="1.0" encoding="utf-8"?><adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android"><background android:drawable="@color/ic_launcher_background"/><foreground android:drawable="@mipmap/ic_launcher_foreground"/></adaptive-icon>\n' > "$RES_DIR/mipmap-anydpi-v26/ic_launcher.xml"
  cp "$RES_DIR/mipmap-anydpi-v26/ic_launcher.xml" "$RES_DIR/mipmap-anydpi-v26/ic_launcher_round.xml"
  [[ -f "$BRAND_ICON_SRC" ]] && sips -z 96 96 "$BRAND_ICON_SRC" --out "$RES_DIR/drawable/ic_stat_orange_crypto.png" >/dev/null
  rm -rf "$TMP_ICON_DIR"
fi

if [[ "$MODE" == "--open" ]]; then
  npx cap open android
  exit 0
fi

KEYSTORE_FILE="$ROOT_DIR/android/orange-crypto-release.jks"
KEYSTORE_PROPS="$ROOT_DIR/android/keystore.properties"
if [[ ! -f "$KEYSTORE_FILE" ]]; then
  read -r -s -p "새 Keystore 비밀번호 입력 (6자 이상): " KS_PASS
  echo ""
  keytool -genkey -v -keystore "$KEYSTORE_FILE" -alias orange_crypto_key -keyalg RSA -keysize 2048 -validity 10000 -storepass "$KS_PASS" -keypass "$KS_PASS" -dname "CN=Orange Crypto, O=OrangeCrypto, C=KR"
  printf "storeFile=orange-crypto-release.jks\\nstorePassword=%s\\nkeyAlias=orange_crypto_key\\nkeyPassword=%s\\n" "$KS_PASS" "$KS_PASS" > "$KEYSTORE_PROPS"
elif [[ -f "$KEYSTORE_PROPS" ]]; then
  sed -i.bak 's|storeFile=../orange-crypto-release.jks|storeFile=orange-crypto-release.jks|g' "$KEYSTORE_PROPS" && rm -f "\${KEYSTORE_PROPS}.bak"
fi

APP_GRADLE="$ROOT_DIR/android/app/build.gradle"
if [[ -f "$APP_GRADLE" ]]; then
  python3 - "$APP_GRADLE" <<'PYEOF'
import pathlib, re, sys
p = pathlib.Path(sys.argv[1])
text = p.read_text()
text = re.sub(r"def keystorePropertiesFile = rootProject\\.file\\(\"keystore\\.properties\"\\)[\\s\\S]*?\\n\\}\\s*\\n+", "", text)
text = re.sub(r"\\n\\s*signingConfigs\\s*\\{[\\s\\S]*?\\n    \\}\\n", "\\n", text)
text = re.sub(r"^\\s*signingConfig\\s+signingConfigs\\.release\\s*\\n", "", text, flags=re.MULTILINE)
header = 'def keystorePropertiesFile = rootProject.file("keystore.properties")\\ndef keystoreProperties = new Properties()\\nif (keystorePropertiesFile.exists()) {\\n    keystoreProperties.load(new FileInputStream(keystorePropertiesFile))\\n}\\n\\n'
signing_block = '    signingConfigs {\\n        release {\\n            if (keystorePropertiesFile.exists()) {\\n                storeFile rootProject.file(keystoreProperties.getProperty("storeFile"))\\n                storePassword keystoreProperties.getProperty("storePassword")\\n                keyAlias keystoreProperties.getProperty("keyAlias")\\n                keyPassword keystoreProperties.getProperty("keyPassword")\\n            }\\n        }\\n    }\\n'
text = header + text
patched, count = re.subn(r"(    buildTypes\\s*\\{[\\s\\S]*?\\n\\s*release\\s*\\{)", signing_block + r"\\1\\n            signingConfig signingConfigs.release", text, count=1)
if count == 1:
    p.write_text(patched)
PYEOF
fi

for clean_dir in "$ROOT_DIR/android/app/src" "$ROOT_DIR/android/capacitor-cordova-android-plugins"; do
  [[ -d "$clean_dir" ]] && find "$clean_dir" -type f \( -name '* *' -o -name '.DS_Store' \) -delete
done
rm -rf "$ROOT_DIR/android/app/build" "$ROOT_DIR/android/capacitor-cordova-android-plugins/build"

cd "$ROOT_DIR/android"
chmod +x ./gradlew
mkdir -p "$OUT_DIR"

if [[ "$MODE" == "--apk" || "$MODE" == "--serve" ]]; then
  ./gradlew assembleRelease
  BUILT_APK="$ROOT_DIR/android/app/build/outputs/apk/release/app-release.apk"
  cp "$BUILT_APK" "$OUT_DIR/OrangeCrypto.apk"
  cp "$BUILT_APK" "$DESKTOP_APK"
  echo "✅ 바탕화면 복사 완료: $DESKTOP_APK"

  if [[ "$MODE" == "--serve" ]]; then
    LAN_IP=$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || echo "localhost")
    echo "📡 폰 Chrome에서 접속: http://\${LAN_IP}:8088/OrangeCrypto.apk"
    cd "$OUT_DIR"
    python3 -m http.server 8088 --bind 0.0.0.0
  else
    open -R "$DESKTOP_APK" >/dev/null 2>&1 || true
  fi
elif [[ "$MODE" == "--aab" ]]; then
  ./gradlew bundleRelease
  cp "$ROOT_DIR/android/app/build/outputs/bundle/release/app-release.aab" "$OUT_DIR/OrangeCrypto.aab"
  open -R "$OUT_DIR/OrangeCrypto.aab" >/dev/null 2>&1 || true
fi`;

export const AndroidBuildGuideView: React.FC = () => {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Clipboard blocked
    }
  };

  const handleDownloadScript = () => {
    const blob = new Blob([MAC_SCRIPT_TEXT], { type: 'text/x-shellscript;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'build-android-mac.sh';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Hero App Identity & Packaging Card */}
      <div className="bg-white dark:bg-[#131722] border border-slate-200 dark:border-[#222736] rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="flex items-center gap-4">
            {!imgFailed ? (
              <img
                src={appIconUrl}
                alt="오렌지 트립토 Android 앱 아이콘"
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl object-cover border border-slate-200 dark:border-[#222736] shrink-0"
              />
            ) : (
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-slate-900 flex items-center justify-center text-orange-500 font-bold text-xl shrink-0">
                OC
              </div>
            )}

            <div className="space-y-1">
              <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                com.orangecrypto.app · USB 디버깅 OFF 유지 · macOS APK 빌드 &amp; 파일 전송
              </div>
              <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
                오렌지 트립토 (Orange Crypto) Android 빌드 센터
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                금융·뱅킹 앱이 차단되지 않도록 폰의 디버깅 모드는 끄신 채로, Mac에서 서명된 Release APK를 빌드해 폰으로 옮겨 설치합니다.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleDownloadScript}
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-sm font-semibold flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>자동화 스크립트(.sh) 다운로드</span>
          </button>
        </div>
      </div>

      {/* 3-Step No-Debugging Mac Build & Transfer Pipeline */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="bg-white dark:bg-[#131722] border border-slate-200 dark:border-[#222736] rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2.5 text-sm font-bold text-slate-900 dark:text-white">
            <Laptop className="w-4 h-4 text-orange-500" />
            <span>01. Mac 사전 환경 준비 (최초 1회)</span>
          </div>
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            Homebrew로 Node.js와 OpenJDK 17을 설치하고 Android Studio SDK를 준비합니다. 스마트폰의 개발자 옵션은 켜지 않습니다.
          </p>
          <div className="relative rounded-xl bg-slate-950 text-slate-200 p-3.5 text-xs font-mono-tabular overflow-x-auto">
            <pre className="whitespace-pre-wrap break-all">
              {`brew install node openjdk@17\nexport ANDROID_HOME=$HOME/Library/Android/sdk`}
            </pre>
            <button
              type="button"
              onClick={() =>
                void handleCopy(
                  'step1',
                  'brew install node openjdk@17\nexport ANDROID_HOME=$HOME/Library/Android/sdk'
                )
              }
              className="mt-2 inline-flex items-center gap-1 text-[11px] text-orange-400 hover:text-orange-300 cursor-pointer"
            >
              {copiedKey === 'step1' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
              <span>{copiedKey === 'step1' ? '복사 완료' : '명령어 복사'}</span>
            </button>
          </div>
        </div>

        <div className="bg-white dark:bg-[#131722] border border-slate-200 dark:border-[#222736] rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2.5 text-sm font-bold text-slate-900 dark:text-white">
            <Smartphone className="w-4 h-4 text-orange-500" />
            <span>02. Mac에서 서명된 Release APK 생성</span>
          </div>
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            실행 시 서명된 Release APK를 빌드해 Mac 바탕화면(~/Desktop/OrangeCrypto.apk)에 자동 저장하고 Finder를 엽니다.
          </p>
          <div className="relative rounded-xl bg-slate-950 text-slate-200 p-3.5 text-xs font-mono-tabular overflow-x-auto">
            <pre className="whitespace-pre-wrap break-all">
              {`chmod +x scripts/build-android-mac.sh\n./scripts/build-android-mac.sh --apk`}
            </pre>
            <button
              type="button"
              onClick={() =>
                void handleCopy(
                  'step2',
                  'chmod +x scripts/build-android-mac.sh\n./scripts/build-android-mac.sh --apk'
                )
              }
              className="mt-2 inline-flex items-center gap-1 text-[11px] text-orange-400 hover:text-orange-300 cursor-pointer"
            >
              {copiedKey === 'step2' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
              <span>{copiedKey === 'step2' ? '복사 완료' : '명령어 복사'}</span>
            </button>
          </div>
        </div>

        <div className="bg-white dark:bg-[#131722] border border-slate-200 dark:border-[#222736] rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2.5 text-sm font-bold text-slate-900 dark:text-white">
            <Wifi className="w-4 h-4 text-orange-500" />
            <span>03. 디버깅 없이 폰으로 옮겨 설치</span>
          </div>
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            --serve 실행 후 폰 Chrome에서 표시된 Wi-Fi 주소로 바로 받거나, 바탕화면의 APK를 카톡·Google Drive로 보내 설치하세요.
          </p>
          <div className="relative rounded-xl bg-slate-950 text-slate-200 p-3.5 text-xs font-mono-tabular overflow-x-auto">
            <pre className="whitespace-pre-wrap break-all">
              {`./scripts/build-android-mac.sh --serve\n# Play Store용: ./scripts/build-android-mac.sh --aab`}
            </pre>
            <button
              type="button"
              onClick={() => void handleCopy('step3', './scripts/build-android-mac.sh --serve')}
              className="mt-2 inline-flex items-center gap-1 text-[11px] text-orange-400 hover:text-orange-300 cursor-pointer"
            >
              {copiedKey === 'step3' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
              <span>{copiedKey === 'step3' ? '복사 완료' : '명령어 복사'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Included Script Preview */}
      <div className="bg-white dark:bg-[#131722] border border-slate-200 dark:border-[#222736] rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-[#1E2332] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              자동화 빌드 및 무선 전송 스크립트 (scripts/build-android-mac.sh)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Capacitor 동기화, 오렌지 트립토 런처 앱 아이콘 자동 적용, Release 키스토어 서명, 바탕화면 APK 복사(--apk), Wi-Fi 무선 전송(--serve) 지원
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleCopy('full', MAC_SCRIPT_TEXT)}
            className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-[#2A3144] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1C2232] flex items-center gap-1.5 cursor-pointer"
          >
            {copiedKey === 'full' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedKey === 'full' ? '전체 복사됨' : '스크립트 복사'}</span>
          </button>
        </div>

        <pre className="p-5 bg-slate-950 text-slate-200 text-xs font-mono-tabular overflow-x-auto leading-relaxed max-h-[360px]">
          {MAC_SCRIPT_TEXT}
        </pre>
      </div>
    </div>
  );
};
