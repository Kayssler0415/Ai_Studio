import SwiftUI

struct TopBarView: View {
    @Binding var activeTab: AppViewTab
    let syncState: SyncState
    let currentSpeedMBps: Double
    let isExternalConnected: Bool
    let activeJobCount: Int

    private let headerBackground = Color(red: 0.094, green: 0.106, blue: 0.133)

    var body: some View {
        HStack(spacing: 24) {
            // Zone 1: Transparent PNG Logo (18px height, aspect ratio preserved)
            Button {
                activeTab = .explorer
            } label: {
                FinderLogoView(height: 20)
            }
            .buttonStyle(.plain)
            .focusable(false)
            .focusEffectDisabled()

            Spacer()

            // Zone 2: Navigation Tabs
            HStack(spacing: 24) {
                ForEach(AppViewTab.allCases) { tab in
                    let isSelected = activeTab == tab
                    Button {
                        activeTab = tab
                    } label: {
                        VStack(spacing: 0) {
                            Spacer(minLength: 0)
                            Text(tab.rawValue)
                                .font(.system(size: 12, weight: isSelected ? .semibold : .medium))
                                .foregroundStyle(
                                    isSelected
                                        ? Color.white
                                        : Color.white.opacity(0.65)
                                )
                            Spacer(minLength: 0)
                            Rectangle()
                                .fill(isSelected ? Color.orange : Color.clear)
                                .frame(height: 2)
                        }
                        .frame(height: 40)
                    }
                    .buttonStyle(.plain)
                    .focusable(false)
                    .focusEffectDisabled()
                }
            }

            Spacer()

            // Zone 3: Real-time Transfer Status Indicator
            syncStatusButton
                .focusable(false)
                .focusEffectDisabled()
        }
        .padding(.horizontal, 20)
        .frame(height: 40)
        .background(headerBackground)
        .overlay(alignment: .bottom) {
            Rectangle()
                .fill(Color.white.opacity(0.08))
                .frame(height: 1)
        }
    }

    @ViewBuilder
    private var syncStatusButton: some View {
        Button {
            activeTab = .monitor
        } label: {
            HStack(spacing: 6) {
                switch syncState {
                case .syncing:
                    ProgressView()
                        .controlSize(.small)
                    Text(String(format: "%.1f MB/s", currentSpeedMBps))
                        .font(.system(size: 11, weight: .medium, design: .monospaced))
                        .foregroundStyle(Color.orange)
                case .paused:
                    Image(systemName: "pause.circle.fill")
                        .foregroundStyle(Color.yellow)
                    Text("일시정지 (\(activeJobCount))")
                        .font(.system(size: 11, weight: .medium))
                        .foregroundStyle(Color.yellow)
                case .error:
                    Image(systemName: "exclamationmark.triangle.fill")
                        .foregroundStyle(Color.red)
                    Text("오류 감지")
                        .font(.system(size: 11, weight: .medium))
                        .foregroundStyle(Color.red)
                case .completed:
                    Image(systemName: "checkmark.circle.fill")
                        .foregroundStyle(Color.green)
                    Text("전송 완료")
                        .font(.system(size: 11, weight: .medium))
                        .foregroundStyle(Color.green)
                case .idle:
                    Image(systemName: "arrow.triangle.2.circlepath")
                        .foregroundStyle(Color.white.opacity(0.6))
                    Text(isExternalConnected ? "대기" : "미연결")
                        .font(.system(size: 11, weight: .medium))
                        .foregroundStyle(Color.white.opacity(0.6))
                }
            }
        }
        .buttonStyle(.plain)
        .help("클릭하여 실시간 전송 모니터 열기")
    }
}
