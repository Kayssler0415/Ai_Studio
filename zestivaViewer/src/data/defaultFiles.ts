import { FileItem, FolderNode } from '../types';

// Helper to generate realistic high-resolution SVG watch dials matching the user's reference screenshot
function createWatchSvg(type: string): string {
  let inner = '';
  switch (type) {
    case 'rolex_daytona':
      inner = `
        <circle cx="265" cy="265" r="255" fill="#f8fafc" stroke="#1e293b" stroke-width="6"/>
        <circle cx="265" cy="265" r="235" fill="none" stroke="#334155" stroke-width="2"/>
        <!-- Tachymeter outer ticks -->
        ${Array.from({ length: 60 }).map((_, i) => {
          const angle = (i * 6 * Math.PI) / 180;
          const x1 = 265 + 240 * Math.sin(angle);
          const y1 = 265 - 240 * Math.cos(angle);
          const x2 = 265 + (i % 5 === 0 ? 220 : 230) * Math.sin(angle);
          const y2 = 265 - (i % 5 === 0 ? 220 : 230) * Math.cos(angle);
          return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#0f172a" stroke-width="${i % 5 === 0 ? 3 : 1.5}"/>`;
        }).join('')}
        <!-- Logo -->
        <text x="265" y="160" font-family="Plus Jakarta Sans, sans-serif" font-size="20" font-weight="700" fill="#0f172a" text-anchor="middle" letter-spacing="4">ROLEX</text>
        <text x="265" y="180" font-family="Plus Jakarta Sans, sans-serif" font-size="10" font-weight="600" fill="#64748b" text-anchor="middle" letter-spacing="2">OYSTER PERPETUAL</text>
        <text x="265" y="195" font-family="Plus Jakarta Sans, sans-serif" font-size="9" font-weight="700" fill="#dc2626" text-anchor="middle" letter-spacing="2">DAYTONA</text>
        <!-- 3 Subdials -->
        <circle cx="170" cy="280" r="58" fill="#ffffff" stroke="#0f172a" stroke-width="7"/>
        <circle cx="360" cy="280" r="58" fill="#ffffff" stroke="#0f172a" stroke-width="7"/>
        <circle cx="265" cy="360" r="58" fill="#ffffff" stroke="#0f172a" stroke-width="7"/>
        <!-- Hands -->
        <line x1="265" y1="265" x2="265" y2="105" stroke="#0f172a" stroke-width="6" stroke-linecap="round"/>
        <line x1="265" y1="265" x2="380" y2="210" stroke="#0f172a" stroke-width="4" stroke-linecap="round"/>
        <line x1="265" y1="265" x2="160" y2="350" stroke="#dc2626" stroke-width="2"/>
        <circle cx="265" cy="265" r="9" fill="#0f172a"/>
        <circle cx="265" cy="265" r="3" fill="#ffffff"/>
      `;
      break;

    case 'rolex_blue':
      inner = `
        <defs>
          <radialGradient id="sunburstBlue" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="#1d4ed8"/>
            <stop offset="60%" stop-color="#1e3a8a"/>
            <stop offset="100%" stop-color="#0f172a"/>
          </radialGradient>
        </defs>
        <circle cx="265" cy="265" r="255" fill="url(#sunburstBlue)" stroke="#e2e8f0" stroke-width="6"/>
        ${Array.from({ length: 60 }).map((_, i) => {
          const angle = (i * 6 * Math.PI) / 180;
          const x1 = 265 + 242 * Math.sin(angle);
          const y1 = 265 - 242 * Math.cos(angle);
          const x2 = 265 + (i % 5 === 0 ? 218 : 232) * Math.sin(angle);
          const y2 = 265 - (i % 5 === 0 ? 218 : 232) * Math.cos(angle);
          return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#f8fafc" stroke-width="${i % 5 === 0 ? 3 : 1}" opacity="${i % 5 === 0 ? 1 : 0.6}"/>`;
        }).join('')}
        <text x="265" y="160" font-family="Plus Jakarta Sans, sans-serif" font-size="20" font-weight="700" fill="#f8fafc" text-anchor="middle" letter-spacing="4">ROLEX</text>
        <text x="265" y="180" font-family="Plus Jakarta Sans, sans-serif" font-size="10" font-weight="600" fill="#93c5fd" text-anchor="middle" letter-spacing="2">DATEJUST</text>
        <!-- Date window at 3 o'clock -->
        <rect x="400" y="248" width="45" height="34" rx="4" fill="#ffffff" stroke="#cbd5e1" stroke-width="2"/>
        <text x="422" y="272" font-family="Plus Jakarta Sans, sans-serif" font-size="18" font-weight="700" fill="#0f172a" text-anchor="middle">28</text>
        <!-- Hands -->
        <line x1="265" y1="265" x2="265" y2="105" stroke="#f8fafc" stroke-width="6" stroke-linecap="round"/>
        <line x1="265" y1="265" x2="360" y2="220" stroke="#f8fafc" stroke-width="4" stroke-linecap="round"/>
        <circle cx="265" cy="265" r="9" fill="#e2e8f0"/>
      `;
      break;

    case 'rolex_silver':
      inner = `
        <defs>
          <radialGradient id="sunburstSilver" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="#ffffff"/>
            <stop offset="70%" stop-color="#e2e8f0"/>
            <stop offset="100%" stop-color="#cbd5e1"/>
          </radialGradient>
        </defs>
        <circle cx="265" cy="265" r="255" fill="url(#sunburstSilver)" stroke="#94a3b8" stroke-width="6"/>
        ${Array.from({ length: 12 }).map((_, i) => {
          const angle = (i * 30 * Math.PI) / 180;
          const x = 265 + 210 * Math.sin(angle);
          const y = 265 - 210 * Math.cos(angle);
          return `<rect x="${x - 4}" y="${y - 12}" width="8" height="24" transform="rotate(${i * 30} ${x} ${y})" fill="#eab308" stroke="#ca8a04" stroke-width="1.5" rx="2"/>`;
        }).join('')}
        <text x="265" y="165" font-family="Plus Jakarta Sans, sans-serif" font-size="20" font-weight="700" fill="#0f172a" text-anchor="middle" letter-spacing="4">ROLEX</text>
        <text x="265" y="185" font-family="Plus Jakarta Sans, sans-serif" font-size="9" font-weight="600" fill="#64748b" text-anchor="middle" letter-spacing="2">OYSTER PERPETUAL</text>
        <line x1="265" y1="265" x2="265" y2="110" stroke="#eab308" stroke-width="5" stroke-linecap="round"/>
        <line x1="265" y1="265" x2="370" y2="280" stroke="#eab308" stroke-width="4" stroke-linecap="round"/>
        <circle cx="265" cy="265" r="8" fill="#ca8a04"/>
      `;
      break;

    case 'omega_seamaster':
      inner = `
        <circle cx="265" cy="265" r="255" fill="#09090b" stroke="#3f3f46" stroke-width="7"/>
        <!-- Wave laser dial pattern -->
        <path d="M 60 200 Q 160 215 265 200 T 470 200" fill="none" stroke="#27272a" stroke-width="3"/>
        <path d="M 50 230 Q 160 245 265 230 T 480 230" fill="none" stroke="#27272a" stroke-width="3"/>
        <path d="M 50 260 Q 160 275 265 260 T 480 260" fill="none" stroke="#27272a" stroke-width="3"/>
        <path d="M 60 290 Q 160 305 265 290 T 470 290" fill="none" stroke="#27272a" stroke-width="3"/>
        <!-- Omega Logo -->
        <text x="265" y="145" font-family="Georgia, serif" font-size="34" font-weight="700" fill="#fafafa" text-anchor="middle">Ω</text>
        <text x="265" y="170" font-family="Plus Jakarta Sans, sans-serif" font-size="16" font-weight="700" fill="#fafafa" text-anchor="middle" letter-spacing="3">OMEGA</text>
        <text x="265" y="188" font-family="Plus Jakarta Sans, sans-serif" font-size="11" font-weight="600" fill="#ef4444" text-anchor="middle" letter-spacing="1">Seamaster</text>
        <text x="265" y="202" font-family="Plus Jakarta Sans, sans-serif" font-size="9" fill="#a1a1aa" text-anchor="middle">CO-AXIAL MASTER CHRONOMETER</text>
        <text x="265" y="375" font-family="Plus Jakarta Sans, sans-serif" font-size="13" font-weight="700" fill="#fafafa" text-anchor="middle" letter-spacing="3">007</text>
        <!-- Skeleton hands -->
        <line x1="265" y1="265" x2="265" y2="90" stroke="#e4e4e7" stroke-width="7" stroke-linecap="round"/>
        <line x1="265" y1="265" x2="380" y2="220" stroke="#e4e4e7" stroke-width="5" stroke-linecap="round"/>
        <circle cx="265" cy="265" r="10" fill="#e4e4e7"/>
      `;
      break;

    case 'omega_blue':
      inner = `
        <defs>
          <radialGradient id="omegaBlue" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="#1e293b"/>
            <stop offset="100%" stop-color="#020617"/>
          </radialGradient>
        </defs>
        <circle cx="265" cy="265" r="255" fill="url(#omegaBlue)" stroke="#64748b" stroke-width="6"/>
        <text x="265" y="150" font-family="Georgia, serif" font-size="36" font-weight="700" fill="#f8fafc" text-anchor="middle">Ω</text>
        <text x="265" y="178" font-family="Plus Jakarta Sans, sans-serif" font-size="16" font-weight="700" fill="#f8fafc" text-anchor="middle" letter-spacing="3">OMEGA</text>
        <!-- 3 subdials -->
        <circle cx="160" cy="265" r="50" fill="none" stroke="#475569" stroke-width="3"/>
        <circle cx="370" cy="265" r="50" fill="none" stroke="#475569" stroke-width="3"/>
        <circle cx="265" cy="360" r="50" fill="none" stroke="#475569" stroke-width="3"/>
        <line x1="265" y1="265" x2="265" y2="100" stroke="#f8fafc" stroke-width="5" stroke-linecap="round"/>
        <line x1="265" y1="265" x2="350" y2="290" stroke="#f8fafc" stroke-width="4" stroke-linecap="round"/>
        <circle cx="265" cy="265" r="9" fill="#f8fafc"/>
      `;
      break;

    case 'hublot':
      inner = `
        <circle cx="265" cy="265" r="255" fill="#18181b" stroke="#52525b" stroke-width="8"/>
        <!-- Hublot H-screws around bezel -->
        ${Array.from({ length: 6 }).map((_, i) => {
          const angle = (i * 60 * Math.PI) / 180;
          const x = 265 + 235 * Math.sin(angle);
          const y = 265 - 235 * Math.cos(angle);
          return `<circle cx="${x}" cy="${y}" r="12" fill="#3f3f46" stroke="#71717a" stroke-width="2"/>
                  <line x1="${x - 8}" y1="${y}" x2="${x + 8}" y2="${y}" stroke="#18181b" stroke-width="2.5"/>`;
        }).join('')}
        <text x="265" y="165" font-family="Plus Jakarta Sans, sans-serif" font-size="20" font-weight="800" fill="#f4f4f5" text-anchor="middle" letter-spacing="5">HUBLOT</text>
        <text x="265" y="185" font-family="Plus Jakarta Sans, sans-serif" font-size="10" font-weight="600" fill="#a1a1aa" text-anchor="middle" letter-spacing="2">GENEVE</text>
        <!-- Sporty Carbon Dial Grid -->
        <rect x="180" y="210" width="170" height="170" fill="none" stroke="#27272a" stroke-width="2" rx="10"/>
        <!-- Bold hands -->
        <polygon points="260,265 260,110 270,110 270,265" fill="#f4f4f5"/>
        <polygon points="265,260 380,210 384,218 265,270" fill="#f4f4f5"/>
        <circle cx="265" cy="265" r="12" fill="#ef4444"/>
      `;
      break;

    case 'ap_chronograph':
      inner = `
        <!-- Audemars Piguet Petite Tapisserie waffle texture -->
        <circle cx="265" cy="265" r="255" fill="#f8fafc" stroke="#334155" stroke-width="6"/>
        <pattern id="waffle" width="16" height="16" patternUnits="userSpaceOnUse">
          <rect width="14" height="14" fill="#f1f5f9" stroke="#e2e8f0" stroke-width="1.5" rx="1"/>
        </pattern>
        <circle cx="265" cy="265" r="240" fill="url(#waffle)"/>
        <text x="265" y="150" font-family="Georgia, serif" font-size="22" font-weight="700" fill="#0f172a" text-anchor="middle">AP</text>
        <text x="265" y="172" font-family="Plus Jakarta Sans, sans-serif" font-size="12" font-weight="700" fill="#0f172a" text-anchor="middle" letter-spacing="2">AUDEMARS PIGUET</text>
        <text x="265" y="188" font-family="Plus Jakarta Sans, sans-serif" font-size="9" fill="#64748b" text-anchor="middle" letter-spacing="1">AUTOMATIC</text>
        <circle cx="165" cy="275" r="50" fill="#ffffff" stroke="#0f172a" stroke-width="3"/>
        <circle cx="365" cy="275" r="50" fill="#ffffff" stroke="#0f172a" stroke-width="3"/>
        <circle cx="265" cy="365" r="50" fill="#ffffff" stroke="#0f172a" stroke-width="3"/>
        <line x1="265" y1="265" x2="265" y2="105" stroke="#0f172a" stroke-width="6" stroke-linecap="round"/>
        <line x1="265" y1="265" x2="370" y2="230" stroke="#0f172a" stroke-width="4" stroke-linecap="round"/>
        <circle cx="265" cy="265" r="8" fill="#0f172a"/>
      `;
      break;

    case 'tissot':
      inner = `
        <circle cx="265" cy="265" r="255" fill="#fdfbf7" stroke="#cbd5e1" stroke-width="5"/>
        <circle cx="265" cy="265" r="238" fill="none" stroke="#94a3b8" stroke-width="1.5"/>
        <!-- Classic Roman Numerals -->
        <text x="265" y="70" font-family="Georgia, serif" font-size="28" font-weight="700" fill="#1e293b" text-anchor="middle">XII</text>
        <text x="470" y="275" font-family="Georgia, serif" font-size="28" font-weight="700" fill="#1e293b" text-anchor="middle">III</text>
        <text x="265" y="480" font-family="Georgia, serif" font-size="28" font-weight="700" fill="#1e293b" text-anchor="middle">VI</text>
        <text x="65" y="275" font-family="Georgia, serif" font-size="28" font-weight="700" fill="#1e293b" text-anchor="middle">IX</text>
        <text x="265" y="165" font-family="Georgia, serif" font-size="24" font-weight="700" fill="#0f172a" text-anchor="middle" letter-spacing="3">TISSOT</text>
        <text x="265" y="185" font-family="Georgia, serif" font-size="11" fill="#64748b" text-anchor="middle" letter-spacing="1">1853</text>
        <!-- Blue leaf hands -->
        <line x1="265" y1="265" x2="265" y2="110" stroke="#1d4ed8" stroke-width="5" stroke-linecap="round"/>
        <line x1="265" y1="265" x2="380" y2="240" stroke="#1d4ed8" stroke-width="3.5" stroke-linecap="round"/>
        <circle cx="265" cy="265" r="8" fill="#1d4ed8"/>
      `;
      break;

    case 'dial_disk_psd':
      inner = `
        <defs>
          <radialGradient id="psdRadial" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="#1e3a8a"/>
            <stop offset="50%" stop-color="#172554"/>
            <stop offset="100%" stop-color="#020617"/>
          </radialGradient>
        </defs>
        <circle cx="265" cy="265" r="255" fill="url(#psdRadial)" stroke="#38bdf8" stroke-width="2"/>
        <!-- PSD layer markers and measurement guide -->
        <circle cx="265" cy="265" r="200" fill="none" stroke="#38bdf8" stroke-dasharray="4,4" opacity="0.6"/>
        <circle cx="265" cy="265" r="140" fill="none" stroke="#38bdf8" stroke-dasharray="2,2" opacity="0.4"/>
        <line x1="265" y1="10" x2="265" y2="520" stroke="#0284c7" stroke-width="1" stroke-dasharray="3,3" opacity="0.5"/>
        <line x1="10" y1="265" x2="520" y2="265" stroke="#0284c7" stroke-width="1" stroke-dasharray="3,3" opacity="0.5"/>
        <text x="265" y="275" font-family="JetBrains Mono, monospace" font-size="16" fill="#38bdf8" text-anchor="middle">DIAL_TEMPLATE_LAYER_v2</text>
      `;
      break;

    case 'watch_complete_strap':
      inner = `
        <!-- Tan Leather Strap Top & Bottom -->
        <rect x="200" y="0" width="130" height="120" rx="8" fill="#b45309" stroke="#78350f" stroke-width="3"/>
        <line x1="212" y1="10" x2="212" y2="110" stroke="#fde68a" stroke-dasharray="6,4" stroke-width="2"/>
        <line x1="318" y1="10" x2="318" y2="110" stroke="#fde68a" stroke-dasharray="6,4" stroke-width="2"/>
        <rect x="200" y="410" width="130" height="120" rx="8" fill="#b45309" stroke="#78350f" stroke-width="3"/>
        <line x1="212" y1="420" x2="212" y2="520" stroke="#fde68a" stroke-dasharray="6,4" stroke-width="2"/>
        <line x1="318" y1="420" x2="318" y2="520" stroke="#fde68a" stroke-dasharray="6,4" stroke-width="2"/>
        <!-- Steel Watch Case -->
        <circle cx="265" cy="265" r="160" fill="#e2e8f0" stroke="#64748b" stroke-width="8"/>
        <!-- Crown -->
        <rect x="420" y="250" width="20" height="30" rx="4" fill="#94a3b8" stroke="#475569" stroke-width="2"/>
        <!-- Navy Dial -->
        <circle cx="265" cy="265" r="140" fill="#0f172a" stroke="#cbd5e1" stroke-width="3"/>
        ${Array.from({ length: 12 }).map((_, i) => {
          const angle = (i * 30 * Math.PI) / 180;
          const x1 = 265 + 130 * Math.sin(angle);
          const y1 = 265 - 130 * Math.cos(angle);
          const x2 = 265 + 115 * Math.sin(angle);
          const y2 = 265 - 115 * Math.cos(angle);
          return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#f8fafc" stroke-width="3"/>`;
        }).join('')}
        <line x1="265" y1="265" x2="265" y2="170" stroke="#f8fafc" stroke-width="5" stroke-linecap="round"/>
        <line x1="265" y1="265" x2="330" y2="230" stroke="#f8fafc" stroke-width="3.5" stroke-linecap="round"/>
        <line x1="265" y1="265" x2="200" y2="310" stroke="#f97316" stroke-width="1.5"/>
        <circle cx="265" cy="265" r="7" fill="#f97316"/>
      `;
      break;

    default: // generic chrono
      inner = `
        <circle cx="265" cy="265" r="255" fill="#09090b" stroke="#27272a" stroke-width="6"/>
        <circle cx="265" cy="265" r="235" fill="none" stroke="#3f3f46" stroke-width="1.5"/>
        ${Array.from({ length: 60 }).map((_, i) => {
          const angle = (i * 6 * Math.PI) / 180;
          const x1 = 265 + 240 * Math.sin(angle);
          const y1 = 265 - 240 * Math.cos(angle);
          const x2 = 265 + (i % 5 === 0 ? 220 : 232) * Math.sin(angle);
          const y2 = 265 - (i % 5 === 0 ? 220 : 232) * Math.cos(angle);
          return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#a1a1aa" stroke-width="${i % 5 === 0 ? 2.5 : 1}"/>`;
        }).join('')}
        <text x="265" y="165" font-family="Plus Jakarta Sans, sans-serif" font-size="18" font-weight="700" fill="#fafafa" text-anchor="middle" letter-spacing="3">CHRONOGRAPH</text>
        <circle cx="170" cy="270" r="52" fill="none" stroke="#52525b" stroke-width="2"/>
        <circle cx="360" cy="270" r="52" fill="none" stroke="#52525b" stroke-width="2"/>
        <circle cx="265" cy="360" r="52" fill="none" stroke="#52525b" stroke-width="2"/>
        <line x1="265" y1="265" x2="265" y2="100" stroke="#fafafa" stroke-width="5" stroke-linecap="round"/>
        <line x1="265" y1="265" x2="360" y2="230" stroke="#fafafa" stroke-width="4" stroke-linecap="round"/>
        <circle cx="265" cy="265" r="8" fill="#fafafa"/>
      `;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 530 530" width="530" height="530">${inner}</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

// Default folder tree nodes
export const DEFAULT_FOLDER_TREE: FolderNode[] = [
  {
    id: 'desktop_root',
    name: '바탕 화면',
    path: 'C:\\Users\\User\\Desktop',
    iconType: 'desktop',
    isExpanded: true,
  },
  { id: 'home', name: '홈', path: 'C:\\Users\\User', iconType: 'home' },
  { id: 'gallery', name: '갤러리', path: 'C:\\Users\\User\\Gallery', iconType: 'gallery' },
  { id: 'kyo_personal', name: '쿄우 - 개인', path: 'C:\\Users\\User\\KyoPersonal', iconType: 'folder' },
  { id: 'icloud_drive', name: 'iCloud Drive', path: 'iCloud Drive', iconType: 'cloud' },
  { id: 'icloud_photos', name: 'iCloud 사진', path: 'iCloud Photos', iconType: 'cloud' },
  { id: 'downloads', name: '다운로드', path: 'C:\\Users\\User\\Downloads', iconType: 'download' },
  { id: 'videos', name: '동영상', path: 'C:\\Users\\User\\Videos', iconType: 'video' },
  { id: 'documents', name: '문서', path: 'C:\\Users\\User\\Documents', iconType: 'doc' },
  { id: 'pictures', name: '사진', path: 'C:\\Users\\User\\Pictures', iconType: 'picture', isExpanded: true },
  { id: 'music', name: '음악', path: 'C:\\Users\\User\\Music', iconType: 'music' },
  { id: 'kay', name: 'Kay', path: 'C:\\Users\\User\\Kay', iconType: 'folder' },
  {
    id: 'my_pc',
    name: '내 PC',
    path: 'C:\\',
    iconType: 'pc',
    isExpanded: true,
    children: [
      { id: 'c_drive', name: '로컬 디스크 (C:)', path: 'C:\\', iconType: 'drive' },
      { id: 'd_drive', name: '데이터 (D:)', path: 'D:\\', iconType: 'drive' },
    ],
  },
  { id: 'libraries', name: '라이브러리', path: 'Libraries', iconType: 'folder' },
  { id: 'network', name: '네트워크', path: 'Network', iconType: 'pc' },
  { id: 'trash', name: '휴지통', path: 'Recycle Bin', iconType: 'trash' },
  { id: 'watch_folder', name: 'Watch', path: 'C:\\Users\\User\\Pictures\\Watch', iconType: 'watch' },
  { id: 'gwangeun', name: '광근이형', path: 'C:\\Users\\User\\광근이형', iconType: 'folder' },
];

// Sample items matching the reference screenshot in "C:\Users\User\Pictures"
export const PICTURES_FILES: FileItem[] = [
  {
    id: 'folder_up',
    name: '..',
    extension: '',
    format: 'FOLDER',
    isDirectory: true,
    sizeBytes: 0,
    modifiedAt: '2026-10-26 10:14',
    url: '',
    path: 'C:\\Users\\User',
  },
  {
    id: 'folder_wfs',
    name: 'wfs',
    extension: '',
    format: 'FOLDER',
    isDirectory: true,
    sizeBytes: 0,
    modifiedAt: '2026-10-25 18:30',
    url: '',
    path: 'C:\\Users\\User\\Pictures\\wfs',
  },
  {
    id: 'watch_01',
    name: '02b2f06d98a2f7296344...',
    extension: 'jpg',
    format: 'JPG',
    isDirectory: false,
    sizeBytes: 49052,
    width: 530,
    height: 530,
    colorDepth: 24,
    modifiedAt: '2026-10-26 11:20',
    url: createWatchSvg('generic_chrono'),
    path: 'C:\\Users\\User\\Pictures\\02b2f06d98a2f7296344.jpg',
  },
  {
    id: 'watch_02',
    name: '4158d52043d2df6371a6...',
    extension: 'jpg',
    format: 'JPG',
    isDirectory: false,
    sizeBytes: 52140,
    width: 530,
    height: 530,
    colorDepth: 24,
    modifiedAt: '2026-10-26 11:21',
    url: createWatchSvg('omega_seamaster'),
    path: 'C:\\Users\\User\\Pictures\\4158d52043d2df6371a6.jpg',
  },
  {
    id: 'watch_03',
    name: '5048a2e344c7b7f6e33f7...',
    extension: 'jpg',
    format: 'JPG',
    isDirectory: false,
    sizeBytes: 61840,
    width: 530,
    height: 530,
    colorDepth: 24,
    modifiedAt: '2026-10-26 11:22',
    url: createWatchSvg('ap_chronograph'),
    path: 'C:\\Users\\User\\Pictures\\5048a2e344c7b7f6e33f7.jpg',
  },
  {
    id: 'watch_04',
    name: 'dial disk.psd',
    extension: 'psd',
    format: 'PSD',
    isDirectory: false,
    sizeBytes: 1845200,
    width: 530,
    height: 530,
    colorDepth: 32,
    modifiedAt: '2026-10-26 11:25',
    url: createWatchSvg('dial_disk_psd'),
    path: 'C:\\Users\\User\\Pictures\\dial disk.psd',
  },
  {
    id: 'watch_05',
    name: 'Hublot01.jpg',
    extension: 'jpg',
    format: 'JPG',
    isDirectory: false,
    sizeBytes: 47900,
    width: 530,
    height: 530,
    colorDepth: 24,
    modifiedAt: '2026-10-26 11:30',
    url: createWatchSvg('hublot'),
    path: 'C:\\Users\\User\\Pictures\\Hublot01.jpg',
  },
  {
    id: 'watch_06',
    name: 'OMEGA01.jpg',
    extension: 'jpg',
    format: 'JPG',
    isDirectory: false,
    sizeBytes: 53200,
    width: 530,
    height: 530,
    colorDepth: 24,
    modifiedAt: '2026-10-26 11:32',
    url: createWatchSvg('omega_blue'),
    path: 'C:\\Users\\User\\Pictures\\OMEGA01.jpg',
  },
  {
    id: 'watch_07',
    name: 'Rolex.jpg',
    extension: 'jpg',
    format: 'JPG',
    isDirectory: false,
    sizeBytes: 47900,
    width: 530,
    height: 530,
    colorDepth: 24,
    modifiedAt: '2026-10-26 11:35',
    url: createWatchSvg('rolex_daytona'),
    path: 'C:\\Users\\User\\Pictures\\Rolex.jpg',
  },
  {
    id: 'watch_08',
    name: 'Rolex01.jpg',
    extension: 'jpg',
    format: 'JPG',
    isDirectory: false,
    sizeBytes: 48900,
    width: 530,
    height: 530,
    colorDepth: 24,
    modifiedAt: '2026-10-26 11:36',
    url: createWatchSvg('rolex_blue'),
    path: 'C:\\Users\\User\\Pictures\\Rolex01.jpg',
  },
  {
    id: 'watch_09',
    name: 'Rolex02.jpg',
    extension: 'jpg',
    format: 'JPG',
    isDirectory: false,
    sizeBytes: 49400,
    width: 530,
    height: 530,
    colorDepth: 24,
    modifiedAt: '2026-10-26 11:38',
    url: createWatchSvg('rolex_silver'),
    path: 'C:\\Users\\User\\Pictures\\Rolex02.jpg',
  },
  {
    id: 'watch_10',
    name: 'Tissot.jpg',
    extension: 'jpg',
    format: 'JPG',
    isDirectory: false,
    sizeBytes: 45200,
    width: 530,
    height: 530,
    colorDepth: 24,
    modifiedAt: '2026-10-26 11:40',
    url: createWatchSvg('tissot'),
    path: 'C:\\Users\\User\\Pictures\\Tissot.jpg',
  },
  {
    id: 'watch_11',
    name: '스크린샷 2026-10-26 12...',
    extension: 'png',
    format: 'PNG',
    isDirectory: false,
    sizeBytes: 88400,
    width: 530,
    height: 530,
    colorDepth: 32,
    modifiedAt: '2026-10-26 12:05',
    url: createWatchSvg('watch_complete_strap'),
    path: 'C:\\Users\\User\\Pictures\\스크린샷 2026-10-26 12.png',
  },
];

// Desktop files (when user starts at Desktop: "앱을 실행하면 항상 바탕 화면을 처음으로 지정을 해줘")
export const DESKTOP_FILES: FileItem[] = [
  {
    id: 'desk_folder_pictures',
    name: '사진 (Pictures)',
    extension: '',
    format: 'FOLDER',
    isDirectory: true,
    sizeBytes: 0,
    modifiedAt: '2026-10-26 11:00',
    url: '',
    path: 'C:\\Users\\User\\Pictures',
  },
  {
    id: 'desk_folder_work',
    name: '시계_디자인_작업물',
    extension: '',
    format: 'FOLDER',
    isDirectory: true,
    sizeBytes: 0,
    modifiedAt: '2026-10-25 15:20',
    url: '',
    path: 'C:\\Users\\User\\Desktop\\시계_디자인_작업물',
  },
  ...PICTURES_FILES.filter(f => !f.isDirectory).slice(0, 8),
];
