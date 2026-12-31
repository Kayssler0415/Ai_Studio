import React from 'react';
import {
  X,
  HardDrive,
  ArrowLeftRight,
  ShieldCheck,
  BookOpen,
  Power,
  AlertTriangle,
} from 'lucide-react';

interface ReadmeModalProps {
  isOpen: boolean;
  onClose: () => void;
  version: string;
}

export const ReadmeModal: React.FC<ReadmeModalProps> = ({
  isOpen,
  onClose,
  version,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="readme-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[86vh] flex flex-col overflow-hidden shadow-xl">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <img
              src="/assets/aistudio/iconFinder_780ebfef.png"
              alt="Zestiva Finder 앱 아이콘"
              className="w-9 h-9 rounded-lg object-contain shrink-0"
            />
            <div>
              <h2 id="readme-modal-title" className="text-base font-bold text-slate-900">
                Zestiva Finder 사용 매뉴얼 (Readme)
              </h2>
              <p className="text-xs text-slate-500 font-mono-tabular">
                {version} · Mac 크로스 플랫폼 외장 하드 데이터 매니저
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-auto p-6 space-y-6 text-xs text-slate-600 leading-relaxed">
          {/* Section 1: Product Intro */}
          <section className="space-y-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <BookOpen className="w-4 h-4 text-orange-600" />
              <h3>1. 제품 소개</h3>
            </div>
            <p>
              <strong>Zestiva Finder</strong>는 Mac 환경에서 Windows 전용(NTFS, exFAT, FAT32) 또는 Mac 전용(APFS, HFS+) 외장 하드 드라이브를
              재포맷 없이 연결하고, 자유롭게 크기 조절이 가능한 듀얼 탐색기로 대용량 양방향 고속 전송을 수행하는 크로스 플랫폼 데이터 매니저입니다.
            </p>
          </section>

          {/* Section 2: Cross-Platform Bridge & BitLocker */}
          <section className="space-y-2.5 border-t border-slate-100 pt-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <HardDrive className="w-4 h-4 text-orange-600" />
              <h3>2. 크로스 플랫폼 브릿지 &amp; BitLocker 지원</h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="font-semibold text-slate-900 mb-1">
                  BitLocker 복호화 &amp; NTFS 쓰기 브릿지
                </div>
                <p>
                  Windows BitLocker로 암호화된 외장 하드를 감지하면 비밀번호 또는 48자리 복구 키로 복호화 마운트(dislocker + macFUSE)를 지원하며, 분리 시 역순 언마운트로 데이터 손실을 방지합니다.
                </p>
              </div>
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="font-semibold text-slate-900 mb-1">
                  숨김 파일 필터링 &amp; 파일명 정규화
                </div>
                <p>
                  툴바 눈 아이콘(<code className="font-mono-tabular text-slate-800">⌘⇧.</code>)으로 숨김 파일 표시를 전환하며,{' '}
                  <code className="font-mono-tabular text-slate-800">$RECYCLE.BIN</code>,{' '}
                  <code className="font-mono-tabular text-slate-800">Thumbs.db</code>,{' '}
                  <code className="font-mono-tabular text-slate-800">.DS_Store</code> 등 시스템 잔여 파일은 자동 필터링합니다.
                </p>
              </div>
            </div>
          </section>

          {/* Section 3: Folder Sizing, Overall Progress, Execution Logs */}
          <section className="space-y-2.5 border-t border-slate-100 pt-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <ArrowLeftRight className="w-4 h-4 text-orange-600" />
              <h3>3. 크기 조절 분할 화면 · 전체 진행률 · 실행별 로그</h3>
            </div>
            <ul className="space-y-1.5 list-disc pl-4">
              <li>
                <strong>드래그로 영역 크기 조절</strong>: 좌우 탐색기, 하단 속도 그래프, 실시간 제어 영역의 경계선을 드래그해 원하는 비율로 조정하고 더블클릭으로 기본 비율로 복원할 수 있습니다.
              </li>
              <li>
                <strong>폴더 전체 용량 비동기 계산 &amp; 크기순 정렬</strong>: 하위 폴더의 전체 용량을 백그라운드에서 계산해 표시하며, 1GB 이상 항목을 강조하고 폴더와 파일을 통합 크기순으로 정렬합니다.
              </li>
              <li>
                <strong>전체 전송 프로그레스바 &amp; 실시간 속도 그래프</strong>: 다수의 작은 파일이나 대용량 폴더 전송 시에도 전체 배치 진행률(%)과 실시간 처리량(MB/s)을 정확히 추적합니다.
              </li>
              <li>
                <strong>실행별 최근 5건 전송 기록</strong>: 각 실행마다 별도의 로그 세션으로 분리해 최근 5개 실행 이력만 깔끔하게 유지하며 <code className="font-mono-tabular text-slate-800">.log</code> 파일로 내보낼 수 있습니다.
              </li>
            </ul>
          </section>

          {/* Section 4: Safety Features */}
          <section className="space-y-2.5 border-t border-slate-100 pt-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <ShieldCheck className="w-4 h-4 text-orange-600" />
              <h3>4. 안전 분리 · 오류 경보 · 자동 종료</h3>
            </div>
            <div className="space-y-2">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <p>
                  <strong>대용량 오류 즉시 경보</strong>: FAT32 4GB 파일 한계 초과나 I/O 버퍼 지연이 감지되면 즉시 경고 알림과 함께 진행 오프셋을 보존합니다.
                </p>
              </div>
              <div className="flex items-start gap-2.5">
                <Power className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" />
                <p>
                  <strong>안전하게 분리 &amp; 완료 후 자동 종료</strong>: 분리 전 쓰기 캐시를 완전히 비워 데이터 손실을 막으며, 야간 대용량 백업 시 전송 완료 후 Mac 자동 종료 옵션을 사용할 수 있습니다.
                </p>
              </div>
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
          <span className="text-xs font-mono-tabular text-slate-500">
            Zestiva Finder {version}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
          >
            확인
          </button>
        </div>
      </div>
    </div>
  );
};
