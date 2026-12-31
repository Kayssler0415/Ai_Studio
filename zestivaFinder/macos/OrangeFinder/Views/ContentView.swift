import AppKit
import SwiftUI

struct ContentView: View {
    @State private var diskMonitor = DiskMonitorService()
    @State private var coordinator = TransferCoordinator()

    @State private var activeTab: AppViewTab = .explorer
    private enum PaneSide {
        case left
        case right
    }

    @State private var leftDriveID: String = "mac-internal"
    @State private var rightDriveID: String?
    @State private var leftFolderURL: URL = FileManager.default.homeDirectoryForCurrentUser
    @State private var rightFolderURL: URL = URL(fileURLWithPath: "/Volumes")
    @State private var leftSelectedIDs: Set<String> = []
    @State private var rightSelectedIDs: Set<String> = []
    @State private var lastFolderByDriveID: [String: URL] = [:]

    @State private var leftShowHiddenFiles = false
    @State private var rightShowHiddenFiles = false

    // User-adjustable horizontal split ratios (top explorer & bottom dashboard)
    @State private var topSplitRatio: CGFloat = 0.5
    @State private var bottomSplitRatio: CGFloat = 0.5

    @State private var isReadmePresented = false
    @State private var ejectAlertMessage: String?
    @State private var ejectAlertCanForce = false
    @State private var ejectAlertNeedsCancel = false
    @State private var ejectTargetDrive: DriveVolume?
    @State private var showCancelAllAlert = false
    @State private var showNTFSWritePrompt = false
    @State private var pendingCopyItems: [FileItem]?
    @State private var pendingCopySourceSide: PaneSide?
    @State private var pendingCopyDestinationURL: URL?
    @State private var pendingNewFolderName: String?
    @State private var pendingNewFolderParentURL: URL?
    @State private var ntfsPromptTargetDrive: DriveVolume?
    @State private var ntfsUnsafeAlertDetail: String?
    @State private var ntfsFullDiskAccessDetail: String?

    private var availableDrives: [DriveVolume] {
        diskMonitor.allDrives
    }

    private var leftDrive: DriveVolume? {
        availableDrives.first(where: { $0.id == leftDriveID }) ?? diskMonitor.macDrive
    }

    private var rightDrive: DriveVolume? {
        guard let rightDriveID else { return nil }
        return availableDrives.first(where: { $0.id == rightDriveID })
    }

    private var leftItems: [FileItem] {
        guard leftDrive != nil else { return [] }
        return diskMonitor.listDirectory(at: leftFolderURL, showHiddenFiles: leftShowHiddenFiles)
    }

    private var rightItems: [FileItem] {
        guard rightDrive != nil else { return [] }
        return diskMonitor.listDirectory(at: rightFolderURL, showHiddenFiles: rightShowHiddenFiles)
    }

    private var canCopyLeftToRight: Bool {
        guard let src = leftDrive, let dst = rightDrive else { return false }
        return !(src.id == dst.id && leftFolderURL.standardizedFileURL.path == rightFolderURL.standardizedFileURL.path)
    }

    private var canCopyRightToLeft: Bool {
        guard let src = rightDrive, let dst = leftDrive else { return false }
        return !(src.id == dst.id && rightFolderURL.standardizedFileURL.path == leftFolderURL.standardizedFileURL.path)
    }

    private var sameFolderSelected: Bool {
        guard let l = leftDrive, let r = rightDrive else { return false }
        return l.id == r.id && leftFolderURL.standardizedFileURL.path == rightFolderURL.standardizedFileURL.path
    }

    var body: some View {
        VStack(spacing: 0) {
            TopBarView(
                activeTab: $activeTab,
                syncState: coordinator.syncState,
                currentSpeedMBps: coordinator.currentSpeedMBps,
                isExternalConnected: diskMonitor.activeExternalDrive != nil,
                activeJobCount: coordinator.activeOrQueuedCount
            )

            Group {
                switch activeTab {
                case .explorer:
                    explorerView
                case .monitor:
                    TransferMonitorView(coordinator: coordinator)
                case .logs:
                    HistoryLogsView(coordinator: coordinator)
                }
            }
            .padding(16)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(Color(nsColor: .windowBackgroundColor))
        }
        // Global Cmd + Shift + . shortcut to toggle hidden files visibility
        .background {
            Button("") {
                let nextValue = !(leftShowHiddenFiles && rightShowHiddenFiles)
                leftShowHiddenFiles = nextValue
                rightShowHiddenFiles = nextValue
            }
            .keyboardShortcut(".", modifiers: [.command, .shift])
            .opacity(0)
            .allowsHitTesting(false)
        }
        .onAppear {
            leftDriveID = diskMonitor.macDrive.id
            leftFolderURL = diskMonitor.macDrive.url
            lastFolderByDriveID[diskMonitor.macDrive.id] = diskMonitor.macDrive.url

            if let firstExt = diskMonitor.externalDrives.first {
                rightDriveID = firstExt.id
                rightFolderURL = firstExt.url
                lastFolderByDriveID[firstExt.id] = firstExt.url
            }

            coordinator.requestNotificationPermission()
            refreshPaneFolderSizes(for: .left)
            if rightDrive != nil {
                refreshPaneFolderSizes(for: .right)
            }
        }
        .onChange(of: diskMonitor.externalDrives) { _, newExternalDrives in
            reconcileDrivesAfterVolumeChange(newExternalDrives)
        }
        .onChange(of: leftFolderURL) { _, newURL in
            if let drive = leftDrive {
                lastFolderByDriveID[drive.id] = newURL
            }
            refreshPaneFolderSizes(for: .left)
        }
        .onChange(of: leftShowHiddenFiles) { _, _ in
            refreshPaneFolderSizes(for: .left)
        }
        .onChange(of: rightFolderURL) { _, newURL in
            if let drive = rightDrive {
                lastFolderByDriveID[drive.id] = newURL
            }
            if rightDrive != nil {
                refreshPaneFolderSizes(for: .right)
            }
        }
        .onChange(of: rightShowHiddenFiles) { _, _ in
            if rightDrive != nil {
                refreshPaneFolderSizes(for: .right)
            }
        }
        .sheet(isPresented: $isReadmePresented) {
            ReadmeSheet()
        }
        .modifier(transferAlertModifier)
        .modifier(driveAlertModifier)
        .onChange(of: coordinator.shutdownSecondsLeft) { _, left in
            if left == 0 {
                coordinator.triggerMacShutdownNow(using: diskMonitor)
            }
        }
    }

    private var errorAlertBinding: Binding<Bool> {
        Binding(
            get: { coordinator.errorAlertJob != nil },
            set: { if !$0 { coordinator.errorAlertJob = nil } }
        )
    }

    private var completionAlertBinding: Binding<Bool> {
        Binding(
            get: { coordinator.completionAlertMessage != nil },
            set: { if !$0 { coordinator.completionAlertMessage = nil } }
        )
    }

    private var ejectAlertBinding: Binding<Bool> {
        Binding(
            get: { ejectAlertMessage != nil },
            set: {
                if !$0 {
                    ejectAlertMessage = nil
                    ejectAlertCanForce = false
                    ejectAlertNeedsCancel = false
                    ejectTargetDrive = nil
                }
            }
        )
    }

    private var shutdownAlertBinding: Binding<Bool> {
        Binding(
            get: { coordinator.shutdownSecondsLeft != nil },
            set: { if !$0 { coordinator.cancelAutoShutdown() } }
        )
    }

    private var ntfsUnsafeAlertBinding: Binding<Bool> {
        Binding(
            get: { ntfsUnsafeAlertDetail != nil },
            set: { if !$0 { ntfsUnsafeAlertDetail = nil } }
        )
    }

    private var ntfsFullDiskAccessBinding: Binding<Bool> {
        Binding(
            get: { ntfsFullDiskAccessDetail != nil },
            set: { if !$0 { ntfsFullDiskAccessDetail = nil } }
        )
    }

    private var transferAlertModifier: TransferAlertsModifier {
        TransferAlertsModifier(
            errorAlertBinding: errorAlertBinding,
            errorAlertJob: coordinator.errorAlertJob,
            onRetryJob: { coordinator.retryJob(jobID: $0) },
            onSkipJob: { jobID in
                coordinator.cancelJob(jobID: jobID)
                coordinator.errorAlertJob = nil
            },
            completionAlertBinding: completionAlertBinding,
            completionMessage: coordinator.completionAlertMessage ?? "",
            onDismissCompletion: { coordinator.completionAlertMessage = nil },
            showCancelAllAlert: $showCancelAllAlert,
            activeOrQueuedCount: coordinator.activeOrQueuedCount,
            onConfirmCancelAll: { coordinator.cancelAllJobs() },
            shutdownAlertBinding: shutdownAlertBinding,
            shutdownSecondsLeft: coordinator.shutdownSecondsLeft ?? 0,
            onCancelShutdown: { coordinator.cancelAutoShutdown() },
            onShutdownNow: { coordinator.triggerMacShutdownNow(using: diskMonitor) }
        )
    }

    private var driveAlertModifier: DriveAlertsModifier {
        DriveAlertsModifier(
            ejectAlertBinding: ejectAlertBinding,
            ejectAlertNeedsCancel: ejectAlertNeedsCancel,
            ejectAlertCanForce: ejectAlertCanForce,
            ejectTargetDrive: ejectTargetDrive,
            ejectAlertMessage: ejectAlertMessage ?? "",
            onCancelAndEject: { performCancelAndSafeEject(drive: $0) },
            onForceEject: { performSafeEject(drive: $0, force: true) },
            showNTFSWritePrompt: $showNTFSWritePrompt,
            ntfsPromptDriveName: ntfsPromptTargetDrive?.name ?? "외장 하드",
            onEnableNTFSWrite: { enableNTFSWriteAndResumePending(forceCleanDirtyFlag: false) },
            onCancelNTFSOperation: { clearPendingNTFSOperation() },
            ntfsUnsafeAlertBinding: ntfsUnsafeAlertBinding,
            ntfsUnsafeDetail: ntfsUnsafeAlertDetail ?? "",
            onForceCleanNTFS: {
                ntfsUnsafeAlertDetail = nil
                enableNTFSWriteAndResumePending(forceCleanDirtyFlag: true)
            },
            onDismissNTFSUnsafe: {
                ntfsUnsafeAlertDetail = nil
                clearPendingNTFSOperation()
            },
            ntfsFullDiskAccessBinding: ntfsFullDiskAccessBinding,
            ntfsFullDiskAccessDetail: ntfsFullDiskAccessDetail ?? "",
            onOpenFullDiskAccessSettings: {
                ntfsFullDiskAccessDetail = nil
                if let url = URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles") {
                    NSWorkspace.shared.open(url)
                }
            },
            onDismissFullDiskAccess: {
                ntfsFullDiskAccessDetail = nil
                clearPendingNTFSOperation()
            }
        )
    }

    private var explorerView: some View {
        VStack(spacing: 12) {
            ResizableHorizontalSplit(
                ratio: $topSplitRatio,
                defaultRatio: 0.5,
                minLeftWidth: 280,
                minRightWidth: 280
            ) {
                DrivePaneView(
                    isRightPane: false,
                    drive: leftDrive,
                    availableDrives: availableDrives,
                    targetDriveName: rightDrive.map { $0.isExternal ? $0.name : "나의 Mac" },
                    lockedBitLockerVolumes: [],
                    isUnlockingBitLocker: false,
                    bitLockerErrorMessage: nil,
                    currentFolderURL: $leftFolderURL,
                    selectedItemIDs: $leftSelectedIDs,
                    showHiddenFiles: $leftShowHiddenFiles,
                    items: leftItems,
                    folderSizes: diskMonitor.folderSizes,
                    calculatingFolderURLs: diskMonitor.calculatingFolderURLs,
                    canCopyToOtherSide: canCopyLeftToRight,
                    copyDisabledReason: sameFolderSelected ? "양쪽 패널이 동일한 폴더를 가리키고 있습니다." : nil,
                    onSelectDrive: { selectDrive($0, for: .left) },
                    onRefresh: {
                        diskMonitor.refreshExternalDrives()
                        refreshPaneFolderSizes(for: .left)
                    },
                    onCopySelected: { copySelected(from: .left) },
                    onSafeEject: { performSafeEject(drive: $0, force: false) },
                    onCreateFolder: { handleCreateFolder(name: $0, on: .left) },
                    onDeleteSelected: { handleDeleteSelected(on: .left) },
                    onUnlockBitLocker: nil,
                    onEnableNTFSWrite: { startEnableNTFSWrite(drive: $0) }
                )
            } right: {
                DrivePaneView(
                    isRightPane: true,
                    drive: rightDrive,
                    availableDrives: availableDrives,
                    targetDriveName: leftDrive.map { $0.isExternal ? $0.name : "나의 Mac" },
                    lockedBitLockerVolumes: diskMonitor.lockedBitLockerVolumes,
                    isUnlockingBitLocker: diskMonitor.isUnlockingBitLocker,
                    bitLockerErrorMessage: diskMonitor.bitLockerErrorMessage,
                    currentFolderURL: $rightFolderURL,
                    selectedItemIDs: $rightSelectedIDs,
                    showHiddenFiles: $rightShowHiddenFiles,
                    items: rightItems,
                    folderSizes: diskMonitor.folderSizes,
                    calculatingFolderURLs: diskMonitor.calculatingFolderURLs,
                    canCopyToOtherSide: canCopyRightToLeft,
                    copyDisabledReason: sameFolderSelected ? "양쪽 패널이 동일한 폴더를 가리키고 있습니다." : nil,
                    onSelectDrive: { selectDrive($0, for: .right) },
                    onRefresh: {
                        diskMonitor.refreshExternalDrives()
                        if rightDrive != nil {
                            refreshPaneFolderSizes(for: .right)
                        }
                    },
                    onCopySelected: { copySelected(from: .right) },
                    onSafeEject: { performSafeEject(drive: $0, force: false) },
                    onCreateFolder: { handleCreateFolder(name: $0, on: .right) },
                    onDeleteSelected: { handleDeleteSelected(on: .right) },
                    onUnlockBitLocker: { volume, secret, isRecoveryKey in
                        Task {
                            do {
                                try await diskMonitor.unlockBitLockerVolume(
                                    volume,
                                    secret: secret,
                                    isRecoveryKey: isRecoveryKey
                                )
                                if let unlockedID = diskMonitor.selectedExternalDriveID,
                                   let unlockedDrive = diskMonitor.externalDrives.first(where: { $0.id == unlockedID }) {
                                    selectDrive(unlockedDrive, for: .right)
                                }
                            } catch {
                                diskMonitor.bitLockerErrorMessage = error.localizedDescription
                            }
                        }
                    },
                    onEnableNTFSWrite: { startEnableNTFSWrite(drive: $0) }
                )
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)

            ResizableHorizontalSplit(
                ratio: $bottomSplitRatio,
                defaultRatio: 0.5,
                minLeftWidth: 280,
                minRightWidth: 280
            ) {
                SpeedGraphView(
                    points: coordinator.speedHistory,
                    currentSpeedMBps: coordinator.currentSpeedMBps,
                    compact: true
                )
            } right: {
                realtimeControlCard
            }
            .frame(height: 136)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    private var realtimeControlCard: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Label("실시간 전송 제어", systemImage: "waveform.path.ecg")
                    .font(.system(size: 12.5, weight: .semibold))
                Spacer()
                Button("상세 모니터 ›") {
                    activeTab = .monitor
                }
                .buttonStyle(.plain)
                .font(.system(size: 11.5, weight: .medium))
                .foregroundStyle(Color.orange)
            }

            if coordinator.isPreparingBatch {
                VStack(alignment: .leading, spacing: 4) {
                    Text("전송할 폴더 및 파일 목록을 분석하는 중...")
                        .font(.system(size: 11.5, weight: .medium))
                    ProgressView()
                        .progressViewStyle(.linear)
                        .tint(.orange)
                }
            } else if coordinator.hasBatchJobs {
                VStack(alignment: .leading, spacing: 5) {
                    HStack(spacing: 8) {
                        Text("전체 진행률 (\(coordinator.completedJobCount)/\(coordinator.batchTotalCount)개)")
                            .font(.system(size: 11.5, weight: .semibold))
                            .lineLimit(1)
                        if let activeName = coordinator.activeTransferringFileName {
                            Text("· \(activeName)")
                                .font(.system(size: 11))
                                .foregroundStyle(.secondary)
                                .lineLimit(1)
                                .truncationMode(.middle)
                        }
                        Spacer(minLength: 4)
                        Text("\(Int(coordinator.overallProgress * 100))%")
                            .font(.system(size: 12, weight: .bold, design: .monospaced))
                            .foregroundStyle(
                                coordinator.syncState == .completed ? Color.green :
                                coordinator.syncState == .error ? Color.red : Color.orange
                            )
                    }

                    ProgressView(value: coordinator.overallProgress)
                        .tint(
                            coordinator.isGlobalPaused ? .yellow :
                            coordinator.syncState == .error ? .red :
                            coordinator.syncState == .completed ? .green : .orange
                        )

                    HStack {
                        Text("\(Formatters.bytes(coordinator.overallTransferredBytes)) / \(Formatters.bytes(coordinator.overallTotalBytes))")
                        Spacer()
                        if !coordinator.hasActiveOrQueuedJobs {
                            Text(coordinator.syncState == .error ? "오류 확인 필요" : "전송 완료")
                                .foregroundStyle(coordinator.syncState == .error ? Color.red : Color.green)
                        } else {
                            Text(
                                coordinator.isGlobalPaused
                                    ? "일시정지됨"
                                    : Formatters.eta(seconds: coordinator.estimatedRemainingSeconds)
                            )
                        }
                    }
                    .font(.system(size: 10.5, design: .monospaced))
                    .foregroundStyle(.secondary)
                }
            } else {
                Text(
                    diskMonitor.activeExternalDrive != nil
                        ? "위 탐색기에서 파일·폴더를 선택해 복사하세요. 상세 내용은 전송 모니터 탭에서 확인할 수 있습니다."
                        : "외장 하드를 연결하면 Mac과 외장 드라이브 간 양방향 고속 전송을 시작할 수 있습니다."
                )
                .font(.system(size: 11.5))
                .foregroundStyle(.secondary)
                .lineLimit(2)
                .frame(maxWidth: .infinity, alignment: .leading)
            }

            Spacer(minLength: 0)

            Divider()

            HStack(spacing: 6) {
                Button {
                    coordinator.toggleGlobalPause()
                } label: {
                    Label(
                        coordinator.isGlobalPaused ? "재개" : "일시정지",
                        systemImage: coordinator.isGlobalPaused ? "play.fill" : "pause.fill"
                    )
                }
                .buttonStyle(.bordered)
                .controlSize(.small)
                .disabled(!coordinator.hasActiveOrQueuedJobs)

                Button(role: .destructive) {
                    showCancelAllAlert = true
                } label: {
                    Label("전체 취소", systemImage: "stop.fill")
                }
                .buttonStyle(.bordered)
                .tint(.red)
                .controlSize(.small)
                .disabled(!coordinator.isCancellable)
                .help("진행 중인 전송을 모두 중단하고 파일 핸들을 해제해 외장 디스크를 분리할 수 있습니다.")

                Toggle("SHA-256", isOn: $coordinator.verifyChecksumEnabled)
                    .toggleStyle(.button)
                    .controlSize(.small)
                    .help("파일마다 SHA-256 무결성 검증을 수행합니다. 끄면 복사 속도가 크게 빨라집니다.")

                Toggle("자동 종료", isOn: $coordinator.autoShutdownOnComplete)
                    .toggleStyle(.button)
                    .controlSize(.small)
                    .help("전송 완료 후 Mac을 자동으로 종료합니다.")

                Spacer(minLength: 4)

                HStack(spacing: 6) {
                    Button {
                        isReadmePresented = true
                    } label: {
                        Label("Readme", systemImage: "book")
                            .font(.system(size: 11, weight: .medium))
                    }
                    .buttonStyle(.plain)
                    .foregroundStyle(.secondary)

                    Text("·")
                        .foregroundStyle(.tertiary)

                    Text(AppConstants.appVersion)
                        .font(.system(size: 11, design: .monospaced))
                        .foregroundStyle(.secondary)
                }
            }
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(nsColor: .controlBackgroundColor))
        .clipShape(RoundedRectangle(cornerRadius: 12))
        .overlay(
            RoundedRectangle(cornerRadius: 12)
                .stroke(Color(nsColor: .separatorColor), lineWidth: 1)
        )
    }

    private func resolvedFolderURL(for drive: DriveVolume) -> URL {
        if let saved = lastFolderByDriveID[drive.id] {
            let rootPath = drive.url.standardizedFileURL.path
            let savedPath = saved.standardizedFileURL.path
            var isDir: ObjCBool = false
            if (savedPath == rootPath || savedPath.hasPrefix(rootPath + "/")),
               FileManager.default.fileExists(atPath: savedPath, isDirectory: &isDir),
               isDir.boolValue {
                return saved
            }
        }
        return drive.url
    }

    private func refreshPaneFolderSizes(for side: PaneSide) {
        switch side {
        case .left:
            if let drive = leftDrive {
                diskMonitor.calculateFolderSizes(for: leftItems, paneKey: "left", rootURL: drive.url)
            }
        case .right:
            if let drive = rightDrive {
                diskMonitor.calculateFolderSizes(for: rightItems, paneKey: "right", rootURL: drive.url)
            }
        }
    }

    private func selectDrive(_ drive: DriveVolume, for side: PaneSide) {
        switch side {
        case .left:
            if let current = leftDrive {
                lastFolderByDriveID[current.id] = leftFolderURL
            }
            leftDriveID = drive.id
            leftSelectedIDs.removeAll()
            let nextURL = resolvedFolderURL(for: drive)
            leftFolderURL = nextURL
            lastFolderByDriveID[drive.id] = nextURL
            if drive.isExternal {
                diskMonitor.selectedExternalDriveID = drive.id
            }
            refreshPaneFolderSizes(for: .left)
        case .right:
            if let current = rightDrive {
                lastFolderByDriveID[current.id] = rightFolderURL
            }
            rightDriveID = drive.id
            rightSelectedIDs.removeAll()
            let nextURL = resolvedFolderURL(for: drive)
            rightFolderURL = nextURL
            lastFolderByDriveID[drive.id] = nextURL
            if drive.isExternal {
                diskMonitor.selectedExternalDriveID = drive.id
            }
            refreshPaneFolderSizes(for: .right)
        }
    }

    private func reconcileDrivesAfterVolumeChange(_ newExternalDrives: [DriveVolume]) {
        let validIDs = Set([diskMonitor.macDrive.id] + newExternalDrives.map(\.id))
        lastFolderByDriveID = lastFolderByDriveID.filter { validIDs.contains($0.key) }

        if !validIDs.contains(leftDriveID) {
            leftDriveID = diskMonitor.macDrive.id
            leftSelectedIDs.removeAll()
            leftFolderURL = resolvedFolderURL(for: diskMonitor.macDrive)
            refreshPaneFolderSizes(for: .left)
        }

        if let currentRight = rightDriveID {
            if !validIDs.contains(currentRight) {
                let replacement = newExternalDrives.first(where: { $0.id != leftDriveID }) ?? newExternalDrives.first
                rightDriveID = replacement?.id
                rightSelectedIDs.removeAll()
                if let replacement {
                    rightFolderURL = resolvedFolderURL(for: replacement)
                    refreshPaneFolderSizes(for: .right)
                }
            }
        } else if let firstExt = newExternalDrives.first(where: { $0.id != leftDriveID }) ?? newExternalDrives.first {
            rightDriveID = firstExt.id
            rightSelectedIDs.removeAll()
            rightFolderURL = resolvedFolderURL(for: firstExt)
            refreshPaneFolderSizes(for: .right)
        }
    }

    private func clearPendingNTFSOperation() {
        pendingCopyItems = nil
        pendingCopySourceSide = nil
        pendingCopyDestinationURL = nil
        pendingNewFolderName = nil
        pendingNewFolderParentURL = nil
        ntfsPromptTargetDrive = nil
    }

    private func copySelected(from sourceSide: PaneSide) {
        let sourceDrive = sourceSide == .left ? leftDrive : rightDrive
        let targetDrive = sourceSide == .left ? rightDrive : leftDrive
        let sourceItems = sourceSide == .left ? leftItems : rightItems
        let selectedIDs = sourceSide == .left ? leftSelectedIDs : rightSelectedIDs
        let targetFolderURL = sourceSide == .left ? rightFolderURL : leftFolderURL
        let sourceFolderURL = sourceSide == .left ? leftFolderURL : rightFolderURL

        guard let sourceDrive, let targetDrive else { return }
        if sourceDrive.id == targetDrive.id && sourceFolderURL.standardizedFileURL.path == targetFolderURL.standardizedFileURL.path {
            return
        }

        let selected = sourceItems.filter { selectedIDs.contains($0.id) }
        guard !selected.isEmpty else { return }

        if targetDrive.fileSystem == .ntfs && targetDrive.isReadOnly {
            pendingCopyItems = selected
            pendingCopySourceSide = sourceSide
            pendingCopyDestinationURL = targetFolderURL
            pendingNewFolderName = nil
            pendingNewFolderParentURL = nil
            ntfsPromptTargetDrive = targetDrive
            showNTFSWritePrompt = true
            return
        }

        let direction: TransferDirection = sourceSide == .left ? .macToExternal : .externalToMac
        coordinator.enqueueCopy(
            items: selected,
            toDestinationFolder: targetFolderURL,
            direction: direction,
            sourceFS: sourceDrive.fileSystem,
            targetFS: targetDrive.fileSystem
        )

        if sourceSide == .left {
            leftSelectedIDs.removeAll()
        } else {
            rightSelectedIDs.removeAll()
        }
    }

    private func handleCreateFolder(name: String, on side: PaneSide) {
        let drive = side == .left ? leftDrive : rightDrive
        let folderURL = side == .left ? leftFolderURL : rightFolderURL
        guard let drive else { return }

        if drive.fileSystem == .ntfs && drive.isReadOnly {
            pendingNewFolderName = name
            pendingNewFolderParentURL = folderURL
            pendingCopyItems = nil
            pendingCopySourceSide = nil
            pendingCopyDestinationURL = nil
            ntfsPromptTargetDrive = drive
            showNTFSWritePrompt = true
            return
        }

        createFolder(at: folderURL, name: name)
        diskMonitor.invalidateFolderCache(at: folderURL)
        refreshPaneFolderSizes(for: side)
    }

    private func handleDeleteSelected(on side: PaneSide) {
        let items = side == .left ? leftItems : rightItems
        let ids = side == .left ? leftSelectedIDs : rightSelectedIDs
        let folderURL = side == .left ? leftFolderURL : rightFolderURL

        trashItems(ids: ids, items: items)
        if side == .left {
            leftSelectedIDs.removeAll()
        } else {
            rightSelectedIDs.removeAll()
        }
        diskMonitor.invalidateFolderCache(at: folderURL)
        refreshPaneFolderSizes(for: side)
    }

    private func startEnableNTFSWrite(drive: DriveVolume) {
        ntfsPromptTargetDrive = drive
        Task {
            do {
                try await diskMonitor.remountNTFSReadWrite(drive: drive)
                ejectAlertCanForce = false
                ejectAlertMessage = diskMonitor.lastEjectMessage
                clearPendingNTFSOperation()
            } catch let error as EjectError {
                switch error {
                case .ntfsUnsafeState(let detail):
                    ntfsUnsafeAlertDetail = detail
                case .fullDiskAccessNeeded(let detail):
                    ntfsFullDiskAccessDetail = detail
                default:
                    ejectAlertCanForce = false
                    ejectAlertMessage = error.localizedDescription
                }
            } catch {
                ejectAlertCanForce = false
                ejectAlertMessage = error.localizedDescription
            }
        }
    }

    private func enableNTFSWriteAndResumePending(forceCleanDirtyFlag: Bool) {
        guard let targetDrive = ntfsPromptTargetDrive else {
            clearPendingNTFSOperation()
            return
        }
        let itemsToCopy = pendingCopyItems
        let copySourceSide = pendingCopySourceSide
        let copyDestinationURL = pendingCopyDestinationURL
        let folderToCreate = pendingNewFolderName
        let folderParentURL = pendingNewFolderParentURL

        Task {
            do {
                try await diskMonitor.remountNTFSReadWrite(drive: targetDrive, forceCleanDirtyFlag: forceCleanDirtyFlag)
                let updatedTarget = availableDrives.first(where: { $0.id == targetDrive.id }) ?? targetDrive

                if let itemsToCopy, !itemsToCopy.isEmpty,
                   let sourceSide = copySourceSide,
                   let destinationURL = copyDestinationURL {
                    let sourceDrive = sourceSide == .left ? leftDrive : rightDrive
                    let direction: TransferDirection = sourceSide == .left ? .macToExternal : .externalToMac
                    coordinator.enqueueCopy(
                        items: itemsToCopy,
                        toDestinationFolder: destinationURL,
                        direction: direction,
                        sourceFS: sourceDrive?.fileSystem ?? diskMonitor.macDrive.fileSystem,
                        targetFS: updatedTarget.fileSystem
                    )
                    if sourceSide == .left {
                        leftSelectedIDs.removeAll()
                    } else {
                        rightSelectedIDs.removeAll()
                    }
                } else if let folderToCreate, let parentURL = folderParentURL {
                    createFolder(at: parentURL, name: folderToCreate)
                    diskMonitor.invalidateFolderCache(at: parentURL)
                    refreshPaneFolderSizes(for: .left)
                    refreshPaneFolderSizes(for: .right)
                } else {
                    ejectAlertCanForce = false
                    ejectAlertMessage = diskMonitor.lastEjectMessage
                }
                clearPendingNTFSOperation()
            } catch let error as EjectError {
                switch error {
                case .ntfsUnsafeState(let detail):
                    ntfsUnsafeAlertDetail = detail
                case .fullDiskAccessNeeded(let detail):
                    clearPendingNTFSOperation()
                    ntfsFullDiskAccessDetail = detail
                default:
                    clearPendingNTFSOperation()
                    ejectAlertCanForce = false
                    ejectAlertMessage = error.localizedDescription
                }
            } catch {
                clearPendingNTFSOperation()
                ejectAlertCanForce = false
                ejectAlertMessage = error.localizedDescription
            }
        }
    }

    private func performCancelAndSafeEject(drive: DriveVolume) {
        ejectAlertMessage = nil
        ejectAlertNeedsCancel = false
        ejectAlertCanForce = false
        ejectTargetDrive = nil

        Task {
            await coordinator.cancelAllJobsAndWait()
            // Brief grace window for macOS kernel to flush unlinked entries and release vnodes
            try? await Task.sleep(for: .milliseconds(250))
            do {
                try await diskMonitor.safeEjectDrive(drive, force: false)
                ejectAlertCanForce = false
                ejectAlertNeedsCancel = false
                ejectTargetDrive = nil
                ejectAlertMessage = "\(drive.name) 드라이브의 전송을 취소하고 안전하게 분리했습니다."
            } catch let error as EjectError {
                if case .volumeBusy = error {
                    ejectAlertCanForce = true
                    ejectTargetDrive = drive
                    ejectAlertMessage = error.localizedDescription
                } else {
                    ejectAlertMessage = "\(drive.name) 분리 실패: \(error.localizedDescription)"
                }
            } catch {
                ejectAlertMessage = "\(drive.name) 분리 실패: \(error.localizedDescription)"
            }
        }
    }

    private func performSafeEject(drive: DriveVolume, force: Bool = false) {
        if coordinator.isCancellable {
            ejectAlertCanForce = false
            ejectAlertNeedsCancel = true
            ejectTargetDrive = drive
            ejectAlertMessage = "현재 파일 전송이 진행 중(또는 일시정지 상태)이어서 외장 디스크가 사용 중입니다.\n'일시정지'는 파일 핸들을 유지하므로 분리되지 않습니다. 진행 중인 전송을 전체 취소하고 바로 안전하게 분리할까요?"
            return
        }
        Task {
            do {
                try await diskMonitor.safeEjectDrive(drive, force: force)
                ejectAlertCanForce = false
                ejectAlertNeedsCancel = false
                ejectTargetDrive = nil
                ejectAlertMessage = diskMonitor.lastEjectMessage
            } catch let error as EjectError {
                if case .volumeBusy = error {
                    ejectAlertCanForce = true
                    ejectAlertNeedsCancel = false
                    ejectTargetDrive = drive
                    ejectAlertMessage = error.localizedDescription
                } else {
                    ejectAlertCanForce = false
                    ejectAlertNeedsCancel = false
                    ejectTargetDrive = nil
                    ejectAlertMessage = "\(drive.name) 분리 실패: \(error.localizedDescription)"
                }
            } catch {
                ejectAlertCanForce = false
                ejectAlertNeedsCancel = false
                ejectTargetDrive = nil
                ejectAlertMessage = "\(drive.name) 분리 실패: \(error.localizedDescription)"
            }
        }
    }

    private func createFolder(at parentURL: URL, name: String) {
        let target = parentURL.appendingPathComponent(name, isDirectory: true)
        try? FileManager.default.createDirectory(at: target, withIntermediateDirectories: true)
    }

    private func trashItems(ids: Set<String>, items: [FileItem]) {
        for item in items where ids.contains(item.id) {
            try? FileManager.default.trashItem(at: item.url, resultingItemURL: nil)
        }
    }
}

private struct ResizableHorizontalSplit<Left: View, Right: View>: View {
    @Binding var ratio: CGFloat
    let defaultRatio: CGFloat
    let minLeftWidth: CGFloat
    let minRightWidth: CGFloat
    @ViewBuilder let left: () -> Left
    @ViewBuilder let right: () -> Right

    @State private var dragStartRatio: CGFloat?
    @State private var isHovered = false
    private let dividerThickness: CGFloat = 12

    var body: some View {
        GeometryReader { geo in
            let available = max(1, geo.size.width - dividerThickness)
            let minRatio = min(0.45, minLeftWidth / available)
            let maxRatio = max(0.55, 1.0 - (minRightWidth / available))
            let clamped = min(max(ratio, minRatio), maxRatio)
            let leftWidth = available * clamped
            let rightWidth = available - leftWidth

            HStack(spacing: 0) {
                left()
                    .frame(width: leftWidth, height: geo.size.height)

                ZStack {
                    Color.clear
                    RoundedRectangle(cornerRadius: 2)
                        .fill((isHovered || dragStartRatio != nil) ? Color.orange : Color(nsColor: .separatorColor))
                        .frame(width: (isHovered || dragStartRatio != nil) ? 4 : 2, height: 36)
                }
                .frame(width: dividerThickness, height: geo.size.height)
                .contentShape(Rectangle())
                .onHover { hovering in
                    isHovered = hovering
                    if hovering {
                        NSCursor.resizeLeftRight.push()
                    } else {
                        NSCursor.pop()
                    }
                }
                .onDisappear {
                    if isHovered {
                        NSCursor.pop()
                        isHovered = false
                    }
                }
                .onTapGesture(count: 2) {
                    withAnimation(.easeInOut(duration: 0.18)) {
                        ratio = defaultRatio
                    }
                }
                .gesture(
                    DragGesture(minimumDistance: 1)
                        .onChanged { value in
                            if dragStartRatio == nil {
                                dragStartRatio = clamped
                            }
                            let base = dragStartRatio ?? clamped
                            let deltaRatio = value.translation.width / available
                            ratio = min(max(base + deltaRatio, minRatio), maxRatio)
                        }
                        .onEnded { _ in
                            dragStartRatio = nil
                        }
                )

                right()
                    .frame(width: rightWidth, height: geo.size.height)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

private struct TransferAlertsModifier: ViewModifier {
    let errorAlertBinding: Binding<Bool>
    let errorAlertJob: TransferJob?
    let onRetryJob: (UUID) -> Void
    let onSkipJob: (UUID) -> Void

    let completionAlertBinding: Binding<Bool>
    let completionMessage: String
    let onDismissCompletion: () -> Void

    let showCancelAllAlert: Binding<Bool>
    let activeOrQueuedCount: Int
    let onConfirmCancelAll: () -> Void

    let shutdownAlertBinding: Binding<Bool>
    let shutdownSecondsLeft: Int
    let onCancelShutdown: () -> Void
    let onShutdownNow: () -> Void

    func body(content: Content) -> some View {
        content
            .alert("대용량 파일 전송 오류 경보", isPresented: errorAlertBinding) {
                if let job = errorAlertJob {
                    Button("즉시 재시도") {
                        onRetryJob(job.id)
                    }
                    Button("건너뛰기", role: .cancel) {
                        onSkipJob(job.id)
                    }
                }
            } message: {
                if let job = errorAlertJob {
                    Text("\(job.fileName) (\(Formatters.bytes(job.totalBytes)))\n\(job.errorMessage ?? "전송 오류가 발생했습니다.")")
                }
            }
            .alert("파일 전송 완료", isPresented: completionAlertBinding) {
                Button("확인", role: .cancel) {
                    onDismissCompletion()
                }
            } message: {
                Text(completionMessage)
            }
            .alert("전체 전송을 취소할까요?", isPresented: showCancelAllAlert) {
                Button("전체 취소", role: .destructive) {
                    onConfirmCancelAll()
                }
                Button("계속 진행", role: .cancel) {}
            } message: {
                Text("진행 중인 복사 작업과 대기 중인 \(activeOrQueuedCount)개 항목을 모두 중단하고, 임시 파일을 정리해 외장 디스크를 바로 분리할 수 있게 합니다.")
            }
            .alert("Mac 시스템 자동 종료 안내", isPresented: shutdownAlertBinding) {
                Button("종료 취소", role: .cancel) {
                    onCancelShutdown()
                }
                Button("지금 종료", role: .destructive) {
                    onShutdownNow()
                }
            } message: {
                Text("\(shutdownSecondsLeft)초 후 외장 하드를 안전하게 분리하고 Mac을 종료합니다.")
            }
    }
}

private struct DriveAlertsModifier: ViewModifier {
    let ejectAlertBinding: Binding<Bool>
    let ejectAlertNeedsCancel: Bool
    let ejectAlertCanForce: Bool
    let ejectTargetDrive: DriveVolume?
    let ejectAlertMessage: String
    let onCancelAndEject: (DriveVolume) -> Void
    let onForceEject: (DriveVolume) -> Void

    let showNTFSWritePrompt: Binding<Bool>
    let ntfsPromptDriveName: String
    let onEnableNTFSWrite: () -> Void
    let onCancelNTFSOperation: () -> Void

    let ntfsUnsafeAlertBinding: Binding<Bool>
    let ntfsUnsafeDetail: String
    let onForceCleanNTFS: () -> Void
    let onDismissNTFSUnsafe: () -> Void

    let ntfsFullDiskAccessBinding: Binding<Bool>
    let ntfsFullDiskAccessDetail: String
    let onOpenFullDiskAccessSettings: () -> Void
    let onDismissFullDiskAccess: () -> Void

    func body(content: Content) -> some View {
        content
            .alert("외장 하드 안전 분리", isPresented: ejectAlertBinding) {
                if ejectAlertNeedsCancel, let target = ejectTargetDrive {
                    Button("전송 취소 후 안전 분리", role: .destructive) {
                        onCancelAndEject(target)
                    }
                    Button("닫기", role: .cancel) {}
                } else if ejectAlertCanForce, let target = ejectTargetDrive {
                    Button("강제 분리", role: .destructive) {
                        onForceEject(target)
                    }
                    Button("닫기", role: .cancel) {}
                } else {
                    Button("확인", role: .cancel) {}
                }
            } message: {
                Text(ejectAlertMessage)
            }
            .alert("NTFS 드라이브 쓰기 활성화 필요", isPresented: showNTFSWritePrompt) {
                Button("쓰기 활성화 후 바로 진행") {
                    onEnableNTFSWrite()
                }
                Button("취소", role: .cancel) {
                    onCancelNTFSOperation()
                }
            } message: {
                Text("'\(ntfsPromptDriveName)' 드라이브가 현재 macOS 기본 '읽기 전용' 상태입니다.\nNTFS-3G 읽기/쓰기 모드로 전환한 뒤 선택한 작업을 바로 이어서 진행할까요?")
            }
            .alert("Windows 잠금 상태(빠른 시작 / 안전 제거 미실행)", isPresented: ntfsUnsafeAlertBinding) {
                Button("잠금 해제 후 쓰기 전환 (ntfsfix)", role: .destructive) {
                    onForceCleanNTFS()
                }
                Button("닫기 (읽기 전용 유지)", role: .cancel) {
                    onDismissNTFSUnsafe()
                }
            } message: {
                Text("Windows에서 '빠른 시작(최대 절전)' 상태로 종료되었거나 '안전하게 하드웨어 제거' 없이 분리되어 NTFS 볼륨이 보호 잠금 상태입니다.\n\n가장 안전한 방법은 Windows PC에 연결해 완전 종료 또는 안전 제거하는 것이며, 일반 외장 데이터 드라이브라면 아래 버튼으로 잠금 플래그를 정리하고 바로 쓰기를 열 수 있습니다.\n\n(\(ntfsUnsafeDetail))")
            }
            .alert("macOS 전체 디스크 접근 권한 필요", isPresented: ntfsFullDiskAccessBinding) {
                Button("시스템 설정 열기") {
                    onOpenFullDiskAccessSettings()
                }
                Button("닫기", role: .cancel) {
                    onDismissFullDiskAccess()
                }
            } message: {
                Text("macOS 보안 정책으로 인해 원시 디스크 장치(/dev/disk*) 접근이 차단되었습니다.\n'시스템 설정 → 개인정보 보호 및 보안 → 전체 디스크 접근 권한'에서 Zestiva Finder를 켜고 다시 시도해 주세요.\n\n(\(ntfsFullDiskAccessDetail))")
            }
    }
}

