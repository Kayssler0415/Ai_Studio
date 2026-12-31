import AppKit
import Darwin
import Foundation
import Observation

public enum BitLockerError: LocalizedError, Sendable {
    case dislockerNotInstalled
    case emptySecret
    case mountFailed(String)
    case cancelledByUser

    public var errorDescription: String? {
        switch self {
        case .dislockerNotInstalled:
            return "BitLocker 해제를 위해 Homebrew로 macFUSE 및 dislocker 설치가 필요합니다. (brew install --cask macfuse && brew install gromgit/fuse/dislocker-mac)"
        case .emptySecret:
            return "BitLocker 암호 또는 48자리 복구 키를 입력해 주세요."
        case .mountFailed(let detail):
            return "BitLocker 볼륨 잠금 해제 실패: \(detail)"
        case .cancelledByUser:
            return "관리자 권한 인증이 취소되었습니다."
        }
    }
}

public enum EjectError: LocalizedError, Sendable {
    case volumeBusy(driveName: String, detail: String)
    case ntfsUnsafeState(detail: String)
    case fullDiskAccessNeeded(detail: String)
    case failed(String)

    public var errorDescription: String? {
        switch self {
        case .volumeBusy(let driveName, let detail):
            return "\(driveName) 드라이브가 현재 다른 프로그램(Finder, 뷰어, 터미널 또는 Spotlight 색인)에서 사용 중이어서 안전하게 분리할 수 없습니다. 열려 있는 창이나 파일을 닫고 다시 시도하거나 필요 시 '강제 분리'를 선택하세요.\n(\(detail))"
        case .ntfsUnsafeState(let detail):
            return "Windows에서 디스크가 안전하게 제거되지 않았거나 '빠른 시작(최대 절전)' 상태가 남아 있어 NTFS 쓰기가 잠겨 있습니다.\n(\(detail))"
        case .fullDiskAccessNeeded(let detail):
            return "macOS 보안 정책으로 인해 디스크 장치(/dev/disk*) 열기가 차단되었습니다.\n'시스템 설정 → 개인정보 보호 및 보안 → 전체 디스크 접근 권한'에서 Zestiva Finder를 허용한 뒤 다시 시도해 주세요.\n(\(detail))"
        case .failed(let message):
            return message
        }
    }
}

public actor DirectorySizeCalculator {
    private struct CacheEntry {
        let modifiedAt: Date
        let bytes: Int64
    }

    private var cache: [URL: CacheEntry] = [:]

    public func clearCache() {
        cache.removeAll()
    }

    public func invalidate(url: URL) {
        cache.removeValue(forKey: url.standardizedFileURL)
    }

    public func cachedSize(for directoryURL: URL, modifiedAt: Date) -> Int64? {
        let key = directoryURL.standardizedFileURL
        guard let entry = cache[key], entry.modifiedAt == modifiedAt else {
            return nil
        }
        return entry.bytes
    }

    public func computeSize(for directoryURL: URL, modifiedAt: Date) -> Int64 {
        let key = directoryURL.standardizedFileURL
        if let entry = cache[key], entry.modifiedAt == modifiedAt {
            return entry.bytes
        }

        let keys: [URLResourceKey] = [.isRegularFileKey, .fileSizeKey, .totalFileAllocatedSizeKey]
        guard let enumerator = FileManager.default.enumerator(
            at: key,
            includingPropertiesForKeys: keys,
            options: []
        ) else {
            return 0
        }

        var total: Int64 = 0
        for case let fileURL as URL in enumerator {
            if Task.isCancelled {
                return total
            }
            let vals = try? fileURL.resourceValues(forKeys: Set(keys))
            if vals?.isRegularFile == true {
                let size = vals?.fileSize ?? vals?.totalFileAllocatedSize ?? 0
                total += Int64(max(0, size))
            }
        }

        if !Task.isCancelled {
            cache[key] = CacheEntry(modifiedAt: modifiedAt, bytes: total)
        }
        return total
    }
}

@MainActor
@Observable
public final class DiskMonitorService {
    private struct BitLockerMountRecord: Sendable {
        let mountURL: URL
        let dislockerVirtualDir: URL
        let physicalBSDDevice: String
        let displayName: String
    }

    public private(set) var macDrive: DriveVolume
    public private(set) var externalDrives: [DriveVolume] = []
    public private(set) var lockedBitLockerVolumes: [LockedBitLockerVolume] = []
    public private(set) var folderSizes: [URL: Int64] = [:]
    public private(set) var calculatingFolderURLs: Set<URL> = []
    public private(set) var isUnlockingBitLocker = false
    public var bitLockerErrorMessage: String?

    public var selectedExternalDriveID: String?
    public var lastEjectMessage: String?

    public var allDrives: [DriveVolume] {
        [macDrive] + externalDrives
    }

    public var activeExternalDrive: DriveVolume? {
        if let selectedID = selectedExternalDriveID,
           let matched = externalDrives.first(where: { $0.id == selectedID }) {
            return matched
        }
        return externalDrives.first
    }

    private let sizeCalculator = DirectorySizeCalculator()
    private var folderSizeTasks: [String: Task<Void, Never>] = [:]
    private var folderSizeTaskRoots: [String: String] = [:]
    private var bitLockerMounts: [String: BitLockerMountRecord] = [:]
    private var ntfs3gMounts: [String: String] = [:] // mountPath -> bsdDevice

    private nonisolated(unsafe) var mountObserver: NSObjectProtocol?
    private nonisolated(unsafe) var unmountObserver: NSObjectProtocol?

    public init() {
        let homeURL = FileManager.default.homeDirectoryForCurrentUser
        let values = try? homeURL.resourceValues(forKeys: [
            .volumeNameKey,
            .volumeTotalCapacityKey,
            .volumeAvailableCapacityForImportantUsageKey,
            .volumeLocalizedFormatDescriptionKey
        ])
        let total = Int64(values?.volumeTotalCapacity ?? 1_000_000_000_000)
        let available = values?.volumeAvailableCapacityForImportantUsage ?? 500_000_000_000
        let fs = Self.parseFileSystem(values?.volumeLocalizedFormatDescription)

        self.macDrive = DriveVolume(
            id: "mac-internal",
            name: values?.volumeName ?? "Macintosh HD",
            url: homeURL,
            fileSystem: fs == .unknown ? .apfs : fs,
            totalBytes: total,
            availableBytes: available,
            bridgeDescription: "macOS \(fs == .unknown ? "APFS" : fs.rawValue) 네이티브",
            maxEstimatedSpeedMBps: 2800,
            isExternal: false
        )

        refreshExternalDrives()
        startObservingWorkspaceVolumes()
    }

    deinit {
        if let mountObserver {
            NSWorkspace.shared.notificationCenter.removeObserver(mountObserver)
        }
        if let unmountObserver {
            NSWorkspace.shared.notificationCenter.removeObserver(unmountObserver)
        }
    }

    public func refreshExternalDrives() {
        let keys: [URLResourceKey] = [
            .volumeNameKey,
            .volumeLocalizedFormatDescriptionKey,
            .volumeTotalCapacityKey,
            .volumeAvailableCapacityKey,
            .volumeIsInternalKey,
            .volumeIsRemovableKey,
            .volumeIsLocalKey,
            .volumeIsReadOnlyKey
        ]

        var detected: [DriveVolume] = []
        if let urls = FileManager.default.mountedVolumeURLs(
            includingResourceValuesForKeys: keys,
            options: [.skipHiddenVolumes]
        ) {
            for url in urls {
                guard url.path != "/", url.path.hasPrefix("/Volumes/") else { continue }
                let mountPath = url.standardizedFileURL.path
                let bitLockerRecord = bitLockerMounts[mountPath]
                let trackedNTFSDevice = ntfs3gMounts[mountPath]
                var freshURL = url
                freshURL.removeAllCachedResourceValues()
                let vals = try? freshURL.resourceValues(forKeys: Set(keys))
                let isInternal = vals?.volumeIsInternal ?? false
                let isRemovable = vals?.volumeIsRemovable ?? true
                if isInternal && !isRemovable && bitLockerRecord == nil && trackedNTFSDevice == nil { continue }

                let fsTypeName = Self.fsTypeNameFromMountPath(mountPath)?.lowercased() ?? ""
                let isFUSEMount = trackedNTFSDevice != nil || fsTypeName.contains("ntfs") || fsTypeName.contains("fuse")

                let name = bitLockerRecord?.displayName ?? (vals?.volumeName ?? url.lastPathComponent)
                let parsedFS = Self.parseFileSystem(vals?.volumeLocalizedFormatDescription)
                let fs: FileSystemType = (bitLockerRecord != nil || (parsedFS == .unknown && isFUSEMount))
                    ? .ntfs
                    : (isFUSEMount && fsTypeName.contains("ntfs") ? .ntfs : parsedFS)
                let total = Int64(vals?.volumeTotalCapacity ?? 0)
                let available = Int64(vals?.volumeAvailableCapacity ?? 0)
                let isReadOnly = Self.isVolumeReadOnly(mountPath: mountPath, resourceValue: vals?.volumeIsReadOnly)
                let bsdDevice = bitLockerRecord?.physicalBSDDevice ?? trackedNTFSDevice ?? Self.bsdDeviceFromMountPath(mountPath)

                let speedEstimate: Double = switch fs {
                case .apfs, .hfsPlus: 920
                case .ntfs, .exFAT: 440
                case .fat32: 110
                case .unknown: 300
                }

                detected.append(
                    DriveVolume(
                        id: mountPath,
                        name: name,
                        url: url,
                        fileSystem: fs,
                        totalBytes: total,
                        availableBytes: available,
                        bridgeDescription: CrossPlatformBridge.bridgeDescription(
                            for: fs,
                            isBitLockerMounted: bitLockerRecord != nil,
                            isReadOnly: isReadOnly
                        ),
                        maxEstimatedSpeedMBps: speedEstimate,
                        isExternal: true,
                        isBitLockerMounted: bitLockerRecord != nil,
                        isReadOnly: isReadOnly,
                        bsdDeviceID: bsdDevice
                    )
                )
            }
        }

        // Surface active BitLocker mounts if mounted with custom FUSE options
        for (_, record) in bitLockerMounts {
            let mountPath = record.mountURL.standardizedFileURL.path
            guard !detected.contains(where: { URL(fileURLWithPath: $0.id).standardizedFileURL.path == mountPath }),
                  FileManager.default.fileExists(atPath: mountPath) else {
                continue
            }
            let vals = try? record.mountURL.resourceValues(forKeys: [.volumeTotalCapacityKey, .volumeAvailableCapacityKey])
            detected.append(
                DriveVolume(
                    id: mountPath,
                    name: record.displayName,
                    url: record.mountURL,
                    fileSystem: .ntfs,
                    totalBytes: Int64(vals?.volumeTotalCapacity ?? 0),
                    availableBytes: Int64(vals?.volumeAvailableCapacity ?? 0),
                    bridgeDescription: CrossPlatformBridge.bridgeDescription(for: .ntfs, isBitLockerMounted: true),
                    maxEstimatedSpeedMBps: 420,
                    isExternal: true,
                    isBitLockerMounted: true,
                    bsdDeviceID: record.physicalBSDDevice
                )
            )
        }

        // Surface active NTFS-3G FUSE mounts if omitted by skipHiddenVolumes
        for (mountPath, bsdDevice) in ntfs3gMounts {
            guard !detected.contains(where: { URL(fileURLWithPath: $0.id).standardizedFileURL.path == mountPath }),
                  FileManager.default.fileExists(atPath: mountPath),
                  let actualBSD = Self.bsdDeviceFromMountPath(mountPath),
                  actualBSD != Self.bsdDeviceFromMountPath("/") else {
                continue
            }
            var url = URL(fileURLWithPath: mountPath, isDirectory: true)
            url.removeAllCachedResourceValues()
            let vals = try? url.resourceValues(forKeys: [.volumeNameKey, .volumeTotalCapacityKey, .volumeAvailableCapacityKey, .volumeIsReadOnlyKey])
            let isReadOnly = Self.isVolumeReadOnly(mountPath: mountPath, resourceValue: vals?.volumeIsReadOnly)
            detected.append(
                DriveVolume(
                    id: mountPath,
                    name: vals?.volumeName ?? url.lastPathComponent,
                    url: url,
                    fileSystem: .ntfs,
                    totalBytes: Int64(vals?.volumeTotalCapacity ?? 0),
                    availableBytes: Int64(vals?.volumeAvailableCapacity ?? 0),
                    bridgeDescription: CrossPlatformBridge.bridgeDescription(for: .ntfs, isReadOnly: isReadOnly),
                    maxEstimatedSpeedMBps: 440,
                    isExternal: true,
                    isBitLockerMounted: false,
                    isReadOnly: isReadOnly,
                    bsdDeviceID: bsdDevice
                )
            )
        }

        externalDrives = detected
        if let currentID = selectedExternalDriveID,
           !detected.contains(where: { $0.id == currentID }) {
            selectedExternalDriveID = detected.first?.id
        } else if selectedExternalDriveID == nil {
            selectedExternalDriveID = detected.first?.id
        }

        Task { [weak self] in
            await self?.scanLockedBitLockerVolumes()
        }
    }

    public func scanLockedBitLockerVolumes() async {
        let mountedBSDs = Set(bitLockerMounts.values.map(\.physicalBSDDevice))
        let dislockerReady = CrossPlatformBridge.isDislockerAvailable()
        let found = await Task.detached(priority: .utility) {
            Self.detectLockedBitLockerSync(excludingBSDs: mountedBSDs, dislockerAvailable: dislockerReady)
        }.value
        self.lockedBitLockerVolumes = found
    }

    public func unlockBitLockerVolume(
        _ volume: LockedBitLockerVolume,
        secret: String,
        isRecoveryKey: Bool
    ) async throws {
        let trimmed = secret.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else {
            throw BitLockerError.emptySecret
        }
        guard let dislockerPath = CrossPlatformBridge.dislockerExecutablePath() else {
            throw BitLockerError.dislockerNotInstalled
        }

        isUnlockingBitLocker = true
        bitLockerErrorMessage = nil
        defer { isUnlockingBitLocker = false }

        let safeID = volume.bsdDevice.replacingOccurrences(of: "/", with: "_")
        let virtualDir = URL(fileURLWithPath: "/tmp/zestiva_dislocker_\(safeID)", isDirectory: true)
        let mountDir = URL(fileURLWithPath: "/Volumes/Zestiva_BitLocker_\(safeID)", isDirectory: true)

        let flag = isRecoveryKey ? "-p" : "-u"
        let escapedSecret = Self.shellSingleQuoted(trimmed)
        let escapedDevice = Self.shellSingleQuoted(volume.devicePath)
        let escapedVirtual = Self.shellSingleQuoted(virtualDir.path)
        let escapedMount = Self.shellSingleQuoted(mountDir.path)
        let escapedDislocker = Self.shellSingleQuoted(dislockerPath)

        let uid = Darwin.getuid()
        let gid = Darwin.getgid()

        let mountCmd: String
        if let ntfs3gPath = CrossPlatformBridge.ntfs3gExecutablePath() {
            let escapedNTFS3G = Self.shellSingleQuoted(ntfs3gPath)
            mountCmd = "\(escapedNTFS3G) \(Self.shellSingleQuoted(virtualDir.appendingPathComponent("dislocker-file").path)) \(escapedMount) -o local,allow_other,auto_xattr,uid=\(uid),gid=\(gid),volname=\(Self.shellSingleQuoted(volume.name))"
        } else {
            mountCmd = "hdiutil attach -imagekey diskimage-class=CRawDiskImage -mountpoint \(escapedMount) \(Self.shellSingleQuoted(virtualDir.appendingPathComponent("dislocker-file").path))"
        }

        let shellScript = """
        mkdir -p \(escapedVirtual) \(escapedMount) && \
        \(escapedDislocker) -V \(escapedDevice) \(flag)\(escapedSecret) -- \(escapedVirtual) && \
        \(mountCmd)
        """

        let result = await Task.detached(priority: .userInitiated) {
            Self.runPrivilegedShellScript(shellScript)
        }.value

        switch result {
        case .success:
            let record = BitLockerMountRecord(
                mountURL: mountDir,
                dislockerVirtualDir: virtualDir,
                physicalBSDDevice: volume.bsdDevice,
                displayName: "\(volume.name) (BitLocker)"
            )
            bitLockerMounts[mountDir.standardizedFileURL.path] = record
            selectedExternalDriveID = mountDir.path
            refreshExternalDrives()
        case .cancelled:
            throw BitLockerError.cancelledByUser
        case .failure(let message):
            throw BitLockerError.mountFailed(message)
        }
    }

    public func remountNTFSReadWrite(drive: DriveVolume, forceCleanDirtyFlag: Bool = false) async throws {
        guard let ntfs3gPath = CrossPlatformBridge.ntfs3gExecutablePath() else {
            throw EjectError.failed("NTFS 쓰기를 활성화하려면 Homebrew로 macFUSE 및 ntfs-3g-mac을 먼저 설치해야 합니다.\n\n터미널에서 아래 명령을 실행하세요:\nbrew install --cask macfuse\nbrew install gromgit/fuse/ntfs-3g-mac")
        }
        guard let bsd = drive.bsdDeviceID ?? Self.bsdDeviceFromMountPath(drive.url.path) else {
            throw EjectError.failed("대상 NTFS 파티션 장치 경로(/dev/disk*)를 확인할 수 없습니다.")
        }

        cancelAllFolderSizeCalculations(forDriveRoot: drive.url)
        try? await Task.sleep(for: .milliseconds(150))

        let devicePath = bsd.hasPrefix("/dev/") ? bsd : "/dev/\(bsd)"
        let mountPath = drive.url.standardizedFileURL.path
        let escapedNTFS3G = Self.shellSingleQuoted(ntfs3gPath)
        let escapedDev = Self.shellSingleQuoted(devicePath)
        let escapedMount = Self.shellSingleQuoted(mountPath)
        let escapedVol = Self.shellSingleQuoted(drive.name)

        let ntfsfixCmd: String
        if forceCleanDirtyFlag, let ntfsfixPath = CrossPlatformBridge.ntfsfixExecutablePath() {
            ntfsfixCmd = "\(Self.shellSingleQuoted(ntfsfixPath)) -d \(escapedDev) >/dev/null 2>&1 || true;"
        } else {
            ntfsfixCmd = ""
        }

        let uid = Darwin.getuid()
        let gid = Darwin.getgid()
        let mountOptions = forceCleanDirtyFlag
            ? "local,allow_other,auto_xattr,uid=\(uid),gid=\(gid),remove_hiberfile,volname=\(escapedVol)"
            : "local,allow_other,auto_xattr,uid=\(uid),gid=\(gid),volname=\(escapedVol)"

        let script = """
        sync; \
        (diskutil unmount \(escapedMount) || diskutil unmount force \(escapedMount)) || exit $?; \
        \(ntfsfixCmd) \
        mkdir -p \(escapedMount); \
        if ! \(escapedNTFS3G) \(escapedDev) \(escapedMount) -o \(mountOptions); then \
          EC=$?; \
          rmdir \(escapedMount) 2>/dev/null || true; \
          diskutil mount \(escapedDev) >/dev/null 2>&1 || true; \
          exit $EC; \
        fi
        """

        let outcome = await Task.detached(priority: .userInitiated) {
            Self.runPrivilegedShellScript(script)
        }.value

        switch outcome {
        case .success:
            ntfs3gMounts[mountPath] = bsd.replacingOccurrences(of: "/dev/", with: "")
            for _ in 0..<6 {
                try? await Task.sleep(for: .milliseconds(150))
                let fsType = (Self.fsTypeNameFromMountPath(mountPath) ?? "").lowercased()
                if fsType.contains("fuse") || fsType.contains("ntfs-3g") {
                    break
                }
            }
            refreshExternalDrives()
            if let refreshed = externalDrives.first(where: { $0.url.standardizedFileURL.path == mountPath }),
               refreshed.isReadOnly {
                let fsType = Self.fsTypeNameFromMountPath(mountPath) ?? "unknown"
                let writable = FileManager.default.isWritableFile(atPath: mountPath)
                throw EjectError.failed("NTFS-3G 재마운트 후에도 볼륨이 읽기 전용으로 남아 있습니다. Windows에서 '빠른 시작'을 끄거나 안전 제거 후 다시 연결해 주세요.\n(진단 정보: fstype=\(fsType), writable=\(writable), uid=\(uid), gid=\(gid))")
            }
            lastEjectMessage = "\(drive.name) NTFS 볼륨을 읽기/쓰기(NTFS-3G) 모드로 전환했습니다."
        case .cancelled:
            refreshExternalDrives()
            throw BitLockerError.cancelledByUser
        case .failure(let msg):
            try? await Task.sleep(for: .milliseconds(250))
            refreshExternalDrives()
            let lower = msg.lowercased()
            if !forceCleanDirtyFlag,
               (lower.contains("unsafe state") || lower.contains("hibernat") || lower.contains("fast restarting") || lower.contains("unclean") || lower.contains("windows cache") || lower.contains("(14)")) {
                throw EjectError.ntfsUnsafeState(detail: msg)
            }
            if lower.contains("operation not permitted") {
                throw EjectError.fullDiskAccessNeeded(detail: msg)
            }
            if lower.contains("fuse") || lower.contains("kext") || lower.contains("no such file") {
                throw EjectError.failed("macFUSE 커널 확장이 아직 승인되지 않았거나 로드되지 않았습니다.\nMac '시스템 설정 → 개인정보 보호 및 보안'에서 macFUSE 시스템 확장을 허용한 뒤 Mac을 재시동하고 다시 시도해 주세요.\n(\(msg))")
            }
            throw EjectError.failed("NTFS 쓰기 마운트 실패: \(msg)")
        }
    }

    public func cancelFolderSizeCalculation(paneKey: String) {
        folderSizeTasks[paneKey]?.cancel()
        folderSizeTasks.removeValue(forKey: paneKey)
        if let rootPath = folderSizeTaskRoots.removeValue(forKey: paneKey) {
            calculatingFolderURLs = calculatingFolderURLs.filter { url in
                let path = url.standardizedFileURL.path
                return path != rootPath && !path.hasPrefix(rootPath + "/")
            }
        }
    }

    public func cancelAllFolderSizeCalculations(forDriveRoot rootURL: URL) {
        let targetPrefix = rootURL.standardizedFileURL.path
        for (key, rootPath) in folderSizeTaskRoots {
            if rootPath == targetPrefix || rootPath.hasPrefix(targetPrefix + "/") {
                folderSizeTasks[key]?.cancel()
                folderSizeTasks.removeValue(forKey: key)
                folderSizeTaskRoots.removeValue(forKey: key)
            }
        }
        calculatingFolderURLs = calculatingFolderURLs.filter { url in
            let path = url.standardizedFileURL.path
            return path != targetPrefix && !path.hasPrefix(targetPrefix + "/")
        }
    }

    public func safeEjectActiveDrive(force: Bool = false) async throws {
        guard let drive = activeExternalDrive else { return }
        try await safeEjectDrive(drive, force: force)
    }

    public func safeEjectDrive(_ drive: DriveVolume, force: Bool = false) async throws {
        // Stop our own background folder-size enumerator before unmounting so we don't cause OSStatus -47
        cancelAllFolderSizeCalculations(forDriveRoot: drive.url)
        try? await Task.sleep(for: .milliseconds(150))

        let mountKey = drive.url.standardizedFileURL.path

        if let record = bitLockerMounts[mountKey] {
            let escapedMount = Self.shellSingleQuoted(record.mountURL.path)
            let escapedVirtual = Self.shellSingleQuoted(record.dislockerVirtualDir.path)
            let parentDisk = record.physicalBSDDevice.replacingOccurrences(
                of: #"s\d+$"#,
                with: "",
                options: .regularExpression
            )
            let escapedDisk = Self.shellSingleQuoted("/dev/\(parentDisk)")
            let script = """
            sync; \
            umount \(escapedMount) || diskutil unmount force \(escapedMount); \
            umount \(escapedVirtual) || diskutil unmount force \(escapedVirtual); \
            rmdir \(escapedMount) \(escapedVirtual) 2>/dev/null || true; \
            diskutil eject \(escapedDisk)
            """
            let outcome = await Task.detached(priority: .userInitiated) {
                Self.runPrivilegedShellScript(script)
            }.value
            switch outcome {
            case .success:
                bitLockerMounts.removeValue(forKey: mountKey)
                lastEjectMessage = "\(drive.name) BitLocker 볼륨을 역순(파일시스템 → dislocker → 물리 디스크)으로 안전하게 분리했습니다."
                refreshExternalDrives()
            case .cancelled:
                throw BitLockerError.cancelledByUser
            case .failure(let msg):
                throw BitLockerError.mountFailed(msg)
            }
            return
        }

        if force {
            let mountPath = drive.url.path
            let outcome = await Task.detached(priority: .userInitiated) { () -> String? in
                let unmountRes = Self.runProcessWithStderr(
                    executable: "/usr/sbin/diskutil",
                    arguments: ["unmount", "force", mountPath]
                )
                if !unmountRes.success {
                    return unmountRes.errorText
                }
                _ = Self.runProcessWithStderr(
                    executable: "/usr/sbin/diskutil",
                    arguments: ["eject", mountPath]
                )
                return nil
            }.value
            if let errorText = outcome {
                throw EjectError.failed("강제 분리 실패: \(errorText)")
            }
            ntfs3gMounts.removeValue(forKey: mountKey)
            lastEjectMessage = "\(drive.name) 드라이브를 강제 분리했습니다."
            refreshExternalDrives()
            return
        }

        do {
            try NSWorkspace.shared.unmountAndEjectDevice(at: drive.url)
            ntfs3gMounts.removeValue(forKey: mountKey)
            lastEjectMessage = "\(drive.name) 드라이브의 쓰기 캐시를 플러시하고 안전하게 분리했습니다."
            refreshExternalDrives()
        } catch let nsError as NSError {
            // Fallback to diskutil eject once in case OSStatus -47 (fBsyErr) cleared after cancelling enumerator
            let mountPath = drive.url.path
            let fallbackError = await Task.detached(priority: .userInitiated) { () -> String? in
                let res = Self.runProcessWithStderr(
                    executable: "/usr/sbin/diskutil",
                    arguments: ["eject", mountPath]
                )
                return res.success ? nil : res.errorText
            }.value

            if fallbackError == nil {
                ntfs3gMounts.removeValue(forKey: mountKey)
                lastEjectMessage = "\(drive.name) 드라이브의 쓰기 캐시를 플러시하고 안전하게 분리했습니다."
                refreshExternalDrives()
                return
            }

            if nsError.domain == NSOSStatusErrorDomain && nsError.code == -47 {
                throw EjectError.volumeBusy(
                    driveName: drive.name,
                    detail: "OSStatus -47 · \(fallbackError ?? nsError.localizedDescription)"
                )
            }
            throw EjectError.failed(nsError.localizedDescription)
        }
    }

    public func listDirectory(at folderURL: URL, showHiddenFiles: Bool) -> [FileItem] {
        let keys: [URLResourceKey] = [
            .isDirectoryKey,
            .fileSizeKey,
            .contentModificationDateKey,
            .isHiddenKey
        ]
        guard let contents = try? FileManager.default.contentsOfDirectory(
            at: folderURL,
            includingPropertiesForKeys: keys,
            options: []
        ) else {
            return []
        }

        var items: [FileItem] = []
        for itemURL in contents {
            let name = itemURL.lastPathComponent
            let vals = try? itemURL.resourceValues(forKeys: Set(keys))
            let isDir = vals?.isDirectory ?? false
            let size = Int64(vals?.fileSize ?? 0)
            let modDate = vals?.contentModificationDate ?? Date()
            let isJunk = CrossPlatformBridge.isCrossPlatformJunk(name: name)
            let isHidden = (vals?.isHidden ?? false) || name.hasPrefix(".") || isJunk

            if !showHiddenFiles && (isHidden || isJunk) {
                continue
            }

            let childCount: Int? = isDir
                ? (try? FileManager.default.contentsOfDirectory(atPath: itemURL.path).count)
                : nil

            items.append(
                FileItem(
                    id: itemURL.path,
                    name: name,
                    url: itemURL,
                    isDirectory: isDir,
                    sizeBytes: size,
                    modifiedAt: modDate,
                    childCount: childCount,
                    isHidden: isHidden,
                    isSystemJunk: isJunk
                )
            )
        }

        return items.sorted { lhs, rhs in
            if lhs.isDirectory != rhs.isDirectory {
                return lhs.isDirectory && !rhs.isDirectory
            }
            return lhs.name.localizedStandardCompare(rhs.name) == .orderedAscending
        }
    }

    public func calculateFolderSizes(for items: [FileItem], paneKey: String, rootURL: URL? = nil) {
        folderSizeTasks[paneKey]?.cancel()

        let directories = items.filter(\.isDirectory)
        guard !directories.isEmpty else {
            folderSizeTaskRoots.removeValue(forKey: paneKey)
            return
        }

        if let rootURL {
            folderSizeTaskRoots[paneKey] = rootURL.standardizedFileURL.path
        } else if let firstParent = directories.first?.url.deletingLastPathComponent().standardizedFileURL.path {
            folderSizeTaskRoots[paneKey] = firstParent
        }

        let calculator = self.sizeCalculator
        folderSizeTasks[paneKey] = Task { [weak self] in
            guard let self else { return }

            for dir in directories {
                if Task.isCancelled { return }
                let stdURL = dir.url.standardizedFileURL

                if let cached = await calculator.cachedSize(for: stdURL, modifiedAt: dir.modifiedAt) {
                    self.folderSizes[stdURL] = cached
                    self.calculatingFolderURLs.remove(stdURL)
                    continue
                }

                self.calculatingFolderURLs.insert(stdURL)
                let computed = await calculator.computeSize(for: stdURL, modifiedAt: dir.modifiedAt)
                if Task.isCancelled {
                    self.calculatingFolderURLs.remove(stdURL)
                    return
                }
                self.folderSizes[stdURL] = computed
                self.calculatingFolderURLs.remove(stdURL)
            }
        }
    }

    public func invalidateFolderCache(at url: URL) {
        let stdURL = url.standardizedFileURL
        folderSizes.removeValue(forKey: stdURL)
        Task {
            await sizeCalculator.invalidate(url: stdURL)
        }
    }

    private func startObservingWorkspaceVolumes() {
        let center = NSWorkspace.shared.notificationCenter
        mountObserver = center.addObserver(
            forName: NSWorkspace.didMountNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            Task { @MainActor [weak self] in
                self?.refreshExternalDrives()
            }
        }
        unmountObserver = center.addObserver(
            forName: NSWorkspace.didUnmountNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            Task { @MainActor [weak self] in
                self?.refreshExternalDrives()
            }
        }
    }

    private static func parseFileSystem(_ description: String?) -> FileSystemType {
        let lower = (description ?? "").lowercased()
        if lower.contains("apfs") { return .apfs }
        if lower.contains("mac os") || lower.contains("hfs") { return .hfsPlus }
        if lower.contains("ntfs") { return .ntfs }
        if lower.contains("exfat") { return .exFAT }
        if lower.contains("fat32") || lower.contains("ms-dos") { return .fat32 }
        return .unknown
    }

    private nonisolated static func detectLockedBitLockerSync(
        excludingBSDs: Set<String>,
        dislockerAvailable: Bool
    ) -> [LockedBitLockerVolume] {
        guard let listData = runProcessData(executable: "/usr/sbin/diskutil", arguments: ["list", "-plist", "external", "physical"]),
              let plist = try? PropertyListSerialization.propertyList(from: listData, format: nil) as? [String: Any],
              let allDisks = plist["AllDisksAndPartitions"] as? [[String: Any]] else {
            return []
        }

        var results: [LockedBitLockerVolume] = []
        for disk in allDisks {
            let partitions = disk["Partitions"] as? [[String: Any]] ?? []
            for part in partitions {
                guard let bsd = part["DeviceIdentifier"] as? String,
                      !excludingBSDs.contains(bsd) else {
                    continue
                }
                let mountPoint = part["MountPoint"] as? String
                if let mountPoint, !mountPoint.isEmpty {
                    continue
                }

                let content = (part["Content"] as? String ?? "").lowercased()
                let isWindowsPartitionType =
                    content.contains("microsoft basic data") ||
                    content.contains("windows_ntfs") ||
                    content.contains("ebd0a0a2-b9e5-4433-87c0-68b6b72699c7")
                guard isWindowsPartitionType else { continue }

                // Check diskutil info to verify macOS could not identify a plain unencrypted filesystem
                if let infoData = runProcessData(executable: "/usr/sbin/diskutil", arguments: ["info", "-plist", "/dev/\(bsd)"]),
                   let infoPlist = try? PropertyListSerialization.propertyList(from: infoData, format: nil) as? [String: Any] {
                    let fsPersonality = (infoPlist["FilesystemName"] as? String ?? infoPlist["FilesystemType"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
                    if !fsPersonality.isEmpty {
                        // Already recognized as a standard mountable filesystem (not BitLocker)
                        continue
                    }
                    let volName = (infoPlist["VolumeName"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines)
                    let displayName = (volName?.isEmpty == false ? volName! : "BitLocker 암호화 디스크 (\(bsd))")
                    let totalBytes = (infoPlist["TotalSize"] as? NSNumber)?.int64Value
                        ?? (part["Size"] as? NSNumber)?.int64Value
                        ?? 0

                    results.append(
                        LockedBitLockerVolume(
                            bsdDevice: bsd,
                            name: displayName,
                            totalBytes: totalBytes,
                            isDislockerAvailable: dislockerAvailable
                        )
                    )
                }
            }
        }
        return results
    }

    private nonisolated static func bsdDeviceFromMountPath(_ path: String) -> String? {
        var stat = statfs()
        guard statfs(path, &stat) == 0 else { return nil }
        let raw = withUnsafePointer(to: &stat.f_mntfromname.0) { ptr in
            String(cString: ptr)
        }
        if raw.hasPrefix("/dev/") {
            return String(raw.dropFirst(5))
        }
        return raw.isEmpty ? nil : raw
    }

    private nonisolated static func fsTypeNameFromMountPath(_ path: String) -> String? {
        var stat = statfs()
        guard statfs(path, &stat) == 0 else { return nil }
        let raw = withUnsafePointer(to: &stat.f_fstypename.0) { ptr in
            String(cString: ptr)
        }
        return raw.isEmpty ? nil : raw
    }

    private nonisolated static func isVolumeReadOnly(mountPath: String, resourceValue: Bool?) -> Bool {
        var stat = statfs()
        if statfs(mountPath, &stat) == 0 {
            if (stat.f_flags & UInt32(MNT_RDONLY)) != 0 {
                return true
            }
            return !FileManager.default.isWritableFile(atPath: mountPath)
        }
        return resourceValue ?? !FileManager.default.isWritableFile(atPath: mountPath)
    }

    private nonisolated static func runProcessData(executable: String, arguments: [String]) -> Data? {
        let process = Process()
        process.executableURL = URL(fileURLWithPath: executable)
        process.arguments = arguments
        let pipe = Pipe()
        process.standardOutput = pipe
        process.standardError = Pipe()
        do {
            try process.run()
            let data = pipe.fileHandleForReading.readDataToEndOfFile()
            process.waitUntilExit()
            return process.terminationStatus == 0 ? data : nil
        } catch {
            return nil
        }
    }

    private nonisolated static func runProcessWithStderr(executable: String, arguments: [String]) -> (success: Bool, errorText: String) {
        let process = Process()
        process.executableURL = URL(fileURLWithPath: executable)
        process.arguments = arguments
        let errPipe = Pipe()
        process.standardOutput = Pipe()
        process.standardError = errPipe
        do {
            try process.run()
            let errData = errPipe.fileHandleForReading.readDataToEndOfFile()
            process.waitUntilExit()
            let msg = String(data: errData, encoding: .utf8)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
            return (process.terminationStatus == 0, msg)
        } catch {
            return (false, error.localizedDescription)
        }
    }

    private enum PrivilegedOutcome: Sendable {
        case success
        case cancelled
        case failure(String)
    }

    private nonisolated static func runPrivilegedShellScript(_ shellCommand: String) -> PrivilegedOutcome {
        let escapedForAppleScript = shellCommand
            .replacingOccurrences(of: "\\", with: "\\\\")
            .replacingOccurrences(of: "\"", with: "\\\"")
        let appleScriptSource = "do shell script \"\(escapedForAppleScript)\" with administrator privileges"

        let process = Process()
        process.executableURL = URL(fileURLWithPath: "/usr/bin/osascript")
        process.arguments = ["-e", appleScriptSource]
        let outPipe = Pipe()
        let errPipe = Pipe()
        process.standardOutput = outPipe
        process.standardError = errPipe

        do {
            try process.run()
            let errData = errPipe.fileHandleForReading.readDataToEndOfFile()
            process.waitUntilExit()
            if process.terminationStatus == 0 {
                return .success
            }
            let errText = String(data: errData, encoding: .utf8)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? "알 수 없는 오류"
            if errText.contains("-128") || errText.localizedCaseInsensitiveContains("User canceled") {
                return .cancelled
            }
            return .failure(errText)
        } catch {
            return .failure(error.localizedDescription)
        }
    }

    private nonisolated static func shellSingleQuoted(_ value: String) -> String {
        "'" + value.replacingOccurrences(of: "'", with: "'\"'\"'") + "'"
    }
}
