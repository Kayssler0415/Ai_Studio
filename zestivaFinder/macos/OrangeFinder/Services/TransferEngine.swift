import AppKit
import CryptoKit
import Darwin
import Foundation
import Observation
import UserNotifications

public actor FileTransferWorker {
    public struct ProgressSnapshot: Sendable {
        public let transferredBytes: Int64
        public let deltaBytes: Int64
        public let instantSpeedMBps: Double
    }

    /// Files under 64 MB without checksum/resume take the zero-overhead kernel copyfile path.
    public static let largeFileThresholdBytes: Int64 = 64 * 1024 * 1024 // 64 MB
    /// Page-aligned 16 MB reusable buffer for high sequential SSD/exFAT throughput.
    private static let streamBufferBytes = 16 * 1024 * 1024 // 16 MB

    private var pausedJobIDs: Set<UUID> = []
    private var globalPaused = false

    public func setGlobalPaused(_ paused: Bool) {
        globalPaused = paused
    }

    public func setJobPaused(_ id: UUID, paused: Bool) {
        if paused {
            pausedJobIDs.insert(id)
        } else {
            pausedJobIDs.remove(id)
        }
    }

    public func resetPauseState() {
        globalPaused = false
        pausedJobIDs.removeAll()
    }

    private func waitWhilePaused(
        jobID: UUID,
        totalTransferred: Int64,
        onProgress: (@Sendable (ProgressSnapshot) -> Void)?
    ) async throws {
        while globalPaused || pausedJobIDs.contains(jobID) {
            try Task.checkCancellation()
            onProgress?(ProgressSnapshot(transferredBytes: totalTransferred, deltaBytes: 0, instantSpeedMBps: 0))
            try await Task.sleep(for: .milliseconds(150))
        }
    }

    public func copyFile(
        jobID: UUID,
        sourceURL: URL,
        destinationURL: URL,
        expectedSizeBytes: Int64,
        initialOffset: Int64 = 0,
        verifyChecksum: Bool = false,
        onProgress: (@Sendable (ProgressSnapshot) -> Void)? = nil
    ) async throws -> String? {
        try await waitWhilePaused(jobID: jobID, totalTransferred: initialOffset, onProgress: onProgress)
        try Task.checkCancellation()

        let fm = FileManager.default
        let sourcePath = sourceURL.path
        let destPath = destinationURL.path
        let parentDir = destinationURL.deletingLastPathComponent()

        // Fast Path: Direct kernel copyfile(COPYFILE_DATA | COPYFILE_UNLINK) for files < 64 MB
        // Skips redundant stat/fileExists/removeItem syscalls, temp files, per-file fsync,
        // and prevents macOS AppleDouble (._) junk files on exFAT/NTFS/FAT32 drives.
        let useFastKernelCopy = !verifyChecksum && initialOffset == 0 && expectedSizeBytes < Self.largeFileThresholdBytes
        if useFastKernelCopy {
            let flags = copyfile_flags_t(COPYFILE_DATA | COPYFILE_UNLINK)
            var copyStatus = sourcePath.withCString { srcPtr in
                destPath.withCString { dstPtr in
                    copyfile(srcPtr, dstPtr, nil, flags)
                }
            }

            // If parent directory was not pre-created yet, create it once and retry copyfile
            if copyStatus != 0 && Darwin.errno == ENOENT {
                try fm.createDirectory(at: parentDir, withIntermediateDirectories: true)
                copyStatus = sourcePath.withCString { srcPtr in
                    destPath.withCString { dstPtr in
                        copyfile(srcPtr, dstPtr, nil, flags)
                    }
                }
            }

            if copyStatus == 0 {
                return nil
            }
            // Fall through to POSIX buffered stream copy if copyfile fails (e.g., certain FUSE mounts)
        }

        // Streamed Path: Zero-allocation POSIX open/read/write with single page-aligned 16 MB buffer.
        // Uses F_RDAHEAD for optimal sequential SSD read-ahead and releases FDs instantaneously on cancel.
        let useTempFile = initialOffset > 0 || expectedSizeBytes >= Self.largeFileThresholdBytes
        let writeURL = useTempFile
            ? parentDir.appendingPathComponent(".zestiva_tmp_\(jobID.uuidString)")
            : destinationURL
        let writePath = writeURL.path

        if !fm.fileExists(atPath: parentDir.path) {
            try fm.createDirectory(at: parentDir, withIntermediateDirectories: true)
        }

        let srcFD = sourcePath.withCString { Darwin.open($0, O_RDONLY) }
        guard srcFD >= 0 else {
            let err = Darwin.errno
            throw NSError(
                domain: "ZestivaFinder.Transfer",
                code: Int(err),
                userInfo: [NSLocalizedDescriptionKey: "원본 파일을 열 수 없습니다(\(String(cString: Darwin.strerror(err)))): \(sourceURL.lastPathComponent)"]
            )
        }
        var srcClosed = false
        defer {
            if !srcClosed {
                Darwin.close(srcFD)
            }
        }
        _ = Darwin.fcntl(srcFD, F_RDAHEAD, 1)

        let openFlags = O_WRONLY | O_CREAT | (initialOffset > 0 ? 0 : O_TRUNC)
        let dstFD = writePath.withCString { Darwin.open($0, openFlags, mode_t(0o644)) }
        guard dstFD >= 0 else {
            let err = Darwin.errno
            throw NSError(
                domain: "ZestivaFinder.Transfer",
                code: Int(err),
                userInfo: [NSLocalizedDescriptionKey: "대상 파일을 생성할 수 없습니다(\(String(cString: Darwin.strerror(err)))). 읽기 전용 볼륨 또는 권한을 확인해 주세요."]
            )
        }
        var dstClosed = false
        defer {
            if !dstClosed {
                Darwin.close(dstFD)
            }
        }

        if initialOffset > 0 {
            if Darwin.lseek(srcFD, initialOffset, SEEK_SET) < 0 ||
                Darwin.ftruncate(dstFD, initialOffset) < 0 ||
                Darwin.lseek(dstFD, initialOffset, SEEK_SET) < 0 {
                let err = Darwin.errno
                throw NSError(
                    domain: "ZestivaFinder.Transfer",
                    code: Int(err),
                    userInfo: [NSLocalizedDescriptionKey: "이어받기 오프셋 이동 실패: \(String(cString: Darwin.strerror(err)))"]
                )
            }
        }

        let bufferSize = Self.streamBufferBytes
        let buffer = UnsafeMutableRawPointer.allocate(byteCount: bufferSize, alignment: 4096)
        defer { buffer.deallocate() }

        let fileStart = ContinuousClock.now
        var totalTransferred = initialOffset
        var hasher: SHA256? = verifyChecksum ? SHA256() : nil
        var lastTick = fileStart
        var bytesSinceTick: Int64 = 0

        do {
            while true {
                try Task.checkCancellation()

                if globalPaused || pausedJobIDs.contains(jobID) {
                    try await waitWhilePaused(jobID: jobID, totalTransferred: totalTransferred, onProgress: onProgress)
                    lastTick = .now
                    bytesSinceTick = 0
                }

                var bytesRead = 0
                while true {
                    let r = Darwin.read(srcFD, buffer, bufferSize)
                    if r < 0 && Darwin.errno == EINTR {
                        continue
                    }
                    if r < 0 {
                        let err = Darwin.errno
                        throw NSError(
                            domain: "ZestivaFinder.Transfer",
                            code: Int(err),
                            userInfo: [NSLocalizedDescriptionKey: "파일 읽기 오류: \(String(cString: Darwin.strerror(err)))"]
                        )
                    }
                    bytesRead = r
                    break
                }

                if bytesRead == 0 {
                    break
                }

                var totalWritten = 0
                while totalWritten < bytesRead {
                    try Task.checkCancellation()
                    let w = Darwin.write(dstFD, buffer.advanced(by: totalWritten), bytesRead - totalWritten)
                    if w < 0 && Darwin.errno == EINTR {
                        continue
                    }
                    if w < 0 {
                        let err = Darwin.errno
                        throw NSError(
                            domain: "ZestivaFinder.Transfer",
                            code: Int(err),
                            userInfo: [NSLocalizedDescriptionKey: "파일 쓰기 오류: \(String(cString: Darwin.strerror(err)))"]
                        )
                    }
                    totalWritten += w
                }

                if hasher != nil {
                    hasher?.update(bufferPointer: UnsafeRawBufferPointer(start: buffer, count: bytesRead))
                }

                totalTransferred += Int64(bytesRead)
                bytesSinceTick += Int64(bytesRead)

                let elapsed = lastTick.duration(to: .now)
                let seconds = Double(elapsed.components.seconds) + Double(elapsed.components.attoseconds) / 1e18
                if seconds >= 0.18 {
                    let speedMBps = (Double(bytesSinceTick) / (1024.0 * 1024.0)) / max(seconds, 0.001)
                    onProgress?(
                        ProgressSnapshot(
                            transferredBytes: totalTransferred,
                            deltaBytes: bytesSinceTick,
                            instantSpeedMBps: speedMBps
                        )
                    )
                    lastTick = .now
                    bytesSinceTick = 0
                }
            }
        } catch is CancellationError {
            // Release file descriptors immediately and clean up partial temp file so the SSD can eject cleanly
            Darwin.close(dstFD)
            dstClosed = true
            Darwin.close(srcFD)
            srcClosed = true
            if useTempFile {
                writePath.withCString { _ = Darwin.unlink($0) }
            }
            throw CancellationError()
        }

        Darwin.close(dstFD)
        dstClosed = true
        Darwin.close(srcFD)
        srcClosed = true

        if useTempFile {
            if fm.fileExists(atPath: destinationURL.path) {
                try fm.removeItem(at: destinationURL)
            }
            try fm.moveItem(at: writeURL, to: destinationURL)
        }

        if bytesSinceTick > 0 {
            let totalElapsed = fileStart.duration(to: .now)
            let totalSeconds = max(0.001, Double(totalElapsed.components.seconds) + Double(totalElapsed.components.attoseconds) / 1e18)
            let finalSpeedMBps = (Double(max(bytesSinceTick, totalTransferred - initialOffset)) / (1024.0 * 1024.0)) / totalSeconds
            onProgress?(
                ProgressSnapshot(
                    transferredBytes: totalTransferred,
                    deltaBytes: bytesSinceTick,
                    instantSpeedMBps: finalSpeedMBps
                )
            )
        }

        guard let finalHasher = hasher else {
            return nil
        }
        let digest = finalHasher.finalize()
        let hexPrefix = digest.prefix(4).map { String(format: "%02x", $0) }.joined()
        return "SHA256:\(hexPrefix)"
    }
}

@MainActor
@Observable
public final class TransferCoordinator {
    public static let maxStoredSessions = 5
    /// Tuned for SSD/exFAT: 8 concurrent small-file kernel copies saturate IOPS cleanly.
    private static let maxConcurrentSmallFiles = 8

    public private(set) var jobs: [TransferJob] = []
    public private(set) var speedHistory: [TransferSpeedPoint] = []
    public private(set) var sessions: [TransferSessionLog] = []
    public private(set) var isGlobalPaused = false
    public private(set) var isPreparingBatch = false
    public private(set) var liveBatchSpeedMBps: Double = 0
    public var autoShutdownOnComplete = false
    public var verifyChecksumEnabled = false
    public var errorAlertJob: TransferJob?
    public var completionAlertMessage: String?
    public var shutdownSecondsLeft: Int?
    public var notificationStatusText: String = "알림 대기"

    // O(1) maintained counters (avoids scanning tens of thousands of jobs on every UI redraw)
    public private(set) var activeOrQueuedCount: Int = 0
    public private(set) var pausedCount: Int = 0
    public private(set) var completedJobCount: Int = 0
    public private(set) var errorCount: Int = 0
    public private(set) var cancelledCount: Int = 0
    public private(set) var batchTotalCount: Int = 0
    public private(set) var overallTotalBytes: Int64 = 0
    public private(set) var overallTransferredBytes: Int64 = 0
    public private(set) var totalRemainingBytes: Int64 = 0
    public private(set) var activeTransferringFileName: String?

    private let worker = FileTransferWorker()
    private var activeTasks: [UUID: Task<Void, Never>] = [:]
    private var prepareBatchTask: Task<Void, Never>?
    private var activeLargeJobID: UUID?
    private var jobIndexByID: [UUID: Int] = [:]
    private var sessionIndexByID: [UUID: Int] = [:]
    private var nextQueuedSearchIndex = 0
    private var cancelGeneration: UInt64 = 0

    private var samplerTask: Task<Void, Never>?
    private var shutdownTimerTask: Task<Void, Never>?
    private var saveSessionsTask: Task<Void, Never>?
    private var hasPendingSessionSave = false

    private var windowTransferredBytes: Int64 = 0
    private var lastSampleClock = ContinuousClock.now

    private var sessionsStorageURL: URL {
        let appSupport = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first!
        let dir = appSupport.appendingPathComponent("ZestivaFinder", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir.appendingPathComponent("transfer_sessions_v2.json")
    }

    public init() {
        let now = Date()
        speedHistory = (0..<36).map { idx in
            TransferSpeedPoint(
                timestamp: now.addingTimeInterval(Double(idx - 35) * 0.5),
                speedMBps: 0
            )
        }
        loadSessions()
        startSpeedSampler()
    }

    public var logs: [LogEntry] {
        sessions.first?.entries ?? []
    }

    public var hasActiveOrQueuedJobs: Bool {
        activeOrQueuedCount > 0
    }

    public var hasBatchJobs: Bool {
        batchTotalCount > 0
    }

    public var hasFinishedJobs: Bool {
        completedJobCount > 0 || cancelledCount > 0
    }

    public var isCancellable: Bool {
        isPreparingBatch || activeOrQueuedCount > 0 || !activeTasks.isEmpty
    }

    public var activeOrQueuedJobs: [TransferJob] {
        jobs.filter { $0.status == .transferring || $0.status == .queued || $0.status == .paused }
    }

    public var batchActiveJobs: [TransferJob] {
        jobs.filter { $0.status != .cancelled }
    }

    public var currentSpeedMBps: Double {
        guard !isGlobalPaused else { return 0 }
        if syncState == .syncing {
            if liveBatchSpeedMBps > 0 {
                return liveBatchSpeedMBps
            }
            for jobID in activeTasks.keys {
                if let idx = jobIndexByID[jobID], idx < jobs.count, jobs[idx].speedMBps > 0 {
                    return jobs[idx].speedMBps
                }
            }
        }
        return 0
    }

    public var overallProgress: Double {
        let total = overallTotalBytes
        guard total > 0 else {
            return (batchTotalCount > 0 && activeOrQueuedCount == 0 && completedJobCount > 0) ? 1.0 : 0.0
        }
        return min(1.0, max(0.0, Double(overallTransferredBytes) / Double(total)))
    }

    public var syncState: SyncState {
        if errorCount > 0 { return .error }
        if isGlobalPaused || (activeOrQueuedCount > 0 && pausedCount > 0 && activeTasks.isEmpty) {
            return .paused
        }
        if isPreparingBatch || !activeTasks.isEmpty || activeOrQueuedCount > 0 {
            return .syncing
        }
        if completedJobCount > 0 {
            return .completed
        }
        return .idle
    }

    public var estimatedRemainingSeconds: Double {
        guard totalRemainingBytes > 0 else { return 0 }
        let speed = max(currentSpeedMBps, 120.0)
        return Double(totalRemainingBytes) / (speed * 1024.0 * 1024.0)
    }

    private struct ExpandedTransferEntry: Sendable {
        let displayName: String
        let sourceURL: URL
        let destinationURL: URL
        let sizeBytes: Int64
    }

    private struct ExpandedTransferBatch: Sendable {
        let fileEntries: [ExpandedTransferEntry]
        let directoryCreationError: (url: URL, message: String)?
        let wasCancelled: Bool
    }

    public func enqueueCopy(
        items: [FileItem],
        toDestinationFolder destinationFolder: URL,
        direction: TransferDirection,
        sourceFS: FileSystemType,
        targetFS: FileSystemType
    ) {
        guard !items.isEmpty else { return }

        // Start a clean batch view when no transfer is currently active
        if activeOrQueuedCount == 0 && !isPreparingBatch {
            jobs.removeAll()
            jobIndexByID.removeAll()
            resetBatchCounters()
            nextQueuedSearchIndex = 0
            windowTransferredBytes = 0
            liveBatchSpeedMBps = 0
            isGlobalPaused = false
            Task { await worker.resetPauseState() }
        }

        let sessionID = UUID()
        let sessionTitle = items.count == 1
            ? items[0].name
            : "\(items[0].name) 외 \(items.count - 1)건"
        let currentGen = cancelGeneration

        isPreparingBatch = true

        let prepTask = Task { @MainActor [weak self] in
            // Perform directory expansion + destination folder creation off the main thread
            let detached = Task.detached(priority: .userInitiated) {
                Self.expandAndPrepareDirectories(
                    items: items,
                    destinationFolder: destinationFolder,
                    targetFS: targetFS
                )
            }

            let batch = await withTaskCancellationHandler {
                await detached.value
            } onCancel: {
                detached.cancel()
            }

            guard let self else { return }
            self.prepareBatchTask = nil
            self.isPreparingBatch = false

            if batch.wasCancelled || Task.isCancelled || self.cancelGeneration != currentGen {
                return
            }

            let totalBatchBytes = batch.fileEntries.reduce(0) { $0 + max(0, $1.sizeBytes) }
            let newSession = TransferSessionLog(
                id: sessionID,
                startedAt: Date(),
                completedAt: nil,
                title: sessionTitle,
                direction: direction,
                sourceFS: sourceFS,
                targetFS: targetFS,
                totalFiles: batch.fileEntries.count,
                totalBytes: totalBatchBytes,
                entries: []
            )
            self.sessions.insert(newSession, at: 0)
            if self.sessions.count > Self.maxStoredSessions {
                self.sessions = Array(self.sessions.prefix(Self.maxStoredSessions))
            }
            self.rebuildSessionIndex()
            self.scheduleSaveSessions()

            if let dirErr = batch.directoryCreationError {
                let failedJob = TransferJob(
                    id: UUID(),
                    sessionID: sessionID,
                    fileName: dirErr.url.lastPathComponent,
                    sourceURL: dirErr.url,
                    destinationURL: dirErr.url,
                    direction: direction,
                    sourceFS: sourceFS,
                    targetFS: targetFS,
                    totalBytes: 0,
                    transferredBytes: 0,
                    status: .error,
                    speedMBps: 0,
                    startedAt: Date(),
                    errorCode: .permissionDenied,
                    errorMessage: "대상 폴더를 생성할 수 없습니다(\(dirErr.message)). 쓰기 권한을 확인해 주세요."
                )
                self.appendJob(failedJob)
                self.errorAlertJob = failedJob
                self.appendLog(from: failedJob, status: .error, message: failedJob.errorMessage ?? "")
                self.flushPendingSessionSave()
                return
            }

            let baseIndex = self.jobs.count
            self.jobs.reserveCapacity(baseIndex + batch.fileEntries.count)
            let now = Date()
            for (offset, entry) in batch.fileEntries.enumerated() {
                let id = UUID()
                let job = TransferJob(
                    id: id,
                    sessionID: sessionID,
                    fileName: entry.displayName,
                    sourceURL: entry.sourceURL,
                    destinationURL: entry.destinationURL,
                    direction: direction,
                    sourceFS: sourceFS,
                    targetFS: targetFS,
                    totalBytes: max(0, entry.sizeBytes),
                    transferredBytes: 0,
                    status: .queued,
                    speedMBps: 0,
                    startedAt: now
                )
                self.jobs.append(job)
                self.jobIndexByID[id] = baseIndex + offset
                self.addJobContribution(job)
            }

            self.processNextIfNeeded()
        }

        prepareBatchTask = prepTask
    }

    public func toggleGlobalPause() {
        isGlobalPaused.toggle()
        let paused = isGlobalPaused
        Task {
            await worker.setGlobalPaused(paused)
        }
    }

    public func togglePause(jobID: UUID) {
        guard let idx = jobIndexByID[jobID], idx < jobs.count else { return }
        if jobs[idx].status == .paused {
            setJobState(at: idx, status: .queued)
            nextQueuedSearchIndex = min(nextQueuedSearchIndex, idx)
            Task { await worker.setJobPaused(jobID, paused: false) }
            processNextIfNeeded()
        } else if jobs[idx].status == .transferring || jobs[idx].status == .queued {
            setJobState(at: idx, status: .paused)
            jobs[idx].speedMBps = 0
            Task { await worker.setJobPaused(jobID, paused: true) }
        }
    }

    public func cancelJob(jobID: UUID) {
        guard let idx = jobIndexByID[jobID], idx < jobs.count else { return }
        if let task = activeTasks.removeValue(forKey: jobID) {
            task.cancel()
        }
        if activeLargeJobID == jobID {
            activeLargeJobID = nil
        }
        let tempURL = jobs[idx].destinationURL.deletingLastPathComponent()
            .appendingPathComponent(".zestiva_tmp_\(jobID.uuidString)")
        Task.detached(priority: .utility) {
            try? FileManager.default.removeItem(at: tempURL)
        }

        setJobState(at: idx, status: .cancelled)
        jobs[idx].speedMBps = 0
        refreshActiveTransferringName()
        appendLog(from: jobs[idx], status: .cancelled, message: "사용자에 의해 전송이 취소되었습니다.")
        processNextIfNeeded()
    }

    /// Immediately cancels folder scanning, all active I/O tasks, paused transfers, and queued items.
    public func cancelAllJobs() {
        Task { @MainActor [weak self] in
            await self?.cancelAllJobsAndWait()
        }
    }

    /// Cancels all active/queued work and awaits full task exit so every POSIX file descriptor is closed before ejecting.
    public func cancelAllJobsAndWait() async {
        cancelGeneration &+= 1
        cancelAutoShutdown()
        errorAlertJob = nil
        completionAlertMessage = nil

        let prepTask = prepareBatchTask
        prepareBatchTask = nil
        prepTask?.cancel()
        isPreparingBatch = false

        let runningTasks = Array(activeTasks.values)
        let cancelledIDs = Array(activeTasks.keys)
        activeTasks.removeAll()
        activeLargeJobID = nil
        activeTransferringFileName = nil

        for task in runningTasks {
            task.cancel()
        }

        isGlobalPaused = false
        await worker.resetPauseState()

        var tempURLsToClean: [URL] = []
        var affectedSessionStats: [UUID: (activeCount: Int, queuedCount: Int)] = [:]

        for idx in jobs.indices {
            let st = jobs[idx].status
            if st == .queued || st == .transferring || st == .paused {
                let sID = jobs[idx].sessionID
                var stats = affectedSessionStats[sID] ?? (0, 0)
                if st == .transferring || st == .paused {
                    stats.activeCount += 1
                    tempURLsToClean.append(
                        jobs[idx].destinationURL.deletingLastPathComponent()
                            .appendingPathComponent(".zestiva_tmp_\(jobs[idx].id.uuidString)")
                    )
                } else {
                    stats.queuedCount += 1
                }
                affectedSessionStats[sID] = stats

                setJobState(at: idx, status: .cancelled)
                jobs[idx].speedMBps = 0
            }
        }

        // Also sweep IDs that were in activeTasks just in case
        for id in cancelledIDs {
            if let idx = jobIndexByID[id], idx < jobs.count {
                tempURLsToClean.append(
                    jobs[idx].destinationURL.deletingLastPathComponent()
                        .appendingPathComponent(".zestiva_tmp_\(id.uuidString)")
                )
            }
        }

        nextQueuedSearchIndex = jobs.count
        liveBatchSpeedMBps = 0
        windowTransferredBytes = 0

        // Wait for every cancelled task to finish its defer { Darwin.close(...) } blocks
        await prepTask?.value
        for task in runningTasks {
            await task.value
        }

        // Clean any remaining partial temp files and sync exFAT metadata once
        if !tempURLsToClean.isEmpty || !runningTasks.isEmpty {
            let paths = Array(Set(tempURLsToClean.map(\.path)))
            await Task.detached(priority: .utility) {
                for path in paths {
                    path.withCString { _ = Darwin.unlink($0) }
                }
                Darwin.sync()
            }.value
        }

        // Append ONE concise summary cancel entry per affected session instead of thousands of lines
        for (sessionID, stats) in affectedSessionStats {
            guard let sIdx = sessionIndexByID[sessionID], sIdx < sessions.count else { continue }
            let session = sessions[sIdx]
            let totalCancelled = stats.activeCount + stats.queuedCount
            let entry = LogEntry(
                id: UUID(),
                timestamp: Date(),
                fileName: "전체 전송 취소 (\(totalCancelled)건)",
                direction: session.direction,
                sourceFS: session.sourceFS,
                targetFS: session.targetFS,
                sizeBytes: 0,
                durationSeconds: 0,
                avgSpeedMBps: 0,
                status: .cancelled,
                message: "사용자 요청으로 전체 취소됨 (진행/일시정지 중단 \(stats.activeCount)건 · 대기 취소 \(stats.queuedCount)건)",
                checksum: nil
            )
            sessions[sIdx].entries.append(entry)
            sessions[sIdx].completedAt = Date()
        }
        if !affectedSessionStats.isEmpty {
            hasPendingSessionSave = true
            flushPendingSessionSave()
        }
    }

    public func retryJob(jobID: UUID) {
        if errorAlertJob?.id == jobID {
            errorAlertJob = nil
        }
        guard let idx = jobIndexByID[jobID], idx < jobs.count else { return }
        setJobState(at: idx, status: .queued)
        jobs[idx].errorCode = nil
        jobs[idx].errorMessage = nil
        nextQueuedSearchIndex = min(nextQueuedSearchIndex, idx)
        processNextIfNeeded()
    }

    public func clearFinishedJobs() {
        jobs.removeAll { $0.status == .completed || $0.status == .cancelled }
        rebuildJobIndex()
        rebuildCounters()
        nextQueuedSearchIndex = 0
        refreshActiveTransferringName()
    }

    public func requestNotificationPermission() {
        guard Bundle.main.bundleIdentifier != nil else { return }
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { granted, _ in
            Task { @MainActor [weak self] in
                self?.notificationStatusText = granted ? "푸시 알림 활성" : "알림 권한 거부됨"
            }
        }
    }

    public func exportLogsToFile(sessionID: UUID? = nil) {
        flushPendingSessionSave()
        let targetSessions = sessionID.flatMap { id in sessions.first(where: { $0.id == id }).map { [$0] } } ?? sessions
        guard !targetSessions.isEmpty else { return }

        let panel = NSSavePanel()
        panel.title = "전송 기록 로그 저장"
        let formatter = DateFormatter()
        formatter.dateFormat = "yyyyMMdd_HHmm"
        panel.nameFieldStringValue = "zestiva_finder_transfer_\(formatter.string(from: Date())).log"
        panel.allowedContentTypes = [.plainText]

        guard panel.runModal() == .OK, let url = panel.url else { return }

        var lines: [String] = [
            "====================================================================",
            "Zestiva Finder Transfer Log (\(AppConstants.appVersion))",
            "Generated: \(Formatters.timestamp(Date()))",
            "Sessions Included: \(targetSessions.count) (Max \(Self.maxStoredSessions) recent runs)",
            "====================================================================",
            ""
        ]

        for session in targetSessions {
            lines.append("--- [실행: \(Formatters.timestamp(session.startedAt))] \(session.title) | 완료 \(session.completedCount)건 · 오류 \(session.errorCount)건 ---")
            for log in session.entries.reversed() {
                let dir = log.direction == .macToExternal ? "MAC -> EXT" : "EXT -> MAC"
                lines.append(
                    "[\(Formatters.timestamp(log.timestamp))] [\(log.status.rawValue)] [\(dir) | \(log.sourceFS.rawValue) -> \(log.targetFS.rawValue)] \(log.fileName) (\(Formatters.bytes(log.sizeBytes))) | \(String(format: "%.1f", log.avgSpeedMBps)) MB/s | \(log.message)"
                )
            }
            lines.append("")
        }

        try? lines.joined(separator: "\n").write(to: url, atomically: true, encoding: .utf8)
    }

    public func clearLogs() {
        sessions.removeAll()
        sessionIndexByID.removeAll()
        hasPendingSessionSave = false
        saveSessionsTask?.cancel()
        saveSessionsTask = nil
        let storageURL = sessionsStorageURL
        Task.detached(priority: .utility) {
            try? FileManager.default.removeItem(at: storageURL)
        }
    }

    public func cancelAutoShutdown() {
        shutdownTimerTask?.cancel()
        shutdownTimerTask = nil
        shutdownSecondsLeft = nil
    }

    public func triggerMacShutdownNow(using diskMonitor: DiskMonitorService) {
        shutdownTimerTask?.cancel()
        shutdownTimerTask = nil
        shutdownSecondsLeft = nil
        flushPendingSessionSave()
        Task { @MainActor in
            try? await diskMonitor.safeEjectActiveDrive()
            let script = NSAppleScript(source: "tell application \"System Events\" to shut down")
            var errorDict: NSDictionary?
            script?.executeAndReturnError(&errorDict)
        }
    }

    // MARK: - O(1) Counter Maintenance

    private func resetBatchCounters() {
        activeOrQueuedCount = 0
        pausedCount = 0
        completedJobCount = 0
        errorCount = 0
        cancelledCount = 0
        batchTotalCount = 0
        overallTotalBytes = 0
        overallTransferredBytes = 0
        totalRemainingBytes = 0
        activeTransferringFileName = nil
    }

    private func addJobContribution(_ job: TransferJob) {
        let size = max(0, job.totalBytes)
        if job.status != .cancelled {
            batchTotalCount += 1
            overallTotalBytes += size
        }
        switch job.status {
        case .queued, .transferring:
            activeOrQueuedCount += 1
            let done = min(size, max(0, job.transferredBytes))
            overallTransferredBytes += done
            totalRemainingBytes += (size - done)
        case .paused:
            activeOrQueuedCount += 1
            pausedCount += 1
            let done = min(size, max(0, job.transferredBytes))
            overallTransferredBytes += done
            totalRemainingBytes += (size - done)
        case .completed:
            completedJobCount += 1
            overallTransferredBytes += size
        case .error:
            errorCount += 1
            let done = min(size, max(0, job.transferredBytes))
            overallTransferredBytes += done
        case .cancelled:
            cancelledCount += 1
        }
    }

    private func removeJobContribution(_ job: TransferJob) {
        let size = max(0, job.totalBytes)
        if job.status != .cancelled {
            batchTotalCount = max(0, batchTotalCount - 1)
            overallTotalBytes = max(0, overallTotalBytes - size)
        }
        switch job.status {
        case .queued, .transferring:
            activeOrQueuedCount = max(0, activeOrQueuedCount - 1)
            let done = min(size, max(0, job.transferredBytes))
            overallTransferredBytes = max(0, overallTransferredBytes - done)
            totalRemainingBytes = max(0, totalRemainingBytes - (size - done))
        case .paused:
            activeOrQueuedCount = max(0, activeOrQueuedCount - 1)
            pausedCount = max(0, pausedCount - 1)
            let done = min(size, max(0, job.transferredBytes))
            overallTransferredBytes = max(0, overallTransferredBytes - done)
            totalRemainingBytes = max(0, totalRemainingBytes - (size - done))
        case .completed:
            completedJobCount = max(0, completedJobCount - 1)
            overallTransferredBytes = max(0, overallTransferredBytes - size)
        case .error:
            errorCount = max(0, errorCount - 1)
            let done = min(size, max(0, job.transferredBytes))
            overallTransferredBytes = max(0, overallTransferredBytes - done)
        case .cancelled:
            cancelledCount = max(0, cancelledCount - 1)
        }
    }

    private func setJobState(at idx: Int, status: TransferStatus, transferredBytes: Int64? = nil) {
        removeJobContribution(jobs[idx])
        jobs[idx].status = status
        if let transferredBytes {
            jobs[idx].transferredBytes = min(max(0, jobs[idx].totalBytes), max(0, transferredBytes))
        }
        addJobContribution(jobs[idx])
    }

    private func updateJobTransferred(at idx: Int, to bytes: Int64) {
        removeJobContribution(jobs[idx])
        jobs[idx].transferredBytes = min(max(0, jobs[idx].totalBytes), max(0, bytes))
        addJobContribution(jobs[idx])
    }

    private func rebuildCounters() {
        resetBatchCounters()
        for job in jobs {
            addJobContribution(job)
        }
    }

    private func refreshActiveTransferringName() {
        if let largeID = activeLargeJobID, let idx = jobIndexByID[largeID], idx < jobs.count {
            activeTransferringFileName = jobs[idx].fileName
            return
        }
        if let anyID = activeTasks.keys.first, let idx = jobIndexByID[anyID], idx < jobs.count {
            activeTransferringFileName = jobs[idx].fileName
            return
        }
        activeTransferringFileName = nil
    }

    private func appendJob(_ job: TransferJob) {
        jobIndexByID[job.id] = jobs.count
        jobs.append(job)
        addJobContribution(job)
    }

    private func rebuildJobIndex() {
        jobIndexByID.removeAll(keepingCapacity: true)
        for (idx, job) in jobs.enumerated() {
            jobIndexByID[job.id] = idx
        }
    }

    private func rebuildSessionIndex() {
        sessionIndexByID.removeAll(keepingCapacity: true)
        for (idx, session) in sessions.enumerated() {
            sessionIndexByID[session.id] = idx
        }
    }

    private func nextQueuedIndex(startingAt start: Int) -> Int? {
        guard start < jobs.count else { return nil }
        for idx in start..<jobs.count where jobs[idx].status == .queued {
            return idx
        }
        return nil
    }

    private func processNextIfNeeded() {
        if activeLargeJobID != nil {
            return
        }

        while activeTasks.count < Self.maxConcurrentSmallFiles {
            guard let nextIdx = nextQueuedIndex(startingAt: nextQueuedSearchIndex) else {
                break
            }

            let job = jobs[nextIdx]
            let isLarge = job.totalBytes >= FileTransferWorker.largeFileThresholdBytes

            // Large files stream solo so they receive full sequential external SSD bandwidth
            if isLarge && !activeTasks.isEmpty {
                break
            }

            nextQueuedSearchIndex = nextIdx + 1

            // FAT32 4GB limit check
            if job.targetFS == .fat32 && job.totalBytes > AppConstants.fat32MaxFileSizeBytes {
                setJobState(at: nextIdx, status: .error)
                jobs[nextIdx].errorCode = .fat32SizeLimit
                jobs[nextIdx].errorMessage = "대상 드라이브(FAT32)는 4GB 이상의 단일 파일을 저장할 수 없습니다."
                errorAlertJob = jobs[nextIdx]
                sendSystemNotification(title: "Zestiva Finder 전송 오류", body: "\(job.fileName): FAT32 4GB 용량 초과")
                appendLog(from: jobs[nextIdx], status: .error, message: jobs[nextIdx].errorMessage ?? "")
                continue
            }

            startJob(at: nextIdx, isLarge: isLarge)

            if isLarge {
                break
            }
        }

        refreshActiveTransferringName()

        if activeTasks.isEmpty {
            checkBatchCompletion()
        }
    }

    private func startJob(at idx: Int, isLarge: Bool) {
        setJobState(at: idx, status: .transferring)
        let job = jobs[idx]
        let jobID = job.id
        let shouldVerifyChecksum = verifyChecksumEnabled
        let expectedSize = job.totalBytes
        let isFastKernelCandidate = !shouldVerifyChecksum && job.transferredBytes == 0 && expectedSize < FileTransferWorker.largeFileThresholdBytes
        let gen = cancelGeneration

        if isLarge {
            activeLargeJobID = jobID
        }

        var progressCallback: (@Sendable (FileTransferWorker.ProgressSnapshot) -> Void)? = nil
        if !isFastKernelCandidate {
            let callback: @Sendable (FileTransferWorker.ProgressSnapshot) -> Void = { [weak self] snapshot in
                Task { @MainActor [weak self] in
                    guard let self, self.cancelGeneration == gen else { return }
                    if snapshot.deltaBytes > 0 {
                        self.windowTransferredBytes += snapshot.deltaBytes
                    }
                    if let i = self.jobIndexByID[jobID], i < self.jobs.count, self.jobs[i].status != .cancelled {
                        self.updateJobTransferred(at: i, to: snapshot.transferredBytes)
                        if snapshot.instantSpeedMBps > 0 {
                            self.jobs[i].speedMBps = snapshot.instantSpeedMBps
                        }
                    }
                }
            }
            progressCallback = callback
        }

        let task = Task { [weak self] in
            guard let self else { return }
            do {
                let copyStart = ContinuousClock.now
                let checksum = try await self.worker.copyFile(
                    jobID: jobID,
                    sourceURL: job.sourceURL,
                    destinationURL: job.destinationURL,
                    expectedSizeBytes: expectedSize,
                    initialOffset: job.transferredBytes,
                    verifyChecksum: shouldVerifyChecksum,
                    onProgress: progressCallback
                )
                let copyElapsed = copyStart.duration(to: .now)
                let copySeconds = max(0.001, Double(copyElapsed.components.seconds) + Double(copyElapsed.components.attoseconds) / 1e18)

                await MainActor.run {
                    guard self.cancelGeneration == gen else { return }
                    if let i = self.jobIndexByID[jobID], i < self.jobs.count, self.jobs[i].status != .cancelled {
                        if isFastKernelCandidate && expectedSize > 0 {
                            self.windowTransferredBytes += expectedSize
                            self.jobs[i].speedMBps = (Double(expectedSize) / (1024.0 * 1024.0)) / copySeconds
                        }
                        self.setJobState(at: i, status: .completed, transferredBytes: self.jobs[i].totalBytes)
                        self.jobs[i].completedAt = Date()
                        self.jobs[i].sha256Digest = checksum
                        let msg = checksum != nil
                            ? "\(job.sourceFS.rawValue) → \(job.targetFS.rawValue) 무결성 검증 완료"
                            : "\(job.sourceFS.rawValue) → \(job.targetFS.rawValue) 고속 복사 완료"
                        self.appendLog(from: self.jobs[i], status: .completed, message: msg, overrideDuration: copySeconds)
                    }
                    self.activeTasks.removeValue(forKey: jobID)
                    if self.activeLargeJobID == jobID {
                        self.activeLargeJobID = nil
                    }
                    self.processNextIfNeeded()
                }
            } catch is CancellationError {
                await MainActor.run {
                    self.activeTasks.removeValue(forKey: jobID)
                    if self.activeLargeJobID == jobID {
                        self.activeLargeJobID = nil
                    }
                }
            } catch {
                await MainActor.run {
                    guard self.cancelGeneration == gen else { return }
                    if let i = self.jobIndexByID[jobID], i < self.jobs.count, self.jobs[i].status != .cancelled {
                        self.setJobState(at: i, status: .error)
                        self.jobs[i].speedMBps = 0
                        self.jobs[i].errorCode = .ioBufferTimeout
                        self.jobs[i].errorMessage = error.localizedDescription
                        self.errorAlertJob = self.jobs[i]
                        self.sendSystemNotification(
                            title: "Zestiva Finder 대용량 파일 오류",
                            body: "\(job.fileName) 전송 중 오류: \(error.localizedDescription)"
                        )
                        self.appendLog(from: self.jobs[i], status: .error, message: error.localizedDescription)
                    }
                    self.activeTasks.removeValue(forKey: jobID)
                    if self.activeLargeJobID == jobID {
                        self.activeLargeJobID = nil
                    }
                    self.processNextIfNeeded()
                }
            }
        }

        activeTasks[jobID] = task
    }

    private func checkBatchCompletion() {
        let hasPending = activeOrQueuedCount > 0
        let hasError = errorCount > 0
        let completed = completedJobCount

        if !hasPending && !isPreparingBatch {
            liveBatchSpeedMBps = 0
            windowTransferredBytes = 0
            activeTransferringFileName = nil
            flushPendingSessionSave()
            // Flush OS buffer cache to the SSD once per batch instead of per file
            Task.detached(priority: .utility) {
                Darwin.sync()
            }
        }

        if !hasPending && completed > 0 && !hasError && cancelledCount == 0 {
            let summarySuffix = verifyChecksumEnabled
                ? "SHA-256 무결성 검증이 완료되었습니다."
                : "고속 복사가 완료되었습니다."
            sendSystemNotification(
                title: "Zestiva Finder 전송 완료",
                body: "총 \(completed)개 파일의 전송 및 \(summarySuffix)"
            )
            if autoShutdownOnComplete {
                if shutdownSecondsLeft == nil {
                    startShutdownCountdown()
                }
            } else {
                completionAlertMessage = "총 \(completed)개 항목(\(Formatters.bytes(overallTotalBytes)))의 \(summarySuffix)"
            }
        }
    }

    private func startShutdownCountdown() {
        shutdownSecondsLeft = 30
        shutdownTimerTask = Task { [weak self] in
            while let self, let current = self.shutdownSecondsLeft, current > 0 {
                try? await Task.sleep(for: .seconds(1))
                if Task.isCancelled { return }
                self.shutdownSecondsLeft = current - 1
            }
        }
    }

    private func startSpeedSampler() {
        lastSampleClock = .now
        samplerTask = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(for: .milliseconds(500))
                guard let self else { return }

                let elapsed = self.lastSampleClock.duration(to: .now)
                let dt = max(0.05, Double(elapsed.components.seconds) + Double(elapsed.components.attoseconds) / 1e18)
                self.lastSampleClock = .now

                let bytesDelta = self.windowTransferredBytes
                self.windowTransferredBytes = 0

                if self.syncState == .syncing && !self.isGlobalPaused {
                    let rawMBps = (Double(bytesDelta) / (1024.0 * 1024.0)) / dt
                    if rawMBps > 0 {
                        self.liveBatchSpeedMBps = self.liveBatchSpeedMBps > 0
                            ? (self.liveBatchSpeedMBps * 0.3 + rawMBps * 0.7)
                            : rawMBps
                    } else {
                        self.liveBatchSpeedMBps *= 0.6
                        if self.liveBatchSpeedMBps < 0.05 {
                            self.liveBatchSpeedMBps = 0
                        }
                    }
                    if let firstActiveID = self.activeTasks.keys.first,
                       let idx = self.jobIndexByID[firstActiveID],
                       idx < self.jobs.count,
                       self.liveBatchSpeedMBps > 0 {
                        self.jobs[idx].speedMBps = self.liveBatchSpeedMBps
                    }
                } else {
                    self.liveBatchSpeedMBps = 0
                }

                let point = TransferSpeedPoint(timestamp: Date(), speedMBps: self.currentSpeedMBps)
                self.speedHistory.append(point)
                if self.speedHistory.count > 36 {
                    self.speedHistory.removeFirst(self.speedHistory.count - 36)
                }
            }
        }
    }

    private func sendSystemNotification(title: String, body: String) {
        guard Bundle.main.bundleIdentifier != nil else { return }
        let content = UNMutableNotificationContent()
        content.title = title
        content.body = body
        content.sound = .default
        let req = UNNotificationRequest(identifier: UUID().uuidString, content: content, trigger: nil)
        UNUserNotificationCenter.current().add(req)
    }

    private func appendLog(from job: TransferJob, status: LogStatus, message: String, overrideDuration: Double? = nil) {
        let duration = max(0.001, overrideDuration ?? Date().timeIntervalSince(job.startedAt))
        let computedAvg = status == .completed
            ? max(job.speedMBps, (Double(job.totalBytes) / (1024.0 * 1024.0)) / duration)
            : job.speedMBps

        let entry = LogEntry(
            id: UUID(),
            timestamp: Date(),
            fileName: job.fileName,
            direction: job.direction,
            sourceFS: job.sourceFS,
            targetFS: job.targetFS,
            sizeBytes: job.totalBytes,
            durationSeconds: duration,
            avgSpeedMBps: computedAvg,
            status: status,
            message: message,
            checksum: job.sha256Digest
        )

        // O(1) append instead of O(N) insert(at: 0); HistoryLogsView displays reversed() (newest first).
        if let sIdx = sessionIndexByID[job.sessionID], sIdx < sessions.count {
            sessions[sIdx].entries.append(entry)
            sessions[sIdx].completedAt = Date()
        } else {
            let fallback = TransferSessionLog(
                id: job.sessionID,
                startedAt: job.startedAt,
                completedAt: Date(),
                title: job.fileName,
                direction: job.direction,
                sourceFS: job.sourceFS,
                targetFS: job.targetFS,
                totalFiles: 1,
                totalBytes: job.totalBytes,
                entries: [entry]
            )
            sessions.insert(fallback, at: 0)
            if sessions.count > Self.maxStoredSessions {
                sessions = Array(sessions.prefix(Self.maxStoredSessions))
            }
            rebuildSessionIndex()
        }
        scheduleSaveSessions()
    }

    private func scheduleSaveSessions() {
        hasPendingSessionSave = true
        guard saveSessionsTask == nil else { return }

        saveSessionsTask = Task { [weak self] in
            try? await Task.sleep(for: .seconds(2.5))
            guard let self else { return }
            self.saveSessionsTask = nil
            self.flushPendingSessionSave()
        }
    }

    private func flushPendingSessionSave() {
        guard hasPendingSessionSave else { return }
        hasPendingSessionSave = false
        let trimmed = Array(sessions.prefix(Self.maxStoredSessions))
        let storageURL = sessionsStorageURL
        Task.detached(priority: .utility) {
            guard let data = try? JSONEncoder().encode(trimmed) else { return }
            try? data.write(to: storageURL, options: [.atomic])
        }
    }

    private func loadSessions() {
        guard let data = try? Data(contentsOf: sessionsStorageURL),
              let decoded = try? JSONDecoder().decode([TransferSessionLog].self, from: data) else {
            sessions = []
            sessionIndexByID.removeAll()
            return
        }
        sessions = Array(decoded.prefix(Self.maxStoredSessions))
        rebuildSessionIndex()
    }

    private nonisolated static func expandAndPrepareDirectories(
        items: [FileItem],
        destinationFolder: URL,
        targetFS: FileSystemType
    ) -> ExpandedTransferBatch {
        let fm = FileManager.default
        var dirsToCreate: [URL] = []
        var fileEntries: [ExpandedTransferEntry] = []
        var scanCount = 0

        for item in items {
            if Task.isCancelled {
                return ExpandedTransferBatch(fileEntries: [], directoryCreationError: nil, wasCancelled: true)
            }

            let cleanRootName = CrossPlatformBridge.sanitizeFilename(item.name, for: targetFS).sanitized
            if !item.isDirectory {
                let destURL = destinationFolder.appendingPathComponent(cleanRootName)
                let size: Int64
                if item.sizeBytes > 0 {
                    size = item.sizeBytes
                } else {
                    let vals = try? item.url.resourceValues(forKeys: [.fileSizeKey])
                    size = Int64(vals?.fileSize ?? 0)
                }
                fileEntries.append(
                    ExpandedTransferEntry(
                        displayName: cleanRootName,
                        sourceURL: item.url,
                        destinationURL: destURL,
                        sizeBytes: max(0, size)
                    )
                )
                continue
            }

            let destRootFolder = destinationFolder.appendingPathComponent(cleanRootName, isDirectory: true)
            dirsToCreate.append(destRootFolder)

            let keys: [URLResourceKey] = [.isDirectoryKey, .isRegularFileKey, .fileSizeKey]
            guard let enumerator = fm.enumerator(
                at: item.url,
                includingPropertiesForKeys: keys,
                options: []
            ) else {
                continue
            }

            let baseComponentsCount = item.url.standardizedFileURL.pathComponents.count
            for case let childURL as URL in enumerator {
                scanCount += 1
                if scanCount % 128 == 0 && Task.isCancelled {
                    return ExpandedTransferBatch(fileEntries: [], directoryCreationError: nil, wasCancelled: true)
                }

                let childName = childURL.lastPathComponent
                let vals = try? childURL.resourceValues(forKeys: Set(keys))
                let isDir = vals?.isDirectory ?? false

                if (targetFS.isWindowsFormat && CrossPlatformBridge.isMacJunkFile(name: childName)) ||
                    CrossPlatformBridge.isWindowsSystemJunk(name: childName) {
                    if isDir {
                        enumerator.skipDescendants()
                    }
                    continue
                }

                let relComponents = Array(childURL.standardizedFileURL.pathComponents.dropFirst(baseComponentsCount))
                guard !relComponents.isEmpty else { continue }

                let sanitizedComponents = relComponents.map {
                    CrossPlatformBridge.sanitizeFilename($0, for: targetFS).sanitized
                }

                var targetURL = destRootFolder
                for (idx, comp) in sanitizedComponents.enumerated() {
                    let isLastDir = isDir || idx < sanitizedComponents.count - 1
                    targetURL = targetURL.appendingPathComponent(comp, isDirectory: isLastDir)
                }

                if isDir {
                    dirsToCreate.append(targetURL)
                } else if vals?.isRegularFile == true {
                    let size = Int64(vals?.fileSize ?? 0)
                    let displayPath = ([cleanRootName] + sanitizedComponents).joined(separator: "/")
                    fileEntries.append(
                        ExpandedTransferEntry(
                            displayName: displayPath,
                            sourceURL: childURL,
                            destinationURL: targetURL,
                            sizeBytes: max(0, size)
                        )
                    )
                }
            }
        }

        // Pre-create all destination folders off the main thread once per batch
        for dirURL in dirsToCreate {
            if Task.isCancelled {
                return ExpandedTransferBatch(fileEntries: [], directoryCreationError: nil, wasCancelled: true)
            }
            do {
                try fm.createDirectory(at: dirURL, withIntermediateDirectories: true)
            } catch {
                return ExpandedTransferBatch(
                    fileEntries: [],
                    directoryCreationError: (url: dirURL, message: error.localizedDescription),
                    wasCancelled: false
                )
            }
        }

        return ExpandedTransferBatch(fileEntries: fileEntries, directoryCreationError: nil, wasCancelled: false)
    }
}
