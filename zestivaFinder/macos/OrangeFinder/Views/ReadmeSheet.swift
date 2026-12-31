import SwiftUI

struct ReadmeSheet: View {
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 12) {
                AppIconView(size: 36)
                VStack(alignment: .leading, spacing: 2) {
                    Text("Zestiva Finder 사용 매뉴얼 (Readme)")
                        .font(.system(size: 15, weight: .bold))
                    Text("\(AppConstants.appVersion) · Mac 크로스 플랫폼 외장 하드 데이터 매니저")
                        .font(.system(size: 11, design: .monospaced))
                        .foregroundStyle(.secondary)
                }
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

            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    readmeSection(
                        title: "1. 제품 소개",
                        body: "Zestiva Finder는 Mac 환경에서 Windows(NTFS, exFAT, FAT32) 및 Mac(APFS, HFS+) 외장 하드 드라이브를 재포맷 없이 연결하고, 자유롭게 크기 조절이 가능한 듀얼 탐색기로 대용량 양방향 고속 전송을 수행하는 네이티브 Swift 6 데이터 매니저입니다."
                    )

                    Divider()

                    readmeSection(
                        title: "2. 크로스 플랫폼 브릿지 & BitLocker 지원",
                        body: "외장 하드를 연결하면 포맷(NTFS · APFS · exFAT · FAT32)을 자동 감지하며, 읽기 전용 NTFS는 원클릭(NTFS-3G) 쓰기 활성화를 지원합니다. Windows BitLocker 암호화 드라이브가 연결된 경우 비밀번호 또는 48자리 복구 키로 복호화 마운트(dislocker + macFUSE)를 지원하고, 분리 시 역순으로 안전하게 언마운트합니다."
                    )

                    Divider()

                    readmeSection(
                        title: "3. 숨김 파일 필터링 · 폴더 용량 계산 · 실시간 전송 모니터",
                        body: "• 숨김/시스템 정크 필터링: 툴바 눈 아이콘(⌘⇧.)으로 숨김 파일 표시를 전환하며, $RECYCLE.BIN, System Volume Information, Thumbs.db, .DS_Store 등 시스템 정크 파일은 복사 시 자동 제외됩니다.\n• 폴더 전체 용량 계산 & 크기순 정렬: 하위 폴더 전체 용량을 백그라운드로 비동기 계산해 표시하며, 1GB 이상 대용량 항목을 강조하고 폴더·파일을 통합 크기순으로 정렬합니다.\n• 전체 진행률 바 & 실행별 최근 5건 로그: 배치 전체 진행률과 실시간 처리량(MB/s) 그래프를 표시하고, 실행별 전송 기록은 최근 5개 세션만 깔끔하게 보관합니다."
                    )

                    Divider()

                    readmeSection(
                        title: "4. 안전 분리 · 오류 경보 · 자동 종료",
                        body: "FAT32 4GB 파일 한계 초과나 I/O 버퍼 오류가 발생하면 즉시 경고 창을 띄웁니다. 분리 시에는 쓰기 캐시를 모두 플러시한 뒤 안전하게 추출하며, 완료 후 Mac 자동 종료 옵션을 지원합니다."
                    )
                }
                .padding(20)
            }

            Divider()

            HStack {
                Text("Zestiva Finder \(AppConstants.appVersion)")
                    .font(.system(size: 11, design: .monospaced))
                    .foregroundStyle(.secondary)
                Spacer()
                Button("확인") {
                    dismiss()
                }
                .buttonStyle(.borderedProminent)
                .tint(.orange)
            }
            .padding(.horizontal, 20)
            .padding(.vertical, 12)
        }
        .frame(width: 560, height: 480)
    }

    private func readmeSection(title: String, body: String) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(title)
                .font(.system(size: 13, weight: .semibold))
            Text(body)
                .font(.system(size: 12))
                .foregroundStyle(.secondary)
                .lineSpacing(4)
        }
    }
}
