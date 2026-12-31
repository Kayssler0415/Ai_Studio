import SwiftUI

struct HistoryLogsView: View {
    @Bindable var coordinator: TransferCoordinator

    @State private var selectedSessionID: UUID?
    @State private var selectedFilter: LogStatus?
    @State private var searchQuery = ""

    private var activeSession: TransferSessionLog? {
        if let selectedSessionID,
           let matched = coordinator.sessions.first(where: { $0.id == selectedSessionID }) {
            return matched
        }
        return coordinator.sessions.first
    }

    private var filteredEntries: [LogEntry] {
        guard let session = activeSession else { return [] }
        let q = searchQuery.trimmingCharacters(in: .whitespacesAndNewlines)
        return session.entries.reversed().filter { entry in
            if let filter = selectedFilter, entry.status != filter {
                return false
            }
            if !q.isEmpty {
                return entry.fileName.localizedCaseInsensitiveContains(q)
                    || entry.message.localizedCaseInsensitiveContains(q)
                    || entry.sourceFS.rawValue.localizedCaseInsensitiveContains(q)
                    || entry.targetFS.rawValue.localizedCaseInsensitiveContains(q)
            }
            return true
        }
    }

    var body: some View {
        VStack(spacing: 14) {
            // Header Summary Card (Shows latest or selected session summary)
            HStack {
                VStack(alignment: .leading, spacing: 3) {
                    Text("전송 기록 및 실행별 작업 로그 (최근 \(TransferCoordinator.maxStoredSessions)건 보관)")
                        .font(.system(size: 16, weight: .semibold))
                    if let session = activeSession {
                        Text("선택된 실행: \(session.title) · 완료 \(session.completedCount)건 · 오류 \(session.errorCount)건 · \(Formatters.bytes(session.totalBytes))")
                            .font(.system(size: 12))
                            .foregroundStyle(.secondary)
                    } else {
                        Text("실행된 전송 기록이 없습니다. 최근 \(TransferCoordinator.maxStoredSessions)회의 실행 이력만 깔끔하게 유지됩니다.")
                            .font(.system(size: 12))
                            .foregroundStyle(.secondary)
                    }
                }

                Spacer()

                HStack(spacing: 8) {
                    Button {
                        coordinator.exportLogsToFile(sessionID: activeSession?.id)
                    } label: {
                        Label("로그 파일 저장 (.log)", systemImage: "square.and.arrow.down")
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(.orange)
                    .disabled(coordinator.sessions.isEmpty)

                    Button("기록 비우기") {
                        selectedSessionID = nil
                        coordinator.clearLogs()
                    }
                    .buttonStyle(.bordered)
                    .disabled(coordinator.sessions.isEmpty)
                }
                .controlSize(.small)
            }
            .padding(16)
            .background(Color(nsColor: .controlBackgroundColor))
            .clipShape(RoundedRectangle(cornerRadius: 12))
            .overlay(
                RoundedRectangle(cornerRadius: 12)
                    .stroke(Color(nsColor: .separatorColor), lineWidth: 1)
            )

            // Full-Height Split: Left = Last 5 Executions, Right = Detailed File Entries
            HStack(spacing: 14) {
                // Left Session List (Max 5 Recent Runs)
                VStack(spacing: 0) {
                    HStack {
                        Text("최근 실행 목록 (\(coordinator.sessions.count)/\(TransferCoordinator.maxStoredSessions))")
                            .font(.system(size: 12, weight: .semibold))
                        Spacer()
                    }
                    .padding(.horizontal, 14)
                    .padding(.vertical, 10)

                    Divider()

                    if coordinator.sessions.isEmpty {
                        VStack(spacing: 6) {
                            Spacer()
                            Text("실행 기록 없음")
                                .font(.system(size: 12, weight: .medium))
                                .foregroundStyle(.secondary)
                            Spacer()
                        }
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                    } else {
                        List(coordinator.sessions) { session in
                            let isSelected = session.id == activeSession?.id
                            Button {
                                selectedSessionID = session.id
                            } label: {
                                VStack(alignment: .leading, spacing: 5) {
                                    HStack {
                                        Text(session.title)
                                            .font(.system(size: 12, weight: .semibold))
                                            .foregroundStyle(isSelected ? Color.orange : Color.primary)
                                            .lineLimit(1)
                                        Spacer()
                                        if session.id == coordinator.sessions.first?.id {
                                            Text("최신")
                                                .font(.system(size: 9, weight: .bold))
                                                .foregroundStyle(Color.orange)
                                                .padding(.horizontal, 5)
                                                .padding(.vertical, 1)
                                                .background(Color.orange.opacity(0.14))
                                                .clipShape(RoundedRectangle(cornerRadius: 4))
                                        }
                                    }

                                    Text(Formatters.shortDate(session.startedAt))
                                        .font(.system(size: 10, design: .monospaced))
                                        .foregroundStyle(.secondary)

                                    HStack(spacing: 6) {
                                        Text("\(session.sourceFS.rawValue) \(session.direction.arrowSymbol) \(session.targetFS.rawValue)")
                                        Spacer()
                                        Text("완료 \(session.completedCount)")
                                            .foregroundStyle(Color.green)
                                        if session.errorCount > 0 {
                                            Text("오류 \(session.errorCount)")
                                                .foregroundStyle(Color.red)
                                        }
                                    }
                                    .font(.system(size: 10, design: .monospaced))
                                    .foregroundStyle(.secondary)
                                }
                                .padding(.vertical, 6)
                                .padding(.horizontal, 8)
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .background(isSelected ? Color.orange.opacity(0.08) : Color.clear)
                                .clipShape(RoundedRectangle(cornerRadius: 8))
                            }
                            .buttonStyle(.plain)
                        }
                        .listStyle(.plain)
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                    }
                }
                .frame(width: 265)
                .frame(maxHeight: .infinity)
                .background(Color(nsColor: .controlBackgroundColor))
                .clipShape(RoundedRectangle(cornerRadius: 12))
                .overlay(
                    RoundedRectangle(cornerRadius: 12)
                        .stroke(Color(nsColor: .separatorColor), lineWidth: 1)
                )

                // Right Full-Height Log Entries Table
                VStack(spacing: 0) {
                    HStack {
                        Picker("상태 필터", selection: $selectedFilter) {
                            Text("전체").tag(LogStatus?.none)
                            ForEach(LogStatus.allCases, id: \.self) { status in
                                Text(status.rawValue).tag(Optional(status))
                            }
                        }
                        .pickerStyle(.segmented)
                        .frame(width: 240)

                        Spacer()

                        TextField("파일명, 포맷, 메시지 검색...", text: $searchQuery)
                            .textFieldStyle(.roundedBorder)
                            .frame(width: 220)
                            .controlSize(.small)
                    }
                    .padding(.horizontal, 16)
                    .padding(.vertical, 10)

                    Divider()

                    if filteredEntries.isEmpty {
                        VStack {
                            Spacer()
                            Text("조건에 일치하는 전송 로그가 없습니다.")
                                .font(.system(size: 13))
                                .foregroundStyle(.secondary)
                            Spacer()
                        }
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                    } else {
                        List(filteredEntries) { entry in
                            HStack(alignment: .top, spacing: 12) {
                                Text(Formatters.timestamp(entry.timestamp))
                                    .font(.system(size: 11, design: .monospaced))
                                    .foregroundStyle(.secondary)
                                    .frame(width: 130, alignment: .leading)

                                VStack(alignment: .leading, spacing: 2) {
                                    Text(entry.fileName)
                                        .font(.system(size: 12, weight: .semibold))
                                    Text(entry.message)
                                        .font(.system(size: 11))
                                        .foregroundStyle(.secondary)
                                    if let digest = entry.checksum {
                                        Text(digest)
                                            .font(.system(size: 10, design: .monospaced))
                                            .foregroundStyle(.tertiary)
                                    }
                                }

                                Spacer()

                                Text("\(entry.sourceFS.rawValue) \(entry.direction.arrowSymbol) \(entry.targetFS.rawValue)")
                                    .font(.system(size: 11, design: .monospaced))
                                    .foregroundStyle(.secondary)
                                    .frame(width: 110, alignment: .trailing)

                                Text(Formatters.bytes(entry.sizeBytes))
                                    .font(.system(size: 11, design: .monospaced))
                                    .frame(width: 80, alignment: .trailing)

                                Text(entry.avgSpeedMBps > 0 ? String(format: "%.1f MB/s", entry.avgSpeedMBps) : "—")
                                    .font(.system(size: 11, design: .monospaced))
                                    .frame(width: 80, alignment: .trailing)

                                Text(entry.status.rawValue)
                                    .font(.system(size: 11, weight: .semibold))
                                    .foregroundStyle(
                                        entry.status == .completed ? Color.green :
                                        entry.status == .error ? Color.red : Color.secondary
                                    )
                                    .frame(width: 44, alignment: .trailing)
                            }
                            .padding(.vertical, 3)
                        }
                        .listStyle(.plain)
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                    }
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(Color(nsColor: .controlBackgroundColor))
                .clipShape(RoundedRectangle(cornerRadius: 12))
                .overlay(
                    RoundedRectangle(cornerRadius: 12)
                        .stroke(Color(nsColor: .separatorColor), lineWidth: 1)
                )
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}
