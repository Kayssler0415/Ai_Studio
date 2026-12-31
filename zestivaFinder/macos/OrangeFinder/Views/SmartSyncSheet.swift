import SwiftUI

struct SmartSyncSheet: View {
    @Environment(\.dismiss) private var dismiss

    let macDrive: DriveVolume
    let externalDrive: DriveVolume
    let macFolderURL: URL
    let externalFolderURL: URL
    let onStartSync: ([SyncDiffItem]) -> Void

    @State private var syncMode: SyncMode = .bidirectional
    @State private var excludeMacJunk = true
    @State private var excludeHiddenFiles = true
    @State private var diffs: [SyncDiffItem] = []

    private var macParentPath: String {
        let parent = macFolderURL.deletingLastPathComponent().path
        return macFolderURL.standardizedFileURL == macDrive.url.standardizedFileURL
            ? "\(macDrive.url.path) (루트 전체)"
            : parent
    }

    private var extParentPath: String {
        let parent = externalFolderURL.deletingLastPathComponent().path
        return externalFolderURL.standardizedFileURL == externalDrive.url.standardizedFileURL
            ? "\(externalDrive.fileSystem.rawValue) · 드라이브 루트 전체"
            : "\(externalDrive.name) (\(externalDrive.fileSystem.rawValue)) · \(parent)"
    }

    private var selectedDiffs: [SyncDiffItem] {
        diffs.filter(\.isSelected)
    }

    var body: some View {
        VStack(spacing: 0) {
            // Title Header
            HStack {
                Label("폴더 스마트 동기화", systemImage: "folder.badge.gearshape")
                    .font(.system(size: 15, weight: .semibold))
                Spacer()
                Button {
                    dismiss()
                } label: {
                    Image(systemName: "xmark.circle.fill")
                        .foregroundStyle(.secondary)
                }
                .buttonStyle(.plain)
            }
            .padding(.horizontal, 20)
            .padding(.vertical, 14)

            Divider()

            // Full-width 3-column comparison strip with centered bidirectional arrow
            HStack(spacing: 12) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(macParentPath)
                        .font(.system(size: 11, design: .monospaced))
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                        .truncationMode(.head)
                    Text(macFolderURL.lastPathComponent)
                        .font(.system(size: 14, weight: .bold))
                        .lineLimit(1)
                }
                .frame(maxWidth: .infinity, alignment: .leading)

                Image(systemName: "arrow.left.arrow.right")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(Color.orange)
                    .frame(width: 32, height: 32)
                    .background(Color.orange.opacity(0.1))
                    .clipShape(Circle())

                VStack(alignment: .trailing, spacing: 2) {
                    Text(extParentPath)
                        .font(.system(size: 11, design: .monospaced))
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                        .truncationMode(.head)
                    Text(externalFolderURL.lastPathComponent)
                        .font(.system(size: 14, weight: .bold))
                        .foregroundStyle(Color.orange)
                        .lineLimit(1)
                }
                .frame(maxWidth: .infinity, alignment: .trailing)
            }
            .padding(.horizontal, 20)
            .padding(.vertical, 12)
            .background(Color(nsColor: .controlBackgroundColor))

            Divider()

            // Sync Mode Selector & Options
            VStack(alignment: .leading, spacing: 10) {
                Picker("동기화 방향", selection: $syncMode) {
                    ForEach(SyncMode.allCases) { mode in
                        Text(mode.rawValue).tag(mode)
                    }
                }
                .pickerStyle(.segmented)

                HStack(spacing: 14) {
                    Toggle("시스템/메타파일 (.DS_Store, $RECYCLE.BIN, Thumbs.db) 제외", isOn: $excludeMacJunk)
                        .font(.system(size: 12))
                    Toggle("일반 숨김 파일 제외", isOn: $excludeHiddenFiles)
                        .font(.system(size: 12))
                    Spacer()
                    Label("SHA-256 무결성 검증 활성", systemImage: "checkmark.shield.fill")
                        .font(.system(size: 11, weight: .medium))
                        .foregroundStyle(Color.green)
                }
            }
            .padding(.horizontal, 20)
            .padding(.vertical, 12)
            .background(Color(nsColor: .windowBackgroundColor))

            Divider()

            // Diffs List
            if diffs.isEmpty {
                VStack(spacing: 6) {
                    Spacer()
                    Text("선택한 두 폴더의 데이터가 이미 완전히 동기화되어 있습니다")
                        .font(.system(size: 13, weight: .medium))
                    Text("드라이브 루트나 다른 하위 폴더로 이동해 다시 비교해 보세요.")
                        .font(.system(size: 11))
                        .foregroundStyle(.secondary)
                    Spacer()
                }
                .frame(maxWidth: .infinity, minHeight: 220)
            } else {
                List($diffs) { $item in
                    HStack(spacing: 10) {
                        Toggle("", isOn: $item.isSelected)
                            .labelsHidden()

                        VStack(alignment: .leading, spacing: 2) {
                            Text(item.relativePath)
                                .font(.system(size: 12, weight: .semibold))
                            Text(item.reason)
                                .font(.system(size: 11))
                                .foregroundStyle(.secondary)
                        }

                        Spacer()

                        Text(Formatters.bytes(item.sizeBytes))
                            .font(.system(size: 11, design: .monospaced))
                            .foregroundStyle(.secondary)
                    }
                }
                .listStyle(.plain)
                .frame(minHeight: 220)
            }

            Divider()

            // Footer
            HStack {
                let totalBytes = selectedDiffs.reduce(Int64(0)) { $0 + $1.sizeBytes }
                Text("선택됨: \(selectedDiffs.count)개 파일 · 총 \(Formatters.bytes(totalBytes))")
                    .font(.system(size: 12, design: .monospaced))
                    .foregroundStyle(.secondary)

                Spacer()

                Button("취소") {
                    dismiss()
                }

                Button("동기화 시작 (\(selectedDiffs.count)개)") {
                    onStartSync(selectedDiffs)
                    dismiss()
                }
                .buttonStyle(.borderedProminent)
                .tint(.orange)
                .disabled(selectedDiffs.isEmpty)
            }
            .padding(.horizontal, 20)
            .padding(.vertical, 14)
        }
        .frame(width: 720, height: 550)
        .onAppear(perform: recomputeDiffs)
        .onChange(of: syncMode) { _, _ in recomputeDiffs() }
        .onChange(of: excludeMacJunk) { _, _ in recomputeDiffs() }
        .onChange(of: excludeHiddenFiles) { _, _ in recomputeDiffs() }
    }

    private func recomputeDiffs() {
        diffs = SmartSyncEngine.computeDiffs(
            macFolderURL: macFolderURL,
            externalFolderURL: externalFolderURL,
            externalFS: externalDrive.fileSystem,
            mode: syncMode,
            excludeMacJunk: excludeMacJunk,
            excludeHiddenFiles: excludeHiddenFiles
        )
    }
}
