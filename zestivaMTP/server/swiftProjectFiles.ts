export interface SwiftProjectFile {
  path: string;
  name: string;
  language: 'swift' | 'bash' | 'xml' | 'markdown' | 'c';
  description: string;
  executable?: boolean;
  content: string;
}

export const SWIFT_PROJECT_FILES: SwiftProjectFile[] = [
  {
    path: 'Package.swift',
    name: 'Package.swift',
    language: 'swift',
    description: 'Swift 6.0 패키지 매니페스트 (macOS 14+)',
    content: `// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "OrangeMTP",
    platforms: [
        .macOS(.v14)
    ],
    products: [
        .executable(name: "OrangeMTP", targets: ["OrangeMTP"])
    ],
    targets: [
        .executableTarget(
            name: "OrangeMTP",
            path: "Sources/OrangeMTP",
            swiftSettings: [
                .enableUpcomingFeature("StrictConcurrency")
            ],
            linkerSettings: [
                .linkedFramework("AppKit"),
                .linkedFramework("IOKit"),
                .linkedFramework("IOBluetooth"),
                .linkedFramework("Network"),
                .linkedFramework("CoreImage"),
                .linkedFramework("UniformTypeIdentifiers")
            ]
        )
    ]
)
`
  },
  {
    path: 'Sources/MTPHelper/mtp_bridge.c',
    name: 'mtp_bridge.c',
    language: 'c',
    description: 'USB 디버깅 없이 순수 MTP 통신을 처리하는 초경량 C 브릿지 (libmtp)',
    content: `#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdint.h>
#include <fcntl.h>
#include <spawn.h>
#include <sys/stat.h>
#include <sys/time.h>
#include <sys/wait.h>
#include <unistd.h>
#include <libmtp.h>

extern char **environ;

static struct timeval g_last_progress = {0, 0};
static FILE *g_proto = NULL;

static void release_macos_camera_daemons(void) {
    posix_spawn_file_actions_t actions;
    posix_spawn_file_actions_init(&actions);
    posix_spawn_file_actions_addopen(&actions, STDOUT_FILENO, "/dev/null", O_WRONLY, 0);
    posix_spawn_file_actions_addopen(&actions, STDERR_FILENO, "/dev/null", O_WRONLY, 0);

    char arg0[] = "/usr/bin/killall";
    char arg1[] = "-9";
    char arg2[] = "ptpcamerad";
    char arg3[] = "mscamerad-xpc";
    char arg4[] = "icdd";
    char * const argv[] = { arg0, arg1, arg2, arg3, arg4, NULL };

    pid_t pid = 0;
    if (posix_spawn(&pid, "/usr/bin/killall", &actions, NULL, argv, environ) == 0) {
        int status = 0;
        waitpid(pid, &status, 0);
    }
    posix_spawn_file_actions_destroy(&actions);
}

static void print_json_str(const char *s) {
    FILE *out = g_proto ? g_proto : stdout;
    fputc('"', out);
    if (s) {
        for (const unsigned char *p = (const unsigned char *)s; *p; p++) {
            switch (*p) {
                case '"':  fputs("\\\\\\"", out); break;
                case '\\\\': fputs("\\\\\\\\", out); break;
                case '\\b': fputs("\\\\b", out); break;
                case '\\f': fputs("\\\\f", out); break;
                case '\\n': fputs("\\\\n", out); break;
                case '\\r': fputs("\\\\r", out); break;
                case '\\t': fputs("\\\\t", out); break;
                default:
                    if (*p < 0x20) {
                        fprintf(out, "\\\\u%04x", *p);
                    } else {
                        fputc(*p, out);
                    }
            }
        }
    }
    fputc('"', out);
}

static int progress_cb(uint64_t const sent, uint64_t const total, void const * const data) {
    (void)data;
    FILE *out = g_proto ? g_proto : stdout;
    struct timeval now;
    gettimeofday(&now, NULL);
    long elapsed_ms = (now.tv_sec - g_last_progress.tv_sec) * 1000L
                    + (now.tv_usec - g_last_progress.tv_usec) / 1000L;
    if (elapsed_ms >= 90 || sent >= total) {
        g_last_progress = now;
        fprintf(out, "{\\"progress\\":true,\\"sent\\":%llu,\\"total\\":%llu}\\n",
                (unsigned long long)sent,
                (unsigned long long)total);
        fflush(out);
    }
    return 0;
}

static const char *file_basename(const char *path) {
    if (!path) return "file";
    const char *slash = strrchr(path, '/');
    return (slash && *(slash + 1)) ? slash + 1 : path;
}

static void print_info_json(LIBMTP_mtpdevice_t *device) {
    FILE *out = g_proto ? g_proto : stdout;
    char *friendly = LIBMTP_Get_Friendlyname(device);
    char *model = LIBMTP_Get_Modelname(device);
    const char *name = "Phone";
    if (friendly && strlen(friendly) > 0 && strcmp(friendly, " ") != 0) {
        name = friendly;
    } else if (model && strlen(model) > 0 && strcmp(model, " ") != 0) {
        name = model;
    }

    LIBMTP_Get_Storage(device, LIBMTP_STORAGE_SORTBY_NOTSORTED);
    if (device->storage == NULL) {
        usleep(350000);
        LIBMTP_Clear_Errorstack(device);
        LIBMTP_Get_Storage(device, LIBMTP_STORAGE_SORTBY_NOTSORTED);
    }
    fprintf(out, "{\\"ok\\":true,\\"ready\\":true,\\"name\\":");
    print_json_str(name);
    fprintf(out, ",\\"storages\\":[");
    int first = 1;
    for (LIBMTP_devicestorage_t *s = device->storage; s != NULL; s = s->next) {
        if (!first) fputc(',', out);
        first = 0;
        fprintf(out, "{\\"id\\":%u,\\"name\\":", s->id);
        print_json_str(s->StorageDescription ? s->StorageDescription : "내장 저장공간");
        fprintf(out, ",\\"total\\":%llu,\\"free\\":%llu}",
                (unsigned long long)s->MaxCapacity,
                (unsigned long long)s->FreeSpaceInBytes);
    }
    fprintf(out, "]}\\n");
    fflush(out);

    if (friendly) free(friendly);
    if (model) free(model);
}

int main(void) {
    int proto_fd = dup(STDOUT_FILENO);
    if (proto_fd >= 0) {
        dup2(STDERR_FILENO, STDOUT_FILENO);
        g_proto = fdopen(proto_fd, "w");
    }
    if (!g_proto) {
        g_proto = stdout;
    }

    LIBMTP_Init();

    LIBMTP_raw_device_t *rawdevices = NULL;
    int numrawdevices = 0;
    LIBMTP_error_number_t err = LIBMTP_Detect_Raw_Devices(&rawdevices, &numrawdevices);
    if (err != LIBMTP_ERROR_NONE || numrawdevices <= 0 || rawdevices == NULL) {
        char msg[256];
        snprintf(msg, sizeof(msg), "MTP 인터페이스를 찾지 못했습니다 (err=%d, count=%d). 다른 앱이 USB를 점유 중이거나 충전 전용 모드일 수 있습니다.", (int)err, numrawdevices);
        fprintf(g_proto, "{\\"ok\\":false,\\"code\\":\\"NO_DEVICE\\",\\"error\\":");
        print_json_str(msg);
        fprintf(g_proto, "}\\n");
        fflush(g_proto);
        return 1;
    }

    uint16_t first_vid = rawdevices[0].device_entry.vendor_id;
    uint16_t first_pid = rawdevices[0].device_entry.product_id;
    LIBMTP_mtpdevice_t *device = NULL;
    for (int retry = 0; retry < 2 && !device; retry++) {
        if (retry > 0) {
            usleep(25000);
        }
        release_macos_camera_daemons();
        for (int i = 0; i < numrawdevices; i++) {
            device = LIBMTP_Open_Raw_Device_Uncached(&rawdevices[i]);
            if (device) break;
        }
    }
    free(rawdevices);

    if (!device) {
        char msg[256];
        snprintf(msg, sizeof(msg), "MTP 세션을 열 수 없습니다 (VID=%04x, PID=%04x). macOS 카메라/MTP 앱이 USB를 점유 중이거나 잠금 해제가 필요합니다.", first_vid, first_pid);
        fprintf(g_proto, "{\\"ok\\":false,\\"code\\":\\"OPEN_FAILED\\",\\"error\\":");
        print_json_str(msg);
        fprintf(g_proto, "}\\n");
        fflush(g_proto);
        return 2;
    }

    print_info_json(device);

    char line[16384];
    while (fgets(line, sizeof(line), stdin) != NULL) {
        size_t len = strlen(line);
        while (len > 0 && (line[len - 1] == '\\n' || line[len - 1] == '\\r')) {
            line[--len] = '\\0';
        }
        if (len == 0) continue;

        if (strcmp(line, "QUIT") == 0) {
            fprintf(g_proto, "{\\"ok\\":true}\\n");
            fflush(g_proto);
            break;
        } else if (strcmp(line, "PING") == 0) {
            int st = LIBMTP_Get_Storage(device, LIBMTP_STORAGE_SORTBY_NOTSORTED);
            if (st == 0) {
                fprintf(g_proto, "{\\"ok\\":true}\\n");
            } else {
                LIBMTP_Clear_Errorstack(device);
                fprintf(g_proto, "{\\"ok\\":false,\\"code\\":\\"DISCONNECTED\\",\\"error\\":\\"연결이 끊어졌습니다.\\"}\\n");
            }
            fflush(g_proto);
        } else if (strcmp(line, "INFO") == 0) {
            print_info_json(device);
        } else if (strncmp(line, "LIST\\t", 5) == 0) {
            char *p1 = line + 5;
            char *p2 = strchr(p1, '\\t');
            if (!p2) {
                fprintf(g_proto, "{\\"ok\\":false,\\"error\\":\\"잘못된 LIST 명령\\"}\\n");
                fflush(g_proto);
                continue;
            }
            *p2 = '\\0';
            uint32_t storage_id = (uint32_t)strtoul(p1, NULL, 10);
            uint32_t parent_id = (uint32_t)strtoul(p2 + 1, NULL, 10);

            LIBMTP_Clear_Errorstack(device);
            LIBMTP_file_t *files = LIBMTP_Get_Files_And_Folders(device, storage_id, parent_id);
            fprintf(g_proto, "{\\"ok\\":true,\\"items\\":[");
            int first = 1;
            for (LIBMTP_file_t *f = files; f != NULL; ) {
                LIBMTP_file_t *next = f->next;
                if (!first) fputc(',', g_proto);
                first = 0;
                int is_dir = (f->filetype == LIBMTP_FILETYPE_FOLDER) ? 1 : 0;
                fprintf(g_proto, "{\\"id\\":%u,\\"parentId\\":%u,\\"storageId\\":%u,\\"name\\":",
                        f->item_id, f->parent_id, f->storage_id);
                print_json_str(f->filename ? f->filename : "");
                fprintf(g_proto, ",\\"isDir\\":%s,\\"size\\":%llu,\\"mtime\\":%lld}",
                        is_dir ? "true" : "false",
                        (unsigned long long)f->filesize,
                        (long long)f->modificationdate);
                LIBMTP_destroy_file_t(f);
                f = next;
            }
            fprintf(g_proto, "]}\\n");
            fflush(g_proto);
        } else if (strncmp(line, "MKDIR\\t", 6) == 0) {
            char *p1 = line + 6;
            char *p2 = strchr(p1, '\\t');
            char *p3 = p2 ? strchr(p2 + 1, '\\t') : NULL;
            if (!p2 || !p3) {
                fprintf(g_proto, "{\\"ok\\":false,\\"error\\":\\"잘못된 MKDIR 명령\\"}\\n");
                fflush(g_proto);
                continue;
            }
            *p2 = '\\0';
            *p3 = '\\0';
            uint32_t storage_id = (uint32_t)strtoul(p1, NULL, 10);
            uint32_t parent_id = (uint32_t)strtoul(p2 + 1, NULL, 10);
            char *folder_name = p3 + 1;

            uint32_t new_id = LIBMTP_Create_Folder(device, folder_name, parent_id, storage_id);
            if (new_id != 0) {
                fprintf(g_proto, "{\\"ok\\":true,\\"id\\":%u}\\n", new_id);
            } else {
                LIBMTP_Clear_Errorstack(device);
                fprintf(g_proto, "{\\"ok\\":false,\\"error\\":\\"폴더를 생성할 수 없습니다.\\"}\\n");
            }
            fflush(g_proto);
        } else if (strncmp(line, "DELETE\\t", 7) == 0) {
            uint32_t obj_id = (uint32_t)strtoul(line + 7, NULL, 10);
            int ret = LIBMTP_Delete_Object(device, obj_id);
            if (ret == 0) {
                fprintf(g_proto, "{\\"ok\\":true}\\n");
            } else {
                LIBMTP_Clear_Errorstack(device);
                fprintf(g_proto, "{\\"ok\\":false,\\"error\\":\\"항목을 삭제할 수 없습니다.\\"}\\n");
            }
            fflush(g_proto);
        } else if (strncmp(line, "PUSH\\t", 5) == 0) {
            char *p1 = line + 5;
            char *p2 = strchr(p1, '\\t');
            char *p3 = p2 ? strchr(p2 + 1, '\\t') : NULL;
            if (!p2 || !p3) {
                fprintf(g_proto, "{\\"ok\\":false,\\"error\\":\\"잘못된 PUSH 명령\\"}\\n");
                fflush(g_proto);
                continue;
            }
            *p2 = '\\0';
            *p3 = '\\0';
            uint32_t storage_id = (uint32_t)strtoul(p1, NULL, 10);
            uint32_t parent_id = (uint32_t)strtoul(p2 + 1, NULL, 10);
            const char *local_path = p3 + 1;

            struct stat st;
            if (stat(local_path, &st) != 0) {
                fprintf(g_proto, "{\\"ok\\":false,\\"error\\":\\"로컬 파일을 찾을 수 없습니다.\\"}\\n");
                fflush(g_proto);
                continue;
            }

            LIBMTP_file_t *genfile = LIBMTP_new_file_t();
            genfile->filename = strdup(file_basename(local_path));
            if (!genfile->filename) {
                LIBMTP_destroy_file_t(genfile);
                fprintf(g_proto, "{\\"ok\\":false,\\"error\\":\\"메모리가 부족합니다.\\"}\\n");
                fflush(g_proto);
                continue;
            }
            genfile->filesize = (uint64_t)st.st_size;
            genfile->filetype = LIBMTP_FILETYPE_UNKNOWN;
            genfile->parent_id = parent_id;
            genfile->storage_id = storage_id;

            g_last_progress.tv_sec = 0;
            g_last_progress.tv_usec = 0;
            int ret = LIBMTP_Send_File_From_File(device, local_path, genfile, progress_cb, NULL);
            if (ret == 0) {
                fprintf(g_proto, "{\\"ok\\":true,\\"id\\":%u}\\n", genfile->item_id);
            } else {
                LIBMTP_Clear_Errorstack(device);
                fprintf(g_proto, "{\\"ok\\":false,\\"error\\":\\"MTP 전송에 실패했습니다.\\"}\\n");
            }
            LIBMTP_destroy_file_t(genfile);
            fflush(g_proto);
        } else if (strncmp(line, "PULL\\t", 6) == 0) {
            char *p1 = line + 6;
            char *p2 = strchr(p1, '\\t');
            if (!p2) {
                fprintf(g_proto, "{\\"ok\\":false,\\"error\\":\\"잘못된 PULL 명령\\"}\\n");
                fflush(g_proto);
                continue;
            }
            *p2 = '\\0';
            uint32_t obj_id = (uint32_t)strtoul(p1, NULL, 10);
            const char *local_path = p2 + 1;

            g_last_progress.tv_sec = 0;
            g_last_progress.tv_usec = 0;
            int ret = LIBMTP_Get_File_To_File(device, obj_id, local_path, progress_cb, NULL);
            if (ret == 0) {
                fprintf(g_proto, "{\\"ok\\":true}\\n");
            } else {
                LIBMTP_Clear_Errorstack(device);
                fprintf(g_proto, "{\\"ok\\":false,\\"error\\":\\"MTP 파일 읽기에 실패했습니다.\\"}\\n");
            }
            fflush(g_proto);
        } else {
            fprintf(g_proto, "{\\"ok\\":false,\\"error\\":\\"알 수 없는 명령\\"}\\n");
            fflush(g_proto);
        }
    }

    LIBMTP_Release_Device(device);
    return 0;
}
`
  },
  {
    path: 'Sources/OrangeMTP/OrangeMTPApp.swift',
    name: 'OrangeMTPApp.swift',
    language: 'swift',
    description: '초경량 SwiftUI macOS 앱 진입점',
    content: `import SwiftUI
import AppKit

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate {
    private var keyWindowObserver: (any NSObjectProtocol)?

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.regular)
        let savedRaw = UserDefaults.standard.string(forKey: AppAppearanceMode.defaultsKey) ?? ""
        let mode = AppAppearanceMode(rawValue: savedRaw) ?? .system
        Self.applyAppearance(mode)

        keyWindowObserver = NotificationCenter.default.addObserver(
            forName: NSWindow.didBecomeKeyNotification,
            object: nil,
            queue: .main
        ) { notification in
            guard let window = notification.object as? NSWindow else { return }
            Task { @MainActor in
                Self.configureCenteredTitlebar(for: window)
            }
        }
        Self.restoreWindowToFront()
    }

    static func applyAppearance(_ mode: AppAppearanceMode) {
        switch mode {
        case .system:
            NSApp.appearance = nil
        case .light:
            NSApp.appearance = NSAppearance(named: .aqua)
        case .dark:
            NSApp.appearance = NSAppearance(named: .darkAqua)
        }
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        Self.restoreWindowToFront()
        return true
    }

    static func configureCenteredTitlebar(for window: NSWindow) {
        guard window.canBecomeMain else { return }
        window.title = "Welcome to Zestiva"
        window.titleVisibility = .hidden
        window.toolbar = nil

        guard let closeButton = window.standardWindowButton(.closeButton),
              let titlebarView = closeButton.superview else {
            return
        }

        let labelTag = 98761
        if let existing = titlebarView.subviews.first(where: { $0.tag == labelTag }) as? NSTextField {
            existing.stringValue = "Welcome to Zestiva"
            return
        }

        let label = NSTextField(labelWithString: "Welcome to Zestiva")
        label.tag = labelTag
        label.font = .systemFont(ofSize: 13, weight: .semibold)
        label.textColor = .labelColor
        label.alignment = .center
        label.lineBreakMode = .byTruncatingTail
        label.translatesAutoresizingMaskIntoConstraints = false
        titlebarView.addSubview(label)

        NSLayoutConstraint.activate([
            label.centerXAnchor.constraint(equalTo: titlebarView.centerXAnchor),
            label.centerYAnchor.constraint(equalTo: closeButton.centerYAnchor),
            label.leadingAnchor.constraint(greaterThanOrEqualTo: titlebarView.leadingAnchor, constant: 80),
            label.trailingAnchor.constraint(lessThanOrEqualTo: titlebarView.trailingAnchor, constant: -20)
        ])
    }

    static func restoreWindowToFront() {
        NSApp.setActivationPolicy(.regular)
        NSApp.activate(ignoringOtherApps: true)
        for window in NSApp.windows where window.canBecomeMain {
            configureCenteredTitlebar(for: window)
            if window.isMiniaturized {
                window.deminiaturize(nil)
            }
            window.makeKeyAndOrderFront(nil)
        }
    }
}

@main
struct OrangeMTPApp: App {
    @NSApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
    @State private var monitor = USBConnectionMonitor()
    @State private var engine = FastTransferEngine()
    @State private var bluetoothManager = BluetoothTransferManager()
    @State private var wifiServer = WiFiShareServer()

    var body: some Scene {
        WindowGroup("Welcome to Zestiva") {
            DualPaneTransferView(
                monitor: monitor,
                engine: engine,
                bluetoothManager: bluetoothManager,
                wifiServer: wifiServer
            )
            .frame(minWidth: 980, minHeight: 660)
            .onAppear {
                AppDelegate.restoreWindowToFront()
                monitor.setEngine(engine)
                monitor.startMonitoring()
                bluetoothManager.setEngine(engine)
                bluetoothManager.refreshPairedDevices()
                wifiServer.setEngine(engine)
            }
        }
        .windowStyle(.titleBar)
        .commands {
            CommandGroup(replacing: .newItem) {}
        }

        MenuBarExtra("Zestiva MTP", systemImage: monitor.connectionState.isBrowsable ? "cable.connector" : "cable.connector.slash") {
            VStack(alignment: .leading, spacing: 6) {
                Text(monitor.connectedDevice?.displayName ?? "Phone")
                    .font(.headline)
                Text(monitor.connectionState.statusText)
                    .font(.caption)
                    .foregroundStyle(.secondary)
                Divider()
                Button("창 열기") {
                    AppDelegate.restoreWindowToFront()
                }
                Divider()
                Button("종료") {
                    NSApp.terminate(nil)
                }
                .keyboardShortcut("q")
            }
            .padding(8)
        }
    }
}
`
  },
  {
    path: 'Sources/OrangeMTP/Models/TransferModels.swift',
    name: 'TransferModels.swift',
    language: 'swift',
    description: 'Swift 6 Sendable 기반 MTP 파일 및 연결 상태 모델',
    content: `import Foundation

public enum TransferChannelMode: String, CaseIterable, Identifiable, Sendable {
    case usb = "USB"
    case bluetooth = "Bluetooth"
    case wifi = "Wi-Fi"

    public var id: String { rawValue }
}

public enum AppAppearanceMode: String, CaseIterable, Identifiable, Sendable {
    case system = "시스템"
    case light = "라이트"
    case dark = "다크"

    public static let defaultsKey = "OrangeMTP.appearanceMode"

    public var id: String { rawValue }

    public var symbolName: String {
        switch self {
        case .system: return "circle.lefthalf.filled"
        case .light: return "sun.max.fill"
        case .dark: return "moon.fill"
        }
    }
}

public enum StorageSide: String, Codable, Sendable {
    case mac = "mac"
    case phone = "phone"
}

public struct DragTransferPayload: Codable, Sendable {
    public let side: StorageSide
    public let ids: [String]

    public init(side: StorageSide, ids: [String]) {
        self.side = side
        self.ids = ids
    }
}

public struct MTPStorageInfo: Identifiable, Equatable, Sendable {
    public let id: UInt32
    public let name: String
    public let totalBytes: UInt64
    public let freeBytes: UInt64
}

public struct MTPBreadcrumb: Equatable, Sendable {
    public let name: String
    public let objectID: UInt32
    public let storageID: UInt32
}

public struct FileEntry: Identifiable, Hashable, Sendable {
    public let id: String
    public let name: String
    public let path: String
    public let isDirectory: Bool
    public let byteSize: Int64
    public let modifiedAtText: String
    public let side: StorageSide
    public let mtpObjectID: UInt32
    public let mtpStorageID: UInt32

    public var formattedSize: String {
        if isDirectory { return "폴더" }
        return ByteCountFormatter.string(fromByteCount: byteSize, countStyle: .file)
    }

    public init(
        name: String,
        path: String,
        isDirectory: Bool,
        byteSize: Int64,
        modifiedAtText: String,
        side: StorageSide,
        mtpObjectID: UInt32 = 0,
        mtpStorageID: UInt32 = 0
    ) {
        self.id = side == .mac ? "mac::\\(path)" : "phone::\\(mtpStorageID)::\\(mtpObjectID)::\\(name)"
        self.name = name
        self.path = path
        self.isDirectory = isDirectory
        self.byteSize = byteSize
        self.modifiedAtText = modifiedAtText
        self.side = side
        self.mtpObjectID = mtpObjectID
        self.mtpStorageID = mtpStorageID
    }
}

public struct USBDeviceInfo: Equatable, Sendable {
    public let vendorID: Int
    public let productID: Int
    public let productName: String
    public let serialNumber: String

    public var displayName: String {
        let trimmed = productName.trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmed.isEmpty ? "Phone" : trimmed
    }
}

public enum ConnectionState: Equatable, Sendable {
    case disconnected
    case probing
    case connectedMTP(storageCount: Int)
    case needsUnlockOrFileTransfer
    case missingHelper
    case reconnecting

    public var isBrowsable: Bool {
        if case .connectedMTP = self { return true }
        return false
    }

    public var statusText: String {
        switch self {
        case .disconnected:
            return "USB 연결 대기 중"
        case .probing:
            return "연결 중... (잠시 기다려주세요)"
        case .connectedMTP:
            return "연결됨 (순수 USB MTP)"
        case .needsUnlockOrFileTransfer:
            return "연결 중... (잠시 기다려주세요)"
        case .missingHelper:
            return "MTP 엔진 확인 필요"
        case .reconnecting:
            return "연결 복구 중... (잠시 기다려주세요)"
        }
    }
}

public struct TransferTaskItem: Identifiable, Sendable {
    public let id: UUID
    public let fileName: String
    public let direction: String
    public let totalBytes: Int64
    public var transferredBytes: Int64
    public var speedMBps: Double
    public var status: TaskStatus

    public enum TaskStatus: Equatable, Sendable {
        case queued
        case transferring
        case completed
        case failed(String)
    }

    public var progress: Double {
        if case .completed = status { return 1.0 }
        guard totalBytes > 0 else { return 0.0 }
        return min(1.0, Double(transferredBytes) / Double(totalBytes))
    }
}
`
  },
  {
    path: 'Sources/OrangeMTP/Engine/USBConnectionMonitor.swift',
    name: 'USBConnectionMonitor.swift',
    language: 'swift',
    description: 'IOKit 하드웨어 감시 + 순수 MTP Keep-Alive 세션 유지',
    content: `import Foundation
import IOKit
import IOKit.usb
import AppKit
import Observation

@MainActor
@Observable
public final class USBConnectionMonitor {
    public private(set) var connectionState: ConnectionState = .disconnected
    public private(set) var connectedDevice: USBDeviceInfo?
    public private(set) var storages: [MTPStorageInfo] = []
    public private(set) var connectionErrorDetail: String?
    public private(set) var waitStartedAt: Date?
    public private(set) var probeAttemptCount: Int = 0
    public private(set) var isProbeRunning: Bool = false
    public private(set) var currentProbeStartedAt: Date?
    public private(set) var lastProbeResultSummary: String = ""

    private static let androidVendorIDs: Set<Int> = [
        0x04e8, 0x18d1, 0x1004, 0x2717, 0x2a70, 0x0fce, 0x22b8, 0x0bb4, 0x12d1, 0x22d9
    ]

    private static let debugTimeFormatter: DateFormatter = {
        let df = DateFormatter()
        df.dateFormat = "HH:mm:ss"
        return df
    }()

    private weak var engine: FastTransferEngine?
    private var notificationPort: IONotificationPortRef?
    private var addedIterator: io_iterator_t = 0
    private var removedIterator: io_iterator_t = 0
    private var keepAliveTask: Task<Void, Never>?
    private var probeTask: Task<Void, Never>?
    private var probeGeneration: UInt64 = 0
    private var lastProbeTimestamp: Date = .distantPast
    private var wakeObserver: (any NSObjectProtocol)?
    private var waitActivity: (any NSObjectProtocol)?

    public init() {}

    public func setEngine(_ engine: FastTransferEngine) {
        self.engine = engine
    }

    public func startMonitoring() {
        setupIOKitNotifications()
        setupSleepWakeRecovery()
        startKeepAliveLoop()
        Task { await probeDevices() }
    }

    public func stopMonitoring() {
        keepAliveTask?.cancel()
        keepAliveTask = nil
        probeTask?.cancel()
        probeTask = nil
        endWaitTracking()
        if let wakeObserver {
            NSWorkspace.shared.notificationCenter.removeObserver(wakeObserver)
        }
        if addedIterator != 0 { IOObjectRelease(addedIterator) }
        if removedIterator != 0 { IOObjectRelease(removedIterator) }
        if let port = notificationPort { IONotificationPortDestroy(port) }
    }

    private func setupIOKitNotifications() {
        guard let port = IONotificationPortCreate(kIOMainPortDefault) else { return }
        self.notificationPort = port
        IONotificationPortSetDispatchQueue(port, DispatchQueue.main)

        let matchingDict = IOServiceMatching("IOUSBHostDevice")
        let selfPtr = Unmanaged.passUnretained(self).toOpaque()

        IOServiceAddMatchingNotification(
            port,
            kIOFirstMatchNotification,
            matchingDict,
            { refcon, iterator in
                while case let service = IOIteratorNext(iterator), service != 0 {
                    IOObjectRelease(service)
                }
                guard let refcon else { return }
                let monitor = Unmanaged<USBConnectionMonitor>.fromOpaque(refcon).takeUnretainedValue()
                Task { @MainActor in
                    try? await Task.sleep(for: .milliseconds(350))
                    await monitor.probeDevices()
                }
            },
            selfPtr,
            &addedIterator
        )
        while case let service = IOIteratorNext(addedIterator), service != 0 {
            IOObjectRelease(service)
        }

        let removeDict = IOServiceMatching("IOUSBHostDevice")
        IOServiceAddMatchingNotification(
            port,
            kIOTerminatedNotification,
            removeDict,
            { refcon, iterator in
                while case let service = IOIteratorNext(iterator), service != 0 {
                    IOObjectRelease(service)
                }
                guard let refcon else { return }
                let monitor = Unmanaged<USBConnectionMonitor>.fromOpaque(refcon).takeUnretainedValue()
                Task { @MainActor in
                    await monitor.handleUSBDetached()
                }
            },
            selfPtr,
            &removedIterator
        )
        while case let service = IOIteratorNext(removedIterator), service != 0 {
            IOObjectRelease(service)
        }
    }

    private func setupSleepWakeRecovery() {
        wakeObserver = NSWorkspace.shared.notificationCenter.addObserver(
            forName: NSWorkspace.didWakeNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            guard let self else { return }
            Task { @MainActor in
                try? await Task.sleep(for: .milliseconds(500))
                await self.probeDevices()
            }
        }
    }

    private func startKeepAliveLoop() {
        keepAliveTask?.cancel()
        keepAliveTask = Task { [weak self] in
            while !Task.isCancelled {
                guard let self else { return }
                let intervalSeconds = (self.connectionState == .needsUnlockOrFileTransfer || self.connectionState == .probing || self.connectionState == .reconnecting) ? 1 : 3
                try? await Task.sleep(for: .seconds(intervalSeconds))
                if Task.isCancelled { return }
                await self.verifyHeartbeat()
            }
        }
    }

    private func beginWaitTrackingIfNeeded() {
        if waitStartedAt == nil {
            waitStartedAt = Date()
        }
        if waitActivity == nil {
            waitActivity = ProcessInfo.processInfo.beginActivity(
                options: [.userInitiatedAllowingIdleSystemSleep],
                reason: "USB MTP 연결 대기 중"
            )
        }
    }

    private func endWaitTracking() {
        waitStartedAt = nil
        currentProbeStartedAt = nil
        isProbeRunning = false
        if let activity = waitActivity {
            ProcessInfo.processInfo.endActivity(activity)
            waitActivity = nil
        }
    }

    private func resetToDisconnectedImmediately() async {
        probeGeneration &+= 1
        probeTask?.cancel()
        probeTask = nil
        probeAttemptCount = 0
        lastProbeResultSummary = ""
        endWaitTracking()
        connectedDevice = nil
        storages = []
        connectionErrorDetail = nil
        connectionState = .disconnected
        await engine?.disconnectMTP()
    }

    private func handleUSBDetached() async {
        if scanIOKitForAndroid() == nil {
            await resetToDisconnectedImmediately()
            return
        }
        // USB 허브 환경에서 IOKit 해제가 한 박자 늦게 반영되는 경우 1회 재확인
        try? await Task.sleep(for: .milliseconds(150))
        if scanIOKitForAndroid() == nil {
            await resetToDisconnectedImmediately()
        }
    }

    private func verifyHeartbeat() async {
        guard let engine else { return }
        if engine.isTransferring { return }

        let usb = scanIOKitForAndroid()
        if usb == nil {
            if connectionState != .disconnected || probeTask != nil {
                await resetToDisconnectedImmediately()
            }
            return
        }

        if connectionState.isBrowsable {
            let alive = await engine.pingMTP()
            if !alive {
                await probeDevices()
            }
        } else if connectionState == .disconnected {
            await probeDevices(silent: false)
        } else if connectionState == .needsUnlockOrFileTransfer {
            if probeTask == nil && Date().timeIntervalSince(lastProbeTimestamp) >= 2.0 {
                await probeDevices(silent: true)
            }
        }
    }

    public func probeDevices(silent: Bool = false) async {
        if silent, probeTask != nil {
            return
        }

        probeGeneration &+= 1
        let currentGen = probeGeneration
        probeTask?.cancel()

        let task = Task { [weak self] in
            guard let self else { return }
            await self.executeProbe(silent: silent, generation: currentGen)
        }
        probeTask = task
        await task.value
        if probeGeneration == currentGen {
            probeTask = nil
        }
    }

    private func executeProbe(silent: Bool, generation: UInt64) async {
        guard let engine else { return }
        let usb = scanIOKitForAndroid()
        guard let usb else {
            if probeGeneration == generation {
                await resetToDisconnectedImmediately()
            }
            return
        }

        if !FastTransferEngine.hasHelperBinary() {
            guard probeGeneration == generation else { return }
            endWaitTracking()
            connectedDevice = usb
            connectionErrorDetail = "번들 내부에 mtp-helper 실행 파일이 없습니다."
            connectionState = .missingHelper
            return
        }

        beginWaitTrackingIfNeeded()
        if !silent {
            connectionState = .probing
        }
        probeAttemptCount += 1
        let attemptNumber = probeAttemptCount
        let attemptStartedAt = Date()
        currentProbeStartedAt = attemptStartedAt
        isProbeRunning = true
        lastProbeTimestamp = attemptStartedAt
        lastProbeResultSummary = "[\\(Self.debugTimeFormatter.string(from: attemptStartedAt))] #\\(attemptNumber) mtp-helper 응답 대기 중..."

        let result = await engine.connectMTP()
        if probeGeneration == generation {
            isProbeRunning = false
            currentProbeStartedAt = nil
        }
        if Task.isCancelled || probeGeneration != generation || scanIOKitForAndroid() == nil {
            if scanIOKitForAndroid() == nil && probeGeneration == generation {
                await resetToDisconnectedImmediately()
            }
            return
        }

        let finishedAt = Date()
        let attemptElapsed = String(format: "%.1f", finishedAt.timeIntervalSince(attemptStartedAt))
        let finishedTimeText = Self.debugTimeFormatter.string(from: finishedAt)

        if let info = result.info {
            let resolvedName = (info.name == "Phone" && !usb.displayName.isEmpty && usb.displayName != "SAMSUNG_Android")
                ? usb.displayName
                : info.name
            connectedDevice = USBDeviceInfo(
                vendorID: usb.vendorID,
                productID: usb.productID,
                productName: resolvedName,
                serialNumber: usb.serialNumber
            )
            storages = info.storages
            if info.storages.isEmpty {
                connectionErrorDetail = "MTP 장치는 열렸지만 저장공간(Storage) 목록이 비어 있습니다. 화면 잠금을 풀고 USB 접근 허용을 눌러주세요."
                lastProbeResultSummary = "[\\(finishedTimeText)] #\\(attemptNumber) 저장공간 0개 (\\(attemptElapsed)초)"
                connectionState = .needsUnlockOrFileTransfer
            } else {
                endWaitTracking()
                connectionErrorDetail = nil
                lastProbeResultSummary = "[\\(finishedTimeText)] #\\(attemptNumber) 연결 성공 (\\(attemptElapsed)초)"
                connectionState = .connectedMTP(storageCount: info.storages.count)
            }
        } else {
            connectedDevice = usb
            storages = []
            connectionErrorDetail = result.error
            lastProbeResultSummary = "[\\(finishedTimeText)] #\\(attemptNumber) 대기/실패 (\\(attemptElapsed)초)"
            connectionState = .needsUnlockOrFileTransfer
        }
    }

    private func scanIOKitForAndroid() -> USBDeviceInfo? {
        let matching = IOServiceMatching("IOUSBHostDevice")
        var iterator: io_iterator_t = 0
        guard IOServiceGetMatchingServices(kIOMainPortDefault, matching, &iterator) == KERN_SUCCESS else {
            return nil
        }
        defer { IOObjectRelease(iterator) }

        while case let device = IOIteratorNext(iterator), device != 0 {
            defer { IOObjectRelease(device) }
            let vid = intProperty(device, key: "idVendor") ?? 0
            let pid = intProperty(device, key: "idProduct") ?? 0
            let name = stringProperty(device, key: "USB Product Name") ?? ""
            let serial = stringProperty(device, key: "USB Serial Number") ?? ""

            if Self.androidVendorIDs.contains(vid)
                || name.localizedCaseInsensitiveContains("Galaxy")
                || name.localizedCaseInsensitiveContains("Android")
                || name.localizedCaseInsensitiveContains("Pixel") {
                return USBDeviceInfo(
                    vendorID: vid,
                    productID: pid,
                    productName: name.isEmpty ? "Phone" : name,
                    serialNumber: serial
                )
            }
        }
        return nil
    }

    private func intProperty(_ service: io_registry_entry_t, key: String) -> Int? {
        guard let prop = IORegistryEntryCreateCFProperty(service, key as CFString, kCFAllocatorDefault, 0)?.takeRetainedValue() else {
            return nil
        }
        return prop as? Int
    }

    private func stringProperty(_ service: io_registry_entry_t, key: String) -> String? {
        guard let prop = IORegistryEntryCreateCFProperty(service, key as CFString, kCFAllocatorDefault, 0)?.takeRetainedValue() else {
            return nil
        }
        return prop as? String
    }
}
`
  },
  {
    path: 'Sources/OrangeMTP/Engine/FastTransferEngine.swift',
    name: 'FastTransferEngine.swift',
    language: 'swift',
    description: 'Swift 6 Actor 기반 순수 MTP 파일 탐색 및 고속 복사 엔진 (USB 디버깅 불필요)',
    content: `import Foundation
import Observation

public struct MTPDeviceConnectInfo: Sendable {
    public let name: String
    public let storages: [MTPStorageInfo]
}

private struct HelperBaseResponse: Decodable {
    let ok: Bool?
    let ready: Bool?
    let progress: Bool?
    let name: String?
    let code: String?
    let error: String?
    let id: UInt32?
    let sent: UInt64?
    let total: UInt64?
    let storages: [HelperStorageItem]?
    let items: [HelperFileItem]?
}

private struct HelperStorageItem: Decodable {
    let id: UInt32
    let name: String
    let total: UInt64
    let free: UInt64
}

private struct HelperFileItem: Decodable {
    let id: UInt32
    let parentId: UInt32
    let storageId: UInt32
    let name: String
    let isDir: Bool
    let size: UInt64
    let mtime: Int64
}

private final class LockedStderrBuffer: @unchecked Sendable {
    private let lock = NSLock()
    private var storage = Data()

    func append(_ data: Data) {
        guard !data.isEmpty else { return }
        lock.lock()
        defer { lock.unlock() }
        if storage.count < 4096 {
            storage.append(data.prefix(4096 - storage.count))
        }
    }

    func text() -> String {
        lock.lock()
        defer { lock.unlock() }
        return String(decoding: storage, as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines)
    }
}

public actor MTPSessionWorker {
    public static let rootFolderID: UInt32 = 0xFFFFFFFF

    private var process: Process?
    private var stdinHandle: FileHandle?
    private var lineIterator: FileHandle.AsyncBytes.AsyncIterator?
    private var isCommandInFlight = false
    private var commandWaiters: [CheckedContinuation<Void, Never>] = []
    private let decoder = JSONDecoder()

    private static let dateFormatter: DateFormatter = {
        let df = DateFormatter()
        df.dateFormat = "yyyy-MM-dd HH:mm"
        return df
    }()

    private func acquireCommandLock() async {
        if !isCommandInFlight {
            isCommandInFlight = true
            return
        }
        await withCheckedContinuation { continuation in
            commandWaiters.append(continuation)
        }
    }

    private func releaseCommandLock() {
        if !commandWaiters.isEmpty {
            let next = commandWaiters.removeFirst()
            next.resume()
        } else {
            isCommandInFlight = false
        }
    }

    public static func resolveHelperPath() -> String? {
        if let bundled = Bundle.main.path(forResource: "mtp-helper", ofType: nil),
           FileManager.default.isExecutableFile(atPath: bundled) {
            return bundled
        }
        let localSibling = URL(fileURLWithPath: Bundle.main.bundlePath)
            .appendingPathComponent("Contents/Resources/mtp-helper").path
        if FileManager.default.isExecutableFile(atPath: localSibling) {
            return localSibling
        }
        return nil
    }

    public func disconnect() {
        if let stdinHandle {
            try? stdinHandle.write(contentsOf: Data("QUIT\\n".utf8))
            try? stdinHandle.close()
        }
        if let process, process.isRunning {
            process.terminate()
        }
        self.process = nil
        self.stdinHandle = nil
        self.lineIterator = nil
        let pending = commandWaiters
        commandWaiters.removeAll()
        isCommandInFlight = false
        for waiter in pending {
            waiter.resume()
        }
    }

    public func connect() async -> (info: MTPDeviceConnectInfo?, error: String?) {
        disconnect()
        guard let helper = Self.resolveHelperPath() else {
            return (nil, "MTP 엔진(mtp-helper)을 찾을 수 없습니다.")
        }

        let attempt = await startHelperProcess(path: helper)
        return (attempt.info, attempt.error)
    }

    private func startHelperProcess(path: String) async -> (info: MTPDeviceConnectInfo?, code: String?, error: String?) {
        let stderrCollector = LockedStderrBuffer()
        var launchedProc: Process?
        do {
            let proc = Process()
            proc.executableURL = URL(fileURLWithPath: path)
            let inPipe = Pipe()
            let outPipe = Pipe()
            let errPipe = Pipe()
            proc.standardInput = inPipe
            proc.standardOutput = outPipe
            proc.standardError = errPipe

            errPipe.fileHandleForReading.readabilityHandler = { handle in
                let chunk = handle.availableData
                if chunk.isEmpty {
                    handle.readabilityHandler = nil
                } else {
                    stderrCollector.append(chunk)
                }
            }

            try proc.run()
            launchedProc = proc

            self.process = proc
            self.stdinHandle = inPipe.fileHandleForWriting
            self.lineIterator = outPipe.fileHandleForReading.bytes.makeAsyncIterator()

            var firstJSONLine: String?
            while !Task.isCancelled, let line = try await readNextLine() {
                let trimmed = line.trimmingCharacters(in: .whitespacesAndNewlines)
                if trimmed.hasPrefix("{") {
                    firstJSONLine = trimmed
                    break
                } else if !trimmed.isEmpty {
                    stderrCollector.append(Data((trimmed + "\\n").utf8))
                }
            }

            if Task.isCancelled {
                errPipe.fileHandleForReading.readabilityHandler = nil
                if self.process === proc {
                    disconnect()
                } else if proc.isRunning {
                    proc.terminate()
                }
                return (nil, "CANCELLED", nil)
            }

            guard let firstLine = firstJSONLine else {
                errPipe.fileHandleForReading.readabilityHandler = nil
                let stderrMsg = stderrCollector.text()
                if self.process === proc {
                    disconnect()
                }
                let detail = stderrMsg.isEmpty ? "MTP 응답이 없습니다." : "MTP 실행 오류: \\(stderrMsg)"
                return (nil, "NO_RESPONSE", detail)
            }

            let resp = try decoder.decode(HelperBaseResponse.self, from: Data(firstLine.utf8))
            if resp.ok == true {
                let mappedStorages = (resp.storages ?? []).map {
                    MTPStorageInfo(id: $0.id, name: $0.name, totalBytes: $0.total, freeBytes: $0.free)
                }
                let info = MTPDeviceConnectInfo(
                    name: resp.name ?? "Phone",
                    storages: mappedStorages
                )
                return (info, nil, nil)
            } else {
                let stderrMsg = stderrCollector.text()
                var errText = resp.error ?? "MTP 장치를 열 수 없습니다."
                if !stderrMsg.isEmpty {
                    let shortErr = stderrMsg.split(separator: "\\n").suffix(3).joined(separator: " | ")
                    errText += " [\\(shortErr)]"
                }
                let errCode = resp.code
                if self.process === proc {
                    disconnect()
                }
                return (nil, errCode, errText)
            }
        } catch {
            let stderrMsg = stderrCollector.text()
            if let proc = launchedProc {
                if self.process === proc {
                    disconnect()
                } else if proc.isRunning {
                    proc.terminate()
                }
            }
            let detail = stderrMsg.isEmpty ? error.localizedDescription : "\\(error.localizedDescription) [\\(stderrMsg)]"
            return (nil, "LAUNCH_ERROR", detail)
        }
    }

    private func readNextLine() async throws -> String? {
        guard var iterator = lineIterator else { return nil }
        var bytes: [UInt8] = []
        bytes.reserveCapacity(256)
        while let b = try await iterator.next() {
            if b == 0x0A {
                lineIterator = iterator
                return String(decoding: bytes, as: UTF8.self)
            }
            if b != 0x0D {
                bytes.append(b)
            }
        }
        lineIterator = iterator
        return bytes.isEmpty ? nil : String(decoding: bytes, as: UTF8.self)
    }

    private func sendCommand(_ command: String, onProgress: (@Sendable (UInt64, UInt64) -> Void)? = nil) async throws -> HelperBaseResponse {
        await acquireCommandLock()
        defer { releaseCommandLock() }

        guard let process, process.isRunning, let stdinHandle else {
            throw NSError(domain: "OrangeMTP", code: 503, userInfo: [NSLocalizedDescriptionKey: "MTP 세션이 연결되어 있지 않습니다."])
        }
        let line = command + "\\n"
        try stdinHandle.write(contentsOf: Data(line.utf8))

        while let rawLine = try await readNextLine() {
            let resp = try decoder.decode(HelperBaseResponse.self, from: Data(rawLine.utf8))
            if resp.progress == true {
                if let sent = resp.sent, let total = resp.total {
                    onProgress?(sent, total)
                }
                continue
            }
            if resp.ok == true {
                return resp
            } else {
                throw NSError(
                    domain: "OrangeMTP",
                    code: 500,
                    userInfo: [NSLocalizedDescriptionKey: resp.error ?? "MTP 작업 실패"]
                )
            }
        }
        disconnect()
        throw NSError(domain: "OrangeMTP", code: 504, userInfo: [NSLocalizedDescriptionKey: "USB 연결이 종료되었습니다."])
    }

    public func ping() async -> Bool {
        if isCommandInFlight {
            return process?.isRunning == true
        }
        do {
            _ = try await sendCommand("PING")
            return true
        } catch {
            return false
        }
    }

    public func listDirectory(storageID: UInt32, parentID: UInt32, displayPath: String) async throws -> [FileEntry] {
        let resp = try await sendCommand("LIST\\t\\(storageID)\\t\\(parentID)")
        let entries = (resp.items ?? []).map { item -> FileEntry in
            let dateText = item.mtime > 0
                ? Self.dateFormatter.string(from: Date(timeIntervalSince1970: TimeInterval(item.mtime)))
                : ""
            let itemPath = displayPath == "/" ? "/\\(item.name)" : "\\(displayPath)/\\(item.name)"
            return FileEntry(
                name: item.name,
                path: itemPath,
                isDirectory: item.isDir,
                byteSize: Int64(item.size),
                modifiedAtText: dateText,
                side: .phone,
                mtpObjectID: item.id,
                mtpStorageID: item.storageId
            )
        }
        return entries.sorted { ($0.isDirectory ? 0 : 1, $0.name.lowercased()) < ($1.isDirectory ? 0 : 1, $1.name.lowercased()) }
    }

    public func createFolder(storageID: UInt32, parentID: UInt32, name: String) async throws -> UInt32 {
        let cleanName = name.replacingOccurrences(of: "\\t", with: " ")
        let resp = try await sendCommand("MKDIR\\t\\(storageID)\\t\\(parentID)\\t\\(cleanName)")
        return resp.id ?? 0
    }

    public func deleteObject(objectID: UInt32) async throws {
        _ = try await sendCommand("DELETE\\t\\(objectID)")
    }

    public func copyMacItemToPhone(
        localPath: String,
        storageID: UInt32,
        parentID: UInt32,
        onProgress: @escaping @Sendable (Int64, Double) -> Void
    ) async throws {
        var isDir: ObjCBool = false
        guard FileManager.default.fileExists(atPath: localPath, isDirectory: &isDir) else {
            throw NSError(domain: "OrangeMTP", code: 404, userInfo: [NSLocalizedDescriptionKey: "로컬 파일을 찾을 수 없습니다."])
        }

        if isDir.boolValue {
            let folderName = URL(fileURLWithPath: localPath).lastPathComponent
            let existing = (try? await listDirectory(storageID: storageID, parentID: parentID, displayPath: "/"))?
                .first(where: { $0.isDirectory && $0.name == folderName })
            let createdID: UInt32
            if let existing {
                createdID = existing.mtpObjectID
            } else {
                createdID = try await createFolder(storageID: storageID, parentID: parentID, name: folderName)
            }
            guard createdID != 0 else {
                throw NSError(domain: "OrangeMTP", code: 500, userInfo: [NSLocalizedDescriptionKey: "대상 폴더를 만들 수 없습니다."])
            }
            let children = try FileManager.default.contentsOfDirectory(atPath: localPath)
            for child in children where !child.hasPrefix(".") {
                let childPath = URL(fileURLWithPath: localPath).appendingPathComponent(child).path
                try await copyMacItemToPhone(localPath: childPath, storageID: storageID, parentID: createdID, onProgress: onProgress)
            }
            return
        }

        let start = CFAbsoluteTimeGetCurrent()
        _ = try await sendCommand("PUSH\\t\\(storageID)\\t\\(parentID)\\t\\(localPath)") { sent, _ in
            let elapsed = max(0.05, CFAbsoluteTimeGetCurrent() - start)
            let mbps = (Double(sent) / 1_048_576.0) / elapsed
            onProgress(Int64(sent), mbps)
        }
    }

    public func copyPhoneItemToMac(
        entry: FileEntry,
        destinationFolder: String,
        onProgress: @escaping @Sendable (Int64, Double) -> Void
    ) async throws {
        let destURL = URL(fileURLWithPath: destinationFolder).appendingPathComponent(entry.name)
        if entry.isDirectory {
            try FileManager.default.createDirectory(at: destURL, withIntermediateDirectories: true)
            let children = try await listDirectory(
                storageID: entry.mtpStorageID,
                parentID: entry.mtpObjectID,
                displayPath: entry.path
            )
            for child in children {
                try await copyPhoneItemToMac(entry: child, destinationFolder: destURL.path, onProgress: onProgress)
            }
            return
        }

        let start = CFAbsoluteTimeGetCurrent()
        _ = try await sendCommand("PULL\\t\\(entry.mtpObjectID)\\t\\(destURL.path)") { sent, _ in
            let elapsed = max(0.05, CFAbsoluteTimeGetCurrent() - start)
            let mbps = (Double(sent) / 1_048_576.0) / elapsed
            onProgress(Int64(sent), mbps)
        }
    }
}

@MainActor
@Observable
public final class FastTransferEngine {
    public private(set) var tasks: [TransferTaskItem] = []
    public private(set) var isTransferring: Bool = false
    public private(set) var lastPhoneError: String?
    private let worker = MTPSessionWorker()

    public nonisolated static func hasHelperBinary() -> Bool {
        MTPSessionWorker.resolveHelperPath() != nil
    }

    public func connectMTP() async -> (info: MTPDeviceConnectInfo?, error: String?) {
        await worker.connect()
    }

    public func disconnectMTP() async {
        await worker.disconnect()
    }

    public func pingMTP() async -> Bool {
        await worker.ping()
    }

    public func fetchPhoneFiles(storageID: UInt32, parentID: UInt32, displayPath: String) async -> [FileEntry] {
        do {
            lastPhoneError = nil
            return try await worker.listDirectory(storageID: storageID, parentID: parentID, displayPath: displayPath)
        } catch {
            lastPhoneError = error.localizedDescription
            return []
        }
    }

    public func findChildFolder(storageID: UInt32, parentID: UInt32, named targetName: String, displayPath: String) async -> FileEntry? {
        let items = await fetchPhoneFiles(storageID: storageID, parentID: parentID, displayPath: displayPath)
        return items.first { $0.isDirectory && $0.name.caseInsensitiveCompare(targetName) == .orderedSame }
    }

    public func createPhoneFolder(storageID: UInt32, parentID: UInt32, name: String) async {
        do {
            lastPhoneError = nil
            _ = try await worker.createFolder(storageID: storageID, parentID: parentID, name: name)
        } catch {
            lastPhoneError = error.localizedDescription
        }
    }

    public func deletePhoneItems(entries: [FileEntry]) async {
        for entry in entries {
            try? await worker.deleteObject(objectID: entry.mtpObjectID)
        }
    }

    public func clearTasks() {
        tasks.removeAll()
    }

    public func enqueueCopyToPhone(
        entries: [FileEntry],
        storageID: UInt32,
        parentID: UInt32,
        phoneLabel: String,
        onBatchCompleted: @escaping @MainActor () -> Void
    ) {
        var queuedJobs: [(UUID, FileEntry)] = []
        for entry in entries {
            let taskID = UUID()
            let task = TransferTaskItem(
                id: taskID,
                fileName: entry.name,
                direction: "Mac → \\(phoneLabel)",
                totalBytes: max(1, entry.byteSize),
                transferredBytes: 0,
                speedMBps: 0,
                status: .queued
            )
            tasks.insert(task, at: 0)
            queuedJobs.append((taskID, entry))
        }

        Task {
            await runCopyJobsToPhone(jobs: queuedJobs, storageID: storageID, parentID: parentID)
            onBatchCompleted()
        }
    }

    public func enqueueCopyToMac(
        entries: [FileEntry],
        targetFolder: String,
        phoneLabel: String,
        onBatchCompleted: @escaping @MainActor () -> Void
    ) {
        var queuedJobs: [(UUID, FileEntry)] = []
        for entry in entries {
            let taskID = UUID()
            let task = TransferTaskItem(
                id: taskID,
                fileName: entry.name,
                direction: "\\(phoneLabel) → Mac",
                totalBytes: max(1, entry.byteSize),
                transferredBytes: 0,
                speedMBps: 0,
                status: .queued
            )
            tasks.insert(task, at: 0)
            queuedJobs.append((taskID, entry))
        }

        Task {
            await runCopyJobsToMac(jobs: queuedJobs, targetFolder: targetFolder)
            onBatchCompleted()
        }
    }

    private func runCopyJobsToPhone(jobs: [(UUID, FileEntry)], storageID: UInt32, parentID: UInt32) async {
        isTransferring = true
        defer { isTransferring = false }

        for (taskID, entry) in jobs {
            if let idx = tasks.firstIndex(where: { $0.id == taskID }) {
                tasks[idx].status = .transferring
            }
            do {
                try await worker.copyMacItemToPhone(
                    localPath: entry.path,
                    storageID: storageID,
                    parentID: parentID
                ) { [weak self] bytes, speed in
                    Task { @MainActor in
                        guard let self, let i = self.tasks.firstIndex(where: { $0.id == taskID }) else { return }
                        self.tasks[i].transferredBytes = bytes
                        self.tasks[i].speedMBps = speed
                    }
                }
                if let i = tasks.firstIndex(where: { $0.id == taskID }) {
                    tasks[i].transferredBytes = tasks[i].totalBytes
                    tasks[i].status = .completed
                }
            } catch {
                if let i = tasks.firstIndex(where: { $0.id == taskID }) {
                    tasks[i].status = .failed(error.localizedDescription)
                }
            }
        }
    }

    private func runCopyJobsToMac(jobs: [(UUID, FileEntry)], targetFolder: String) async {
        isTransferring = true
        defer { isTransferring = false }

        for (taskID, entry) in jobs {
            if let idx = tasks.firstIndex(where: { $0.id == taskID }) {
                tasks[idx].status = .transferring
            }
            do {
                try await worker.copyPhoneItemToMac(
                    entry: entry,
                    destinationFolder: targetFolder
                ) { [weak self] bytes, speed in
                    Task { @MainActor in
                        guard let self, let i = self.tasks.firstIndex(where: { $0.id == taskID }) else { return }
                        self.tasks[i].transferredBytes = bytes
                        self.tasks[i].speedMBps = speed
                    }
                }
                if let i = tasks.firstIndex(where: { $0.id == taskID }) {
                    tasks[i].transferredBytes = tasks[i].totalBytes
                    tasks[i].status = .completed
                }
            } catch {
                if let i = tasks.firstIndex(where: { $0.id == taskID }) {
                    tasks[i].status = .failed(error.localizedDescription)
                }
            }
        }
    }

    public func appendExternalTask(
        fileName: String,
        direction: String,
        totalBytes: Int64,
        status: TransferTaskItem.TaskStatus = .queued
    ) -> UUID {
        let taskID = UUID()
        let task = TransferTaskItem(
            id: taskID,
            fileName: fileName,
            direction: direction,
            totalBytes: max(1, totalBytes),
            transferredBytes: status == .completed ? max(1, totalBytes) : 0,
            speedMBps: 0,
            status: status
        )
        tasks.insert(task, at: 0)
        return taskID
    }

    public func updateExternalTask(
        id: UUID,
        transferredBytes: Int64? = nil,
        speedMBps: Double? = nil,
        status: TransferTaskItem.TaskStatus? = nil
    ) {
        guard let idx = tasks.firstIndex(where: { $0.id == id }) else { return }
        if let transferredBytes {
            tasks[idx].transferredBytes = min(tasks[idx].totalBytes, max(0, transferredBytes))
        }
        if let speedMBps {
            tasks[idx].speedMBps = max(0, speedMBps)
        }
        if let status {
            tasks[idx].status = status
            if case .completed = status {
                tasks[idx].transferredBytes = tasks[idx].totalBytes
            }
        }
    }
}
`
  },
  {
    path: 'Sources/OrangeMTP/Engine/BluetoothTransferManager.swift',
    name: 'BluetoothTransferManager.swift',
    language: 'swift',
    description: 'IOBluetooth OBEX 기반 Mac → 휴대폰 무선 파일 전송 매니저',
    content: `import Foundation
import AppKit
import Observation
@preconcurrency import IOBluetooth

public struct BluetoothDeviceItem: Identifiable, Hashable, Sendable {
    public let id: String
    public let name: String
    public let addressString: String
    public let isConnected: Bool
    public let supportsObjectPush: Bool
}

public struct BluetoothSentLogItem: Identifiable, Sendable {
    public let id: UUID
    public let fileName: String
    public let deviceName: String
    public let byteSize: Int64
    public let sentAtText: String
    public let statusText: String
    public let isSuccess: Bool
}

private final class OnceGate: @unchecked Sendable {
    private let lock = NSLock()
    private var acquired = false

    func tryAcquire() -> Bool {
        lock.lock()
        defer { lock.unlock() }
        if acquired { return false }
        acquired = true
        return true
    }
}

private final class OBEXTransferDelegateProxy: NSObject, @unchecked Sendable {
    var onSDPComplete: (@MainActor @Sendable (Int32) -> Void)?
    var onConnectComplete: (@MainActor @Sendable (Int32) -> Void)?
    var onProgress: (@MainActor @Sendable (Int64, Int64) -> Void)?
    var onSendComplete: (@MainActor @Sendable (Int32) -> Void)?
    var onDisconnectComplete: (@MainActor @Sendable (Int32) -> Void)?

    @objc func sdpQueryComplete(_ device: IOBluetoothDevice!, status: IOReturn) {
        let code = Int32(status)
        let cb = onSDPComplete
        Task { @MainActor in
            cb?(code)
        }
    }

    @objc override func fileTransferServicesConnectionComplete(_ inServices: OBEXFileTransferServices!, error inError: OBEXError) {
        let code = Int32(inError)
        let cb = onConnectComplete
        Task { @MainActor in
            cb?(code)
        }
    }

    @objc override func fileTransferServicesDisconnectionComplete(_ inServices: OBEXFileTransferServices!, error inError: OBEXError) {
        let code = Int32(inError)
        let cb = onDisconnectComplete
        Task { @MainActor in
            cb?(code)
        }
    }

    @objc override func fileTransferServicesSendFileProgress(_ inServices: OBEXFileTransferServices!, transferProgress inProgressDescription: [AnyHashable: Any]!) {
        guard let dict = inProgressDescription else { return }
        let transferred = (dict["BytesTransferred"] as? NSNumber)?.int64Value
            ?? (dict["kFTSProgressBytesTransferredKey"] as? NSNumber)?.int64Value
            ?? (dict["BytesSent"] as? NSNumber)?.int64Value
            ?? 0
        let total = (dict["BytesTotal"] as? NSNumber)?.int64Value
            ?? (dict["kFTSProgressBytesTotalKey"] as? NSNumber)?.int64Value
            ?? (dict["TotalBytes"] as? NSNumber)?.int64Value
            ?? 0
        let cb = onProgress
        Task { @MainActor in
            cb?(transferred, total)
        }
    }

    @objc override func fileTransferServicesSendFileComplete(_ inServices: OBEXFileTransferServices!, error inError: OBEXError) {
        let code = Int32(inError)
        let cb = onSendComplete
        Task { @MainActor in
            cb?(code)
        }
    }
}

@MainActor
@Observable
public final class BluetoothTransferManager {
    public private(set) var pairedDevices: [BluetoothDeviceItem] = []
    public var selectedDeviceAddress: String?
    public private(set) var isSending: Bool = false
    public private(set) var statusMessage: String = "페어링된 휴대폰을 선택하세요"
    public private(set) var lastError: String?
    public private(set) var sentLogs: [BluetoothSentLogItem] = []

    private weak var engine: FastTransferEngine?
    private var activeSession: IOBluetoothOBEXSession?
    private var activeFTS: OBEXFileTransferServices?
    private var activeProxy: OBEXTransferDelegateProxy?

    private static let timeFormatter: DateFormatter = {
        let df = DateFormatter()
        df.dateFormat = "HH:mm:ss"
        return df
    }()

    public init() {}

    public func setEngine(_ engine: FastTransferEngine) {
        self.engine = engine
    }

    public var selectedDevice: BluetoothDeviceItem? {
        guard let selectedDeviceAddress else { return nil }
        return pairedDevices.first { $0.addressString == selectedDeviceAddress }
    }

    public func refreshPairedDevices() {
        let rawList = (IOBluetoothDevice.pairedDevices() as? [IOBluetoothDevice]) ?? []
        let oppUUID = IOBluetoothSDPUUID(uuid16: 0x1105)

        var items: [BluetoothDeviceItem] = []
        for dev in rawList {
            let addrOpt: String? = dev.addressString
            guard let addr = addrOpt, !addr.isEmpty else { continue }
            let rawName: String? = dev.name
            let cleanName = (rawName ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            let displayName = cleanName.isEmpty ? addr : cleanName
            let hasOPP = oppUUID.flatMap { dev.getServiceRecord(for: $0) } != nil
            items.append(BluetoothDeviceItem(
                id: addr,
                name: displayName,
                addressString: addr,
                isConnected: dev.isConnected(),
                supportsObjectPush: hasOPP
            ))
        }

        items.sort {
            if $0.isConnected != $1.isConnected { return $0.isConnected && !$1.isConnected }
            if $0.supportsObjectPush != $1.supportsObjectPush { return $0.supportsObjectPush && !$1.supportsObjectPush }
            return $0.name.localizedCaseInsensitiveCompare($1.name) == .orderedAscending
        }

        pairedDevices = items
        if let current = selectedDeviceAddress, items.contains(where: { $0.addressString == current }) {
            // Keep selection
        } else {
            selectedDeviceAddress = items.first?.addressString
        }

        if items.isEmpty {
            statusMessage = "페어링된 Bluetooth 기기가 없습니다. [Bluetooth 설정]에서 먼저 페어링하세요."
        } else if let selected = selectedDevice {
            statusMessage = "전송 대상: \\(selected.name)"
        }
    }

    public func sendEntries(_ entries: [FileEntry]) {
        guard !isSending else { return }
        guard let target = selectedDevice else {
            lastError = "전송할 Bluetooth 기기를 먼저 선택해 주세요."
            return
        }

        let fileURLs = Self.expandRegularFiles(from: entries)
        guard !fileURLs.isEmpty else {
            lastError = "전송할 파일이 없습니다 (빈 폴더는 전송되지 않습니다)."
            return
        }

        lastError = nil
        var queued: [(UUID, URL, Int64)] = []
        for url in fileURLs {
            let size = (try? FileManager.default.attributesOfItem(atPath: url.path)[.size] as? Int64) ?? 0
            let taskID = engine?.appendExternalTask(
                fileName: url.lastPathComponent,
                direction: "Mac → \\(target.name) (Bluetooth)",
                totalBytes: max(1, size),
                status: .queued
            ) ?? UUID()
            queued.append((taskID, url, size))
        }

        Task {
            await performBatchSend(queued: queued, target: target)
        }
    }

    private func performBatchSend(queued: [(UUID, URL, Int64)], target: BluetoothDeviceItem) async {
        isSending = true
        defer {
            isSending = false
            activeFTS = nil
            activeSession = nil
            activeProxy = nil
        }

        for (index, item) in queued.enumerated() {
            let (taskID, url, fileSize) = item
            statusMessage = "전송 중 (\\(index + 1)/\\(queued.count)): \\(url.lastPathComponent) — 휴대폰에서 수락을 눌러주세요"
            engine?.updateExternalTask(id: taskID, status: .transferring)

            do {
                try await sendSingleFile(
                    fileURL: url,
                    fileSize: fileSize,
                    deviceAddress: target.addressString,
                    taskID: taskID
                )
                engine?.updateExternalTask(id: taskID, transferredBytes: max(1, fileSize), status: .completed)
                sentLogs.insert(
                    BluetoothSentLogItem(
                        id: UUID(),
                        fileName: url.lastPathComponent,
                        deviceName: target.name,
                        byteSize: fileSize,
                        sentAtText: Self.timeFormatter.string(from: Date()),
                        statusText: "전송 완료",
                        isSuccess: true
                    ),
                    at: 0
                )
            } catch {
                let errMsg = error.localizedDescription
                lastError = errMsg
                engine?.updateExternalTask(id: taskID, status: .failed(errMsg))
                sentLogs.insert(
                    BluetoothSentLogItem(
                        id: UUID(),
                        fileName: url.lastPathComponent,
                        deviceName: target.name,
                        byteSize: fileSize,
                        sentAtText: Self.timeFormatter.string(from: Date()),
                        statusText: "실패: \\(errMsg)",
                        isSuccess: false
                    ),
                    at: 0
                )
            }
        }

        statusMessage = lastError == nil
            ? "Bluetooth 전송이 완료되었습니다 (휴대폰 Download/Bluetooth 폴더 확인)"
            : "일부 파일 전송 실패 — 휴대폰 Bluetooth 및 수신 수락 여부를 확인하세요"
    }

    private func sendSingleFile(
        fileURL: URL,
        fileSize: Int64,
        deviceAddress: String,
        taskID: UUID
    ) async throws {
        let deviceOpt: IOBluetoothDevice? = IOBluetoothDevice(addressString: deviceAddress)
        guard let device = deviceOpt else {
            throw NSError(domain: "OrangeMTP.Bluetooth", code: 404, userInfo: [NSLocalizedDescriptionKey: "Bluetooth 기기를 찾을 수 없습니다."])
        }

        let oppUUIDOpt: IOBluetoothSDPUUID? = IOBluetoothSDPUUID(uuid16: 0x1105)
        guard let oppUUID = oppUUIDOpt else {
            throw NSError(domain: "OrangeMTP.Bluetooth", code: 500, userInfo: [NSLocalizedDescriptionKey: "OPP UUID 생성 실패"])
        }

        let proxy = OBEXTransferDelegateProxy()
        self.activeProxy = proxy

        var serviceRecordOpt: IOBluetoothSDPServiceRecord? = device.getServiceRecord(for: oppUUID)
        if serviceRecordOpt == nil {
            let sdpStatus = await withCheckedContinuation { (cont: CheckedContinuation<Int32, Never>) in
                let gate = OnceGate()
                proxy.onSDPComplete = { status in
                    guard gate.tryAcquire() else { return }
                    proxy.onSDPComplete = nil
                    cont.resume(returning: status)
                }
                let qRes = device.performSDPQuery(proxy)
                if qRes != kIOReturnSuccess {
                    guard gate.tryAcquire() else { return }
                    proxy.onSDPComplete = nil
                    cont.resume(returning: Int32(qRes))
                } else {
                    Task { @MainActor in
                        try? await Task.sleep(for: .seconds(5))
                        guard gate.tryAcquire() else { return }
                        proxy.onSDPComplete = nil
                        cont.resume(returning: -1)
                    }
                }
            }
            if sdpStatus == Int32(kIOReturnSuccess) {
                serviceRecordOpt = device.getServiceRecord(for: oppUUID)
            }
        }

        var channelID: BluetoothRFCOMMChannelID = 0
        if let record = serviceRecordOpt {
            _ = record.getRFCOMMChannelID(&channelID)
        }
        guard channelID != 0 else {
            throw NSError(
                domain: "OrangeMTP.Bluetooth",
                code: 503,
                userInfo: [NSLocalizedDescriptionKey: "휴대폰 Bluetooth 파일 수신(OPP) 채널을 찾지 못했습니다. 휴대폰 Bluetooth가 켜져 있는지 확인하세요."]
            )
        }

        let sessionOpt: IOBluetoothOBEXSession? = IOBluetoothOBEXSession(device: device, channelID: channelID)
        guard let session = sessionOpt else {
            throw NSError(domain: "OrangeMTP.Bluetooth", code: 500, userInfo: [NSLocalizedDescriptionKey: "OBEX 세션을 생성할 수 없습니다."])
        }
        self.activeSession = session

        let ftsOpt: OBEXFileTransferServices? = OBEXFileTransferServices(obexSession: session)
        guard let fts = ftsOpt else {
            throw NSError(domain: "OrangeMTP.Bluetooth", code: 500, userInfo: [NSLocalizedDescriptionKey: "OBEX 파일 전송 서비스를 시작할 수 없습니다."])
        }
        self.activeFTS = fts
        fts.delegate = proxy

        let connectErr = await withCheckedContinuation { (cont: CheckedContinuation<Int32, Never>) in
            let gate = OnceGate()
            proxy.onConnectComplete = { errCode in
                guard gate.tryAcquire() else { return }
                proxy.onConnectComplete = nil
                cont.resume(returning: errCode)
            }
            let initErr = fts.connectToObjectPushService()
            if initErr != 0 {
                guard gate.tryAcquire() else { return }
                proxy.onConnectComplete = nil
                cont.resume(returning: Int32(initErr))
            } else {
                Task { @MainActor in
                    try? await Task.sleep(for: .seconds(12))
                    guard gate.tryAcquire() else { return }
                    proxy.onConnectComplete = nil
                    cont.resume(returning: -2)
                }
            }
        }

        guard connectErr == 0 else {
            _ = fts.disconnect()
            let reason = connectErr == -2
                ? "휴대폰 응답 시간이 초과되었습니다."
                : "휴대폰 Bluetooth 연결 실패 (코드 \\(connectErr)). 휴대폰 화면이 켜져 있고 페어링되었는지 확인하세요."
            throw NSError(domain: "OrangeMTP.Bluetooth", code: Int(connectErr), userInfo: [NSLocalizedDescriptionKey: reason])
        }

        let startedAt = CFAbsoluteTimeGetCurrent()
        proxy.onProgress = { [weak self] sent, total in
            guard let self else { return }
            let elapsed = max(0.05, CFAbsoluteTimeGetCurrent() - startedAt)
            let mbps = (Double(sent) / 1_048_576.0) / elapsed
            self.engine?.updateExternalTask(
                id: taskID,
                transferredBytes: sent > 0 ? sent : (total > 0 ? total : nil),
                speedMBps: mbps
            )
        }

        let sendErr = await withCheckedContinuation { (cont: CheckedContinuation<Int32, Never>) in
            let gate = OnceGate()
            proxy.onSendComplete = { errCode in
                guard gate.tryAcquire() else { return }
                proxy.onSendComplete = nil
                proxy.onProgress = nil
                cont.resume(returning: errCode)
            }
            let initSendErr = fts.sendFile(fileURL.path)
            if initSendErr != 0 {
                guard gate.tryAcquire() else { return }
                proxy.onSendComplete = nil
                proxy.onProgress = nil
                cont.resume(returning: Int32(initSendErr))
            }
        }

        _ = fts.disconnect()
        if sendErr != 0 {
            throw NSError(
                domain: "OrangeMTP.Bluetooth",
                code: Int(sendErr),
                userInfo: [NSLocalizedDescriptionKey: "휴대폰에서 수신을 거절했거나 전송이 중단되었습니다 (코드 \\(sendErr))."]
            )
        }
        _ = fileSize
    }

    private static func expandRegularFiles(from entries: [FileEntry]) -> [URL] {
        var result: [URL] = []
        let fm = FileManager.default
        for entry in entries {
            let url = URL(fileURLWithPath: entry.path)
            var isDir: ObjCBool = false
            guard fm.fileExists(atPath: url.path, isDirectory: &isDir) else { continue }
            if !isDir.boolValue {
                result.append(url)
            } else if let enumerator = fm.enumerator(
                at: url,
                includingPropertiesForKeys: [.isRegularFileKey],
                options: [.skipsHiddenFiles]
            ) {
                for case let childURL as URL in enumerator {
                    let isRegular = (try? childURL.resourceValues(forKeys: [.isRegularFileKey]).isRegularFile) ?? false
                    if isRegular {
                        result.append(childURL)
                    }
                }
            }
        }
        return result
    }
}
`
  },
  {
    path: 'Sources/OrangeMTP/Engine/WiFiShareServer.swift',
    name: 'WiFiShareServer.swift',
    language: 'swift',
    description: 'NWListener 기반 무설치 휴대폰 브라우저 Wi-Fi 양방향 파일 전송 서버 + QR 생성기',
    content: `import Foundation
import Network
import CoreImage
import CoreImage.CIFilterBuiltins
import AppKit
import Observation
import Darwin

public struct WiFiSharedFile: Identifiable, Hashable, Sendable {
    public let id: String
    public let name: String
    public let path: String
    public let byteSize: Int64
    public var downloadCount: Int

    public var formattedSize: String {
        ByteCountFormatter.string(fromByteCount: byteSize, countStyle: .file)
    }
}

public struct WiFiNetworkInterface: Identifiable, Equatable, Sendable {
    public let id: String
    public let interfaceName: String
    public let ipAddress: String

    public var displayLabel: String {
        "\\(interfaceName) · \\(ipAddress)"
    }
}

private final class LockedWiFiServerState: @unchecked Sendable {
    private let lock = NSLock()
    private var filesByID: [String: WiFiSharedFile] = [:]
    private var orderedIDs: [String] = []
    private var uploadFolderPath: String

    init(uploadFolderPath: String) {
        self.uploadFolderPath = uploadFolderPath
    }

    func setUploadFolder(_ path: String) {
        lock.lock()
        uploadFolderPath = path
        lock.unlock()
    }

    func getUploadFolder() -> String {
        lock.lock()
        let val = uploadFolderPath
        lock.unlock()
        return val
    }

    func syncSharedFiles(_ files: [WiFiSharedFile]) {
        lock.lock()
        filesByID.removeAll()
        orderedIDs.removeAll()
        for f in files {
            filesByID[f.id] = f
            orderedIDs.append(f.id)
        }
        lock.unlock()
    }

    func snapshotFiles() -> [WiFiSharedFile] {
        lock.lock()
        let list = orderedIDs.compactMap { filesByID[$0] }
        lock.unlock()
        return list
    }

    func file(for id: String) -> WiFiSharedFile? {
        lock.lock()
        let item = filesByID[id]
        lock.unlock()
        return item
    }
}

private final class WiFiHTTPConnectionHandler: @unchecked Sendable {
    private let connection: NWConnection
    private let state: LockedWiFiServerState
    private let queue: DispatchQueue
    private let hostLabel: String
    private let onFileDownloaded: @Sendable (String) -> Void
    private let onUploadStarted: @Sendable (String, Int64) -> UUID
    private let onUploadProgress: @Sendable (UUID, Int64, Double) -> Void
    private let onUploadFinished: @Sendable (UUID, String, Int64, String?) -> Void

    private var headerBuffer = Data()
    private var isClosed = false

    private var activeUploadTaskID: UUID?
    private var activeUploadFileName: String = ""
    private var activeUploadExpectedBytes: Int64 = 0
    private var activeUploadReceivedBytes: Int64 = 0
    private var activeUploadTempURL: URL?
    private var activeUploadDestURL: URL?
    private var activeUploadHandle: FileHandle?
    private var activeUploadStartedAt: CFAbsoluteTime = 0

    init(
        connection: NWConnection,
        state: LockedWiFiServerState,
        queue: DispatchQueue,
        hostLabel: String,
        onFileDownloaded: @escaping @Sendable (String) -> Void,
        onUploadStarted: @escaping @Sendable (String, Int64) -> UUID,
        onUploadProgress: @escaping @Sendable (UUID, Int64, Double) -> Void,
        onUploadFinished: @escaping @Sendable (UUID, String, Int64, String?) -> Void
    ) {
        self.connection = connection
        self.state = state
        self.queue = queue
        self.hostLabel = hostLabel
        self.onFileDownloaded = onFileDownloaded
        self.onUploadStarted = onUploadStarted
        self.onUploadProgress = onUploadProgress
        self.onUploadFinished = onUploadFinished
    }

    func start() {
        connection.stateUpdateHandler = { [weak self] st in
            switch st {
            case .failed, .cancelled:
                self?.cleanupActiveUpload(errorMessage: "연결이 종료되었습니다.")
            default:
                break
            }
        }
        connection.start(queue: queue)
        receiveHeaders()
    }

    private func receiveHeaders() {
        connection.receive(minimumIncompleteLength: 1, maximumLength: 65536) { [weak self] data, _, isComplete, error in
            guard let self, !self.isClosed else { return }
            if let error {
                self.finishAndClose()
                _ = error
                return
            }
            if let data, !data.isEmpty {
                self.headerBuffer.append(data)
            }

            let separator = Data("\\r\\n\\r\\n".utf8)
            if let range = self.headerBuffer.range(of: separator) {
                let headerData = self.headerBuffer.subdata(in: 0..<range.lowerBound)
                let bodyRemainder = self.headerBuffer.subdata(in: range.upperBound..<self.headerBuffer.count)
                self.headerBuffer.removeAll(keepingCapacity: false)
                self.handleParsedRequest(headerData: headerData, initialBody: bodyRemainder)
                return
            }

            if self.headerBuffer.count > 65536 {
                self.sendSimpleResponse(status: "431 Request Header Fields Too Large", contentType: "text/plain; charset=utf-8", body: Data("Header too large".utf8))
                return
            }

            if isComplete {
                self.finishAndClose()
            } else {
                self.receiveHeaders()
            }
        }
    }

    private func handleParsedRequest(headerData: Data, initialBody: Data) {
        let headerText = String(decoding: headerData, as: UTF8.self)
        let lines = headerText.components(separatedBy: "\\r\\n")
        guard let requestLine = lines.first else {
            sendSimpleResponse(status: "400 Bad Request", contentType: "text/plain; charset=utf-8", body: Data("Bad Request".utf8))
            return
        }

        let parts = requestLine.split(separator: " ", maxSplits: 2).map(String.init)
        guard parts.count >= 2 else {
            sendSimpleResponse(status: "400 Bad Request", contentType: "text/plain; charset=utf-8", body: Data("Bad Request".utf8))
            return
        }

        let method = parts[0].uppercased()
        let rawTarget = parts[1]
        let pathOnly = rawTarget.split(separator: "?", maxSplits: 1).first.map(String.init) ?? "/"

        var headers: [String: String] = [:]
        for line in lines.dropFirst() {
            if let colonIdx = line.firstIndex(of: ":") {
                let key = line[..<colonIdx].trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
                let value = line[line.index(after: colonIdx)...].trimmingCharacters(in: .whitespacesAndNewlines)
                headers[key] = value
            }
        }

        if method == "OPTIONS" {
            sendSimpleResponse(status: "204 No Content", contentType: "text/plain", body: Data())
            return
        }

        if method == "GET" && pathOnly == "/" {
            let html = Self.buildMobilePortalHTML(hostName: hostLabel, uploadFolder: state.getUploadFolder())
            sendSimpleResponse(status: "200 OK", contentType: "text/html; charset=utf-8", body: Data(html.utf8))
            return
        }

        if method == "GET" && pathOnly == "/favicon.ico" {
            sendSimpleResponse(status: "204 No Content", contentType: "image/x-icon", body: Data())
            return
        }

        if method == "GET" && pathOnly == "/api/files" {
            let payload: [[String: Any]] = state.snapshotFiles().map { file in
                [
                    "id": file.id,
                    "name": file.name,
                    "size": file.byteSize,
                    "formattedSize": file.formattedSize,
                    "downloadCount": file.downloadCount
                ]
            }
            let jsonData = (try? JSONSerialization.data(withJSONObject: ["files": payload, "uploadFolder": state.getUploadFolder()])) ?? Data("{}".utf8)
            sendSimpleResponse(status: "200 OK", contentType: "application/json; charset=utf-8", body: jsonData)
            return
        }

        if method == "GET" && pathOnly.hasPrefix("/download/") {
            let fileID = String(pathOnly.dropFirst("/download/".count))
            guard let shared = state.file(for: fileID),
                  let handle = FileHandle(forReadingAtPath: shared.path) else {
                sendSimpleResponse(status: "404 Not Found", contentType: "text/plain; charset=utf-8", body: Data("File not found".utf8))
                return
            }
            streamFileDownload(shared: shared, handle: handle)
            return
        }

        if method == "POST" && pathOnly == "/upload" {
            beginStreamingUpload(headers: headers, initialBody: initialBody)
            return
        }

        sendSimpleResponse(status: "404 Not Found", contentType: "text/plain; charset=utf-8", body: Data("Not Found".utf8))
    }

    private func streamFileDownload(shared: WiFiSharedFile, handle: FileHandle) {
        let encodedName = Self.percentEncodeFilename(shared.name)
        let asciiFallback = shared.name
            .replacingOccurrences(of: "\\"", with: "_")
            .replacingOccurrences(of: "\\\\", with: "_")

        let header = [
            "HTTP/1.1 200 OK",
            "Content-Type: application/octet-stream",
            "Content-Length: \\(shared.byteSize)",
            "Content-Disposition: attachment; filename=\\"\\(asciiFallback)\\"; filename*=UTF-8''\\(encodedName)",
            "Cache-Control: no-store",
            "Connection: close",
            "",
            ""
        ].joined(separator: "\\r\\n")

        connection.send(content: Data(header.utf8), completion: .contentProcessed { [weak self] err in
            guard let self else {
                try? handle.close()
                return
            }
            if err != nil {
                try? handle.close()
                self.finishAndClose()
                return
            }
            self.sendNextDownloadChunk(sharedID: shared.id, handle: handle)
        })
    }

    private func sendNextDownloadChunk(sharedID: String, handle: FileHandle) {
        let chunk = (try? handle.read(upToCount: 262_144)) ?? Data()
        if chunk.isEmpty {
            try? handle.close()
            onFileDownloaded(sharedID)
            finishAndClose()
            return
        }
        connection.send(content: chunk, completion: .contentProcessed { [weak self] err in
            guard let self else {
                try? handle.close()
                return
            }
            if err != nil {
                try? handle.close()
                self.finishAndClose()
                return
            }
            self.sendNextDownloadChunk(sharedID: sharedID, handle: handle)
        })
    }

    private func beginStreamingUpload(headers: [String: String], initialBody: Data) {
        guard let lengthStr = headers["content-length"],
              let expectedLength = Int64(lengthStr),
              expectedLength > 0 else {
            sendSimpleResponse(status: "400 Bad Request", contentType: "application/json; charset=utf-8", body: Data("{\\"ok\\":false,\\"error\\":\\"Content-Length가 필요합니다.\\"}".utf8))
            return
        }

        let rawHeaderName = headers["x-file-name"]?.removingPercentEncoding ?? "upload.bin"
        let safeName = Self.sanitizeFileName(rawHeaderName)
        let folderURL = URL(fileURLWithPath: state.getUploadFolder())
        let destURL = Self.uniqueDestinationURL(in: folderURL, fileName: safeName)
        let tempURL = folderURL.appendingPathComponent(".orangemtp_upload_\\(UUID().uuidString).tmp")

        FileManager.default.createFile(atPath: tempURL.path, contents: nil)
        guard let handle = try? FileHandle(forWritingTo: tempURL) else {
            sendSimpleResponse(status: "500 Internal Server Error", contentType: "application/json; charset=utf-8", body: Data("{\\"ok\\":false,\\"error\\":\\"Mac 폴더에 저장 파일을 만들 수 없습니다.\\"}".utf8))
            return
        }

        activeUploadFileName = destURL.lastPathComponent
        activeUploadExpectedBytes = expectedLength
        activeUploadReceivedBytes = 0
        activeUploadTempURL = tempURL
        activeUploadDestURL = destURL
        activeUploadHandle = handle
        activeUploadStartedAt = CFAbsoluteTimeGetCurrent()
        activeUploadTaskID = onUploadStarted(activeUploadFileName, expectedLength)

        if !initialBody.isEmpty {
            appendUploadChunk(initialBody)
        } else {
            receiveNextUploadChunk()
        }
    }

    private func appendUploadChunk(_ data: Data) {
        guard let handle = activeUploadHandle else { return }
        let remaining = activeUploadExpectedBytes - activeUploadReceivedBytes
        let chunkToWrite = data.count > remaining ? data.prefix(Int(remaining)) : data

        do {
            try handle.write(contentsOf: chunkToWrite)
            activeUploadReceivedBytes += Int64(chunkToWrite.count)
            let elapsed = max(0.05, CFAbsoluteTimeGetCurrent() - activeUploadStartedAt)
            let mbps = (Double(activeUploadReceivedBytes) / 1_048_576.0) / elapsed
            if let taskID = activeUploadTaskID {
                onUploadProgress(taskID, activeUploadReceivedBytes, mbps)
            }
        } catch {
            let msg = error.localizedDescription
            cleanupActiveUpload(errorMessage: msg)
            sendSimpleResponse(status: "500 Internal Server Error", contentType: "application/json; charset=utf-8", body: Data("{\\"ok\\":false,\\"error\\":\\"파일 쓰기 실패\\"}".utf8))
            return
        }

        if activeUploadReceivedBytes >= activeUploadExpectedBytes {
            completeUploadSuccess()
        } else {
            receiveNextUploadChunk()
        }
    }

    private func receiveNextUploadChunk() {
        connection.receive(minimumIncompleteLength: 1, maximumLength: 262_144) { [weak self] data, _, isComplete, error in
            guard let self, !self.isClosed else { return }
            if let error {
                self.cleanupActiveUpload(errorMessage: error.localizedDescription)
                self.finishAndClose()
                return
            }
            if let data, !data.isEmpty {
                self.appendUploadChunk(data)
                return
            }
            if isComplete {
                if self.activeUploadReceivedBytes >= self.activeUploadExpectedBytes {
                    self.completeUploadSuccess()
                } else {
                    self.cleanupActiveUpload(errorMessage: "업로드가 중간에 끊어졌습니다.")
                    self.finishAndClose()
                }
            } else {
                self.receiveNextUploadChunk()
            }
        }
    }

    private func completeUploadSuccess() {
        try? activeUploadHandle?.close()
        activeUploadHandle = nil
        guard let tempURL = activeUploadTempURL, let destURL = activeUploadDestURL else {
            finishAndClose()
            return
        }
        activeUploadTempURL = nil
        activeUploadDestURL = nil

        do {
            try FileManager.default.moveItem(at: tempURL, to: destURL)
            if let taskID = activeUploadTaskID {
                onUploadFinished(taskID, activeUploadFileName, activeUploadReceivedBytes, nil)
                activeUploadTaskID = nil
            }
            let json = (try? JSONSerialization.data(withJSONObject: ["ok": true, "savedAs": destURL.lastPathComponent])) ?? Data("{\\"ok\\":true}".utf8)
            sendSimpleResponse(status: "200 OK", contentType: "application/json; charset=utf-8", body: json)
        } catch {
            try? FileManager.default.removeItem(at: tempURL)
            if let taskID = activeUploadTaskID {
                onUploadFinished(taskID, activeUploadFileName, activeUploadReceivedBytes, error.localizedDescription)
                activeUploadTaskID = nil
            }
            sendSimpleResponse(status: "500 Internal Server Error", contentType: "application/json; charset=utf-8", body: Data("{\\"ok\\":false,\\"error\\":\\"파일 이동 실패\\"}".utf8))
        }
    }

    private func cleanupActiveUpload(errorMessage: String) {
        try? activeUploadHandle?.close()
        activeUploadHandle = nil
        if let tempURL = activeUploadTempURL {
            try? FileManager.default.removeItem(at: tempURL)
            activeUploadTempURL = nil
        }
        if let taskID = activeUploadTaskID {
            onUploadFinished(taskID, activeUploadFileName, activeUploadReceivedBytes, errorMessage)
            activeUploadTaskID = nil
        }
    }

    private func sendSimpleResponse(status: String, contentType: String, body: Data) {
        let header = [
            "HTTP/1.1 \\(status)",
            "Content-Type: \\(contentType)",
            "Content-Length: \\(body.count)",
            "Access-Control-Allow-Origin: *",
            "Access-Control-Allow-Headers: X-File-Name, Content-Type",
            "Access-Control-Allow-Methods: GET, POST, OPTIONS",
            "Cache-Control: no-store",
            "Connection: close",
            "",
            ""
        ].joined(separator: "\\r\\n")

        var packet = Data(header.utf8)
        packet.append(body)
        connection.send(content: packet, completion: .contentProcessed { [weak self] _ in
            self?.finishAndClose()
        })
    }

    private func finishAndClose() {
        guard !isClosed else { return }
        isClosed = true
        connection.cancel()
    }

    private static func sanitizeFileName(_ name: String) -> String {
        let base = URL(fileURLWithPath: name).lastPathComponent
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: ":", with: "_")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        if base.isEmpty || base == "." || base == ".." {
            return "mobile_upload.bin"
        }
        return base
    }

    private static func uniqueDestinationURL(in folder: URL, fileName: String) -> URL {
        let fm = FileManager.default
        let candidate = folder.appendingPathComponent(fileName)
        if !fm.fileExists(atPath: candidate.path) {
            return candidate
        }
        let stem = candidate.deletingPathExtension().lastPathComponent
        let ext = candidate.pathExtension
        for index in 2...9999 {
            let nextName = ext.isEmpty ? "\\(stem) (\\(index))" : "\\(stem) (\\(index)).\\(ext)"
            let nextURL = folder.appendingPathComponent(nextName)
            if !fm.fileExists(atPath: nextURL.path) {
                return nextURL
            }
        }
        return folder.appendingPathComponent("\\(UUID().uuidString)_\\(fileName)")
    }

    private static func percentEncodeFilename(_ name: String) -> String {
        var allowed = CharacterSet.alphanumerics
        allowed.insert(charactersIn: "-._~")
        return name.addingPercentEncoding(withAllowedCharacters: allowed) ?? "file"
    }

    private static func buildMobilePortalHTML(hostName: String, uploadFolder: String) -> String {
        let escapedHost = hostName
            .replacingOccurrences(of: "&", with: "&amp;")
            .replacingOccurrences(of: "<", with: "&lt;")
            .replacingOccurrences(of: ">", with: "&gt;")
        let escapedFolder = uploadFolder
            .replacingOccurrences(of: "&", with: "&amp;")
            .replacingOccurrences(of: "<", with: "&lt;")
            .replacingOccurrences(of: ">", with: "&gt;")

        return """
        <!doctype html>
        <html lang="ko">
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0" />
          <title>Zestiva MTP Wi-Fi 전송</title>
          <style>
            * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
            body { margin: 0; background: #f5f5f7; color: #1d1d1f; padding: 16px; }
            .wrap { max-width: 540px; margin: 0 auto; display: flex; flex-direction: column; gap: 14px; }
            .card { background: #fff; border: 1px solid #e5e5ea; border-radius: 14px; padding: 16px; }
            .title { font-size: 18px; font-weight: 700; margin: 0 0 4px; color: #ea580c; }
            .sub { font-size: 13px; color: #6e6e73; margin: 0; word-break: break-all; }
            h2 { font-size: 15px; margin: 0 0 10px; }
            .btn { display: inline-flex; align-items: center; justify-content: center; background: #ea580c; color: #fff; border: none; border-radius: 10px; padding: 11px 16px; font-size: 14px; font-weight: 600; cursor: pointer; text-decoration: none; }
            .btn-sec { background: #f2f2f7; color: #1d1d1f; border: 1px solid #d1d1d6; padding: 8px 12px; font-size: 13px; border-radius: 8px; cursor: pointer; }
            .row { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 0; border-top: 1px solid #f0f0f5; }
            .row:first-child { border-top: none; }
            .fname { font-size: 14px; font-weight: 600; word-break: break-all; }
            .fsize { font-size: 12px; color: #6e6e73; margin-top: 2px; }
            input[type=file] { width: 100%; padding: 10px; border: 1px dashed #d1d1d6; border-radius: 10px; background: #fafafa; margin-bottom: 10px; }
            .bar-wrap { width: 100%; height: 8px; background: #eee; border-radius: 4px; overflow: hidden; margin-top: 10px; display: none; }
            .bar { width: 0%; height: 100%; background: #ea580c; transition: width 0.1s; }
            #uploadStatus { font-size: 13px; color: #48484a; margin-top: 8px; }
          </style>
        </head>
        <body>
          <div class="wrap">
            <div class="card">
              <p class="title">Zestiva MTP Wi-Fi</p>
              <p class="sub">연결된 Mac: \\(escapedHost)</p>
              <p class="sub">Mac 저장 폴더: \\(escapedFolder)</p>
            </div>

            <div class="card">
              <h2>휴대폰 → Mac으로 파일 보내기</h2>
              <input id="fileInput" type="file" multiple />
              <button class="btn" style="width:100%" onclick="uploadSelected()">Mac 폴더로 업로드</button>
              <div id="barWrap" class="bar-wrap"><div id="bar" class="bar"></div></div>
              <div id="uploadStatus"></div>
            </div>

            <div class="card">
              <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">
                <h2 style="margin:0;">Mac → 휴대폰 공유 파일</h2>
                <button class="btn-sec" onclick="loadFiles()">새로고침</button>
              </div>
              <div id="fileList"><p class="sub">불러오는 중...</p></div>
            </div>
          </div>

          <script>
            function loadFiles() {
              var xhr = new XMLHttpRequest();
              xhr.open('GET', '/api/files', true);
              xhr.onload = function() {
                if (xhr.status !== 200) return;
                var data = JSON.parse(xhr.responseText || '{}');
                var files = data.files || [];
                var container = document.getElementById('fileList');
                if (files.length === 0) {
                  container.innerHTML = '<p class="sub">Mac에서 파일을 선택하고 [→] 또는 드래그하면 여기에 표시됩니다.</p>';
                  return;
                }
                var html = '';
                for (var i = 0; i < files.length; i++) {
                  var f = files[i];
                  html += '<div class="row">' +
                    '<div><div class="fname">' + escapeHtml(f.name) + '</div>' +
                    '<div class="fsize">' + escapeHtml(f.formattedSize) + '</div></div>' +
                    '<a class="btn" style="padding:8px 12px;font-size:13px;" href="/download/' + encodeURIComponent(f.id) + '">다운로드</a>' +
                  '</div>';
                }
                container.innerHTML = html;
              };
              xhr.send();
            }

            function uploadSelected() {
              var input = document.getElementById('fileInput');
              var files = input.files;
              if (!files || files.length === 0) {
                document.getElementById('uploadStatus').innerText = '먼저 보낼 파일을 선택해 주세요.';
                return;
              }
              uploadQueue(Array.prototype.slice.call(files), 0, files.length);
            }

            function uploadQueue(list, idx, total) {
              if (idx >= list.length) {
                document.getElementById('uploadStatus').innerText = '모든 파일(' + total + '개) 전송 완료!';
                document.getElementById('fileInput').value = '';
                return;
              }
              var file = list[idx];
              var barWrap = document.getElementById('barWrap');
              var bar = document.getElementById('bar');
              var status = document.getElementById('uploadStatus');
              barWrap.style.display = 'block';
              bar.style.width = '0%';
              status.innerText = '(' + (idx + 1) + '/' + total + ') 전송 중: ' + file.name;

              var xhr = new XMLHttpRequest();
              xhr.open('POST', '/upload', true);
              xhr.setRequestHeader('X-File-Name', encodeURIComponent(file.name));
              xhr.upload.onprogress = function(e) {
                if (e.lengthComputable) {
                  var pct = Math.round((e.loaded / e.total) * 100);
                  bar.style.width = pct + '%';
                  status.innerText = '(' + (idx + 1) + '/' + total + ') ' + file.name + ' · ' + pct + '%';
                }
              };
              xhr.onload = function() {
                if (xhr.status === 200) {
                  uploadQueue(list, idx + 1, total);
                } else {
                  status.innerText = '업로드 실패: ' + file.name;
                }
              };
              xhr.onerror = function() {
                status.innerText = '네트워크 오류로 전송이 중단되었습니다.';
              };
              xhr.send(file);
            }

            function escapeHtml(str) {
              return String(str)
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;');
            }

            loadFiles();
            setInterval(loadFiles, 4000);
          </script>
        </body>
        </html>
        """
    }
}

@MainActor
@Observable
public final class WiFiShareServer {
    public private(set) var isRunning: Bool = false
    public private(set) var port: UInt16 = 0
    public private(set) var localIPAddress: String?
    public private(set) var availableIPAddresses: [WiFiNetworkInterface] = []
    public private(set) var serverURLString: String?
    public private(set) var qrCodeImage: NSImage?
    public private(set) var sharedFiles: [WiFiSharedFile] = []
    public private(set) var lastError: String?
    public private(set) var lastReceivedMessage: String?

    private weak var engine: FastTransferEngine?
    private var listener: NWListener?
    private let serverQueue = DispatchQueue(label: "com.orangemtp.wifishare", qos: .userInitiated)
    private let state = LockedWiFiServerState(
        uploadFolderPath: FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Desktop").path
    )
    private var onUploadCompletedHandler: (@MainActor () -> Void)?

    public init() {}

    public func setEngine(_ engine: FastTransferEngine) {
        self.engine = engine
    }

    public func setUploadFolder(_ path: String, onUploadCompleted: @escaping @MainActor () -> Void) {
        state.setUploadFolder(path)
        onUploadCompletedHandler = onUploadCompleted
    }

    public func selectIPAddress(_ ip: String) {
        localIPAddress = ip
        if isRunning, port > 0 {
            let url = "http://\\(ip):\\(port)"
            serverURLString = url
            qrCodeImage = Self.makeQRCodeImage(for: url)
        }
    }

    public func refreshNetworkInfo() {
        let interfaces = Self.detectAllLocalWiFiIPv4()
        availableIPAddresses = interfaces
        let selectedIP: String?
        if let current = localIPAddress, interfaces.contains(where: { $0.ipAddress == current }) {
            selectedIP = current
        } else {
            selectedIP = interfaces.first?.ipAddress
        }
        localIPAddress = selectedIP
        if isRunning, port > 0, let ip = selectedIP {
            let url = "http://\\(ip):\\(port)"
            serverURLString = url
            qrCodeImage = Self.makeQRCodeImage(for: url)
        } else {
            serverURLString = nil
            qrCodeImage = nil
        }
    }

    public func startServer(preferredPort: UInt16 = 8765) {
        if isRunning {
            refreshNetworkInfo()
            return
        }
        lastError = nil
        let interfaces = Self.detectAllLocalWiFiIPv4()
        availableIPAddresses = interfaces
        if localIPAddress == nil || !interfaces.contains(where: { $0.ipAddress == localIPAddress }) {
            localIPAddress = interfaces.first?.ipAddress
        }

        do {
            let params = NWParameters.tcp
            params.allowLocalEndpointReuse = true
            let nwPort = NWEndpoint.Port(rawValue: preferredPort) ?? .any
            let newListener = try NWListener(using: params, on: nwPort)
            attachListener(newListener, fallbackAttempted: preferredPort == 0)
        } catch {
            do {
                let fallbackListener = try NWListener(using: .tcp, on: .any)
                attachListener(fallbackListener, fallbackAttempted: true)
            } catch {
                lastError = "Wi-Fi 서버 시작 실패: \\(error.localizedDescription)"
                isRunning = false
            }
        }
    }

    private func attachListener(_ newListener: NWListener, fallbackAttempted: Bool) {
        self.listener = newListener
        newListener.service = NWListener.Service(name: "Zestiva MTP", type: "_http._tcp")
        let hostName = ProcessInfo.processInfo.hostName
        let capturedState = self.state

        newListener.stateUpdateHandler = { [weak self] listenerState in
            Task { @MainActor [weak self] in
                guard let self else { return }
                switch listenerState {
                case .ready:
                    let boundPort = newListener.port?.rawValue ?? 8765
                    self.port = boundPort
                    self.isRunning = true
                    self.lastError = nil
                    self.refreshNetworkInfo()
                case .waiting(let err):
                    self.lastError = "네트워크 권한 또는 방화벽 확인 필요: \\(err.localizedDescription)"
                case .failed(let err):
                    self.isRunning = false
                    self.listener = nil
                    if !fallbackAttempted {
                        self.startServer(preferredPort: 0)
                    } else {
                        self.lastError = "Wi-Fi 서버 오류: \\(err.localizedDescription)"
                    }
                case .cancelled:
                    self.isRunning = false
                    self.port = 0
                    self.serverURLString = nil
                    self.qrCodeImage = nil
                default:
                    break
                }
            }
        }

        newListener.newConnectionHandler = { [weak self] connection in
            guard let self else {
                connection.cancel()
                return
            }
            let session = WiFiHTTPConnectionHandler(
                connection: connection,
                state: capturedState,
                queue: self.serverQueue,
                hostLabel: hostName,
                onFileDownloaded: { [weak self] sharedID in
                    Task { @MainActor [weak self] in
                        self?.incrementDownloadCount(for: sharedID)
                    }
                },
                onUploadStarted: { [weak self] fileName, totalBytes in
                    let id = UUID()
                    Task { @MainActor [weak self] in
                        guard let self, let engine = self.engine else { return }
                        let created = engine.appendExternalTask(
                            fileName: fileName,
                            direction: "휴대폰 → Mac (Wi-Fi)",
                            totalBytes: totalBytes,
                            status: .transferring
                        )
                        self.registerUploadAlias(clientToken: id, taskID: created)
                    }
                    return id
                },
                onUploadProgress: { [weak self] clientToken, bytes, mbps in
                    Task { @MainActor [weak self] in
                        guard let self, let realID = self.uploadTaskAliases[clientToken] else { return }
                        self.engine?.updateExternalTask(id: realID, transferredBytes: bytes, speedMBps: mbps)
                    }
                },
                onUploadFinished: { [weak self] clientToken, fileName, totalBytes, errMsg in
                    Task { @MainActor [weak self] in
                        guard let self else { return }
                        if let realID = self.uploadTaskAliases.removeValue(forKey: clientToken) {
                            if let errMsg {
                                self.engine?.updateExternalTask(id: realID, status: .failed(errMsg))
                            } else {
                                self.engine?.updateExternalTask(id: realID, transferredBytes: totalBytes, status: .completed)
                            }
                        }
                        if errMsg == nil {
                            self.lastReceivedMessage = "휴대폰에서 '\\(fileName)' 수신 완료"
                            self.onUploadCompletedHandler?()
                        }
                    }
                }
            )
            session.start()
        }

        newListener.start(queue: serverQueue)
    }

    private var uploadTaskAliases: [UUID: UUID] = [:]

    private func registerUploadAlias(clientToken: UUID, taskID: UUID) {
        uploadTaskAliases[clientToken] = taskID
    }

    public func stopServer() {
        listener?.cancel()
        listener = nil
        isRunning = false
        port = 0
        serverURLString = nil
        qrCodeImage = nil
    }

    public func addSharedEntries(_ entries: [FileEntry]) {
        let urls = Self.expandRegularFiles(from: entries)
        guard !urls.isEmpty else { return }
        for url in urls {
            if sharedFiles.contains(where: { $0.path == url.path }) { continue }
            let size = (try? FileManager.default.attributesOfItem(atPath: url.path)[.size] as? Int64) ?? 0
            let item = WiFiSharedFile(
                id: UUID().uuidString.replacingOccurrences(of: "-", with: "").prefix(12).lowercased(),
                name: url.lastPathComponent,
                path: url.path,
                byteSize: size,
                downloadCount: 0
            )
            sharedFiles.append(item)
        }
        state.syncSharedFiles(sharedFiles)
        if !isRunning {
            startServer()
        }
    }

    public func removeSharedFile(id: String) {
        sharedFiles.removeAll { $0.id == id }
        state.syncSharedFiles(sharedFiles)
    }

    public func clearSharedFiles() {
        sharedFiles.removeAll()
        state.syncSharedFiles(sharedFiles)
    }

    private func incrementDownloadCount(for id: String) {
        if let idx = sharedFiles.firstIndex(where: { $0.id == id }) {
            sharedFiles[idx].downloadCount += 1
            state.syncSharedFiles(sharedFiles)
        }
    }

    private static func expandRegularFiles(from entries: [FileEntry]) -> [URL] {
        var result: [URL] = []
        let fm = FileManager.default
        for entry in entries {
            let url = URL(fileURLWithPath: entry.path)
            var isDir: ObjCBool = false
            guard fm.fileExists(atPath: url.path, isDirectory: &isDir) else { continue }
            if !isDir.boolValue {
                result.append(url)
            } else if let enumerator = fm.enumerator(
                at: url,
                includingPropertiesForKeys: [.isRegularFileKey],
                options: [.skipsHiddenFiles]
            ) {
                for case let childURL as URL in enumerator {
                    let isRegular = (try? childURL.resourceValues(forKeys: [.isRegularFileKey]).isRegularFile) ?? false
                    if isRegular {
                        result.append(childURL)
                    }
                }
            }
        }
        return result
    }

    private static func makeQRCodeImage(for string: String) -> NSImage? {
        let filter = CIFilter.qrCodeGenerator()
        filter.message = Data(string.utf8)
        filter.correctionLevel = "M"
        guard let outputImage = filter.outputImage else { return nil }
        let scaled = outputImage.transformed(by: CGAffineTransform(scaleX: 10, y: 10))
        let context = CIContext()
        guard let cgImage = context.createCGImage(scaled, from: scaled.extent) else { return nil }
        return NSImage(cgImage: cgImage, size: NSSize(width: 180, height: 180))
    }

    private static func detectAllLocalWiFiIPv4() -> [WiFiNetworkInterface] {
        var ifaddr: UnsafeMutablePointer<ifaddrs>?
        guard getifaddrs(&ifaddr) == 0, let firstAddr = ifaddr else { return [] }
        defer { freeifaddrs(ifaddr) }

        var physical: [WiFiNetworkInterface] = []
        var fallback: [WiFiNetworkInterface] = []
        let ignoredPrefixes = ["utun", "tun", "ppp", "tap", "ipsec", "awdl", "llw", "anpi", "bridge", "gif", "stf"]

        var ptr: UnsafeMutablePointer<ifaddrs>? = firstAddr
        while let current = ptr {
            let interface = current.pointee
            let flags = Int32(interface.ifa_flags)
            let isUp = (flags & IFF_UP) != 0
            let isLoopback = (flags & IFF_LOOPBACK) != 0

            if isUp && !isLoopback, let addr = interface.ifa_addr, addr.pointee.sa_family == UInt8(AF_INET) {
                var hostname = [CChar](repeating: 0, count: Int(NI_MAXHOST))
                if getnameinfo(
                    addr,
                    socklen_t(addr.pointee.sa_len),
                    &hostname,
                    socklen_t(hostname.count),
                    nil,
                    0,
                    NI_NUMERICHOST
                ) == 0 {
                    let ip: String = hostname.withUnsafeBufferPointer { buf in
                        guard let base = buf.baseAddress else { return "" }
                        return Self.decodeCString(base)
                    }
                    if !ip.isEmpty && !ip.hasPrefix("169.254.") && ip != "127.0.0.1" {
                        let ifName = Self.decodeCString(interface.ifa_name)
                        let item = WiFiNetworkInterface(id: "\\(ifName)-\\(ip)", interfaceName: ifName, ipAddress: ip)
                        if ignoredPrefixes.contains(where: { ifName.hasPrefix($0) }) {
                            fallback.append(item)
                        } else {
                            physical.append(item)
                        }
                    }
                }
            }
            ptr = interface.ifa_next
        }

        let priority: (WiFiNetworkInterface) -> Int = { item in
            if item.interfaceName == "en0" { return 0 }
            if item.interfaceName == "en1" { return 1 }
            if item.interfaceName.hasPrefix("en") { return 2 }
            return 3
        }
        let sortedPhysical = physical.sorted {
            let p0 = priority($0)
            let p1 = priority($1)
            if p0 != p1 { return p0 < p1 }
            return $0.interfaceName < $1.interfaceName
        }
        return sortedPhysical.isEmpty ? fallback : sortedPhysical
    }

    private static func decodeCString(_ ptr: UnsafePointer<CChar>) -> String {
        var bytes: [UInt8] = []
        var cursor = ptr
        while cursor.pointee != 0 {
            bytes.append(UInt8(bitPattern: cursor.pointee))
            cursor = cursor.advanced(by: 1)
        }
        return String(decoding: bytes, as: UTF8.self)
    }
}
`
  },
  {
    path: 'Sources/OrangeMTP/Views/DualPaneTransferView.swift',
    name: 'DualPaneTransferView.swift',
    language: 'swift',
    description: '순수 USB MTP Mac ↔ Phone 드래그 앤 드롭 복사 UI (마지막 폴더 자동 기억)',
    content: `import SwiftUI
import AppKit
import UniformTypeIdentifiers

@MainActor
@Observable
final class DropCoordinator {
    var macFiles: [FileEntry] = []
    var phoneFiles: [FileEntry] = []

    private static let dateFormatter: DateFormatter = {
        let df = DateFormatter()
        df.dateFormat = "yyyy-MM-dd HH:mm"
        return df
    }()

    func reloadMacFiles(at macPath: String) {
        let url = URL(fileURLWithPath: macPath)
        let items = (try? FileManager.default.contentsOfDirectory(
            at: url,
            includingPropertiesForKeys: [.isDirectoryKey, .fileSizeKey, .contentModificationDateKey],
            options: [.skipsHiddenFiles]
        )) ?? []

        macFiles = items.compactMap { item in
            let values = try? item.resourceValues(forKeys: [.isDirectoryKey, .fileSizeKey, .contentModificationDateKey])
            let dateStr = values?.contentModificationDate.map { Self.dateFormatter.string(from: $0) } ?? ""
            return FileEntry(
                name: item.lastPathComponent,
                path: item.path,
                isDirectory: values?.isDirectory ?? false,
                byteSize: Int64(values?.fileSize ?? 0),
                modifiedAtText: dateStr,
                side: .mac
            )
        }.sorted { ($0.isDirectory ? 0 : 1, $0.name.lowercased()) < ($1.isDirectory ? 0 : 1, $1.name.lowercased()) }
    }

    func reloadPhoneFiles(
        monitor: USBConnectionMonitor,
        engine: FastTransferEngine,
        storageID: UInt32,
        parentID: UInt32,
        displayPath: String
    ) async {
        guard monitor.connectionState.isBrowsable else {
            phoneFiles = []
            return
        }
        phoneFiles = await engine.fetchPhoneFiles(
            storageID: storageID,
            parentID: parentID,
            displayPath: displayPath
        )
    }
}

struct DualPaneTransferView: View {
    let monitor: USBConnectionMonitor
    let engine: FastTransferEngine
    let bluetoothManager: BluetoothTransferManager
    let wifiServer: WiFiShareServer

    private static let lastMacPathDefaultsKey = "OrangeMTP.lastMacPath"

    @State private var selectedChannel: TransferChannelMode = .usb
    @State private var appearanceMode: AppAppearanceMode = DualPaneTransferView.loadInitialAppearanceMode()
    @State private var coordinator = DropCoordinator()
    @State private var macPath: String = DualPaneTransferView.loadInitialMacPath()
    @State private var phoneBreadcrumbs: [MTPBreadcrumb] = []
    @State private var currentStorageID: UInt32 = 0
    @State private var currentParentID: UInt32 = MTPSessionWorker.rootFolderID

    @State private var selectedMacIDs: Set<String> = []
    @State private var selectedPhoneIDs: Set<String> = []
    @State private var macAnchorID: String?
    @State private var phoneAnchorID: String?
    @State private var searchMac: String = ""
    @State private var searchPhone: String = ""

    @State private var newFolderSide: StorageSide?
    @State private var newFolderName: String = ""

    @State private var isDropTargetedOnMac = false
    @State private var isDropTargetedOnPhone = false
    @State private var copiedDebugNotice = false
    @State private var copiedWiFiURLNotice = false
    @State private var isUSBDebugExpanded = false
    @State private var isGuideExpanded = false

    private var isWaitingForPhoneConnection: Bool {
        switch monitor.connectionState {
        case .probing, .needsUnlockOrFileTransfer:
            return true
        default:
            return false
        }
    }

    private static func formatDuration(_ totalSeconds: Int) -> String {
        let safe = max(0, totalSeconds)
        return String(format: "%02d:%02d", safe / 60, safe % 60)
    }

    private var macFiles: [FileEntry] { coordinator.macFiles }
    private var phoneFiles: [FileEntry] { coordinator.phoneFiles }

    private static func loadInitialAppearanceMode() -> AppAppearanceMode {
        let raw = UserDefaults.standard.string(forKey: AppAppearanceMode.defaultsKey) ?? ""
        return AppAppearanceMode(rawValue: raw) ?? .system
    }

    private static func loadInitialMacPath() -> String {
        if let saved = UserDefaults.standard.string(forKey: lastMacPathDefaultsKey) {
            var isDir: ObjCBool = false
            if FileManager.default.fileExists(atPath: saved, isDirectory: &isDir), isDir.boolValue {
                return saved
            }
        }
        return FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Desktop").path
    }

    private var phoneDisplayTitle: String {
        monitor.connectedDevice?.displayName ?? "Phone"
    }

    private var phoneDisplayPath: String {
        if phoneBreadcrumbs.isEmpty { return "/" }
        return "/" + phoneBreadcrumbs.map(\\.name).joined(separator: "/")
    }

    private var filteredMacFiles: [FileEntry] {
        let q = searchMac.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !q.isEmpty else { return macFiles }
        return macFiles.filter { $0.name.localizedCaseInsensitiveContains(q) }
    }

    private var filteredPhoneFiles: [FileEntry] {
        let q = searchPhone.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !q.isEmpty else { return phoneFiles }
        return phoneFiles.filter { $0.name.localizedCaseInsensitiveContains(q) }
    }

    private var selectedMacEntries: [FileEntry] {
        filteredMacFiles.filter { selectedMacIDs.contains($0.id) }
    }

    private var selectedPhoneEntries: [FileEntry] {
        filteredPhoneFiles.filter { selectedPhoneIDs.contains($0.id) }
    }

    private var canCopyToPhone: Bool {
        guard !selectedMacEntries.isEmpty else { return false }
        switch selectedChannel {
        case .usb:
            return selectedPhoneEntries.isEmpty && monitor.connectionState.isBrowsable
        case .bluetooth:
            return bluetoothManager.selectedDevice != nil && !bluetoothManager.isSending
        case .wifi:
            return true
        }
    }

    private var canCopyToMac: Bool {
        switch selectedChannel {
        case .usb:
            return !selectedPhoneEntries.isEmpty && selectedMacEntries.isEmpty && monitor.connectionState.isBrowsable
        case .bluetooth, .wifi:
            return false
        }
    }

    private var channelStatusSummary: String {
        switch selectedChannel {
        case .usb:
            return monitor.connectionState.statusText
        case .bluetooth:
            return bluetoothManager.selectedDevice.map { "Bluetooth · \\($0.name)" } ?? "Bluetooth 기기 선택 대기"
        case .wifi:
            return wifiServer.isRunning ? "Wi-Fi 서버 실행 중" : "Wi-Fi 서버 중지됨"
        }
    }

    private var channelInstructionText: String {
        switch selectedChannel {
        case .usb:
            return "Shift 클릭으로 여러 파일·폴더를 선택해 화살표로 복사하거나, 좌우 패널로 직접 드래그 앤 드롭하세요."
        case .bluetooth:
            return "Mac에서 페어링된 휴대폰으로 파일을 보냅니다. (Mac → 휴대폰 전송 전용 · 휴대폰 → Mac은 USB/Wi-Fi 이용)"
        case .wifi:
            return "같은 Wi-Fi에 연결된 휴대폰 브라우저로 앱 설치 없이 양방향 전송하세요. (업로드는 왼쪽 현재 Mac 폴더에 저장)"
        }
    }

    private var channelTargetSummary: String {
        switch selectedChannel {
        case .usb:
            return "대상 기기: \\(phoneDisplayTitle)"
        case .bluetooth:
            return "대상 기기: \\(bluetoothManager.selectedDevice?.name ?? "선택 안 됨")"
        case .wifi:
            return wifiServer.serverURLString ?? "Wi-Fi 주소 대기 중"
        }
    }

    var body: some View {
        VStack(spacing: 0) {
            topHeaderBar
            Divider()

            VStack(spacing: 12) {
                HStack(spacing: 12) {
                    Picker("연결 방식", selection: $selectedChannel) {
                        ForEach(TransferChannelMode.allCases) { mode in
                            Text(mode.rawValue).tag(mode)
                        }
                    }
                    .pickerStyle(.segmented)
                    .labelsHidden()
                    .frame(width: 250)

                    Text(channelInstructionText)
                        .font(.system(size: 12))
                        .foregroundStyle(.secondary)
                        .lineLimit(1)

                    Spacer()

                    Text(channelTargetSummary)
                        .font(.system(size: 12, weight: .medium, design: selectedChannel == .wifi ? .monospaced : .default))
                        .foregroundStyle(.primary)
                }

                HStack(spacing: 12) {
                    macPaneView
                    centerCopyButtons
                    rightPaneView
                }

                if !engine.tasks.isEmpty {
                    transferQueueView
                }

                collapsibleGuideSection

                HStack {
                    Spacer()
                    Text("Ver 1.5.0")
                        .font(.system(size: 11, weight: .medium, design: .monospaced))
                        .foregroundStyle(.secondary)
                }
            }
            .padding(16)
        }
        .background(Color(nsColor: .windowBackgroundColor))
        .task {
            AppDelegate.applyAppearance(appearanceMode)
            reloadMacFiles()
            wifiServer.setUploadFolder(macPath) {
                reloadMacFiles()
            }
            if monitor.connectionState.isBrowsable {
                await initializePhoneRoot()
            }
        }
        .onChange(of: macPath) { _, newPath in
            UserDefaults.standard.set(newPath, forKey: Self.lastMacPathDefaultsKey)
            wifiServer.setUploadFolder(newPath) {
                reloadMacFiles()
            }
        }
        .onChange(of: selectedChannel) { _, newMode in
            switch newMode {
            case .usb:
                break
            case .bluetooth:
                bluetoothManager.refreshPairedDevices()
            case .wifi:
                wifiServer.setUploadFolder(macPath) {
                    reloadMacFiles()
                }
                if !wifiServer.isRunning {
                    wifiServer.startServer()
                } else {
                    wifiServer.refreshNetworkInfo()
                }
            }
        }
        .onChange(of: monitor.connectionState) { _, newState in
            if newState.isBrowsable {
                Task { await initializePhoneRoot() }
            } else {
                coordinator.phoneFiles = []
                phoneBreadcrumbs = []
            }
        }
    }

    private static func loadTitleLogoImage() -> NSImage? {
        for candidate in ["TitleLogo", "BrandIcon"] {
            if let path = Bundle.main.path(forResource: candidate, ofType: "png"),
               let img = NSImage(contentsOfFile: path) {
                return img
            }
            let fallbackPath = URL(fileURLWithPath: Bundle.main.bundlePath)
                .appendingPathComponent("Contents/Resources/\\(candidate).png").path
            if FileManager.default.fileExists(atPath: fallbackPath),
               let img = NSImage(contentsOfFile: fallbackPath) {
                return img
            }
        }
        return nil
    }

    private var isChannelConnected: Bool {
        switch selectedChannel {
        case .usb:
            return monitor.connectionState.isBrowsable
        case .bluetooth:
            return bluetoothManager.selectedDevice != nil
        case .wifi:
            return wifiServer.isRunning
        }
    }

    private var topHeaderBar: some View {
        HStack(spacing: 10) {
            if let titleLogo = Self.loadTitleLogoImage() {
                Image(nsImage: titleLogo)
                    .resizable()
                    .interpolation(.high)
                    .aspectRatio(contentMode: .fit)
                    .frame(height: 18)
                    .focusable(false)
                    .accessibilityLabel("Zestiva MTP")
            } else {
                Text("Zestiva MTP")
                    .font(.system(size: 15, weight: .bold))
            }

            Spacer()

            HStack(spacing: 6) {
                Circle()
                    .fill(isChannelConnected ? Color.green : Color.orange)
                    .frame(width: 7, height: 7)
                Text(channelStatusSummary)
                    .font(.system(size: 12, weight: .medium))
                    .foregroundStyle(isChannelConnected ? Color.primary : Color.secondary)
                    .lineLimit(1)
            }
            .padding(.horizontal, 9)
            .padding(.vertical, 4)
            .background(Color(nsColor: .textBackgroundColor))
            .clipShape(RoundedRectangle(cornerRadius: 6))
            .overlay(
                RoundedRectangle(cornerRadius: 6)
                    .stroke(Color(nsColor: .separatorColor), lineWidth: 1)
            )

            Menu {
                ForEach(AppAppearanceMode.allCases) { mode in
                    Button {
                        appearanceMode = mode
                        UserDefaults.standard.set(mode.rawValue, forKey: AppAppearanceMode.defaultsKey)
                        AppDelegate.applyAppearance(mode)
                    } label: {
                        HStack {
                            Label(mode.rawValue, systemImage: mode.symbolName)
                            if appearanceMode == mode {
                                Image(systemName: "checkmark")
                            }
                        }
                    }
                }
            } label: {
                Label(appearanceMode.rawValue, systemImage: appearanceMode.symbolName)
                    .font(.system(size: 11.5, weight: .medium))
            }
            .menuStyle(.borderlessButton)
            .fixedSize()
            .padding(.horizontal, 8)
            .padding(.vertical, 4)
            .background(Color(nsColor: .textBackgroundColor))
            .clipShape(RoundedRectangle(cornerRadius: 6))
            .overlay(
                RoundedRectangle(cornerRadius: 6)
                    .stroke(Color(nsColor: .separatorColor), lineWidth: 1)
            )
            .help("화면 테마 선택 (시스템 / 라이트 / 다크)")
        }
        .padding(.horizontal, 16)
        .frame(height: 40)
        .background(Color(nsColor: .controlBackgroundColor))
    }

    @ViewBuilder
    private var rightPaneView: some View {
        switch selectedChannel {
        case .usb:
            phonePaneView
        case .bluetooth:
            bluetoothPaneView
        case .wifi:
            wifiPaneView
        }
    }

    private var macPaneView: some View {
        VStack(spacing: 0) {
            HStack(spacing: 8) {
                Image(systemName: "laptopcomputer")
                    .foregroundStyle(.primary)
                Text("Mac 로컬")
                    .font(.system(size: 13, weight: .semibold))
                Text("·")
                    .foregroundStyle(.secondary)
                Text(macPath)
                    .font(.system(size: 11, design: .monospaced))
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
                    .truncationMode(.head)

                Spacer()

                Button {
                    openMacFolderPicker()
                } label: {
                    Label("폴더 열기", systemImage: "folder")
                        .font(.system(size: 11, weight: .medium))
                }
                .buttonStyle(.bordered)
                .controlSize(.small)

                Button {
                    newFolderSide = .mac
                    newFolderName = ""
                } label: {
                    Image(systemName: "folder.badge.plus")
                }
                .buttonStyle(.bordered)
                .controlSize(.small)
                .help("새 폴더 만들기")

                if !selectedMacIDs.isEmpty {
                    Button {
                        deleteSelectedMacItems()
                    } label: {
                        Image(systemName: "trash")
                            .foregroundStyle(.red)
                    }
                    .buttonStyle(.bordered)
                    .controlSize(.small)
                    .help("선택 항목 휴지통으로 이동")
                }
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 9)

            Divider()

            HStack(spacing: 8) {
                Button {
                    navigateUpMac()
                } label: {
                    Label("상위", systemImage: "arrow.left")
                        .font(.system(size: 11, weight: .medium))
                }
                .buttonStyle(.plain)
                .disabled(macPath == "/")

                Text(selectedMacIDs.isEmpty ? "\\(filteredMacFiles.count)개 항목" : "\\(filteredMacFiles.count)개 항목 · \\(selectedMacIDs.count)개 선택")
                    .font(.system(size: 11))
                    .foregroundStyle(.secondary)
                    .monospacedDigit()

                Spacer()

                TextField("검색...", text: $searchMac)
                    .textFieldStyle(.roundedBorder)
                    .controlSize(.small)
                    .frame(width: 130)
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 6)
            .background(Color(nsColor: .controlBackgroundColor).opacity(0.6))

            if newFolderSide == .mac {
                newFolderInputBar(for: .mac)
            }

            Divider()

            fileRowsScrollView(
                files: filteredMacFiles,
                selectedIDs: $selectedMacIDs,
                side: .mac
            )
        }
        .background(Color(nsColor: .textBackgroundColor))
        .clipShape(RoundedRectangle(cornerRadius: 10))
        .overlay(
            RoundedRectangle(cornerRadius: 10)
                .stroke(isDropTargetedOnMac ? Color.orange : Color(nsColor: .separatorColor), lineWidth: isDropTargetedOnMac ? 2 : 1)
        )
        .onDrop(of: [.fileURL, .utf8PlainText], isTargeted: $isDropTargetedOnMac) { providers in
            handleDrop(providers: providers, targetSide: .mac)
        }
    }

    private var centerCopyButtons: some View {
        VStack(spacing: 10) {
            Button {
                copySelectedToPhone()
            } label: {
                Image(systemName: "arrow.right")
                    .font(.system(size: 13, weight: .bold))
                    .foregroundStyle(canCopyToPhone ? Color.white : Color.secondary.opacity(0.45))
                    .frame(width: 34, height: 34)
                    .background(canCopyToPhone ? Color.orange : Color(nsColor: .quaternaryLabelColor).opacity(0.25))
                    .clipShape(RoundedRectangle(cornerRadius: 8))
            }
            .buttonStyle(.plain)
            .disabled(!canCopyToPhone)
            .help(selectedChannel == .wifi ? "선택한 Mac 파일을 Wi-Fi 공유 목록에 추가" : "선택한 Mac 파일을 \\(phoneDisplayTitle)(으)로 전송")

            Button {
                copySelectedToMac()
            } label: {
                Image(systemName: "arrow.left")
                    .font(.system(size: 13, weight: .bold))
                    .foregroundStyle(canCopyToMac ? Color.white : Color.secondary.opacity(0.45))
                    .frame(width: 34, height: 34)
                    .background(canCopyToMac ? Color.orange : Color(nsColor: .quaternaryLabelColor).opacity(0.25))
                    .clipShape(RoundedRectangle(cornerRadius: 8))
            }
            .buttonStyle(.plain)
            .disabled(!canCopyToMac)
            .help(selectedChannel == .bluetooth
                ? "Bluetooth에서는 Mac → 휴대폰 전송만 지원합니다 (휴대폰 → Mac은 USB 또는 Wi-Fi 탭 이용)"
                : (selectedChannel == .wifi
                    ? "휴대폰 브라우저의 [Mac 폴더로 업로드]를 통해 왼쪽 Mac 폴더로 바로 저장할 수 있습니다"
                    : "선택한 \\(phoneDisplayTitle) 파일을 Mac으로 복사"))
        }
    }

    private var bluetoothPaneView: some View {
        VStack(spacing: 0) {
            HStack(spacing: 8) {
                Image(systemName: "dot.radiowaves.left.and.right")
                    .foregroundStyle(.orange)
                Text("Bluetooth 전송")
                    .font(.system(size: 13, weight: .semibold))
                Text("· Mac → 휴대폰 전용")
                    .font(.system(size: 11))
                    .foregroundStyle(.secondary)

                Spacer()

                Button("Bluetooth 설정") {
                    if let url = URL(string: "x-apple.systempreferences:com.apple.BluetoothSettings") {
                        NSWorkspace.shared.open(url)
                    }
                }
                .buttonStyle(.bordered)
                .controlSize(.small)

                Button("시스템 교환 앱") {
                    let appURL = URL(fileURLWithPath: "/System/Applications/Utilities/Bluetooth File Exchange.app")
                    if FileManager.default.fileExists(atPath: appURL.path) {
                        NSWorkspace.shared.open(appURL)
                    }
                }
                .buttonStyle(.bordered)
                .controlSize(.small)
                .help("macOS 기본 Bluetooth 파일 교환 앱 열기")
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 9)

            Divider()

            HStack(spacing: 8) {
                Text(bluetoothManager.statusMessage)
                    .font(.system(size: 11))
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
                Spacer()
                Button("기기 새로고침") {
                    bluetoothManager.refreshPairedDevices()
                }
                .buttonStyle(.plain)
                .font(.system(size: 11, weight: .medium))
                .foregroundStyle(.orange)
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 6)
            .background(Color(nsColor: .controlBackgroundColor).opacity(0.6))

            Divider()

            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    VStack(alignment: .leading, spacing: 6) {
                        Text("페어링된 기기 선택")
                            .font(.system(size: 12, weight: .semibold))

                        if bluetoothManager.pairedDevices.isEmpty {
                            HStack(spacing: 8) {
                                Image(systemName: "exclamationmark.circle")
                                    .foregroundStyle(.orange)
                                Text("페어링된 기기가 없습니다. [Bluetooth 설정]에서 휴대폰을 먼저 페어링한 뒤 [기기 새로고침]을 눌러주세요.")
                                    .font(.system(size: 11))
                                    .foregroundStyle(.secondary)
                            }
                            .padding(10)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .background(Color(nsColor: .controlBackgroundColor))
                            .clipShape(RoundedRectangle(cornerRadius: 8))
                        } else {
                            VStack(spacing: 0) {
                                ForEach(bluetoothManager.pairedDevices) { dev in
                                    let isSelected = bluetoothManager.selectedDeviceAddress == dev.addressString
                                    HStack(spacing: 8) {
                                        Image(systemName: isSelected ? "checkmark.circle.fill" : "circle")
                                            .foregroundStyle(isSelected ? Color.orange : Color.secondary)
                                        VStack(alignment: .leading, spacing: 2) {
                                            Text(dev.name)
                                                .font(.system(size: 12, weight: .medium))
                                            Text(dev.addressString)
                                                .font(.system(size: 10.5, design: .monospaced))
                                                .foregroundStyle(.secondary)
                                        }
                                        Spacer()
                                        Text(dev.supportsObjectPush ? "파일 전송(OPP) 지원" : "페어링됨")
                                            .font(.system(size: 10.5))
                                            .foregroundStyle(dev.supportsObjectPush ? Color.green : Color.secondary)
                                    }
                                    .padding(.horizontal, 10)
                                    .padding(.vertical, 7)
                                    .background(isSelected ? Color.orange.opacity(0.14) : Color.clear)
                                    .contentShape(Rectangle())
                                    .onTapGesture {
                                        bluetoothManager.selectedDeviceAddress = dev.addressString
                                    }
                                    Divider()
                                }
                            }
                            .clipShape(RoundedRectangle(cornerRadius: 8))
                            .overlay(
                                RoundedRectangle(cornerRadius: 8)
                                    .stroke(Color(nsColor: .separatorColor), lineWidth: 1)
                            )
                        }
                    }

                    VStack(spacing: 8) {
                        Image(systemName: "arrow.down.doc")
                            .font(.system(size: 24))
                            .foregroundStyle(.orange)
                        Text("여기로 Mac 파일을 드래그하거나 왼쪽에서 선택 후 [→] 버튼을 누르세요")
                            .font(.system(size: 12, weight: .medium))
                            .multilineTextAlignment(.center)
                        Text("전송이 시작되면 휴대폰 화면 상단 알림에서 [수락]을 눌러주세요. 수신 파일은 휴대폰 Download 또는 Bluetooth 폴더에 저장됩니다.")
                            .font(.system(size: 11))
                            .foregroundStyle(.secondary)
                            .multilineTextAlignment(.center)
                    }
                    .frame(maxWidth: .infinity)
                    .padding(16)
                    .background(isDropTargetedOnPhone ? Color.orange.opacity(0.12) : Color(nsColor: .controlBackgroundColor).opacity(0.6))
                    .clipShape(RoundedRectangle(cornerRadius: 8))
                    .overlay(
                        RoundedRectangle(cornerRadius: 8)
                            .strokeBorder(style: StrokeStyle(lineWidth: 1, dash: [5, 4]))
                            .foregroundStyle(isDropTargetedOnPhone ? Color.orange : Color(nsColor: .separatorColor))
                    )

                    if let err = bluetoothManager.lastError {
                        Text(err)
                            .font(.system(size: 11))
                            .foregroundStyle(.red)
                    }

                    if !bluetoothManager.sentLogs.isEmpty {
                        VStack(alignment: .leading, spacing: 6) {
                            Text("최근 Bluetooth 전송 기록")
                                .font(.system(size: 12, weight: .semibold))
                            ForEach(bluetoothManager.sentLogs.prefix(8)) { log in
                                HStack(spacing: 8) {
                                    Text(log.fileName)
                                        .font(.system(size: 11.5, weight: .medium))
                                        .lineLimit(1)
                                    Text("→ \\(log.deviceName)")
                                        .font(.system(size: 11))
                                        .foregroundStyle(.secondary)
                                        .lineLimit(1)
                                    Spacer()
                                    Text(log.statusText)
                                        .font(.system(size: 11))
                                        .foregroundStyle(log.isSuccess ? Color.green : Color.red)
                                    Text(log.sentAtText)
                                        .font(.system(size: 10.5, design: .monospaced))
                                        .foregroundStyle(.secondary)
                                }
                                .padding(.vertical, 3)
                                Divider()
                            }
                        }
                    }
                }
                .padding(12)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
        .background(Color(nsColor: .textBackgroundColor))
        .clipShape(RoundedRectangle(cornerRadius: 10))
        .overlay(
            RoundedRectangle(cornerRadius: 10)
                .stroke(isDropTargetedOnPhone ? Color.orange : Color(nsColor: .separatorColor), lineWidth: isDropTargetedOnPhone ? 2 : 1)
        )
        .onDrop(of: [.fileURL, .utf8PlainText], isTargeted: $isDropTargetedOnPhone) { providers in
            handleDrop(providers: providers, targetSide: .phone)
        }
    }

    private var wifiPaneView: some View {
        VStack(spacing: 0) {
            HStack(spacing: 8) {
                Image(systemName: "wifi")
                    .foregroundStyle(.orange)
                Text("Wi-Fi 무선 전송")
                    .font(.system(size: 13, weight: .semibold))
                Text("· 휴대폰 앱 무설치")
                    .font(.system(size: 11))
                    .foregroundStyle(.secondary)

                Spacer()

                Button(copiedWiFiURLNotice ? "주소 복사됨" : "주소 복사") {
                    if let urlStr = wifiServer.serverURLString {
                        NSPasteboard.general.clearContents()
                        NSPasteboard.general.setString(urlStr, forType: .string)
                        copiedWiFiURLNotice = true
                        Task {
                            try? await Task.sleep(for: .seconds(1.5))
                            copiedWiFiURLNotice = false
                        }
                    }
                }
                .buttonStyle(.bordered)
                .controlSize(.small)
                .disabled(wifiServer.serverURLString == nil)

                Button(wifiServer.isRunning ? "서버 중지" : "서버 시작") {
                    if wifiServer.isRunning {
                        wifiServer.stopServer()
                    } else {
                        wifiServer.startServer()
                    }
                }
                .buttonStyle(.borderedProminent)
                .tint(wifiServer.isRunning ? .gray : .orange)
                .controlSize(.small)
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 9)

            Divider()

            HStack(spacing: 8) {
                Text(wifiServer.lastReceivedMessage ?? "휴대폰에서 올린 파일은 왼쪽 현재 폴더(\\(URL(fileURLWithPath: macPath).lastPathComponent))에 저장됩니다.")
                    .font(.system(size: 11))
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
                Spacer()
                if wifiServer.availableIPAddresses.count > 1 {
                    Menu("IP 변경") {
                        ForEach(wifiServer.availableIPAddresses) { iface in
                            Button {
                                wifiServer.selectIPAddress(iface.ipAddress)
                            } label: {
                                HStack {
                                    Text(iface.displayLabel)
                                    if wifiServer.localIPAddress == iface.ipAddress {
                                        Image(systemName: "checkmark")
                                    }
                                }
                            }
                        }
                    }
                    .menuStyle(.borderlessButton)
                    .fixedSize()
                    .font(.system(size: 11, weight: .medium))
                }
                Button {
                    wifiServer.refreshNetworkInfo()
                } label: {
                    Image(systemName: "arrow.clockwise")
                        .font(.system(size: 11))
                }
                .buttonStyle(.plain)
                .foregroundStyle(.secondary)
                .help("네트워크 IP 및 QR 코드 다시 확인")

                if !wifiServer.sharedFiles.isEmpty {
                    Button("공유 비우기") {
                        wifiServer.clearSharedFiles()
                    }
                    .buttonStyle(.plain)
                    .font(.system(size: 11, weight: .medium))
                    .foregroundStyle(.orange)
                }
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 6)
            .background(Color(nsColor: .controlBackgroundColor).opacity(0.6))

            Divider()

            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    HStack(spacing: 14) {
                        if let qr = wifiServer.qrCodeImage {
                            Image(nsImage: qr)
                                .resizable()
                                .interpolation(.none)
                                .frame(width: 112, height: 112)
                                .padding(10)
                                .background(Color.white)
                                .clipShape(RoundedRectangle(cornerRadius: 8))
                                .overlay(
                                    RoundedRectangle(cornerRadius: 8)
                                        .stroke(Color.black.opacity(0.12), lineWidth: 1)
                                )
                        } else {
                            RoundedRectangle(cornerRadius: 8)
                                .fill(Color(nsColor: .controlBackgroundColor))
                                .frame(width: 132, height: 132)
                                .overlay(
                                    Image(systemName: "qrcode")
                                        .font(.system(size: 36))
                                        .foregroundStyle(.secondary)
                                )
                        }

                        VStack(alignment: .leading, spacing: 6) {
                            Text(wifiServer.isRunning ? "휴대폰 카메라로 QR 코드를 스캔하세요" : "서버가 중지되어 있습니다")
                                .font(.system(size: 13, weight: .semibold))
                            if let urlStr = wifiServer.serverURLString {
                                Text(urlStr)
                                    .font(.system(size: 13, weight: .bold, design: .monospaced))
                                    .foregroundStyle(.orange)
                                    .textSelection(.enabled)
                            } else {
                                Text("Wi-Fi 연결 상태를 확인하거나 [서버 시작]을 눌러주세요.")
                                    .font(.system(size: 11.5))
                                    .foregroundStyle(.secondary)
                            }
                            VStack(alignment: .leading, spacing: 2) {
                                Text("• 같은 Wi-Fi(공유기/AP)에 연결된 휴대폰 브라우저에서 바로 열립니다.")
                                Text("• 휴대폰 → Mac 업로드는 브라우저에서, Mac → 휴대폰은 아래 공유 목록에서 내려받습니다.")
                            }
                            .font(.system(size: 11))
                            .foregroundStyle(.secondary)
                            .fixedSize(horizontal: false, vertical: true)
                            if let err = wifiServer.lastError {
                                Text(err)
                                    .font(.system(size: 11))
                                    .foregroundStyle(.red)
                            }
                        }
                        Spacer()
                    }
                    .padding(10)
                    .background(Color(nsColor: .controlBackgroundColor).opacity(0.6))
                    .clipShape(RoundedRectangle(cornerRadius: 8))

                    VStack(alignment: .leading, spacing: 4) {
                        Text("QR 스캔 후 Chrome 설정/연결 문제가 뜰 때 해결 방법")
                            .font(.system(size: 11.5, weight: .semibold))
                            .foregroundStyle(.orange)
                        Text("1. 휴대폰에서 Chrome 설정 화면으로만 열리면 [삼성 인터넷] 앱이나 Chrome 주소창에 위 http://... 주소를 직접 입력해 보세요.")
                        Text("2. Mac에서 '로컬 네트워크 허용' 팝업이 뜨면 [허용]을 누르고, [시스템 설정 → 네트워크 → 방화벽 → 옵션]에서도 Zestiva MTP 허용을 확인하세요.")
                        Text("3. 사내/공용 Wi-Fi는 기기 간 연결을 차단할 수 있으니 가정용 공유기 또는 같은 AP인지 확인하세요. (VPN 켜짐 시 일시 해제)")
                    }
                    .font(.system(size: 11))
                    .foregroundStyle(.secondary)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(10)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Color.orange.opacity(0.08))
                    .clipShape(RoundedRectangle(cornerRadius: 8))

                    VStack(alignment: .leading, spacing: 6) {
                        HStack {
                            Text("Mac → 휴대폰 공유 대기열 (\\(wifiServer.sharedFiles.count)개)")
                                .font(.system(size: 12, weight: .semibold))
                            Spacer()
                            Text("왼쪽 파일 선택 후 [→] 또는 여기로 드래그")
                                .font(.system(size: 11))
                                .foregroundStyle(.secondary)
                        }

                        if wifiServer.sharedFiles.isEmpty {
                            Text("아직 공유된 Mac 파일이 없습니다. 왼쪽 Mac 로컬 패널에서 파일·폴더를 선택해 [→] 버튼을 누르거나 이 영역으로 드래그하세요.")
                                .font(.system(size: 11.5))
                                .foregroundStyle(.secondary)
                                .padding(16)
                                .frame(maxWidth: .infinity)
                                .background(isDropTargetedOnPhone ? Color.orange.opacity(0.12) : Color(nsColor: .controlBackgroundColor).opacity(0.4))
                                .clipShape(RoundedRectangle(cornerRadius: 8))
                                .overlay(
                                    RoundedRectangle(cornerRadius: 8)
                                        .strokeBorder(style: StrokeStyle(lineWidth: 1, dash: [5, 4]))
                                        .foregroundStyle(isDropTargetedOnPhone ? Color.orange : Color(nsColor: .separatorColor))
                                )
                        } else {
                            VStack(spacing: 0) {
                                ForEach(wifiServer.sharedFiles) { item in
                                    HStack(spacing: 8) {
                                        Image(systemName: "doc.fill")
                                            .foregroundStyle(.orange)
                                        Text(item.name)
                                            .font(.system(size: 12, weight: .medium))
                                            .lineLimit(1)
                                        Spacer()
                                        Text(item.formattedSize)
                                            .font(.system(size: 11, design: .monospaced))
                                            .foregroundStyle(.secondary)
                                        if item.downloadCount > 0 {
                                            Text("다운로드 \\(item.downloadCount)회")
                                                .font(.system(size: 10.5))
                                                .foregroundStyle(.green)
                                        }
                                        Button {
                                            wifiServer.removeSharedFile(id: item.id)
                                        } label: {
                                            Image(systemName: "xmark.circle.fill")
                                                .foregroundStyle(.secondary)
                                        }
                                        .buttonStyle(.plain)
                                    }
                                    .padding(.horizontal, 10)
                                    .padding(.vertical, 7)
                                    Divider()
                                }
                            }
                            .clipShape(RoundedRectangle(cornerRadius: 8))
                            .overlay(
                                RoundedRectangle(cornerRadius: 8)
                                    .stroke(Color(nsColor: .separatorColor), lineWidth: 1)
                            )
                        }
                    }
                }
                .padding(12)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
        .background(Color(nsColor: .textBackgroundColor))
        .clipShape(RoundedRectangle(cornerRadius: 10))
        .overlay(
            RoundedRectangle(cornerRadius: 10)
                .stroke(isDropTargetedOnPhone ? Color.orange : Color(nsColor: .separatorColor), lineWidth: isDropTargetedOnPhone ? 2 : 1)
        )
        .onDrop(of: [.fileURL, .utf8PlainText], isTargeted: $isDropTargetedOnPhone) { providers in
            handleDrop(providers: providers, targetSide: .phone)
        }
    }

    private var phonePaneView: some View {
        VStack(spacing: 0) {
            HStack(spacing: 8) {
                Image(systemName: "iphone")
                    .foregroundStyle(.orange)
                Text(phoneDisplayTitle)
                    .font(.system(size: 13, weight: .semibold))
                    .lineLimit(1)
                Text("·")
                    .foregroundStyle(.secondary)
                Text(phoneDisplayPath)
                    .font(.system(size: 11, design: .monospaced))
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
                    .truncationMode(.head)

                Spacer()

                Button("Download") {
                    Task { await jumpToRootFolder(named: "Download") }
                }
                .buttonStyle(.bordered)
                .controlSize(.small)
                .disabled(!monitor.connectionState.isBrowsable)

                Button("DCIM") {
                    Task { await jumpToRootFolder(named: "DCIM") }
                }
                .buttonStyle(.bordered)
                .controlSize(.small)
                .disabled(!monitor.connectionState.isBrowsable)

                Button {
                    newFolderSide = .phone
                    newFolderName = ""
                } label: {
                    Image(systemName: "folder.badge.plus")
                }
                .buttonStyle(.bordered)
                .controlSize(.small)
                .disabled(!monitor.connectionState.isBrowsable)
                .help("새 폴더 만들기")

                if !selectedPhoneIDs.isEmpty {
                    Button {
                        deleteSelectedPhoneItems()
                    } label: {
                        Image(systemName: "trash")
                            .foregroundStyle(.red)
                    }
                    .buttonStyle(.bordered)
                    .controlSize(.small)
                    .disabled(!monitor.connectionState.isBrowsable)
                    .help("선택 항목 삭제")
                }

                Button {
                    Task {
                        await monitor.probeDevices()
                        if monitor.connectionState.isBrowsable {
                            await reloadPhoneFiles()
                        }
                    }
                } label: {
                    Image(systemName: "arrow.clockwise")
                }
                .buttonStyle(.bordered)
                .controlSize(.small)
                .help("USB 기기 및 폴더 목록 다시 확인")
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 9)

            Divider()

            HStack(spacing: 8) {
                Button {
                    navigateUpPhone()
                } label: {
                    Label("상위", systemImage: "arrow.left")
                        .font(.system(size: 11, weight: .medium))
                }
                .buttonStyle(.plain)
                .disabled(!monitor.connectionState.isBrowsable || phoneBreadcrumbs.count <= 1)

                Text(selectedPhoneIDs.isEmpty ? "\\(filteredPhoneFiles.count)개 항목" : "\\(filteredPhoneFiles.count)개 항목 · \\(selectedPhoneIDs.count)개 선택")
                    .font(.system(size: 11))
                    .foregroundStyle(.secondary)
                    .monospacedDigit()

                Spacer()

                TextField("검색...", text: $searchPhone)
                    .textFieldStyle(.roundedBorder)
                    .controlSize(.small)
                    .frame(width: 130)
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 6)
            .background(Color(nsColor: .controlBackgroundColor).opacity(0.6))

            if newFolderSide == .phone {
                newFolderInputBar(for: .phone)
            }

            Divider()

            if monitor.connectionState.isBrowsable {
                fileRowsScrollView(
                    files: filteredPhoneFiles,
                    selectedIDs: $selectedPhoneIDs,
                    side: .phone
                )
            } else {
                phoneSetupNoticeView
            }
        }
        .background(Color(nsColor: .textBackgroundColor))
        .clipShape(RoundedRectangle(cornerRadius: 10))
        .overlay(
            RoundedRectangle(cornerRadius: 10)
                .stroke(isDropTargetedOnPhone ? Color.orange : Color(nsColor: .separatorColor), lineWidth: isDropTargetedOnPhone ? 2 : 1)
        )
        .onDrop(of: [.fileURL, .utf8PlainText], isTargeted: $isDropTargetedOnPhone) { providers in
            handleDrop(providers: providers, targetSide: .phone)
        }
    }

    private func newFolderInputBar(for side: StorageSide) -> some View {
        HStack(spacing: 8) {
            TextField("새 폴더 이름 입력 후 Enter", text: $newFolderName)
                .textFieldStyle(.roundedBorder)
                .controlSize(.small)
                .onSubmit {
                    createFolder(side: side)
                }
            Button("생성") {
                createFolder(side: side)
            }
            .buttonStyle(.borderedProminent)
            .tint(.orange)
            .controlSize(.small)
            Button("취소") {
                newFolderSide = nil
                newFolderName = ""
            }
            .buttonStyle(.bordered)
            .controlSize(.small)
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 6)
        .background(Color.orange.opacity(0.08))
    }

    private func fileRowsScrollView(
        files: [FileEntry],
        selectedIDs: Binding<Set<String>>,
        side: StorageSide
    ) -> some View {
        ScrollView {
            LazyVStack(spacing: 1) {
                if files.isEmpty {
                    VStack(spacing: 6) {
                        Image(systemName: side == .phone && engine.lastPhoneError != nil ? "exclamationmark.triangle" : "tray")
                            .font(.system(size: 24))
                            .foregroundStyle(side == .phone && engine.lastPhoneError != nil ? Color.orange : Color.secondary.opacity(0.5))
                        if side == .phone, let err = engine.lastPhoneError {
                            Text("폴더를 불러오지 못했습니다")
                                .font(.system(size: 12, weight: .semibold))
                            Text(err)
                                .font(.system(size: 11, design: .monospaced))
                                .foregroundStyle(.secondary)
                                .multilineTextAlignment(.center)
                                .padding(.horizontal, 20)
                        } else {
                            Text("폴더가 비어 있습니다")
                                .font(.system(size: 12, weight: .medium))
                                .foregroundStyle(.secondary)
                        }
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 80)
                } else {
                    ForEach(files) { file in
                        let isSelected = selectedIDs.wrappedValue.contains(file.id)
                        HStack(spacing: 10) {
                            Image(systemName: file.isDirectory ? "folder.fill" : "doc.fill")
                                .foregroundStyle(file.isDirectory ? Color.orange : Color.secondary)
                                .frame(width: 16)

                            Text(file.name)
                                .font(.system(size: 12, weight: .medium))
                                .lineLimit(1)

                            Spacer()

                            Text(file.modifiedAtText)
                                .font(.system(size: 11, design: .monospaced))
                                .foregroundStyle(.secondary)
                                .lineLimit(1)
                                .frame(width: 124, alignment: .trailing)

                            Text(file.formattedSize)
                                .font(.system(size: 11, design: .monospaced))
                                .foregroundStyle(.secondary)
                                .lineLimit(1)
                                .frame(width: 72, alignment: .trailing)

                            if file.isDirectory {
                                Image(systemName: "chevron.right")
                                    .font(.system(size: 10))
                                    .foregroundStyle(.tertiary)
                            }
                        }
                        .padding(.horizontal, 10)
                        .padding(.vertical, 7)
                        .background(
                            isSelected ? Color.orange.opacity(0.22) : Color.clear,
                            in: RoundedRectangle(cornerRadius: 6)
                        )
                        .contentShape(Rectangle())
                        .onTapGesture(count: 2) {
                            if file.isDirectory {
                                if side == .mac {
                                    macPath = file.path
                                    selectedMacIDs.removeAll()
                                    macAnchorID = nil
                                    reloadMacFiles()
                                } else {
                                    phoneBreadcrumbs.append(
                                        MTPBreadcrumb(name: file.name, objectID: file.mtpObjectID, storageID: file.mtpStorageID)
                                    )
                                    currentStorageID = file.mtpStorageID
                                    currentParentID = file.mtpObjectID
                                    selectedPhoneIDs.removeAll()
                                    phoneAnchorID = nil
                                    Task { await reloadPhoneFiles() }
                                }
                            }
                        }
                        .onTapGesture(count: 1) {
                            handleSelectionClick(file: file, in: files, side: side)
                        }
                        .draggable(makeDragPayload(for: file, side: side))
                    }
                }
            }
            .padding(.horizontal, 6)
            .padding(.vertical, 4)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    private var phoneSetupNoticeView: some View {
        VStack(spacing: 12) {
            if isWaitingForPhoneConnection {
                Image(systemName: "cable.connector")
                    .font(.system(size: 28))
                    .foregroundStyle(.orange)
                    .symbolEffect(.pulse)

                HStack(spacing: 8) {
                    ProgressView()
                        .controlSize(.small)
                    Text("연결 중입니다. 잠시 기다려주세요")
                        .font(.system(size: 14, weight: .semibold))
                }

                if let startDate = monitor.waitStartedAt {
                    TimelineView(.periodic(from: startDate, by: 1.0)) { context in
                        let elapsed = max(0, Int(context.date.timeIntervalSince(startDate)))
                        VStack(spacing: 4) {
                            Text("\\(phoneDisplayTitle) · \\(Self.formatDuration(elapsed))")
                                .font(.system(size: 13, weight: .semibold, design: .monospaced))
                                .foregroundStyle(.orange)
                                .monospacedDigit()

                            if monitor.isProbeRunning, let probeStart = monitor.currentProbeStartedAt {
                                let probeElapsed = max(0, Int(context.date.timeIntervalSince(probeStart)))
                                Text("현재 시도 #\\(monitor.probeAttemptCount) 응답 대기: \\(probeElapsed)초")
                                    .font(.system(size: 11, design: .monospaced))
                                    .foregroundStyle(.secondary)
                                    .monospacedDigit()
                            }
                        }
                    }
                } else {
                    Text("\\(phoneDisplayTitle) · 00:00")
                        .font(.system(size: 13, weight: .semibold, design: .monospaced))
                        .foregroundStyle(.orange)
                        .monospacedDigit()
                }

                Text("휴대폰 화면 잠금을 해제하고 상단 알림창의 USB 옵션에서 [파일 전송]을 선택해 주세요. macOS USB 확인이 완료되면 자동으로 열립니다.")
                    .font(.system(size: 12))
                    .foregroundStyle(.secondary)
                    .multilineTextAlignment(.center)
                    .frame(maxWidth: 360)

                Button("다시 확인") {
                    Task { await monitor.probeDevices() }
                }
                .buttonStyle(.bordered)
                .controlSize(.small)

                VStack(spacing: 0) {
                    Button {
                        withAnimation(.easeInOut(duration: 0.16)) {
                            isUSBDebugExpanded.toggle()
                        }
                    } label: {
                        HStack(spacing: 6) {
                            Image(systemName: "wrench.and.screwdriver")
                                .font(.system(size: 10.5))
                                .foregroundStyle(.secondary)
                            Text("상세 진단 정보 (연결 문제 시 확인)")
                                .font(.system(size: 11, weight: .medium))
                                .foregroundStyle(.secondary)
                            Spacer()
                            Image(systemName: isUSBDebugExpanded ? "chevron.up" : "chevron.down")
                                .font(.system(size: 10, weight: .semibold))
                                .foregroundStyle(.secondary)
                        }
                        .padding(.horizontal, 10)
                        .padding(.vertical, 7)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)

                    if isUSBDebugExpanded {
                        Divider()
                        VStack(alignment: .leading, spacing: 6) {
                            Text(monitor.lastProbeResultSummary.isEmpty ? "연결 초기화 중..." : monitor.lastProbeResultSummary)
                                .font(.system(size: 11, weight: .medium, design: .monospaced))
                                .foregroundStyle(.primary)
                            if let detail = monitor.connectionErrorDetail, !detail.isEmpty {
                                Text(detail)
                                    .font(.system(size: 10.5, design: .monospaced))
                                    .foregroundStyle(.secondary)
                                    .textSelection(.enabled)
                                    .lineLimit(4)
                            }
                            HStack {
                                Spacer()
                                Button(copiedDebugNotice ? "복사됨" : "진단 로그 복사") {
                                    let elapsedSec = monitor.waitStartedAt.map { max(0, Int(Date().timeIntervalSince($0))) } ?? 0
                                    let vidPid = monitor.connectedDevice.map { String(format: "VID=%04x PID=%04x", $0.vendorID, $0.productID) } ?? "none"
                                    let lines = [
                                        "Zestiva MTP Ver 1.5.0",
                                        "Device: \\(phoneDisplayTitle) (\\(vidPid))",
                                        "WaitElapsed: \\(Self.formatDuration(elapsedSec))",
                                        "Attempts: \\(monitor.probeAttemptCount), Running: \\(monitor.isProbeRunning)",
                                        "Summary: \\(monitor.lastProbeResultSummary)",
                                        "Detail: \\(monitor.connectionErrorDetail ?? "none")"
                                    ]
                                    NSPasteboard.general.clearContents()
                                    NSPasteboard.general.setString(lines.joined(separator: "\\n"), forType: .string)
                                    copiedDebugNotice = true
                                    Task {
                                        try? await Task.sleep(for: .seconds(1.5))
                                        copiedDebugNotice = false
                                    }
                                }
                                .buttonStyle(.bordered)
                                .controlSize(.small)
                            }
                        }
                        .padding(10)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    }
                }
                .frame(maxWidth: 440)
                .background(Color(nsColor: .controlBackgroundColor).opacity(0.6))
                .clipShape(RoundedRectangle(cornerRadius: 8))
                .overlay(
                    RoundedRectangle(cornerRadius: 8)
                        .stroke(Color(nsColor: .separatorColor), lineWidth: 1)
                )
            } else if monitor.connectionState == .missingHelper {
                Image(systemName: "cable.connector")
                    .font(.system(size: 28))
                    .foregroundStyle(.orange)

                Text("순수 MTP 엔진을 찾을 수 없습니다")
                    .font(.system(size: 14, weight: .semibold))
                Text("Install_ZestivaMTP.command를 다시 실행하여 libmtp 기반 MTP 브릿지를 빌드해 주세요.")
                    .font(.system(size: 12))
                    .foregroundStyle(.secondary)
                    .multilineTextAlignment(.center)

                Button("다시 확인") {
                    Task { await monitor.probeDevices() }
                }
                .buttonStyle(.borderedProminent)
                .tint(.orange)
                .controlSize(.small)
            } else {
                Image(systemName: "cable.connector")
                    .font(.system(size: 28))
                    .foregroundStyle(.orange)

                Text("USB 연결 대기 중")
                    .font(.system(size: 14, weight: .semibold))
                Text("Mac과 Android 휴대폰을 데이터 통신용 USB-C 케이블로 연결해 주세요.")
                    .font(.system(size: 12))
                    .foregroundStyle(.secondary)
                    .multilineTextAlignment(.center)

                Button("다시 확인") {
                    Task { await monitor.probeDevices() }
                }
                .buttonStyle(.borderedProminent)
                .tint(.orange)
                .controlSize(.small)
            }
        }
        .padding(24)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    private var collapsibleGuideSection: some View {
        VStack(spacing: 0) {
            Button {
                withAnimation(.easeInOut(duration: 0.18)) {
                    isGuideExpanded.toggle()
                }
            } label: {
                HStack(spacing: 8) {
                    Image(systemName: "book.closed")
                        .font(.system(size: 12, weight: .semibold))
                        .foregroundStyle(.orange)
                    Text("연결 가이드 / 매뉴얼 (USB · Bluetooth · Wi-Fi)")
                        .font(.system(size: 12, weight: .semibold))
                        .foregroundStyle(.primary)
                    Spacer()
                    Text(isGuideExpanded ? "접기" : "펼쳐서 설정 방법 보기")
                        .font(.system(size: 11))
                        .foregroundStyle(.secondary)
                    Image(systemName: isGuideExpanded ? "chevron.up" : "chevron.down")
                        .font(.system(size: 11, weight: .semibold))
                        .foregroundStyle(.secondary)
                }
                .padding(.horizontal, 12)
                .padding(.vertical, 9)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)

            if isGuideExpanded {
                Divider()
                HStack(alignment: .top, spacing: 14) {
                    guideColumn(
                        title: "1. USB (양방향 고속 복사)",
                        items: [
                            "• USB-C 데이터 케이블로 연결 후 휴대폰 화면 잠금을 해제하세요.",
                            "• 상단 알림창 [USB 옵션]에서 [파일 전송(MTP)]을 선택하면 즉시 연결됩니다.",
                            "• USB 디버깅은 필요 없으며, 사진 앱/카메라 점유는 자동으로 해제됩니다."
                        ]
                    )
                    Divider()
                    guideColumn(
                        title: "2. Bluetooth (Mac → 휴대폰 전용)",
                        items: [
                            "• Mac [시스템 설정 → Bluetooth]에서 휴대폰과 먼저 페어링하세요.",
                            "• 휴대폰 화면을 켠 뒤 파일을 선택해 [→] 또는 드래그하세요.",
                            "• 휴대폰 상단 알림창에서 [Bluetooth 파일 수신 수락]을 누르면 Download/Bluetooth 폴더에 저장됩니다.",
                            "• 휴대폰 → Mac 전송은 USB 또는 Wi-Fi 탭을 이용하세요."
                        ]
                    )
                    Divider()
                    guideColumn(
                        title: "3. Wi-Fi (앱 무설치 · 같은 공유기)",
                        items: [
                            "• Mac과 휴대폰이 동일한 Wi-Fi(공유기/AP)에 연결되어 있어야 합니다. (VPN 켜짐 시 [IP 변경] 또는 VPN 일시 해제)",
                            "• QR 스캔 시 Chrome 설정 화면으로 이동되면 [삼성 인터넷]이나 Chrome 주소창에 http://... 주소를 직접 입력해 주세요.",
                            "• Mac에서 '로컬 네트워크 접근' 팝업이 뜨면 [허용]을 누르세요. (목록에 자동 등록됨)",
                            "• 접속이 안 되면 Mac [시스템 설정 → 네트워크 → 방화벽 → 옵션]에서 Zestiva MTP '들어오는 연결 허용'을 확인하세요."
                        ]
                    )
                }
                .padding(12)
                .background(Color(nsColor: .controlBackgroundColor).opacity(0.45))
            }
        }
        .background(Color(nsColor: .textBackgroundColor))
        .clipShape(RoundedRectangle(cornerRadius: 10))
        .overlay(
            RoundedRectangle(cornerRadius: 10)
                .stroke(Color(nsColor: .separatorColor), lineWidth: 1)
        )
    }

    private func guideColumn(title: String, items: [String]) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title)
                .font(.system(size: 11.5, weight: .bold))
                .foregroundStyle(.orange)
            ForEach(items, id: \\.self) { line in
                Text(line)
                    .font(.system(size: 11))
                    .foregroundStyle(.secondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var transferQueueView: some View {
        VStack(spacing: 0) {
            HStack {
                Text("복사 내역")
                    .font(.system(size: 12, weight: .semibold))
                Spacer()
                Button("기록 지우기") {
                    engine.clearTasks()
                }
                .buttonStyle(.plain)
                .font(.system(size: 11))
                .foregroundStyle(.secondary)
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 8)

            Divider()

            VStack(spacing: 0) {
                ForEach(engine.tasks.prefix(5)) { task in
                    HStack(spacing: 10) {
                        Text(task.fileName)
                            .font(.system(size: 12, weight: .medium))
                            .lineLimit(1)
                        Text("· \\(task.direction)")
                            .font(.system(size: 11))
                            .foregroundStyle(.secondary)
                        Spacer()
                        ProgressView(value: task.progress)
                            .frame(width: 120)
                        statusBadgeText(for: task)
                            .frame(minWidth: 96, alignment: .trailing)
                    }
                    .padding(.horizontal, 12)
                    .padding(.vertical, 7)
                    Divider()
                }
            }
        }
        .background(Color(nsColor: .textBackgroundColor))
        .clipShape(RoundedRectangle(cornerRadius: 10))
        .overlay(
            RoundedRectangle(cornerRadius: 10)
                .stroke(Color(nsColor: .separatorColor), lineWidth: 1)
        )
    }

    @ViewBuilder
    private func statusBadgeText(for task: TransferTaskItem) -> some View {
        switch task.status {
        case .queued:
            Text("대기 중")
                .font(.system(size: 11, design: .monospaced))
                .foregroundStyle(.secondary)
        case .transferring:
            Text(String(format: "%.1f MB/s", task.speedMBps))
                .font(.system(size: 11, design: .monospaced))
                .foregroundStyle(.orange)
        case .completed:
            Text("복사 완료")
                .font(.system(size: 11, weight: .medium))
                .foregroundStyle(.green)
        case .failed(let message):
            Text("실패: \\(message)")
                .font(.system(size: 11))
                .foregroundStyle(.red)
                .lineLimit(1)
        }
    }

    private func openMacFolderPicker() {
        let panel = NSOpenPanel()
        panel.canChooseDirectories = true
        panel.canChooseFiles = false
        panel.allowsMultipleSelection = false
        panel.prompt = "선택"
        panel.directoryURL = URL(fileURLWithPath: macPath)
        let response = panel.runModal()
        AppDelegate.restoreWindowToFront()
        if response == .OK, let url = panel.url {
            macPath = url.path
            selectedMacIDs.removeAll()
            macAnchorID = nil
            reloadMacFiles()
        }
    }

    private func navigateUpMac() {
        let parent = URL(fileURLWithPath: macPath).deletingLastPathComponent().path
        if !parent.isEmpty && parent != macPath {
            macPath = parent
            selectedMacIDs.removeAll()
            macAnchorID = nil
            reloadMacFiles()
        }
    }

    private func initializePhoneRoot() async {
        guard let firstStorage = monitor.storages.first else {
            coordinator.phoneFiles = []
            return
        }
        currentStorageID = firstStorage.id
        currentParentID = MTPSessionWorker.rootFolderID
        phoneBreadcrumbs = [
            MTPBreadcrumb(name: firstStorage.name, objectID: MTPSessionWorker.rootFolderID, storageID: firstStorage.id)
        ]
        selectedPhoneIDs.removeAll()
        phoneAnchorID = nil
        await reloadPhoneFiles()
    }

    private func jumpToRootFolder(named folderName: String) async {
        guard let firstStorage = monitor.storages.first else { return }
        let rootID = MTPSessionWorker.rootFolderID
        if let target = await engine.findChildFolder(
            storageID: firstStorage.id,
            parentID: rootID,
            named: folderName,
            displayPath: "/\\(firstStorage.name)"
        ) {
            currentStorageID = firstStorage.id
            currentParentID = target.mtpObjectID
            phoneBreadcrumbs = [
                MTPBreadcrumb(name: firstStorage.name, objectID: rootID, storageID: firstStorage.id),
                MTPBreadcrumb(name: target.name, objectID: target.mtpObjectID, storageID: firstStorage.id)
            ]
            selectedPhoneIDs.removeAll()
            phoneAnchorID = nil
            await reloadPhoneFiles()
        }
    }

    private func navigateUpPhone() {
        guard phoneBreadcrumbs.count > 1 else { return }
        phoneBreadcrumbs.removeLast()
        if let parent = phoneBreadcrumbs.last {
            currentStorageID = parent.storageID
            currentParentID = parent.objectID
        }
        selectedPhoneIDs.removeAll()
        phoneAnchorID = nil
        Task { await reloadPhoneFiles() }
    }

    private func createFolder(side: StorageSide) {
        let trimmed = newFolderName.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else {
            newFolderSide = nil
            return
        }
        if side == .mac {
            let target = URL(fileURLWithPath: macPath).appendingPathComponent(trimmed)
            try? FileManager.default.createDirectory(at: target, withIntermediateDirectories: false)
            reloadMacFiles()
        } else {
            let storageID = currentStorageID
            let parentID = currentParentID
            Task {
                await engine.createPhoneFolder(storageID: storageID, parentID: parentID, name: trimmed)
                await reloadPhoneFiles()
            }
        }
        newFolderSide = nil
        newFolderName = ""
    }

    private func deleteSelectedMacItems() {
        for entry in selectedMacEntries {
            try? FileManager.default.trashItem(at: URL(fileURLWithPath: entry.path), resultingItemURL: nil)
        }
        selectedMacIDs.removeAll()
        macAnchorID = nil
        reloadMacFiles()
    }

    private func deleteSelectedPhoneItems() {
        let targets = selectedPhoneEntries
        selectedPhoneIDs.removeAll()
        phoneAnchorID = nil
        Task {
            await engine.deletePhoneItems(entries: targets)
            await reloadPhoneFiles()
        }
    }

    private func handleSelectionClick(file: FileEntry, in list: [FileEntry], side: StorageSide) {
        let flags = NSEvent.modifierFlags
        let isShift = flags.contains(.shift)
        let isCommand = flags.contains(.command)

        if side == .mac {
            selectedPhoneIDs.removeAll()
            phoneAnchorID = nil
        } else {
            selectedMacIDs.removeAll()
            macAnchorID = nil
        }

        let currentAnchor = (side == .mac) ? macAnchorID : phoneAnchorID

        if isShift,
           let anchor = currentAnchor,
           let anchorIdx = list.firstIndex(where: { $0.id == anchor }),
           let targetIdx = list.firstIndex(where: { $0.id == file.id }) {
            let low = min(anchorIdx, targetIdx)
            let high = max(anchorIdx, targetIdx)
            let rangeIDs = Set(list[low...high].map(\\.id))
            if side == .mac {
                selectedMacIDs = rangeIDs
            } else {
                selectedPhoneIDs = rangeIDs
            }
            return
        }

        if isCommand {
            if side == .mac {
                if selectedMacIDs.contains(file.id) {
                    selectedMacIDs.remove(file.id)
                } else {
                    selectedMacIDs.insert(file.id)
                }
                macAnchorID = file.id
            } else {
                if selectedPhoneIDs.contains(file.id) {
                    selectedPhoneIDs.remove(file.id)
                } else {
                    selectedPhoneIDs.insert(file.id)
                }
                phoneAnchorID = file.id
            }
            return
        }

        if side == .mac {
            selectedMacIDs = [file.id]
            macAnchorID = file.id
        } else {
            selectedPhoneIDs = [file.id]
            phoneAnchorID = file.id
        }
    }

    private func copySelectedToPhone() {
        guard canCopyToPhone else { return }
        let targets = selectedMacEntries
        selectedMacIDs.removeAll()
        macAnchorID = nil
        switch selectedChannel {
        case .usb:
            engine.enqueueCopyToPhone(
                entries: targets,
                storageID: currentStorageID,
                parentID: currentParentID,
                phoneLabel: phoneDisplayTitle
            ) {
                Task { await reloadPhoneFiles() }
            }
        case .bluetooth:
            bluetoothManager.sendEntries(targets)
        case .wifi:
            wifiServer.addSharedEntries(targets)
        }
    }

    private func copySelectedToMac() {
        guard canCopyToMac else { return }
        let targets = selectedPhoneEntries
        selectedPhoneIDs.removeAll()
        phoneAnchorID = nil
        engine.enqueueCopyToMac(
            entries: targets,
            targetFolder: macPath,
            phoneLabel: phoneDisplayTitle
        ) {
            reloadMacFiles()
        }
    }

    private func makeDragPayload(for file: FileEntry, side: StorageSide) -> String {
        let selected = side == .mac ? selectedMacEntries : selectedPhoneEntries
        let items = selected.contains(where: { $0.id == file.id }) ? selected : [file]
        let payload = DragTransferPayload(side: side, ids: items.map(\\.id))
        if let data = try? JSONEncoder().encode(payload),
           let str = String(data: data, encoding: .utf8) {
            return str
        }
        return file.id
    }

    private func handleDrop(providers: [NSItemProvider], targetSide: StorageSide) -> Bool {
        let dropChannel = selectedChannel
        let dropMonitor = monitor
        let dropEngine = engine
        let dropBluetooth = bluetoothManager
        let dropWiFi = wifiServer
        let dropCoordinator = coordinator
        let dropMacPath = macPath
        let dropStorageID = currentStorageID
        let dropParentID = currentParentID
        let dropPhoneLabel = phoneDisplayTitle
        let dropPhonePath = phoneDisplayPath

        var accepted = false
        for provider in providers {
            if provider.hasItemConformingToTypeIdentifier(UTType.fileURL.identifier) {
                accepted = true
                provider.loadDataRepresentation(forTypeIdentifier: UTType.fileURL.identifier) { data, _ in
                    guard let data,
                          let url = URL(dataRepresentation: data, relativeTo: nil) else {
                        return
                    }
                    Task { @MainActor in
                        if targetSide == .phone {
                            let fileSize = (try? FileManager.default.attributesOfItem(atPath: url.path)[.size] as? Int64) ?? 0
                            let isDir = (try? url.resourceValues(forKeys: [.isDirectoryKey]).isDirectory) ?? false
                            let entry = FileEntry(
                                name: url.lastPathComponent,
                                path: url.path,
                                isDirectory: isDir,
                                byteSize: fileSize,
                                modifiedAtText: "",
                                side: .mac
                            )
                            switch dropChannel {
                            case .usb:
                                guard dropMonitor.connectionState.isBrowsable else { return }
                                dropEngine.enqueueCopyToPhone(
                                    entries: [entry],
                                    storageID: dropStorageID,
                                    parentID: dropParentID,
                                    phoneLabel: dropPhoneLabel
                                ) {
                                    Task {
                                        await dropCoordinator.reloadPhoneFiles(
                                            monitor: dropMonitor,
                                            engine: dropEngine,
                                            storageID: dropStorageID,
                                            parentID: dropParentID,
                                            displayPath: dropPhonePath
                                        )
                                    }
                                }
                            case .bluetooth:
                                dropBluetooth.sendEntries([entry])
                            case .wifi:
                                dropWiFi.addSharedEntries([entry])
                            }
                        } else {
                            let dest = URL(fileURLWithPath: dropMacPath).appendingPathComponent(url.lastPathComponent)
                            if url.path != dest.path {
                                try? FileManager.default.copyItem(at: url, to: dest)
                                dropCoordinator.reloadMacFiles(at: dropMacPath)
                            }
                        }
                    }
                }
            } else if provider.hasItemConformingToTypeIdentifier(UTType.utf8PlainText.identifier) {
                accepted = true
                provider.loadDataRepresentation(forTypeIdentifier: UTType.utf8PlainText.identifier) { data, _ in
                    guard let data,
                          let payload = try? JSONDecoder().decode(DragTransferPayload.self, from: data) else {
                        return
                    }
                    Task { @MainActor in
                        guard payload.side != targetSide else { return }
                        if targetSide == .phone {
                            let entries = dropCoordinator.macFiles.filter { payload.ids.contains($0.id) }
                            guard !entries.isEmpty else { return }
                            switch dropChannel {
                            case .usb:
                                guard dropMonitor.connectionState.isBrowsable else { return }
                                dropEngine.enqueueCopyToPhone(
                                    entries: entries,
                                    storageID: dropStorageID,
                                    parentID: dropParentID,
                                    phoneLabel: dropPhoneLabel
                                ) {
                                    Task {
                                        await dropCoordinator.reloadPhoneFiles(
                                            monitor: dropMonitor,
                                            engine: dropEngine,
                                            storageID: dropStorageID,
                                            parentID: dropParentID,
                                            displayPath: dropPhonePath
                                        )
                                    }
                                }
                            case .bluetooth:
                                dropBluetooth.sendEntries(entries)
                            case .wifi:
                                dropWiFi.addSharedEntries(entries)
                            }
                        } else {
                            guard dropChannel == .usb else { return }
                            let entries = dropCoordinator.phoneFiles.filter { payload.ids.contains($0.id) }
                            if !entries.isEmpty {
                                dropEngine.enqueueCopyToMac(
                                    entries: entries,
                                    targetFolder: dropMacPath,
                                    phoneLabel: dropPhoneLabel
                                ) {
                                    dropCoordinator.reloadMacFiles(at: dropMacPath)
                                }
                            }
                        }
                    }
                }
            }
        }
        return accepted
    }

    private func reloadMacFiles() {
        coordinator.reloadMacFiles(at: macPath)
    }

    private func reloadPhoneFiles() async {
        await coordinator.reloadPhoneFiles(
            monitor: monitor,
            engine: engine,
            storageID: currentStorageID,
            parentID: currentParentID,
            displayPath: phoneDisplayPath
        )
    }
}
`
  },
  {
    path: 'Resources/Info.plist',
    name: 'Info.plist',
    language: 'xml',
    description: 'macOS Zestiva MTP.app 번들 설정',
    content: `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>CFBundleDevelopmentRegion</key>
    <string>ko</string>
    <key>CFBundleDisplayName</key>
    <string>Zestiva MTP</string>
    <key>CFBundleExecutable</key>
    <string>ZestivaMTP</string>
    <key>CFBundleIdentifier</key>
    <string>com.zestiva.mtp.mac</string>
    <key>CFBundleInfoDictionaryVersion</key>
    <string>6.0</string>
    <key>CFBundleName</key>
    <string>Zestiva MTP</string>
    <key>CFBundlePackageType</key>
    <string>APPL</string>
    <key>CFBundleShortVersionString</key>
    <string>1.5.0</string>
    <key>CFBundleVersion</key>
    <string>150</string>
    <key>CFBundleIconFile</key>
    <string>AppIcon</string>
    <key>LSMinimumSystemVersion</key>
    <string>14.0</string>
    <key>NSHighResolutionCapable</key>
    <true/>
    <key>NSDesktopFolderUsageDescription</key>
    <string>데스크톱의 파일을 Android 휴대폰으로 복사하기 위해 접근 권한이 필요합니다.</string>
    <key>NSDownloadsFolderUsageDescription</key>
    <string>다운로드 폴더의 파일을 관리하고 복사하기 위해 접근 권한이 필요합니다.</string>
    <key>NSDocumentsFolderUsageDescription</key>
    <string>문서 폴더의 파일을 관리하고 복사하기 위해 접근 권한이 필요합니다.</string>
    <key>NSBluetoothAlwaysUsageDescription</key>
    <string>페어링된 Android 휴대폰으로 Bluetooth 파일을 전송하기 위해 접근 권한이 필요합니다.</string>
    <key>NSLocalNetworkUsageDescription</key>
    <string>같은 Wi-Fi 네트워크의 휴대폰 브라우저와 앱 설치 없이 파일을 주고받기 위해 로컬 네트워크 접근이 필요합니다.</string>
    <key>NSBonjourServices</key>
    <array>
        <string>_http._tcp</string>
    </array>
</dict>
</plist>
`
  },
  {
    path: 'Install_ZestivaMTP.command',
    name: 'Install_ZestivaMTP.command',
    language: 'bash',
    executable: true,
    description: '순수 MTP(libmtp) 엔진 빌드 + AppIcon/TitleLogo 적용 + Swift 6 빌드 + Zestiva MTP.app 설치 및 .dmg 생성',
    content: `#!/bin/bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR"

echo "========================================="
echo "  Zestiva MTP Ver 1.5.0 macOS 설치기"
echo "========================================="

if ! command -v swift >/dev/null 2>&1 || ! command -v clang >/dev/null 2>&1; then
  echo "Xcode Command Line Tools가 필요합니다. 설치 창을 실행합니다..."
  xcode-select --install || true
  echo "설치 완료 후 다시 이 파일을 실행해 주세요."
  exit 1
fi

if ! command -v brew >/dev/null 2>&1; then
  if [ -x "/opt/homebrew/bin/brew" ]; then
    export PATH="/opt/homebrew/bin:$PATH"
  elif [ -x "/usr/local/bin/brew" ]; then
    export PATH="/usr/local/bin:$PATH"
  fi
fi

if ! command -v brew >/dev/null 2>&1; then
  echo "순수 USB MTP(libmtp) 설치를 위해 Homebrew가 필요합니다."
  echo "터미널에서 아래 명령으로 Homebrew를 먼저 설치한 뒤 다시 실행해 주세요:"
  echo '/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"'
  exit 1
fi

echo "[1/4] 순수 USB MTP 라이브러리(libmtp) 확인 중..."
if ! brew list libmtp >/dev/null 2>&1; then
  brew install libmtp
fi
MTP_PREFIX="$(brew --prefix libmtp)"

echo "[2/4] Swift 6 릴리즈 바이너리 컴파일 중..."
swift build -c release

BIN_PATH="$(swift build -c release --show-bin-path)/OrangeMTP"
APP_BUNDLE="/Applications/Zestiva MTP.app"
DMG_OUT="$HOME/Desktop/ZestivaMTP-Installer.dmg"

echo "[3/4] $APP_BUNDLE 번들 및 순수 MTP 엔진 생성 중..."
pkill -x ZestivaMTP >/dev/null 2>&1 || true
pkill -x OrangeMTP >/dev/null 2>&1 || true
sleep 0.3
rm -rf "$APP_BUNDLE"
mkdir -p "$APP_BUNDLE/Contents/MacOS" "$APP_BUNDLE/Contents/Resources"
cp "$BIN_PATH" "$APP_BUNDLE/Contents/MacOS/ZestivaMTP"
cp "$SCRIPT_DIR/Resources/Info.plist" "$APP_BUNDLE/Contents/Info.plist"

# 순수 MTP C 브릿지 컴파일 및 번들링 (USB 디버깅 불필요)
clang -O2 -Wall \\
  -I"$MTP_PREFIX/include" \\
  -L"$MTP_PREFIX/lib" \\
  -Wl,-rpath,"$MTP_PREFIX/lib" \\
  -Wl,-rpath,/opt/homebrew/lib \\
  -Wl,-rpath,/usr/local/lib \\
  -lmtp \\
  "$SCRIPT_DIR/Sources/MTPHelper/mtp_bridge.c" \\
  -o "$APP_BUNDLE/Contents/Resources/mtp-helper"
chmod +x "$APP_BUNDLE/Contents/Resources/mtp-helper"

# 아이콘 이미지 자동 감지 및 .icns 변환
ICON_ICNS=""
ICON_PNG=""
if [ -f "$SCRIPT_DIR/Resources/AppIcon.icns" ]; then
  ICON_ICNS="$SCRIPT_DIR/Resources/AppIcon.icns"
elif [ -f "$SCRIPT_DIR/AppIcon.icns" ]; then
  ICON_ICNS="$SCRIPT_DIR/AppIcon.icns"
elif [ -f "$SCRIPT_DIR/Resources/AppIcon.png" ]; then
  ICON_PNG="$SCRIPT_DIR/Resources/AppIcon.png"
elif [ -f "$SCRIPT_DIR/AppIcon.png" ]; then
  ICON_PNG="$SCRIPT_DIR/AppIcon.png"
fi

if [ -n "$ICON_ICNS" ]; then
  cp "$ICON_ICNS" "$APP_BUNDLE/Contents/Resources/AppIcon.icns"
  echo " - 앱 아이콘 적용 완료: $ICON_ICNS"
elif [ -n "$ICON_PNG" ]; then
  echo " - AppIcon.png에서 macOS AppIcon.icns 생성 중..."
  ICON_TMP="$(mktemp -d)"
  ICONSET_DIR="$ICON_TMP/AppIcon.iconset"
  mkdir -p "$ICONSET_DIR"
  sips -s format png -z 16 16     "$ICON_PNG" --out "$ICONSET_DIR/icon_16x16.png"      >/dev/null
  sips -s format png -z 32 32     "$ICON_PNG" --out "$ICONSET_DIR/icon_16x16@2x.png"   >/dev/null
  sips -s format png -z 32 32     "$ICON_PNG" --out "$ICONSET_DIR/icon_32x32.png"      >/dev/null
  sips -s format png -z 64 64     "$ICON_PNG" --out "$ICONSET_DIR/icon_32x32@2x.png"   >/dev/null
  sips -s format png -z 128 128   "$ICON_PNG" --out "$ICONSET_DIR/icon_128x128.png"    >/dev/null
  sips -s format png -z 256 256   "$ICON_PNG" --out "$ICONSET_DIR/icon_128x128@2x.png" >/dev/null
  sips -s format png -z 256 256   "$ICON_PNG" --out "$ICONSET_DIR/icon_256x256.png"    >/dev/null
  sips -s format png -z 512 512   "$ICON_PNG" --out "$ICONSET_DIR/icon_256x256@2x.png" >/dev/null
  sips -s format png -z 512 512   "$ICON_PNG" --out "$ICONSET_DIR/icon_512x512.png"    >/dev/null
  sips -s format png -z 1024 1024 "$ICON_PNG" --out "$ICONSET_DIR/icon_512x512@2x.png" >/dev/null
  iconutil -c icns "$ICONSET_DIR" -o "$APP_BUNDLE/Contents/Resources/AppIcon.icns"
  rm -rf "$ICON_TMP"
  echo " - 앱 아이콘 적용 완료: $APP_BUNDLE/Contents/Resources/AppIcon.icns"
fi

# 상단 타이틀 로고 이미지 자동 감지 및 번들링
if [ -f "$SCRIPT_DIR/Resources/TitleLogo.png" ]; then
  cp "$SCRIPT_DIR/Resources/TitleLogo.png" "$APP_BUNDLE/Contents/Resources/TitleLogo.png"
  echo " - 타이틀 로고 적용 완료: $SCRIPT_DIR/Resources/TitleLogo.png"
elif [ -f "$SCRIPT_DIR/TitleLogo.png" ]; then
  cp "$SCRIPT_DIR/TitleLogo.png" "$APP_BUNDLE/Contents/Resources/TitleLogo.png"
  echo " - 타이틀 로고 적용 완료: $SCRIPT_DIR/TitleLogo.png"
elif [ -f "$SCRIPT_DIR/Resources/BrandIcon.png" ]; then
  cp "$SCRIPT_DIR/Resources/BrandIcon.png" "$APP_BUNDLE/Contents/Resources/BrandIcon.png"
  echo " - 타이틀 로고(레거시) 적용 완료: $SCRIPT_DIR/Resources/BrandIcon.png"
fi

touch "$APP_BUNDLE"
xattr -dr com.apple.quarantine "$APP_BUNDLE" >/dev/null 2>&1 || true
codesign --force --deep --sign - "$APP_BUNDLE" >/dev/null 2>&1 || true

echo "[4/4] 데스크톱에 .dmg 설치 이미지 생성 중..."
hdiutil detach "/Volumes/Zestiva MTP" -force >/dev/null 2>&1 || true
STAGE_DIR="$(mktemp -d)"
cp -R "$APP_BUNDLE" "$STAGE_DIR/"
ln -s /Applications "$STAGE_DIR/Applications"
if hdiutil create -volname "Zestiva MTP" -srcfolder "$STAGE_DIR" -ov -format UDZO "$DMG_OUT" >/dev/null 2>&1; then
  echo " - 설치 이미지 생성 완료: $DMG_OUT"
else
  echo " - 참고: .dmg 생성은 건너뛰었으나 $APP_BUNDLE 설치는 완료되었습니다."
fi
rm -rf "$STAGE_DIR"

echo ""
echo "설치가 완료되었습니다!"
echo " - 앱 위치: $APP_BUNDLE"
echo "Zestiva MTP를 실행합니다..."
open -n "$APP_BUNDLE"
`
  },
  {
    path: 'README_KO.md',
    name: 'README_KO.md',
    language: 'markdown',
    description: 'Zestiva MTP Ver 1.5.0 USB · Bluetooth · Wi-Fi Mac 설치 및 사용 안내',
    content: `# Zestiva MTP Ver 1.5.0 — USB · Bluetooth · Wi-Fi 파일 전송

## 주요 기능
- **USB (순수 USB MTP 양방향 고속 복사)**: USB 디버깅 없이 연결되며 1초 내 파일 탐색이 가능합니다. (연결 대기 화면의 상세 진단 로그는 접힘 메뉴로 깔끔하게 정리됨)
- **Bluetooth (Mac → 휴대폰 전송 전용)**: Mac에서 페어링된 Android 휴대폰으로 OBEX 파일 전송을 지원합니다. (휴대폰 → Mac 전송은 USB 또는 Wi-Fi 탭 이용)
- **Wi-Fi (휴대폰 앱 무설치 · 같은 공유기)**: Mac에 내장 웹 서버 + QR 코드를 띄워 휴대폰 브라우저만으로 양방향 파일 업로드/다운로드가 가능합니다. 다중 네트워크 IP 선택 및 Chrome 로컬 네트워크 접속 가이드를 포함합니다.
- **라이트 / 다크 / 시스템 테마 & 마지막 폴더 기억**: 상단 우측에서 테마를 즉시 전환할 수 있으며, 하단 접히는 연결 가이드와 함께 제공됩니다.
- **Zestiva MTP 브랜드 리뉴얼**: 전용 앱 아이콘(\`AppIcon.png\`), 상단 40px 타이틀바 투명 로고(\`TitleLogo.png\`), 구분선 없는 깔끔한 파일 목록을 기본 포함합니다.

## 기본 포함된 리소스
- \`Resources/AppIcon.png\` — 설치 및 Dock 앱 아이콘 (설치 시 \`AppIcon.icns\`로 자동 변환)
- \`Resources/TitleLogo.png\` — 상단 타이틀바 좌측 투명 로고 PNG

## 설치 방법
\`\`\`bash
xattr -cr . && chmod +x Install_ZestivaMTP.command && ./Install_ZestivaMTP.command
\`\`\`
`
  }
];
