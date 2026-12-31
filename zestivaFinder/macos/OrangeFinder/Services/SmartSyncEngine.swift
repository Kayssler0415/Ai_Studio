import Foundation

public enum SmartSyncEngine {
    private struct ScannedFile {
        let relativePath: String
        let url: URL
        let sizeBytes: Int64
        let modifiedAt: Date
    }

    /// Compares currently opened Left Mac folder and Right External folder incrementally.
    /// Includes 2-second timestamp tolerance for FAT32/exFAT cross-platform precision.
    public static func computeDiffs(
        macFolderURL: URL,
        externalFolderURL: URL,
        externalFS: FileSystemType,
        mode: SyncMode,
        excludeMacJunk: Bool,
        excludeHiddenFiles: Bool = true
    ) -> [SyncDiffItem] {
        let macFiles = scanFolder(
            rootURL: macFolderURL,
            excludeMacJunk: excludeMacJunk,
            excludeHiddenFiles: excludeHiddenFiles
        )
        let extFiles = scanFolder(
            rootURL: externalFolderURL,
            excludeMacJunk: excludeMacJunk,
            excludeHiddenFiles: excludeHiddenFiles
        )

        let macMap = Dictionary(uniqueKeysWithValues: macFiles.map { ($0.relativePath, $0) })
        let extMap = Dictionary(uniqueKeysWithValues: extFiles.map { ($0.relativePath, $0) })

        var diffs: [SyncDiffItem] = []

        if mode == .bidirectional || mode == .macToExternal {
            for macFile in macFiles {
                let sanitized = CrossPlatformBridge.sanitizeFilename(macFile.url.lastPathComponent, for: externalFS)
                let targetRelative = macFile.relativePath
                let destURL = externalFolderURL.appendingPathComponent(targetRelative)

                if let extMatch = extMap[macFile.relativePath] {
                    let timeDiff = macFile.modifiedAt.timeIntervalSince(extMatch.modifiedAt)
                    if timeDiff > 2.0 || macFile.sizeBytes != extMatch.sizeBytes {
                        if timeDiff >= -2.0 {
                            diffs.append(
                                SyncDiffItem(
                                    id: UUID(),
                                    relativePath: macFile.relativePath,
                                    fileName: sanitized.sanitized,
                                    sourceURL: macFile.url,
                                    destinationURL: destURL,
                                    sizeBytes: macFile.sizeBytes,
                                    action: .conflictNewerMac,
                                    reason: "Mac 폴더 버전이 더 최신 (\(Formatters.shortDate(macFile.modifiedAt)))",
                                    isSelected: true
                                )
                            )
                        }
                    }
                } else {
                    diffs.append(
                        SyncDiffItem(
                            id: UUID(),
                            relativePath: macFile.relativePath,
                            fileName: sanitized.sanitized,
                            sourceURL: macFile.url,
                            destinationURL: destURL,
                            sizeBytes: macFile.sizeBytes,
                            action: sanitized.changed ? .sanitizeName : .copyToExternal,
                            reason: sanitized.changed
                                ? "\(externalFS.rawValue) 호환을 위해 파일명 특수문자 자동 치환 후 복사"
                                : "대상 폴더에 없는 신규 파일 (\(externalFS.rawValue) 쓰기 브릿지)",
                            isSelected: true
                        )
                    )
                }
            }
        }

        if mode == .bidirectional || mode == .externalToMac {
            for extFile in extFiles {
                let destURL = macFolderURL.appendingPathComponent(extFile.relativePath)

                if let macMatch = macMap[extFile.relativePath] {
                    let timeDiff = extFile.modifiedAt.timeIntervalSince(macMatch.modifiedAt)
                    if timeDiff > 2.0 {
                        diffs.append(
                            SyncDiffItem(
                                id: UUID(),
                                relativePath: extFile.relativePath,
                                fileName: extFile.url.lastPathComponent,
                                sourceURL: extFile.url,
                                destinationURL: destURL,
                                sizeBytes: extFile.sizeBytes,
                                action: .conflictNewerExternal,
                                reason: "외장 폴더 버전이 더 최신 (\(Formatters.shortDate(extFile.modifiedAt)))",
                                isSelected: true
                            )
                        )
                    }
                } else {
                    diffs.append(
                        SyncDiffItem(
                            id: UUID(),
                            relativePath: extFile.relativePath,
                            fileName: extFile.url.lastPathComponent,
                            sourceURL: extFile.url,
                            destinationURL: destURL,
                            sizeBytes: extFile.sizeBytes,
                            action: .copyToMac,
                            reason: "Mac 폴더에 없는 신규 파일 (\(externalFS.rawValue) → APFS 가져오기)",
                            isSelected: true
                        )
                    )
                }
            }
        }

        return diffs.sorted { $0.relativePath < $1.relativePath }
    }

    private static func scanFolder(
        rootURL: URL,
        excludeMacJunk: Bool,
        excludeHiddenFiles: Bool
    ) -> [ScannedFile] {
        guard let enumerator = FileManager.default.enumerator(
            at: rootURL,
            includingPropertiesForKeys: [.isRegularFileKey, .isDirectoryKey, .isHiddenKey, .fileSizeKey, .contentModificationDateKey],
            options: [.skipsPackageDescendants]
        ) else {
            return []
        }

        var results: [ScannedFile] = []
        let baseComponentsCount = rootURL.standardizedFileURL.pathComponents.count

        for case let fileURL as URL in enumerator {
            let name = fileURL.lastPathComponent
            let vals = try? fileURL.resourceValues(forKeys: [.isRegularFileKey, .isDirectoryKey, .isHiddenKey, .fileSizeKey, .contentModificationDateKey])
            let isDir = vals?.isDirectory ?? false
            let isJunk = CrossPlatformBridge.isCrossPlatformJunk(name: name)
            let isHidden = (vals?.isHidden ?? false) || name.hasPrefix(".")

            if (excludeMacJunk && isJunk) || (excludeHiddenFiles && isHidden) {
                if isDir {
                    enumerator.skipDescendants()
                }
                continue
            }

            guard vals?.isRegularFile == true else { continue }

            let stdComponents = fileURL.standardizedFileURL.pathComponents
            let relPath = stdComponents.dropFirst(baseComponentsCount).joined(separator: "/")
            guard !relPath.isEmpty else { continue }

            results.append(
                ScannedFile(
                    relativePath: relPath,
                    url: fileURL,
                    sizeBytes: Int64(vals?.fileSize ?? 0),
                    modifiedAt: vals?.contentModificationDate ?? Date()
                )
            )
        }
        return results
    }
}
