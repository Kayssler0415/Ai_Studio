import Foundation

public enum AppConstants {
    public static let appName = "Zestiva Finder"
    public static let appVersion = "Ver 1.6.0(26.12.30)"
    public static let fat32MaxFileSizeBytes: Int64 = 4 * 1024 * 1024 * 1024 // 4 GB
    public static let oneGigabyteBytes: Int64 = 1_073_741_824 // 1 GB highlight threshold
}

public enum FileSystemType: String, Sendable, Codable, CaseIterable {
    case apfs = "APFS"
    case hfsPlus = "HFS+"
    case ntfs = "NTFS"
    case exFAT = "exFAT"
    case fat32 = "FAT32"
    case unknown = "Unknown"

    public var isWindowsFormat: Bool {
        switch self {
        case .ntfs, .exFAT, .fat32:
            return true
        case .apfs, .hfsPlus, .unknown:
            return false
        }
    }

    public var originOSLabel: String {
        switch self {
        case .apfs, .hfsPlus:
            return "Mac 포맷"
        case .ntfs, .fat32:
            return "Windows 포맷"
        case .exFAT:
            return "크로스 플랫폼"
        case .unknown:
            return "기타"
        }
    }
}

public struct DriveVolume: Identifiable, Sendable, Hashable {
    public let id: String
    public let name: String
    public let url: URL
    public let fileSystem: FileSystemType
    public let totalBytes: Int64
    public let availableBytes: Int64
    public let bridgeDescription: String
    public let maxEstimatedSpeedMBps: Double
    public let isExternal: Bool
    public let isBitLockerMounted: Bool
    public let isReadOnly: Bool
    public let bsdDeviceID: String?

    public init(
        id: String,
        name: String,
        url: URL,
        fileSystem: FileSystemType,
        totalBytes: Int64,
        availableBytes: Int64,
        bridgeDescription: String,
        maxEstimatedSpeedMBps: Double,
        isExternal: Bool,
        isBitLockerMounted: Bool = false,
        isReadOnly: Bool = false,
        bsdDeviceID: String? = nil
    ) {
        self.id = id
        self.name = name
        self.url = url
        self.fileSystem = fileSystem
        self.totalBytes = totalBytes
        self.availableBytes = availableBytes
        self.bridgeDescription = bridgeDescription
        self.maxEstimatedSpeedMBps = maxEstimatedSpeedMBps
        self.isExternal = isExternal
        self.isBitLockerMounted = isBitLockerMounted
        self.isReadOnly = isReadOnly
        self.bsdDeviceID = bsdDeviceID
    }

    public var usedBytes: Int64 {
        max(0, totalBytes - availableBytes)
    }

    public var usageRatio: Double {
        guard totalBytes > 0 else { return 0 }
        return min(1.0, max(0.0, Double(usedBytes) / Double(totalBytes)))
    }
}

public struct LockedBitLockerVolume: Identifiable, Sendable, Hashable {
    public let id: String
    public let bsdDevice: String
    public let devicePath: String
    public let name: String
    public let totalBytes: Int64
    public let isDislockerAvailable: Bool

    public init(
        bsdDevice: String,
        name: String,
        totalBytes: Int64,
        isDislockerAvailable: Bool
    ) {
        self.id = bsdDevice
        self.bsdDevice = bsdDevice
        self.devicePath = "/dev/\(bsdDevice)"
        self.name = name
        self.totalBytes = totalBytes
        self.isDislockerAvailable = isDislockerAvailable
    }
}

public struct FileItem: Identifiable, Sendable, Hashable {
    public let id: String
    public let name: String
    public let url: URL
    public let isDirectory: Bool
    public let sizeBytes: Int64
    public let modifiedAt: Date
    public let childCount: Int?
    public let isHidden: Bool
    public let isSystemJunk: Bool

    public init(
        id: String,
        name: String,
        url: URL,
        isDirectory: Bool,
        sizeBytes: Int64,
        modifiedAt: Date,
        childCount: Int?,
        isHidden: Bool = false,
        isSystemJunk: Bool = false
    ) {
        self.id = id
        self.name = name
        self.url = url
        self.isDirectory = isDirectory
        self.sizeBytes = sizeBytes
        self.modifiedAt = modifiedAt
        self.childCount = childCount
        self.isHidden = isHidden
        self.isSystemJunk = isSystemJunk
    }

    public var fileExtension: String {
        url.pathExtension.lowercased()
    }
}

public enum DirectorySortOption: String, Sendable, CaseIterable, Identifiable {
    case name = "이름순"
    case size = "크기순"
    case date = "수정일순"

    public var id: String { rawValue }
}

public enum TransferDirection: String, Sendable, Codable {
    case macToExternal = "mac-to-ext"
    case externalToMac = "ext-to-mac"

    public var arrowSymbol: String {
        self == .macToExternal ? "→" : "←"
    }
}

public enum TransferStatus: String, Sendable, Codable {
    case queued
    case transferring
    case paused
    case completed
    case error
    case cancelled
}

public enum TransferErrorCode: String, Sendable, Codable {
    case fat32SizeLimit = "FAT32_SIZE_LIMIT"
    case ioBufferTimeout = "IO_BUFFER_TIMEOUT"
    case permissionDenied = "PERMISSION_DENIED"
    case checksumMismatch = "CHECKSUM_MISMATCH"
    case driveDisconnected = "DRIVE_DISCONNECTED"
}

public struct TransferJob: Identifiable, Sendable {
    public let id: UUID
    public let sessionID: UUID
    public let fileName: String
    public let sourceURL: URL
    public let destinationURL: URL
    public let direction: TransferDirection
    public let sourceFS: FileSystemType
    public let targetFS: FileSystemType
    public let totalBytes: Int64
    public var transferredBytes: Int64
    public var status: TransferStatus
    public var speedMBps: Double
    public let startedAt: Date
    public var completedAt: Date?
    public var errorCode: TransferErrorCode?
    public var errorMessage: String?
    public var sha256Digest: String?

    public init(
        id: UUID,
        sessionID: UUID = UUID(),
        fileName: String,
        sourceURL: URL,
        destinationURL: URL,
        direction: TransferDirection,
        sourceFS: FileSystemType,
        targetFS: FileSystemType,
        totalBytes: Int64,
        transferredBytes: Int64,
        status: TransferStatus,
        speedMBps: Double,
        startedAt: Date,
        completedAt: Date? = nil,
        errorCode: TransferErrorCode? = nil,
        errorMessage: String? = nil,
        sha256Digest: String? = nil
    ) {
        self.id = id
        self.sessionID = sessionID
        self.fileName = fileName
        self.sourceURL = sourceURL
        self.destinationURL = destinationURL
        self.direction = direction
        self.sourceFS = sourceFS
        self.targetFS = targetFS
        self.totalBytes = totalBytes
        self.transferredBytes = transferredBytes
        self.status = status
        self.speedMBps = speedMBps
        self.startedAt = startedAt
        self.completedAt = completedAt
        self.errorCode = errorCode
        self.errorMessage = errorMessage
        self.sha256Digest = sha256Digest
    }

    public var progress: Double {
        guard totalBytes > 0 else { return status == .completed ? 1.0 : 0.0 }
        return min(1.0, max(0.0, Double(transferredBytes) / Double(totalBytes)))
    }

    public var remainingBytes: Int64 {
        max(0, totalBytes - transferredBytes)
    }
}

public struct TransferSpeedPoint: Identifiable, Sendable {
    public let id: UUID
    public let timestamp: Date
    public let speedMBps: Double

    public init(id: UUID = UUID(), timestamp: Date = Date(), speedMBps: Double) {
        self.id = id
        self.timestamp = timestamp
        self.speedMBps = speedMBps
    }
}

public enum SyncState: Sendable, Equatable {
    case idle
    case syncing
    case paused
    case completed
    case error
}

public enum SyncMode: String, Sendable, CaseIterable, Identifiable {
    case bidirectional = "양방향 최신 병합"
    case macToExternal = "Mac 폴더 → 외장 폴더"
    case externalToMac = "외장 폴더 → Mac 폴더"

    public var id: String { rawValue }

    public var subtitle: String {
        switch self {
        case .bidirectional:
            return "선택된 두 폴더의 신규·최신 파일을 서로 반영"
        case .macToExternal:
            return "현재 Mac 폴더의 변경 사항만 외장 폴더로 복사"
        case .externalToMac:
            return "현재 외장 폴더의 파일을 Mac 폴더로 가져오기"
        }
    }
}

public enum SyncActionKind: Sendable {
    case copyToExternal
    case copyToMac
    case conflictNewerMac
    case conflictNewerExternal
    case sanitizeName
}

public struct SyncDiffItem: Identifiable, Sendable {
    public let id: UUID
    public let relativePath: String
    public let fileName: String
    public let sourceURL: URL
    public let destinationURL: URL
    public let sizeBytes: Int64
    public let action: SyncActionKind
    public let reason: String
    public var isSelected: Bool
}

public enum LogStatus: String, Sendable, Codable, CaseIterable {
    case completed = "완료"
    case error = "오류"
    case cancelled = "취소"
}

public struct LogEntry: Identifiable, Sendable, Codable {
    public let id: UUID
    public let timestamp: Date
    public let fileName: String
    public let direction: TransferDirection
    public let sourceFS: FileSystemType
    public let targetFS: FileSystemType
    public let sizeBytes: Int64
    public let durationSeconds: Double
    public let avgSpeedMBps: Double
    public let status: LogStatus
    public let message: String
    public let checksum: String?
}

public struct TransferSessionLog: Identifiable, Sendable, Codable {
    public let id: UUID
    public let startedAt: Date
    public var completedAt: Date?
    public let title: String
    public let direction: TransferDirection
    public let sourceFS: FileSystemType
    public let targetFS: FileSystemType
    public var totalFiles: Int
    public var totalBytes: Int64
    public var entries: [LogEntry]

    public var completedCount: Int {
        entries.filter { $0.status == .completed }.count
    }

    public var errorCount: Int {
        entries.filter { $0.status == .error }.count
    }

    public var cancelledCount: Int {
        entries.filter { $0.status == .cancelled }.count
    }

    public var avgSpeedMBps: Double {
        let valid = entries.filter { $0.status == .completed && $0.avgSpeedMBps > 0 }
        guard !valid.isEmpty else { return 0 }
        return valid.reduce(0) { $0 + $1.avgSpeedMBps } / Double(valid.count)
    }
}

public enum AppViewTab: String, Sendable, CaseIterable, Identifiable {
    case explorer = "듀얼 탐색기"
    case monitor = "전송 모니터"
    case logs = "전송 기록"

    public var id: String { rawValue }
}

public enum Formatters {
    public static func bytes(_ count: Int64) -> String {
        let formatter = ByteCountFormatter()
        formatter.allowedUnits = [.useBytes, .useKB, .useMB, .useGB, .useTB]
        formatter.countStyle = .file
        return formatter.string(fromByteCount: count)
    }

    public static func eta(seconds: Double) -> String {
        guard seconds.isFinite, seconds > 0 else { return "계산 중..." }
        let total = Int(ceil(seconds))
        if total < 60 { return "약 \(total)초" }
        let mins = total / 60
        let secs = total % 60
        if mins < 60 { return "약 \(mins)분 \(secs)초" }
        let hours = mins / 60
        let remMins = mins % 60
        return "약 \(hours)시간 \(remMins)분"
    }

    public static func timestamp(_ date: Date) -> String {
        let f = DateFormatter()
        f.dateFormat = "yyyy-MM-dd HH:mm:ss"
        return f.string(from: date)
    }

    public static func shortDate(_ date: Date) -> String {
        let f = DateFormatter()
        f.dateFormat = "yyyy-MM-dd HH:mm"
        return f.string(from: date)
    }
}
