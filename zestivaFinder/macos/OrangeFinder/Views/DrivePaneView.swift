import SwiftUI

struct DrivePaneView: View {
    let isRightPane: Bool
    let drive: DriveVolume?
    let availableDrives: [DriveVolume]
    let targetDriveName: String?
    let lockedBitLockerVolumes: [LockedBitLockerVolume]
    let isUnlockingBitLocker: Bool
    let bitLockerErrorMessage: String?

    @Binding var currentFolderURL: URL
    @Binding var selectedItemIDs: Set<String>
    @Binding var showHiddenFiles: Bool

    let items: [FileItem]
    let folderSizes: [URL: Int64]
    let calculatingFolderURLs: Set<URL>
    let canCopyToOtherSide: Bool
    let copyDisabledReason: String?

    let onSelectDrive: (DriveVolume) -> Void
    let onRefresh: () -> Void
    let onCopySelected: () -> Void
    let onSafeEject: ((DriveVolume) -> Void)?
    let onCreateFolder: (String) -> Void
    let onDeleteSelected: () -> Void
    let onUnlockBitLocker: ((LockedBitLockerVolume, String, Bool) -> Void)?
    let onEnableNTFSWrite: ((DriveVolume) -> Void)?

    @State private var searchQuery = ""
    @State private var isCreatingFolder = false
    @State private var newFolderName = ""
    @State private var sortOption: DirectorySortOption = .name
    @State private var sortAscending = true

    @State private var selectedLockedVolumeID: String?
    @State private var unlockUseRecoveryKey = false
    @State private var unlockSecret = ""

    private func effectiveSize(for item: FileItem) -> Int64 {
        if item.isDirectory {
            return folderSizes[item.url.standardizedFileURL] ?? -1
        }
        return item.sizeBytes
    }

    private var displayedItems: [FileItem] {
        let q = searchQuery.trimmingCharacters(in: .whitespacesAndNewlines)
        let searched = q.isEmpty
            ? items
            : items.filter { $0.name.localizedCaseInsensitiveContains(q) }

        return searched.sorted { lhs, rhs in
            switch sortOption {
            case .name:
                if lhs.isDirectory != rhs.isDirectory {
                    return lhs.isDirectory && !rhs.isDirectory
                }
                let cmp = lhs.name.localizedStandardCompare(rhs.name)
                return sortAscending ? (cmp == .orderedAscending) : (cmp == .orderedDescending)

            case .size:
                // Unified sorting: folders and files sorted together by total size
                let lSize = effectiveSize(for: lhs)
                let rSize = effectiveSize(for: rhs)
                if lSize != rSize {
                    return sortAscending ? (lSize < rSize) : (lSize > rSize)
                }
                return lhs.name.localizedStandardCompare(rhs.name) == .orderedAscending

            case .date:
                if lhs.modifiedAt != rhs.modifiedAt {
                    return sortAscending ? (lhs.modifiedAt < rhs.modifiedAt) : (lhs.modifiedAt > rhs.modifiedAt)
                }
                return lhs.name.localizedStandardCompare(rhs.name) == .orderedAscending
            }
        }
    }

    private var activeLockedVolume: LockedBitLockerVolume? {
        if let id = selectedLockedVolumeID,
           let match = lockedBitLockerVolumes.first(where: { $0.id == id }) {
            return match
        }
        return lockedBitLockerVolumes.first
    }

    var body: some View {
        VStack(spacing: 0) {
            if drive == nil {
                if isRightPane, let locked = activeLockedVolume {
                    bitLockerLockedView(volume: locked)
                } else {
                    disconnectedView
                }
            } else if let drive {
                connectedHeader(drive: drive)
                if drive.isExternal, drive.fileSystem == .ntfs, drive.isReadOnly {
                    Divider()
                    ntfsReadOnlyBanner(drive: drive)
                }
                Divider()
                toolbarView(drive: drive)
                Divider()
                if isCreatingFolder {
                    newFolderBar
                    Divider()
                }
                columnHeaderBar
                Divider()
                fileListView
                Divider()
                footerActionBar
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .background(Color(nsColor: .controlBackgroundColor))
        .clipShape(RoundedRectangle(cornerRadius: 12))
        .overlay(
            RoundedRectangle(cornerRadius: 12)
                .stroke(Color(nsColor: .separatorColor), lineWidth: 1)
        )
    }

    private var disconnectedView: some View {
        VStack(spacing: 14) {
            HStack {
                Label("외장 하드 드라이브", systemImage: "externaldrive")
                    .font(.system(size: 13, weight: .semibold))
                Spacer()
                Text("연결되지 않음")
                    .font(.system(size: 12))
                    .foregroundStyle(.secondary)
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 12)
            .background(Color(nsColor: .windowBackgroundColor))

            Divider()

            Spacer()

            Image(systemName: "cable.connector")
                .font(.system(size: 38))
                .foregroundStyle(.secondary)
                .padding(16)
                .background(Color.secondary.opacity(0.1))
                .clipShape(RoundedRectangle(cornerRadius: 14))

            Text("외장 하드를 연결해 주세요")
                .font(.system(size: 16, weight: .semibold))

            Text("Windows(NTFS · exFAT · FAT32 · BitLocker) 또는 Mac(APFS · HFS+) 외장 하드를 USB-C / Thunderbolt 포트에 연결하면 자동으로 감지됩니다.")
                .font(.system(size: 12))
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
                .frame(maxWidth: 350)

            Button("연결 새로고침", action: onRefresh)
                .buttonStyle(.bordered)
                .controlSize(.small)

            Spacer()
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    private func bitLockerLockedView(volume: LockedBitLockerVolume) -> some View {
        VStack(spacing: 14) {
            HStack {
                Label("BitLocker 암호화 드라이브 감지됨", systemImage: "lock.shield.fill")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(Color.orange)
                Spacer()
                Text("잠금 상태")
                    .font(.system(size: 11, weight: .semibold))
                    .foregroundStyle(Color.orange)
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 12)
            .background(Color(nsColor: .windowBackgroundColor))

            Divider()

            Spacer()

            VStack(spacing: 12) {
                Image(systemName: "lock.fill")
                    .font(.system(size: 30))
                    .foregroundStyle(Color.orange)
                    .padding(14)
                    .background(Color.orange.opacity(0.12))
                    .clipShape(RoundedRectangle(cornerRadius: 14))

                Text(volume.name)
                    .font(.system(size: 15, weight: .bold))

                Text("\(volume.devicePath) · \(Formatters.bytes(volume.totalBytes)) · Windows BitLocker FVE")
                    .font(.system(size: 11, design: .monospaced))
                    .foregroundStyle(.secondary)

                if lockedBitLockerVolumes.count > 1 {
                    Picker("대상 파티션", selection: Binding(
                        get: { volume.id },
                        set: { selectedLockedVolumeID = $0 }
                    )) {
                        ForEach(lockedBitLockerVolumes) { item in
                            Text("\(item.name) (\(item.bsdDevice))").tag(item.id)
                        }
                    }
                    .frame(maxWidth: 340)
                }

                Picker("잠금 해제 방식", selection: $unlockUseRecoveryKey) {
                    Text("비밀번호").tag(false)
                    Text("48자리 복구 키").tag(true)
                }
                .pickerStyle(.segmented)
                .frame(maxWidth: 340)

                Group {
                    if unlockUseRecoveryKey {
                        TextField("예: 123456-789012-345678-901234-567890-123456-789012-345678", text: $unlockSecret)
                    } else {
                        SecureField("BitLocker 암호 입력", text: $unlockSecret)
                    }
                }
                .textFieldStyle(.roundedBorder)
                .font(.system(size: 12, design: unlockUseRecoveryKey ? .monospaced : .default))
                .frame(maxWidth: 340)

                if !volume.isDislockerAvailable {
                    VStack(alignment: .leading, spacing: 4) {
                        Text("Mac에서 BitLocker를 해제하려면 Homebrew 패키지 설치가 필요합니다:")
                            .font(.system(size: 11, weight: .semibold))
                            .foregroundStyle(Color.orange)
                        Text("brew install --cask macfuse && brew install gromgit/fuse/ntfs-3g-mac gromgit/fuse/dislocker-mac")
                            .font(.system(size: 11, design: .monospaced))
                            .textSelection(.enabled)
                            .foregroundStyle(.primary)
                    }
                    .padding(10)
                    .frame(maxWidth: 340, alignment: .leading)
                    .background(Color.orange.opacity(0.08))
                    .clipShape(RoundedRectangle(cornerRadius: 8))
                }

                if let bitLockerErrorMessage, !bitLockerErrorMessage.isEmpty {
                    Text(bitLockerErrorMessage)
                        .font(.system(size: 11))
                        .foregroundStyle(Color.red)
                        .multilineTextAlignment(.center)
                        .frame(maxWidth: 340)
                }

                HStack(spacing: 10) {
                    Button("새로고침", action: onRefresh)
                        .buttonStyle(.bordered)
                        .controlSize(.small)

                    Button {
                        onUnlockBitLocker?(volume, unlockSecret, unlockUseRecoveryKey)
                    } label: {
                        if isUnlockingBitLocker {
                            HStack(spacing: 6) {
                                ProgressView()
                                    .controlSize(.small)
                                Text("복호화 마운트 중...")
                            }
                        } else {
                            Label("잠금 해제 및 마운트", systemImage: "lock.open.fill")
                        }
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(.orange)
                    .controlSize(.small)
                    .disabled(
                        isUnlockingBitLocker ||
                        unlockSecret.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ||
                        !volume.isDislockerAvailable
                    )
                }
            }
            .padding(.horizontal, 20)

            Spacer()
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    private func displayName(for volume: DriveVolume) -> String {
        volume.isExternal ? volume.name : "나의 Mac (\(volume.name))"
    }

    private func connectedHeader(drive: DriveVolume) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 8) {
                if availableDrives.count > 1 {
                    Menu {
                        ForEach(availableDrives) { option in
                            Button {
                                onSelectDrive(option)
                            } label: {
                                HStack {
                                    Image(systemName: option.isExternal ? "externaldrive.fill" : "laptopcomputer")
                                    Text("\(displayName(for: option))  ·  \(option.fileSystem.rawValue)  ·  \(Formatters.bytes(option.availableBytes)) 여유")
                                    if option.id == drive.id {
                                        Spacer()
                                        Image(systemName: "checkmark")
                                    }
                                }
                            }
                        }
                    } label: {
                        HStack(spacing: 6) {
                            Image(systemName: drive.isExternal ? "externaldrive.fill" : "laptopcomputer")
                                .font(.system(size: 13))
                                .foregroundStyle(drive.isExternal ? Color.orange : Color(nsColor: .labelColor))
                            Text(displayName(for: drive))
                                .font(.system(size: 13, weight: .semibold))
                                .foregroundStyle(Color(nsColor: .labelColor))
                                .lineLimit(1)
                                .truncationMode(.middle)
                            Image(systemName: "chevron.down")
                                .font(.system(size: 9.5, weight: .bold))
                                .foregroundStyle(.secondary)
                        }
                        .padding(.horizontal, 6)
                        .padding(.vertical, 2)
                        .background(Color(nsColor: .controlBackgroundColor).opacity(0.75))
                        .clipShape(RoundedRectangle(cornerRadius: 6))
                        .overlay(
                            RoundedRectangle(cornerRadius: 6)
                                .stroke(Color(nsColor: .separatorColor).opacity(0.9), lineWidth: 1)
                        )
                    }
                    .menuStyle(.borderlessButton)
                    .menuIndicator(.hidden)
                    .fixedSize(horizontal: false, vertical: true)
                    .focusable(false)
                    .focusEffectDisabled()
                    .help("표시할 드라이브 선택 (\(availableDrives.count)개 연결됨)")
                } else {
                    Label(
                        displayName(for: drive),
                        systemImage: drive.isExternal ? "externaldrive.fill" : "laptopcomputer"
                    )
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(Color(nsColor: .labelColor))
                }

                if drive.isBitLockerMounted {
                    Label("BitLocker 해제됨", systemImage: "lock.open.fill")
                        .font(.system(size: 10, weight: .semibold))
                        .foregroundStyle(Color.orange)
                        .padding(.horizontal, 6)
                        .padding(.vertical, 2)
                        .background(Color.orange.opacity(0.12))
                        .clipShape(RoundedRectangle(cornerRadius: 4))
                }

                Spacer()

                if drive.isExternal, let onSafeEject {
                    Button {
                        onSafeEject(drive)
                    } label: {
                        Label("안전하게 분리", systemImage: "eject.fill")
                            .font(.system(size: 11, weight: .medium))
                    }
                    .buttonStyle(.bordered)
                    .controlSize(.small)
                    .help("\(drive.name) 드라이브 안전하게 분리")
                }
            }

            HStack(spacing: 6) {
                Text(drive.fileSystem.rawValue)
                    .font(.system(size: 11, weight: .semibold))
                Text("·")
                Text(drive.fileSystem.originOSLabel)
                Text("·")
                Label(
                    drive.bridgeDescription,
                    systemImage: drive.isReadOnly ? "exclamationmark.shield.fill" : "checkmark.shield.fill"
                )
                .foregroundStyle(drive.isReadOnly ? Color.orange : Color.green)
                .lineLimit(1)
            }
            .font(.system(size: 11))
            .foregroundStyle(.secondary)

            HStack(spacing: 10) {
                ProgressView(value: drive.usageRatio)
                    .tint(drive.isExternal ? Color.orange : Color.primary)
                Text("\(Formatters.bytes(drive.availableBytes)) 여유 / \(Formatters.bytes(drive.totalBytes))")
                    .font(.system(size: 11, design: .monospaced))
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
            }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 12)
        .background(Color(nsColor: .windowBackgroundColor))
    }

    private func ntfsReadOnlyBanner(drive: DriveVolume) -> some View {
        let hasNTFS3G = CrossPlatformBridge.ntfs3gExecutablePath() != nil
        return HStack(spacing: 10) {
            Image(systemName: "lock.doc.fill")
                .font(.system(size: 13))
                .foregroundStyle(Color.orange)

            VStack(alignment: .leading, spacing: 2) {
                Text(
                    hasNTFS3G
                        ? "macOS가 NTFS를 '읽기 전용'으로 마운트했습니다. 복사·폴더 생성을 위해 쓰기를 활성화하세요."
                        : "읽기 전용 NTFS 볼륨입니다. 쓰기 기능을 쓰려면 macFUSE 및 ntfs-3g-mac 설치가 필요합니다."
                )
                .font(.system(size: 11, weight: .medium))
                .foregroundStyle(.primary)

                if !hasNTFS3G {
                    Text("brew install --cask macfuse && brew install gromgit/fuse/ntfs-3g-mac")
                        .font(.system(size: 10, design: .monospaced))
                        .foregroundStyle(.secondary)
                        .textSelection(.enabled)
                }
            }

            Spacer(minLength: 8)

            if let onEnableNTFSWrite {
                Button(hasNTFS3G ? "쓰기 활성화" : "설치 안내") {
                    onEnableNTFSWrite(drive)
                }
                .buttonStyle(.borderedProminent)
                .tint(.orange)
                .controlSize(.small)
            }
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 8)
        .background(Color.orange.opacity(0.1))
    }

    private func toolbarView(drive: DriveVolume) -> some View {
        HStack(spacing: 8) {
            // Up / Root navigation
            Button {
                let parent = currentFolderURL.deletingLastPathComponent()
                if parent.path.count >= drive.url.path.count {
                    currentFolderURL = parent
                    selectedItemIDs.removeAll()
                }
            } label: {
                Image(systemName: "chevron.left")
                    .font(.system(size: 11, weight: .semibold))
            }
            .buttonStyle(.borderless)
            .disabled(currentFolderURL.standardizedFileURL == drive.url.standardizedFileURL)

            Text(currentFolderURL.lastPathComponent)
                .font(.system(size: 12, weight: .semibold))
                .lineLimit(1)
                .truncationMode(.middle)

            Spacer()

            TextField("파일 검색", text: $searchQuery)
                .textFieldStyle(.roundedBorder)
                .frame(width: 115)
                .controlSize(.small)

            Button {
                showHiddenFiles.toggle()
            } label: {
                Image(systemName: showHiddenFiles ? "eye.fill" : "eye.slash")
                    .foregroundStyle(showHiddenFiles ? Color.orange : Color.secondary)
            }
            .buttonStyle(.borderless)
            .help(showHiddenFiles ? "숨김·시스템 파일 숨기기 (⌘⇧.)" : "숨김·시스템 파일 표시 (⌘⇧.)")

            Button {
                isCreatingFolder.toggle()
            } label: {
                Image(systemName: "folder.badge.plus")
            }
            .buttonStyle(.borderless)
            .help("새 폴더 만들기")

            Button(action: onDeleteSelected) {
                Image(systemName: "trash")
            }
            .buttonStyle(.borderless)
            .disabled(selectedItemIDs.isEmpty)
            .help("선택 항목 휴지통으로 이동")
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 8)
    }

    private var columnHeaderBar: some View {
        HStack(spacing: 10) {
            sortHeaderButton(title: "이름", option: .name, defaultAscending: true)
            Spacer()
            sortHeaderButton(title: "크기", option: .size, defaultAscending: false)
                .frame(width: 82, alignment: .trailing)
            sortHeaderButton(title: "수정일", option: .date, defaultAscending: false)
                .frame(width: 115, alignment: .trailing)
        }
        .padding(.horizontal, 18)
        .padding(.vertical, 5)
        .background(Color(nsColor: .windowBackgroundColor).opacity(0.6))
    }

    private func sortHeaderButton(title: String, option: DirectorySortOption, defaultAscending: Bool) -> some View {
        let isActive = sortOption == option
        return Button {
            if sortOption == option {
                sortAscending.toggle()
            } else {
                sortOption = option
                sortAscending = defaultAscending
            }
        } label: {
            HStack(spacing: 3) {
                Text(title)
                if isActive {
                    Image(systemName: sortAscending ? "chevron.up" : "chevron.down")
                        .font(.system(size: 9, weight: .bold))
                }
            }
            .font(.system(size: 11, weight: isActive ? .semibold : .medium))
            .foregroundStyle(isActive ? Color.orange : Color.secondary)
        }
        .buttonStyle(.plain)
    }

    private var newFolderBar: some View {
        HStack(spacing: 8) {
            TextField("새 폴더 이름...", text: $newFolderName)
                .textFieldStyle(.roundedBorder)
                .controlSize(.small)
            Button("생성") {
                let trimmed = newFolderName.trimmingCharacters(in: .whitespacesAndNewlines)
                guard !trimmed.isEmpty else { return }
                onCreateFolder(trimmed)
                newFolderName = ""
                isCreatingFolder = false
            }
            .buttonStyle(.borderedProminent)
            .tint(.orange)
            .controlSize(.small)

            Button("취소") {
                isCreatingFolder = false
                newFolderName = ""
            }
            .controlSize(.small)
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 8)
        .background(Color.orange.opacity(0.06))
    }

    private var fileListView: some View {
        List(displayedItems, selection: $selectedItemIDs) { item in
            let stdURL = item.url.standardizedFileURL
            let dirBytes = folderSizes[stdURL]
            let isCalculating = calculatingFolderURLs.contains(stdURL)
            let displayBytes = item.isDirectory ? dirBytes : item.sizeBytes
            let isLargeItem = (displayBytes ?? 0) >= AppConstants.oneGigabyteBytes

            HStack(spacing: 8) {
                Image(systemName: item.isDirectory ? "folder.fill" : "doc.fill")
                    .font(.system(size: 12))
                    .foregroundStyle(item.isDirectory ? Color.orange : Color.secondary)
                    .frame(width: 16)

                Text(item.name)
                    .font(.system(size: 12, weight: .medium))
                    .lineLimit(1)
                    .truncationMode(.middle)

                if item.isSystemJunk {
                    Text("시스템")
                        .font(.system(size: 9, weight: .semibold))
                        .foregroundStyle(Color.red.opacity(0.85))
                } else if item.isHidden {
                    Text("숨김")
                        .font(.system(size: 9, weight: .semibold))
                        .foregroundStyle(.secondary)
                }

                if let count = item.childCount {
                    Text("(\(count))")
                        .font(.system(size: 11))
                        .foregroundStyle(.secondary)
                }

                Spacer()

                sizeText(
                    item: item,
                    folderBytes: dirBytes,
                    isCalculating: isCalculating,
                    isLargeItem: isLargeItem
                )
                .frame(width: 82, alignment: .trailing)

                Text(Formatters.shortDate(item.modifiedAt))
                    .font(.system(size: 11, design: .monospaced))
                    .foregroundStyle(.tertiary)
                    .frame(width: 115, alignment: .trailing)
            }
            .padding(.vertical, 1)
            .opacity(item.isHidden ? 0.58 : 1.0)
            .contentShape(Rectangle())
            .listRowSeparator(.hidden)
            .listRowInsets(EdgeInsets(top: 1, leading: 10, bottom: 1, trailing: 10))
            .onTapGesture(count: 2) {
                if item.isDirectory {
                    currentFolderURL = item.url
                    selectedItemIDs.removeAll()
                }
            }
            .onTapGesture {
                if selectedItemIDs.contains(item.id) {
                    selectedItemIDs.remove(item.id)
                } else {
                    selectedItemIDs.insert(item.id)
                }
            }
        }
        .listStyle(.plain)
        .environment(\.defaultMinListRowHeight, 24)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    @ViewBuilder
    private func sizeText(
        item: FileItem,
        folderBytes: Int64?,
        isCalculating: Bool,
        isLargeItem: Bool
    ) -> some View {
        if item.isDirectory {
            if let folderBytes {
                Text(Formatters.bytes(folderBytes))
                    .font(.system(size: 11, weight: isLargeItem ? .semibold : .regular, design: .monospaced))
                    .foregroundStyle(isLargeItem ? Color.orange : Color.secondary)
            } else if isCalculating {
                Text("계산 중...")
                    .font(.system(size: 10, design: .monospaced))
                    .foregroundStyle(Color.orange.opacity(0.8))
            } else {
                Text("계산 대기")
                    .font(.system(size: 10, design: .monospaced))
                    .foregroundStyle(.tertiary)
            }
        } else {
            Text(Formatters.bytes(item.sizeBytes))
                .font(.system(size: 11, weight: isLargeItem ? .semibold : .regular, design: .monospaced))
                .foregroundStyle(isLargeItem ? Color.orange : Color.secondary)
        }
    }

    private var footerActionBar: some View {
        HStack {
            Text(
                selectedItemIDs.isEmpty
                    ? "총 \(displayedItems.count)개 항목 · 폴더 더블클릭으로 열기"
                    : "\(selectedItemIDs.count)개 항목 선택됨"
            )
            .font(.system(size: 11))
            .foregroundStyle(.secondary)

            Spacer()

            Button(action: onCopySelected) {
                HStack(spacing: 5) {
                    let targetLabel = targetDriveName.map { "\($0)에 복사" } ?? "복사"
                    if isRightPane {
                        Image(systemName: "arrow.left")
                        Text(targetLabel)
                            .lineLimit(1)
                    } else {
                        Text(targetLabel)
                            .lineLimit(1)
                        Image(systemName: "arrow.right")
                    }
                }
                .font(.system(size: 12, weight: .semibold))
            }
            .buttonStyle(.borderedProminent)
            .tint(isRightPane ? Color.primary : Color.orange)
            .controlSize(.small)
            .disabled(selectedItemIDs.isEmpty || !canCopyToOtherSide)
            .help(copyDisabledReason ?? (targetDriveName.map { "선택 항목을 '\($0)' 현재 폴더로 복사" } ?? "상대 드라이브 연결 필요"))
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        .background(Color(nsColor: .windowBackgroundColor))
    }
}
