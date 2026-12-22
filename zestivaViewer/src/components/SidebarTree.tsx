import React from 'react';
import {
  FolderTree,
  ChevronRight,
  ChevronDown,
  Folder,
  Monitor,
  Home,
  Image as ImageIcon,
  Cloud,
  Download,
  Film,
  FileText,
  Music,
  HardDrive,
  Trash2,
  Watch,
  Star,
  X,
  Plus,
  PanelLeftClose,
} from 'lucide-react';
import { FolderNode } from '../types';

export interface FavoriteFolder {
  id: string;
  name: string;
  path: string;
}

interface SidebarTreeProps {
  tree: FolderNode[];
  activePath: string;
  onSelectNode: (node: FolderNode) => void;
  onToggleExpand: (nodeId: string) => void;
  favorites: FavoriteFolder[];
  onSelectFavorite: (path: string) => void;
  onRemoveFavorite: (path: string) => void;
  onAddCurrentToFavorites: () => void;
  isCurrentFavorite: boolean;
  onToggleSidebar?: () => void;
}

export const SidebarTree: React.FC<SidebarTreeProps> = ({
  tree,
  activePath,
  onSelectNode,
  onToggleExpand,
  favorites,
  onSelectFavorite,
  onRemoveFavorite,
  onAddCurrentToFavorites,
  isCurrentFavorite,
  onToggleSidebar,
}) => {
  const renderIcon = (type: FolderNode['iconType']) => {
    switch (type) {
      case 'desktop':
        return <Monitor className="w-4 h-4 text-sky-400 shrink-0" />;
      case 'favorite':
        return <Star className="w-4 h-4 text-amber-400 shrink-0 fill-amber-400" />;
      case 'home':
        return <Home className="w-4 h-4 text-amber-500 shrink-0" />;
      case 'gallery':
        return <ImageIcon className="w-4 h-4 text-blue-400 shrink-0" />;
      case 'cloud':
        return <Cloud className="w-4 h-4 text-cyan-400 shrink-0" />;
      case 'download':
        return <Download className="w-4 h-4 text-emerald-400 shrink-0" />;
      case 'video':
        return <Film className="w-4 h-4 text-purple-400 shrink-0" />;
      case 'doc':
        return <FileText className="w-4 h-4 text-blue-300 shrink-0" />;
      case 'picture':
        return <ImageIcon className="w-4 h-4 text-sky-500 shrink-0" />;
      case 'music':
        return <Music className="w-4 h-4 text-rose-400 shrink-0" />;
      case 'pc':
        return <Monitor className="w-4 h-4 text-indigo-400 shrink-0" />;
      case 'drive':
        return <HardDrive className="w-4 h-4 text-amber-400 shrink-0" />;
      case 'trash':
        return <Trash2 className="w-4 h-4 text-neutral-400 shrink-0" />;
      case 'watch':
        return <Watch className="w-4 h-4 text-orange-400 shrink-0" />;
      default:
        return <Folder className="w-4 h-4 text-amber-400 shrink-0 fill-amber-400/20" />;
    }
  };

  const renderNode = (node: FolderNode, level: number = 0) => {
    const isSelected = activePath === node.path;
    const hasChildren = Boolean(node.children && node.children.length > 0);
    const canLazyExpand = Boolean(
      window.electronAPI &&
        node.path &&
        !['Favorites', 'Recycle Bin'].includes(node.path) &&
        node.children === undefined
    );
    const showChevron = hasChildren || canLazyExpand;

    return (
      <div key={node.id} className="select-none">
        <div
          onClick={() => onSelectNode(node)}
          style={{ paddingLeft: `${8 + level * 16}px` }}
          className={`flex items-center gap-1.5 py-1 px-2 rounded-md cursor-pointer text-xs font-sans transition-colors ${
            isSelected
              ? 'bg-orange-500/15 text-orange-400 font-medium border border-orange-500/20'
              : 'text-neutral-300 hover:bg-neutral-800/80 hover:text-white'
          }`}
        >
          {/* Chevron for expand / collapse */}
          {showChevron ? (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onToggleExpand(node.id);
              }}
              className="w-4 h-4 flex items-center justify-center text-neutral-400 hover:text-white"
            >
              {node.isExpanded ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
            </button>
          ) : (
            <span className="w-4" />
          )}

          {renderIcon(node.iconType)}
          <span className="truncate flex-1 tracking-tight">{node.name}</span>
        </div>

        {/* Children nodes if expanded */}
        {hasChildren && node.isExpanded && (
          <div className="space-y-0.5">
            {node.children!.map((child) => renderNode(child, level + 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <aside className="w-56 sm:w-64 border-r border-neutral-800 bg-neutral-900/60 flex flex-col shrink-0 select-none h-full">
      {/* Sidebar Header */}
      <div className="h-9 px-3 border-b border-neutral-800/80 flex items-center justify-between text-xs">
        <div className="flex items-center gap-1.5 font-medium text-orange-400">
          <FolderTree className="w-3.5 h-3.5" />
          <span className="tracking-tight text-neutral-200 font-semibold">
            탐색 창 (폴더 트리)
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {/* Quick Add Current Folder to Favorites */}
          <button
            onClick={onAddCurrentToFavorites}
            className={`flex items-center gap-1 text-[11px] px-1.5 py-0.5 rounded border transition-colors ${
              isCurrentFavorite
                ? 'text-amber-400 border-amber-500/40 bg-amber-500/10'
                : 'text-neutral-400 border-neutral-700 hover:text-neutral-200 hover:bg-neutral-800'
            }`}
            title={isCurrentFavorite ? '현재 폴더가 즐겨찾기에 등록됨' : '현재 폴더를 즐겨찾기에 추가'}
          >
            <Star className={`w-3 h-3 ${isCurrentFavorite ? 'fill-amber-400 text-amber-400' : ''}`} />
            <span>즐겨찾기</span>
          </button>

          {/* Hide Sidebar button */}
          {onToggleSidebar && (
            <button
              onClick={onToggleSidebar}
              className="p-1 rounded text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors ml-0.5"
              title="탐색창 숨기기 (단축키: T)"
            >
              <PanelLeftClose className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Tree Area */}
      <div className="flex-1 overflow-y-auto p-2 space-y-2 text-xs">
        {/* User-defined Favorites Section */}
        {favorites.length > 0 && (
          <div className="space-y-0.5 pb-2 border-b border-neutral-800/80">
            <div className="px-2 py-1 text-[11px] font-semibold text-neutral-400 flex items-center gap-1.5">
              <Star className="w-3 h-3 text-amber-400 fill-amber-400" />
              <span>내 즐겨찾기</span>
            </div>
            {favorites.map((fav) => {
              const isSelected = activePath === fav.path;
              return (
                <div
                  key={fav.id}
                  onClick={() => onSelectFavorite(fav.path)}
                  className={`group flex items-center justify-between py-1 px-2.5 rounded-md cursor-pointer text-xs transition-colors ${
                    isSelected
                      ? 'bg-amber-500/15 text-amber-400 font-medium border border-amber-500/20'
                      : 'text-neutral-300 hover:bg-neutral-800/80 hover:text-white'
                  }`}
                >
                  <div className="flex items-center gap-1.5 truncate">
                    <Folder className="w-3.5 h-3.5 text-amber-400 fill-amber-400/20 shrink-0" />
                    <span className="truncate">{fav.name}</span>
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveFavorite(fav.path);
                    }}
                    className="opacity-0 group-hover:opacity-100 p-0.5 hover:bg-neutral-700 rounded text-neutral-400 hover:text-red-400 transition-opacity"
                    title="즐겨찾기에서 제거"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* Regular Directory Tree */}
        <div className="space-y-0.5">
          {tree.map((node) => renderNode(node, 0))}
        </div>
      </div>
    </aside>
  );
};
