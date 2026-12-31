import Charts
import SwiftUI

struct SpeedGraphView: View {
    let points: [TransferSpeedPoint]
    let currentSpeedMBps: Double
    var compact: Bool = false

    private var peakSpeed: Double {
        points.map(\.speedMBps).max() ?? 0
    }

    private var avgSpeed: Double {
        let active = points.filter { $0.speedMBps > 0 }
        guard !active.isEmpty else { return 0 }
        return active.reduce(0) { $0 + $1.speedMBps } / Double(active.count)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: compact ? 6 : 10) {
            HStack(alignment: .center, spacing: 8) {
                VStack(alignment: .leading, spacing: 1) {
                    Text(compact ? "실시간 전송 속도" : "실시간 파일 전송 속도 그래프")
                        .font(.system(size: compact ? 12.5 : 13, weight: .semibold))
                        .lineLimit(1)
                    if !compact {
                        Text("USB-C / Thunderbolt I/O 스트림 처리량 (MB/s)")
                            .font(.system(size: 11))
                            .foregroundStyle(.secondary)
                            .lineLimit(1)
                    }
                }

                Spacer(minLength: 8)

                if compact {
                    HStack(spacing: 12) {
                        inlineMetric(title: "현재", value: String(format: "%.1f MB/s", currentSpeedMBps), accent: true)
                        inlineMetric(title: "평균", value: String(format: "%.1f", avgSpeed), accent: false)
                        inlineMetric(title: "최고", value: String(format: "%.1f MB/s", peakSpeed), accent: false)
                    }
                } else {
                    HStack(spacing: 16) {
                        metricBlock(title: "현재 속도", value: String(format: "%.1f MB/s", currentSpeedMBps), accent: true)
                        metricBlock(title: "평균 속도", value: String(format: "%.1f MB/s", avgSpeed), accent: false)
                        metricBlock(title: "최고 속도", value: String(format: "%.1f MB/s", peakSpeed), accent: false)
                    }
                }
            }

            Chart(points) { point in
                AreaMark(
                    x: .value("시간", point.timestamp),
                    y: .value("속도", point.speedMBps)
                )
                .foregroundStyle(
                    LinearGradient(
                        colors: [Color.orange.opacity(0.26), Color.orange.opacity(0.02)],
                        startPoint: .top,
                        endPoint: .bottom
                    )
                )

                LineMark(
                    x: .value("시간", point.timestamp),
                    y: .value("속도", point.speedMBps)
                )
                .foregroundStyle(Color.orange)
                .lineStyle(StrokeStyle(lineWidth: 2, lineCap: .round))
            }
            .chartYScale(domain: 0...max(50, ceil((max(peakSpeed, currentSpeedMBps) * 1.15) / 50) * 50))
            .chartXAxis(.hidden)
            .chartYAxis(compact ? .hidden : .automatic)
            .frame(maxWidth: .infinity, minHeight: compact ? 52 : 88, maxHeight: .infinity)
        }
        .padding(.horizontal, 14)
        .padding(.vertical, compact ? 10 : 14)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(nsColor: .controlBackgroundColor))
        .clipShape(RoundedRectangle(cornerRadius: 12))
        .overlay(
            RoundedRectangle(cornerRadius: 12)
                .stroke(Color(nsColor: .separatorColor), lineWidth: 1)
        )
    }

    private func inlineMetric(title: String, value: String, accent: Bool) -> some View {
        HStack(spacing: 4) {
            Text(title)
                .font(.system(size: 10.5))
                .foregroundStyle(.secondary)
            Text(value)
                .font(.system(size: 11.5, weight: .semibold, design: .monospaced))
                .foregroundStyle(accent ? Color.orange : Color(nsColor: .labelColor))
        }
        .lineLimit(1)
    }

    private func metricBlock(title: String, value: String, accent: Bool) -> some View {
        VStack(alignment: .trailing, spacing: 2) {
            Text(title)
                .font(.system(size: 10))
                .foregroundStyle(.secondary)
            Text(value)
                .font(.system(size: 12, weight: .semibold, design: .monospaced))
                .foregroundStyle(accent ? Color.orange : Color(nsColor: .labelColor))
                .lineLimit(1)
        }
    }
}
