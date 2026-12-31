import SwiftUI

struct TransferMonitorView: View {
    @Bindable var coordinator: TransferCoordinator
    @State private var showCancelAllAlert = false

    var body: some View {
        VStack(spacing: 14) {
            // Top Summary & Overall Batch Progress
            VStack(alignment: .leading, spacing: 12) {
                HStack(alignment: .center) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text("실시간 파일 전송 모니터")
                            .font(.system(size: 16, weight: .semibold))
                        HStack(spacing: 8) {
                            Text("대기/진행 \(coordinator.activeOrQueuedCount)건")
                            Text("·")
                            Text("남은 용량 \(Formatters.bytes(coordinator.totalRemainingBytes))")
                            Text("·")
                            Text(
                                coordinator.isPreparingBatch
                                    ? "폴더/파일 분석 중..."
                                    : !coordinator.hasActiveOrQueuedJobs
                                        ? "예상 완료: 대기 작업 없음"
                                        : coordinator.isGlobalPaused
                                            ? "일시정지됨 (디스크 사용 중)"
                                            : "예상 완료: \(Formatters.eta(seconds: coordinator.estimatedRemainingSeconds))"
                            )
                        }
                        .font(.system(size: 12, design: .monospaced))
                        .foregroundStyle(.secondary)
                    }

                    Spacer()

                    HStack(spacing: 8) {
                        if coordinator.hasActiveOrQueuedJobs {
                            Button {
                                coordinator.toggleGlobalPause()
                            } label: {
                                Label(
                                    coordinator.isGlobalPaused ? "전체 재개" : "전체 일시정지",
                                    systemImage: coordinator.isGlobalPaused ? "play.fill" : "pause.fill"
                                )
                            }
                            .buttonStyle(.borderedProminent)
                            .tint(coordinator.isGlobalPaused ? .orange : .yellow)
                        }

                        if coordinator.isCancellable {
                            Button(role: .destructive) {
                                showCancelAllAlert = true
                            } label: {
                                Label("전체 취소", systemImage: "stop.fill")
                            }
                            .buttonStyle(.bordered)
                            .tint(.red)
                            .help("진행 중인 전송과 대기열을 모두 중단하고 파일 핸들을 해제합니다.")
                        }

                        Toggle("SHA-256 검증", isOn: $coordinator.verifyChecksumEnabled)
                            .toggleStyle(.button)
                            .help("파일마다 SHA-256 무결성 검증을 수행합니다. 끄면 복사 속도가 크게 빨라집니다.")

                        Toggle("완료 후 Mac 자동 종료", isOn: $coordinator.autoShutdownOnComplete)
                            .toggleStyle(.button)

                        Button(coordinator.notificationStatusText) {
                            coordinator.requestNotificationPermission()
                        }
                        .buttonStyle(.bordered)
                    }
                    .controlSize(.small)
                }

                if coordinator.hasBatchJobs {
                    Divider()
                    VStack(alignment: .leading, spacing: 6) {
                        HStack {
                            Text("전체 전송 진행률 (\(coordinator.completedJobCount)/\(coordinator.batchTotalCount)개)")
                                .font(.system(size: 12, weight: .semibold))
                            Spacer()
                            Text("\(Formatters.bytes(coordinator.overallTransferredBytes)) / \(Formatters.bytes(coordinator.overallTotalBytes))")
                                .font(.system(size: 11, design: .monospaced))
                                .foregroundStyle(.secondary)
                            Text("\(Int(coordinator.overallProgress * 100))%")
                                .font(.system(size: 12, weight: .bold, design: .monospaced))
                                .foregroundStyle(coordinator.syncState == .completed ? Color.green : Color.orange)
                        }
                        ProgressView(value: coordinator.overallProgress)
                            .tint(
                                coordinator.isGlobalPaused ? .yellow :
                                coordinator.syncState == .error ? .red :
                                coordinator.syncState == .completed ? .green : .orange
                            )
                    }
                }
            }
            .padding(16)
            .background(Color(nsColor: .controlBackgroundColor))
            .clipShape(RoundedRectangle(cornerRadius: 12))
            .overlay(
                RoundedRectangle(cornerRadius: 12)
                    .stroke(Color(nsColor: .separatorColor), lineWidth: 1)
            )

            SpeedGraphView(
                points: coordinator.speedHistory,
                currentSpeedMBps: coordinator.currentSpeedMBps
            )
            .frame(height: 192)

            // Queue Table (Expands to fill remaining height)
            VStack(spacing: 0) {
                HStack {
                    Text("전송 대기열 (\(coordinator.jobs.count))")
                        .font(.system(size: 13, weight: .semibold))
                    Spacer()
                    if coordinator.hasFinishedJobs {
                        Button("완료된 항목 지우기") {
                            coordinator.clearFinishedJobs()
                        }
                        .buttonStyle(.borderless)
                        .font(.system(size: 12))
                    }
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 10)

                Divider()

                if coordinator.jobs.isEmpty {
                    Color.clear
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                        .overlay {
                            VStack(spacing: 6) {
                                Text("현재 진행 중인 파일 전송이 없습니다")
                                    .font(.system(size: 13, weight: .medium))
                                    .foregroundStyle(.secondary)
                                Text("듀얼 탐색기에서 파일이나 폴더를 선택해 복사하면 이곳에 대기열이 표시됩니다.")
                                    .font(.system(size: 11))
                                    .foregroundStyle(.tertiary)
                            }
                        }
                } else {
                    List(coordinator.jobs) { job in
                        VStack(alignment: .leading, spacing: 6) {
                            HStack {
                                Text(job.fileName)
                                    .font(.system(size: 12, weight: .semibold))
                                    .lineLimit(1)
                                Text("\(job.sourceFS.rawValue) \(job.direction.arrowSymbol) \(job.targetFS.rawValue)")
                                    .font(.system(size: 11, design: .monospaced))
                                    .foregroundStyle(.secondary)
                                Spacer()

                                if job.status == .transferring || job.status == .paused || job.status == .queued {
                                    Button(job.status == .paused ? "재개" : "일시정지") {
                                        coordinator.togglePause(jobID: job.id)
                                    }
                                    .controlSize(.small)
                                }

                                if job.status == .error {
                                    Button("재시도") {
                                        coordinator.retryJob(jobID: job.id)
                                    }
                                    .buttonStyle(.borderedProminent)
                                    .tint(.orange)
                                    .controlSize(.small)
                                }

                                if job.status != .completed && job.status != .cancelled {
                                    Button {
                                        coordinator.cancelJob(jobID: job.id)
                                    } label: {
                                        Image(systemName: "xmark")
                                    }
                                    .buttonStyle(.borderless)
                                }
                            }

                            ProgressView(value: job.progress)
                                .tint(
                                    job.status == .error ? .red :
                                    job.status == .completed ? .green :
                                    job.status == .paused ? .yellow : .orange
                                )

                            HStack(spacing: 8) {
                                Text("\(Formatters.bytes(job.transferredBytes)) / \(Formatters.bytes(job.totalBytes)) (\(Int(job.progress * 100))%)")
                                if job.status == .transferring {
                                    Text("·")
                                    Text(String(format: "%.1f MB/s", job.speedMBps))
                                        .foregroundStyle(Color.orange)
                                } else if job.status == .completed {
                                    Text("·")
                                    Text(job.sha256Digest != nil ? "SHA-256 검증 완료" : "고속 복사 완료")
                                        .foregroundStyle(Color.green)
                                } else if job.status == .error {
                                    Text("·")
                                    Text(job.errorMessage ?? "오류 발생")
                                        .foregroundStyle(Color.red)
                                }
                            }
                            .font(.system(size: 11, design: .monospaced))
                            .foregroundStyle(.secondary)
                        }
                        .padding(.vertical, 4)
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
        .alert("전체 전송을 취소할까요?", isPresented: $showCancelAllAlert) {
            Button("전체 취소", role: .destructive) {
                coordinator.cancelAllJobs()
            }
            Button("계속 진행", role: .cancel) {}
        } message: {
            Text("진행 중인 복사 작업과 대기 중인 \(coordinator.activeOrQueuedCount)개 항목을 모두 중단하고, 임시 파일을 정리해 외장 디스크를 바로 분리할 수 있게 합니다.")
        }
    }
}
