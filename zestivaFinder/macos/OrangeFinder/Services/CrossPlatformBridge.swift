import Foundation

public enum CrossPlatformBridge {
    private static let windowsReservedCharacters = CharacterSet(charactersIn: "<>:\"/\\|?*")

    private static let windowsSystemJunkNames: Set<String> = [
        "$recycle.bin",
        "system volume information",
        "thumbs.db",
        "desktop.ini",
        "$windows.~bt",
        "recycler",
        "recovery",
        "pagefile.sys",
        "hiberfil.sys",
        "swapfile.sys"
    ]

    public static func isMacJunkFile(name: String) -> Bool {
        name == ".DS_Store" || name.hasPrefix("._") || name == ".Spotlight-V100" || name == ".Trashes" || name == ".fseventsd"
    }

    public static func isWindowsSystemJunk(name: String) -> Bool {
        let lower = name.lowercased()
        return windowsSystemJunkNames.contains(lower) || lower.hasPrefix("~$")
    }

    public static func isCrossPlatformJunk(name: String) -> Bool {
        isMacJunkFile(name: name) || isWindowsSystemJunk(name: name)
    }

    public static func sanitizeFilename(_ name: String, for targetFS: FileSystemType) -> (sanitized: String, changed: Bool) {
        guard targetFS.isWindowsFormat else {
            return (name, false)
        }
        let scalars = name.unicodeScalars.map { scalar -> UnicodeScalar in
            windowsReservedCharacters.contains(scalar) ? "_" : scalar
        }
        let cleaned = String(String.UnicodeScalarView(scalars)).trimmingCharacters(in: .whitespaces)
        let finalName = cleaned.isEmpty ? "unnamed_file" : cleaned
        return (finalName, finalName != name)
    }

    public static func ntfs3gExecutablePath() -> String? {
        let candidates = [
            "/opt/homebrew/bin/ntfs-3g",
            "/usr/local/bin/ntfs-3g"
        ]
        return candidates.first { FileManager.default.isExecutableFile(atPath: $0) }
    }

    public static func ntfsfixExecutablePath() -> String? {
        let candidates = [
            "/opt/homebrew/bin/ntfsfix",
            "/usr/local/bin/ntfsfix"
        ]
        return candidates.first { FileManager.default.isExecutableFile(atPath: $0) }
    }

    public static func dislockerExecutablePath() -> String? {
        let candidates = [
            "/opt/homebrew/bin/dislocker",
            "/usr/local/bin/dislocker",
            "/opt/homebrew/bin/dislocker-fuse",
            "/usr/local/bin/dislocker-fuse"
        ]
        return candidates.first { FileManager.default.isExecutableFile(atPath: $0) }
    }

    public static func isDislockerAvailable() -> Bool {
        dislockerExecutablePath() != nil
    }

    public static func isNTFSWriteBridgeAvailable() -> Bool {
        if ntfs3gExecutablePath() != nil {
            return true
        }
        let fuseLibs = [
            "/usr/local/lib/libfuse-t.dylib",
            "/Library/Frameworks/fuse_t.framework",
            "/Library/Filesystems/macfuse.fs"
        ]
        return fuseLibs.contains { FileManager.default.fileExists(atPath: $0) }
    }

    public static func bridgeDescription(
        for fs: FileSystemType,
        isBitLockerMounted: Bool = false,
        isReadOnly: Bool = false
    ) -> String {
        if isBitLockerMounted {
            return "BitLocker 복호화 마운트 활성 (dislocker + FUSE)"
        }
        switch fs {
        case .apfs:
            return "APFS 네이티브 고속 전송"
        case .hfsPlus:
            return "Mac OS 확장 (HFS+) 네이티브"
        case .ntfs:
            if !isReadOnly {
                return "NTFS 읽기/쓰기 브릿지 활성 (NTFS-3G)"
            }
            return isNTFSWriteBridgeAvailable()
                ? "NTFS 읽기 전용 ('쓰기 활성화' 버튼으로 R/W 전환)"
                : "NTFS 읽기 전용 (쓰기는 macFUSE + NTFS-3G 필요)"
        case .exFAT:
            return "Mac/Windows 공용 exFAT · 메타데이터 자동 정리"
        case .fat32:
            return "FAT32 호환 모드 (단일 파일 최대 4GB 제한)"
        case .unknown:
            return "표준 POSIX 파일 시스템"
        }
    }
}
