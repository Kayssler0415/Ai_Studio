/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { TitleBar } from './components/TitleBar';
import { BreadcrumbBar } from './components/BreadcrumbBar';
import { FilterToolbar } from './components/FilterToolbar';
import { MainToolbar } from './components/MainToolbar';
import { SidebarTree, FavoriteFolder } from './components/SidebarTree';
import { ThumbnailGrid } from './components/ThumbnailGrid';
import { DetailListView } from './components/DetailListView';
import { PreviewPane } from './components/PreviewPane';
import { StatusBar } from './components/StatusBar';
import { ImageViewerModal } from './components/ImageViewerModal';
import { ImageEditorModal } from './components/ImageEditorModal';
import { BatchConverterModal } from './components/BatchConverterModal';
import { ShortcutsModal } from './components/ShortcutsModal';
import { SettingsModal } from './components/SettingsModal';
import { InstallGuideModal } from './components/InstallGuideModal';
import { Trash2 } from 'lucide-react';

import {
  DeleteConfirmMode,
  FileItem,
  FolderNode,
  FormatFilter,
  SortField,
  ViewMode,
} from './types';
import {
  DEFAULT_FOLDER_TREE,
  PICTURES_FILES,
  DESKTOP_FILES,
} from './data/defaultFiles';
import {
  openLocalDirectory,
  convertFileToFileItem,
  sortFileItems,
} from './utils/fileSystem';

export default function App() {
  // App version (synced automatically from package.json)
  const [version] = useState(`Ver ${import.meta.env.VITE_APP_VERSION || '2.2.3'}`);

  // Delete confirmation mode (default: 'instant' - Option 2)
  const [deleteMode, setDeleteMode] = useState<DeleteConfirmMode>(() => {
    try {
      const saved = localStorage.getItem('orangeview_delete_mode');
      if (saved === 'instant' || saved === 'inline' || saved === 'native') {
        return saved;
      }
    } catch {}
    return 'instant';
  });

  const handleChangeDeleteMode = useCallback((mode: DeleteConfirmMode) => {
    setDeleteMode(mode);
    try {
      localStorage.setItem('orangeview_delete_mode', mode);
    } catch {}
  }, []);

  // Thumbnail top-right format badge visibility (default: true)
  const [showFormatBadge, setShowFormatBadge] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('orangeview_show_format_badge');
      if (saved === 'false') return false;
    } catch {}
    return true;
  });

  const handleChangeShowFormatBadge = useCallback((show: boolean) => {
    setShowFormatBadge(show);
    try {
      localStorage.setItem('orangeview_show_format_badge', String(show));
    } catch {}
  }, []);

  // Sidebar Folder Tree toggle state
  const [showSidebar, setShowSidebar] = useState(true);

  // Preview Pane state (toggleable, resizable ~1/3 width)
  const [showPreview, setShowPreview] = useState(false);
  const [previewWidth, setPreviewWidth] = useState(340);
  const [isResizingPreview, setIsResizingPreview] = useState(false);

  // User-defined Favorites state persisted in localStorage
  const [favorites, setFavorites] = useState<FavoriteFolder[]>(() => {
    try {
      const saved = localStorage.getItem('orangeview_favorites');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Navigation & Path state: Launch starts at Desktop as requested
  // "앱을 실행하면 항상 바탕 화면을 처음으로 지정을 해줘"
  const [currentPath, setCurrentPath] = useState<string>(
    window.electronAPI ? '' : 'C:\\Users\\User\\Pictures'
  );
  const [folderTree, setFolderTree] = useState<FolderNode[]>(
    window.electronAPI ? [] : DEFAULT_FOLDER_TREE
  );

  // File collection per path
  const [fileSystemMap, setFileSystemMap] = useState<Record<string, FileItem[]>>(
    window.electronAPI
      ? {}
      : {
          'C:\\Users\\User\\Pictures': PICTURES_FILES,
          'C:\\Users\\User\\Desktop': DESKTOP_FILES,
          'C:\\Users\\User\\Pictures\\Watch': PICTURES_FILES.filter((f) => !f.isDirectory),
        }
  );

  // Loading state for folder navigation/reading
  const [isLoadingFolder, setIsLoadingFolder] = useState<boolean>(false);

  // Current files in folder - 절대 가상 이미지로 fallback하지 않고 빈 배열을 반환!
  const currentFiles = useMemo(() => {
    return fileSystemMap[currentPath] || [];
  }, [fileSystemMap, currentPath]);

  // Selection state (initially empty)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [lastSelectedId, setLastSelectedId] = useState<string | null>(null);

  // Display & Filter states
  const [thumbnailSize, setThumbnailSize] = useState<number>(160); // 72 to 720 px, default 160px matching screenshot
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [currentFilter, setCurrentFilter] = useState<FormatFilter>('ALL');
  const [currentSort, setCurrentSort] = useState<SortField>('name-asc');

  // Modals state
  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerIndex, setViewerIndex] = useState(0);
  const [isCompareMode, setIsCompareMode] = useState(false);
  const [compareFixedFile, setCompareFixedFile] = useState<FileItem | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [batchConvertOpen, setBatchConvertOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [installGuideOpen, setInstallGuideOpen] = useState(false);
  const [inlineDeletePendingIds, setInlineDeletePendingIds] = useState<string[] | null>(null);
  const pendingViewerFileIdRef = useRef<string | null>(null);

  // PWA install prompt
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [isInstallable, setIsInstallable] = useState(false);

  // PWA install prompt listener
  useEffect(() => {
    const handleBeforeInstallPrompt = (e: any) => {
      e.preventDefault();
      setDeferredPrompt(e);
      setIsInstallable(true);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    return () => window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
  }, []);

  const handleInstallPWA = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setIsInstallable(false);
      }
      setDeferredPrompt(null);
    } else {
      setInstallGuideOpen(true);
    }
  };

  // Sync fixed dark theme with HTML root class
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add('dark');
    root.classList.remove('light');
  }, []);

  // Custom Favorites management handlers
  const handleAddCurrentToFavorites = useCallback(() => {
    const folderName = currentPath.split(/[\\/]/).filter(Boolean).pop() || currentPath;
    setFavorites((prev) => {
      if (prev.some((f) => f.path === currentPath)) return prev;
      const updated = [...prev, { id: Date.now().toString(), name: folderName, path: currentPath }];
      try {
        localStorage.setItem('orangeview_favorites', JSON.stringify(updated));
      } catch (e) {
        console.error('Failed to save favorites:', e);
      }
      return updated;
    });
  }, [currentPath]);

  const handleRemoveFavorite = useCallback((path: string) => {
    setFavorites((prev) => {
      const updated = prev.filter((f) => f.path !== path);
      try {
        localStorage.setItem('orangeview_favorites', JSON.stringify(updated));
      } catch (e) {
        console.error('Failed to save favorites:', e);
      }
      return updated;
    });
  }, []);

  // Preview Pane Resizing Listener (200px ~ 60% of viewport)
  useEffect(() => {
    if (!isResizingPreview) return;
    const handleMouseMove = (e: MouseEvent) => {
      const newWidth = window.innerWidth - e.clientX;
      if (newWidth >= 200 && newWidth <= Math.min(800, window.innerWidth * 0.6)) {
        setPreviewWidth(newWidth);
      }
    };
    const handleMouseUp = () => {
      setIsResizingPreview(false);
    };
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isResizingPreview]);

  // Format counts calculation
  const formatCounts = useMemo(() => {
    const counts: Record<FormatFilter, number> = {
      ALL: 0,
      JPG: 0,
      PNG: 0,
      WEBP: 0,
      HEIC: 0,
      RAW: 0,
      PSD: 0,
      GIF: 0,
      SVG: 0,
    };

    currentFiles.forEach((file) => {
      if (!file.isDirectory && file.format !== 'FOLDER') {
        counts.ALL++;
        if (file.format in counts) {
          counts[file.format as FormatFilter]++;
        }
      }
    });
    return counts;
  }, [currentFiles]);

  // Filter and sort files
  const filteredAndSortedFiles = useMemo(() => {
    let result = currentFiles;

    // Filter by format
    if (currentFilter !== 'ALL') {
      result = result.filter((f) => f.isDirectory || f.format === currentFilter);
    }

    return sortFileItems(result, currentSort);
  }, [currentFiles, currentFilter, currentSort]);

  // Selected file items list
  const selectedFiles = useMemo(() => {
    return currentFiles.filter((f) => selectedIds.has(f.id) && !f.isDirectory);
  }, [currentFiles, selectedIds]);

  const focusedFile = useMemo(() => {
    return currentFiles.find((f) => f.id === lastSelectedId);
  }, [currentFiles, lastSelectedId]);

  const imageOnlyList = useMemo(() => {
    return filteredAndSortedFiles.filter((f) => !f.isDirectory);
  }, [filteredAndSortedFiles]);

  // Guarantee exact viewer index match after sorted imageOnlyList updates when opening from OS
  useEffect(() => {
    if (!viewerOpen || !pendingViewerFileIdRef.current) return;
    const exactIdx = imageOnlyList.findIndex((f) => f.id === pendingViewerFileIdRef.current);
    if (exactIdx >= 0) {
      setViewerIndex(exactIdx);
      pendingViewerFileIdRef.current = null;
    }
  }, [viewerOpen, imageOnlyList]);

  // Auto-measure image dimensions (width, height, colorDepth) so status bar resolution is always displayed!
  useEffect(() => {
    const target = (selectedFiles.length === 1 ? selectedFiles[0] : null) || focusedFile;
    if (target && !target.isDirectory && (!target.width || !target.height) && target.url) {
      const img = new Image();
      img.src = target.url;
      img.onload = () => {
        if (img.naturalWidth && img.naturalHeight) {
          setFileSystemMap((prev) => {
            const list = prev[currentPath];
            if (!list) return prev;
            return {
              ...prev,
              [currentPath]: list.map((f) =>
                f.id === target.id
                  ? { ...f, width: img.naturalWidth, height: img.naturalHeight, colorDepth: 24 }
                  : f
              ),
            };
          });
        }
      };
    }
  }, [focusedFile, selectedFiles, currentPath]);

  // Folder navigation handler
  const handleNavigatePath = useCallback(async (newPath: string) => {
    setCurrentPath(newPath);
    setSelectedIds(new Set());
    setLastSelectedId(null);
    setIsLoadingFolder(true);

    // If running in native Electron app, read real Windows folder directly!
    if (window.electronAPI) {
      try {
        const res = await window.electronAPI.readDirectory(newPath);
        if (res && res.success && res.items) {
          setFileSystemMap((prev) => ({
            ...prev,
            [newPath]: res.items!,
          }));
        } else {
          setFileSystemMap((prev) => ({
            ...prev,
            [newPath]: [],
          }));
        }
      } catch (err) {
        console.error('Failed to read real Windows directory:', err);
        setFileSystemMap((prev) => ({
          ...prev,
          [newPath]: [],
        }));
      } finally {
        setIsLoadingFolder(false);
      }
    } else {
      setIsLoadingFolder(false);
    }
  }, []);

  // Handle opening an external image file (via double-click in Windows Explorer or Mac Finder)
  const handleOpenExternalImage = useCallback(
    async (filePath: string) => {
      if (!filePath || !window.electronAPI) return;
      setIsLoadingFolder(true);

      try {
        const cleanedPath = filePath.trim().replace(/^["']|["']$/g, '');
        const isPosix = cleanedPath.startsWith('/');
        const separator = isPosix ? '/' : '\\';
        const parts = cleanedPath.split(/[\\/]/);
        const fileName = parts.pop() || '';
        let dirPath = parts.join(separator);

        if (!dirPath) {
          dirPath = isPosix ? '/' : 'C:\\';
        } else if (!isPosix && /^[A-Za-z]:$/.test(dirPath)) {
          dirPath += '\\';
        }

        const res = await window.electronAPI.readDirectory(dirPath);
        if (res && res.success && res.items) {
          setCurrentFilter('ALL');
          setFileSystemMap((prev) => ({
            ...prev,
            [dirPath]: res.items!,
          }));
          setCurrentPath(dirPath);

          const normalizedTargetPath = cleanedPath.normalize('NFC').toLowerCase();
          const normalizedTargetName = fileName.normalize('NFC').toLowerCase();

          const targetFile = res.items.find(
            (item) =>
              !item.isDirectory &&
              (item.path.normalize('NFC').toLowerCase() === normalizedTargetPath ||
                item.name.normalize('NFC').toLowerCase() === normalizedTargetName)
          );

          if (targetFile) {
            pendingViewerFileIdRef.current = targetFile.id;
            setSelectedIds(new Set([targetFile.id]));
            setLastSelectedId(targetFile.id);

            const sortedImagesOnly = sortFileItems(res.items, currentSort).filter(
              (item) => !item.isDirectory
            );
            const idx = sortedImagesOnly.findIndex((item) => item.id === targetFile.id);
            setViewerIndex(idx >= 0 ? idx : 0);
            setIsCompareMode(false);
            setCompareFixedFile(null);
            setViewerOpen(true);
            window.focus();
          }
        } else {
          // Fallback to Desktop if the target directory cannot be read
          const specials = await window.electronAPI.getSpecialPaths();
          await handleNavigatePath(specials.desktop);
        }
      } catch (err) {
        console.error('Failed to open external image file:', err);
      } finally {
        setIsLoadingFolder(false);
      }
    },
    [currentSort, handleNavigatePath]
  );

  // Native Electron Desktop initialization: Auto-detect real drives & load user's real Desktop photos or opened image
  useEffect(() => {
    const initNativeElectron = async () => {
      if (window.electronAPI) {
        try {
          const specials = await window.electronAPI.getSpecialPaths();
          const drives = await window.electronAPI.getDrives();

          // Build real folder tree for user's actual Windows machine without duplicate hardcoded Favorites
          const realTree: FolderNode[] = [
            {
              id: 'desktop_root',
              name: '바탕 화면',
              path: specials.desktop,
              iconType: 'desktop',
              isExpanded: true,
            },
            { id: 'home', name: '사용자 홈', path: specials.home, iconType: 'home' },
            { id: 'pictures', name: '사진', path: specials.pictures, iconType: 'picture' },
            { id: 'downloads', name: '다운로드', path: specials.downloads, iconType: 'download' },
            { id: 'documents', name: '문서', path: specials.documents, iconType: 'doc' },
            {
              id: 'my_pc',
              name: '내 PC',
              path: drives[0]?.path || 'C:\\',
              iconType: 'pc',
              isExpanded: true,
              children: drives,
            },
            { id: 'trash', name: '휴지통', path: 'Recycle Bin', iconType: 'trash' },
          ];

          setFolderTree(realTree);

          // Check if app was launched via double-clicking an image file (File Association)
          const initialFile = await window.electronAPI.getInitialFile();
          if (initialFile) {
            await handleOpenExternalImage(initialFile);
          } else {
            // Otherwise, automatically navigate to user's real Desktop and load real photos!
            handleNavigatePath(specials.desktop);
          }
        } catch (err) {
          console.error('Failed to init Electron paths:', err);
        }
      }
    };
    initNativeElectron();
  }, [handleNavigatePath, handleOpenExternalImage]);

  // Listen for external files opened while app is already running (second-instance or OS events)
  useEffect(() => {
    if (!window.electronAPI) return;
    const cleanup = window.electronAPI.onOpenFile((filePath) => {
      if (filePath) {
        handleOpenExternalImage(filePath);
      }
    });
    return () => {
      if (cleanup) cleanup();
    };
  }, [handleOpenExternalImage]);

  const handleNavigateUp = useCallback(() => {
    if (!currentPath) return;
    if (currentPath.startsWith('/')) {
      if (currentPath === '/') return;
      const parts = currentPath.split('/').filter(Boolean);
      parts.pop();
      const parentPath = parts.length > 0 ? `/${parts.join('/')}` : '/';
      handleNavigatePath(parentPath);
    } else {
      const parts = currentPath.split('\\').filter(Boolean);
      if (parts.length > 1) {
        parts.pop();
        let parentPath = parts.join('\\');
        if (/^[A-Za-z]:$/.test(parentPath)) {
          parentPath += '\\';
        }
        handleNavigatePath(parentPath);
      }
    }
  }, [currentPath, handleNavigatePath]);

  // File selection handlers
  const handleSelectFile = useCallback(
    (file: FileItem, e: React.MouseEvent) => {
      if (e.ctrlKey || e.metaKey) {
        // Toggle item
        const newSet = new Set(selectedIds);
        if (newSet.has(file.id)) {
          newSet.delete(file.id);
        } else {
          newSet.add(file.id);
        }
        setSelectedIds(newSet);
        setLastSelectedId(file.id);
      } else if (e.shiftKey && lastSelectedId) {
        // Range select
        const currentIndex = filteredAndSortedFiles.findIndex((f) => f.id === file.id);
        const lastIndex = filteredAndSortedFiles.findIndex((f) => f.id === lastSelectedId);
        if (currentIndex !== -1 && lastIndex !== -1) {
          const start = Math.min(currentIndex, lastIndex);
          const end = Math.max(currentIndex, lastIndex);
          const rangeIds = filteredAndSortedFiles.slice(start, end + 1).map((f) => f.id);
          setSelectedIds(new Set(rangeIds));
        }
      } else {
        // Single select
        setSelectedIds(new Set([file.id]));
        setLastSelectedId(file.id);
      }
    },
    [selectedIds, lastSelectedId, filteredAndSortedFiles]
  );

  const handleSelectMultipleIds = useCallback((ids: string[]) => {
    setSelectedIds(new Set(ids));
  }, []);

  const handleClearSelection = useCallback(() => {
    setSelectedIds(new Set());
  }, []);

  // Double click file or folder
  const handleDoubleClickFile = useCallback(
    (file: FileItem) => {
      if (file.isDirectory) {
        if (file.name === '..') {
          handleNavigateUp();
        } else {
          handleNavigatePath(file.path);
        }
      } else {
        // Open fullscreen image viewer
        const imageOnlyList = filteredAndSortedFiles.filter((f) => !f.isDirectory);
        const idx = imageOnlyList.findIndex((f) => f.id === file.id);
        setViewerIndex(idx >= 0 ? idx : 0);
        setIsCompareMode(false);
        setViewerOpen(true);
      }
    },
    [filteredAndSortedFiles, handleNavigateUp, handleNavigatePath]
  );

  // Execute deletion for given IDs (list/grid view)
  const executeDeleteIds = useCallback(
    async (idsToDelete: string[]) => {
      if (idsToDelete.length === 0) return;
      const deleteSet = new Set(idsToDelete);

      if (window.electronAPI) {
        for (const id of idsToDelete) {
          const file = currentFiles.find((f) => f.id === id);
          if (file && file.path && !file.isDirectory) {
            await window.electronAPI.trashFile(file.path);
          }
        }
      }

      setFileSystemMap((prev) => ({
        ...prev,
        [currentPath]: (prev[currentPath] || []).filter((f) => !deleteSet.has(f.id)),
      }));
      setSelectedIds(new Set());
      setLastSelectedId(null);
    },
    [currentPath, currentFiles]
  );

  // Delete selected files (respects deleteMode setting)
  const handleDeleteSelected = useCallback(async () => {
    const deletableIds = Array.from(selectedIds).filter((id) => {
      const file = currentFiles.find((f) => f.id === id);
      return file && !file.isDirectory;
    });
    if (deletableIds.length === 0) return;

    if (deleteMode === 'instant') {
      await executeDeleteIds(deletableIds);
    } else if (deleteMode === 'inline') {
      setInlineDeletePendingIds(deletableIds);
    } else {
      if (window.confirm(`선택한 ${deletableIds.length}개 사진을 삭제하시겠습니까?`)) {
        await executeDeleteIds(deletableIds);
      }
    }
  }, [selectedIds, currentFiles, deleteMode, executeDeleteIds]);

  // Delete currently viewed image from ImageViewerModal
  const handleDeleteFromViewer = useCallback(
    async (targetFile: FileItem) => {
      if (!targetFile || targetFile.isDirectory) return;

      if (window.electronAPI && targetFile.path) {
        await window.electronAPI.trashFile(targetFile.path);
      }

      const deletedIdx = imageOnlyList.findIndex((f) => f.id === targetFile.id);
      const remainingImages = imageOnlyList.filter((f) => f.id !== targetFile.id);

      setFileSystemMap((prev) => ({
        ...prev,
        [currentPath]: (prev[currentPath] || []).filter((f) => f.id !== targetFile.id),
      }));

      if (remainingImages.length === 0) {
        // Only 1 image existed and was deleted -> close viewer and return to list
        setViewerOpen(false);
        setIsCompareMode(false);
        setCompareFixedFile(null);
        setSelectedIds(new Set());
        setLastSelectedId(null);
      } else {
        // If deleted the last image (no next file), wrap around to index 0 (1st image)
        const nextIdx = deletedIdx >= remainingImages.length || deletedIdx < 0 ? 0 : deletedIdx;
        const nextFile = remainingImages[nextIdx];

        setViewerIndex(nextIdx);
        setSelectedIds(new Set([nextFile.id]));
        setLastSelectedId(nextFile.id);

        if (isCompareMode) {
          if (remainingImages.length < 2) {
            setIsCompareMode(false);
            setCompareFixedFile(null);
          } else if (compareFixedFile?.id === targetFile.id) {
            const fallbackFixed = remainingImages.find((f) => f.id !== nextFile.id) || null;
            setCompareFixedFile(fallbackFixed);
          }
        }
      }
    },
    [imageOnlyList, currentPath, isCompareMode, compareFixedFile]
  );

  // Open real local directory without upload
  const handleOpenLocalDirectory = useCallback(async () => {
    // If running in native Electron, use native Windows folder dialog (no Chrome Moniker bug)
    if (window.electronAPI) {
      const chosenPath = await window.electronAPI.openFolderDialog();
      if (chosenPath) {
        handleNavigatePath(chosenPath);
      }
      return;
    }

    // Web browser fallback
    const result = await openLocalDirectory();
    if (result) {
      setFileSystemMap((prev) => ({
        ...prev,
        [result.folderPath]: result.files,
      }));
      setCurrentPath(result.folderPath);

      // Add to folder tree if not existing
      setFolderTree((prev) => {
        const exists = prev.some((node) => node.path === result.folderPath);
        if (!exists) {
          return [
            ...prev,
            {
              id: `custom_${Date.now()}`,
              name: result.folderName,
              path: result.folderPath,
              iconType: 'folder',
            },
          ];
        }
        return prev;
      });
    }
  }, []);

  // Drop files handler
  const handleDropFiles = useCallback(
    async (fileList: FileList) => {
      const newItems: FileItem[] = [];
      for (let i = 0; i < fileList.length; i++) {
        const file = fileList[i];
        if (
          file.type.startsWith('image/') ||
          /\.(jpg|jpeg|png|webp|gif|svg|bmp|ico|psd|raw|crw|cr2|cr3|nef|arw|dng|raf|orf|rw2|pef|srw|heic|heif|avif)$/i.test(file.name)
        ) {
          const item = await convertFileToFileItem(file, currentPath);
          newItems.push(item);
        }
      }

      if (newItems.length > 0) {
        setFileSystemMap((prev) => ({
          ...prev,
          [currentPath]: [...(prev[currentPath] || []), ...newItems],
        }));
        setSelectedIds(new Set(newItems.map((n) => n.id)));
      }
    },
    [currentPath]
  );

  // Global Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore if user is inside an input/textarea
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement).tagName)) {
        return;
      }

      // Handle inline delete confirm overlay for grid/list view
      if (inlineDeletePendingIds) {
        if (e.key === 'Escape') {
          e.preventDefault();
          setInlineDeletePendingIds(null);
        } else if (e.key === 'Enter') {
          e.preventDefault();
          const ids = inlineDeletePendingIds;
          setInlineDeletePendingIds(null);
          executeDeleteIds(ids);
        }
        return;
      }

      const anyModalOpen =
        viewerOpen || editorOpen || batchConvertOpen || shortcutsOpen || settingsOpen;

      if (e.key === 'Delete') {
        if (!anyModalOpen) {
          handleDeleteSelected();
        }
      } else if (e.key === 'F5') {
        e.preventDefault();
        if (!anyModalOpen && currentPath) {
          handleNavigatePath(currentPath);
        }
      } else if (e.ctrlKey && (e.key === 'a' || e.key === 'A')) {
        if (!anyModalOpen) {
          e.preventDefault();
          const allIds = filteredAndSortedFiles.filter((f) => !f.isDirectory).map((f) => f.id);
          setSelectedIds(new Set(allIds));
        }
      } else if (e.ctrlKey && (e.key === 'd' || e.key === 'D')) {
        if (!anyModalOpen) {
          e.preventDefault();
          setSelectedIds(new Set());
        }
      } else if (e.key === 'Enter') {
        if (!anyModalOpen && focusedFile && !focusedFile.isDirectory) {
          handleDoubleClickFile(focusedFile);
        }
      } else if (e.key === 'e' || e.key === 'E') {
        if (!anyModalOpen && focusedFile && !focusedFile.isDirectory) {
          setEditorOpen(true);
        }
      } else if (e.key === 'b' || e.key === 'B') {
        if (!anyModalOpen) {
          setBatchConvertOpen(true);
        }
      } else if (e.key === 's' || e.key === 'S') {
        if (!anyModalOpen && imageOnlyList.length > 0) {
          setViewerIndex(0);
          setIsCompareMode(false);
          setCompareFixedFile(null);
          setViewerOpen(true);
        }
      } else if (e.key === 'c' || e.key === 'C') {
        if (!anyModalOpen && selectedFiles.length === 2) {
          const idx0 = imageOnlyList.findIndex((f) => f.id === selectedFiles[0].id);
          setViewerIndex(idx0 >= 0 ? idx0 : 0);
          setIsCompareMode(true);
          setCompareFixedFile(selectedFiles[1]);
          setViewerOpen(true);
        }
      } else if (e.key === 'p' || e.key === 'P') {
        if (!anyModalOpen) {
          setShowPreview((prev) => !prev);
        }
      } else if (e.key === 't' || e.key === 'T') {
        if (!anyModalOpen) {
          setShowSidebar((prev) => !prev);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    viewerOpen,
    editorOpen,
    batchConvertOpen,
    shortcutsOpen,
    settingsOpen,
    inlineDeletePendingIds,
    currentPath,
    filteredAndSortedFiles,
    focusedFile,
    selectedFiles,
    imageOnlyList,
    executeDeleteIds,
    handleDeleteSelected,
    handleDoubleClickFile,
    handleNavigatePath,
  ]);

  // Sidebar tree toggle expansion with dynamic subfolder scanning
  const handleToggleExpandTree = useCallback(async (nodeId: string) => {
    // Find target node in tree
    const findNode = (nodes: FolderNode[]): FolderNode | null => {
      for (const n of nodes) {
        if (n.id === nodeId) return n;
        if (n.children) {
          const res = findNode(n.children);
          if (res) return res;
        }
      }
      return null;
    };

    const target = findNode(folderTree);

    // If running in native Electron and children not loaded yet, scan real subfolders!
    let newChildren: FolderNode[] | undefined = target?.children;
    if (window.electronAPI && target && (!target.children || target.children.length === 0) && target.path && !['Favorites', 'Recycle Bin'].includes(target.path)) {
      try {
        const sub = await window.electronAPI.readSubfolders(target.path);
        if (sub && sub.length > 0) {
          newChildren = sub;
        }
      } catch (e) {
        console.error('Failed to read subfolders:', e);
      }
    }

    setFolderTree((prev) => {
      const toggle = (nodes: FolderNode[]): FolderNode[] => {
        return nodes.map((node) => {
          if (node.id === nodeId) {
            return {
              ...node,
              isExpanded: !node.isExpanded,
              children: newChildren !== undefined ? newChildren : node.children,
            };
          }
          if (node.children) {
            return { ...node, children: toggle(node.children) };
          }
          return node;
        });
      };
      return toggle(prev);
    });
  }, [folderTree]);

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden font-sans bg-neutral-950 text-neutral-100 dark">
      {/* 1. Windows Title Bar (Clean brand + settings + shortcuts + window controls) */}
      <TitleBar
        onOpenShortcuts={() => setShortcutsOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      {/* 2. Breadcrumb Navigation Bar */}
      <BreadcrumbBar
        currentPath={currentPath}
        onNavigateUp={handleNavigateUp}
        onNavigatePath={handleNavigatePath}
        onOpenLocalFolder={handleOpenLocalDirectory}
        onRefresh={() => {
          if (currentPath) {
            handleNavigatePath(currentPath);
          }
        }}
      />

      {/* 3. Format Filter Bar & Sort (Sort button adjacent to SVG) */}
      <FilterToolbar
        currentFilter={currentFilter}
        onSelectFilter={setCurrentFilter}
        currentSort={currentSort}
        onSelectSort={setCurrentSort}
        formatCounts={formatCounts}
      />

      {/* 4. Main Toolbar (Thumbnail Zoom Slider, Grid/List Mode, Action Buttons) */}
      <MainToolbar
        showSidebar={showSidebar}
        onToggleSidebar={() => setShowSidebar((prev) => !prev)}
        thumbnailSize={thumbnailSize}
        onChangeThumbnailSize={setThumbnailSize}
        viewMode={viewMode}
        onChangeViewMode={setViewMode}
        selectedCount={selectedFiles.length}
        onOpenEditor={() => setEditorOpen(true)}
        onOpenBatchConvert={() => setBatchConvertOpen(true)}
        onStartSlideshow={() => {
          setViewerIndex(0);
          setIsCompareMode(false);
          setCompareFixedFile(null);
          setViewerOpen(true);
        }}
        onOpenCompare={() => {
          if (selectedFiles.length === 2) {
            const idx0 = imageOnlyList.findIndex((f) => f.id === selectedFiles[0].id);
            setViewerIndex(idx0 >= 0 ? idx0 : 0);
            setIsCompareMode(true);
            setCompareFixedFile(selectedFiles[1]);
            setViewerOpen(true);
          }
        }}
        showPreview={showPreview}
        onTogglePreview={() => setShowPreview((prev) => !prev)}
        onDeleteSelected={handleDeleteSelected}
      />

      {/* 5. Main Content Split: Sidebar Folder Tree (Left) + Thumbnails Viewport (Center) + Preview Pane (Right) */}
      <div className="flex-1 flex overflow-hidden relative">
        {/* Left Folder Tree Sidebar (toggleable) */}
        {showSidebar && (
          <SidebarTree
            tree={folderTree}
            activePath={currentPath}
            onSelectNode={(node) => handleNavigatePath(node.path)}
            onToggleExpand={handleToggleExpandTree}
            favorites={favorites}
            onSelectFavorite={handleNavigatePath}
            onRemoveFavorite={handleRemoveFavorite}
            onAddCurrentToFavorites={handleAddCurrentToFavorites}
            isCurrentFavorite={favorites.some((f) => f.path === currentPath)}
            onToggleSidebar={() => setShowSidebar(false)}
          />
        )}

        {/* Center Thumbnails / Details Viewport */}
        <main className="flex-1 flex flex-col overflow-hidden relative bg-black">
          {viewMode === 'grid' ? (
            <ThumbnailGrid
              files={filteredAndSortedFiles}
              thumbnailSize={thumbnailSize}
              selectedIds={selectedIds}
              onSelectFile={handleSelectFile}
              onDoubleClickFile={handleDoubleClickFile}
              onDropFiles={handleDropFiles}
              onClearSelection={handleClearSelection}
              onSelectMultipleIds={handleSelectMultipleIds}
              isLoading={isLoadingFolder}
              showFormatBadge={showFormatBadge}
            />
          ) : (
            <DetailListView
              files={filteredAndSortedFiles}
              selectedIds={selectedIds}
              onSelectFile={handleSelectFile}
              onDoubleClickFile={handleDoubleClickFile}
              currentSort={currentSort}
              onSelectSort={setCurrentSort}
              isLoading={isLoadingFolder}
            />
          )}
        </main>

        {/* Right Resizable High-Resolution Preview Pane (1/3 default width) */}
        {showPreview && (
          <>
            <div
              onMouseDown={(e) => {
                e.preventDefault();
                setIsResizingPreview(true);
              }}
              className="w-1.5 hover:w-2 bg-neutral-800 hover:bg-orange-500 active:bg-orange-500 cursor-col-resize transition-all shrink-0 z-10 select-none"
              title="마우스 드래그하여 미리보기 창 너비 조절"
            />
            <PreviewPane
              file={focusedFile || selectedFiles[0] || null}
              width={previewWidth}
              onClose={() => setShowPreview(false)}
              onOpenFullscreen={(file) => {
                const idx = imageOnlyList.findIndex((f) => f.id === file.id);
                setViewerIndex(idx >= 0 ? idx : 0);
                setIsCompareMode(false);
                setViewerOpen(true);
              }}
            />
          </>
        )}
      </div>

      {/* 6. Status Bar with perfectly aligned columns */}
      <StatusBar
        totalCount={currentFiles.length}
        selectedFiles={selectedFiles}
        focusedFile={focusedFile}
        version={version}
        showSidebar={showSidebar}
      />

      {/* Fullscreen High-Res Image Viewer Modal */}
      <ImageViewerModal
        files={imageOnlyList}
        currentIndex={viewerIndex}
        isOpen={viewerOpen}
        onClose={() => {
          setViewerOpen(false);
          setIsCompareMode(false);
          setCompareFixedFile(null);
        }}
        onSelectIndex={setViewerIndex}
        isCompareMode={isCompareMode}
        fixedCompareFile={compareFixedFile || (selectedFiles.length === 2 ? selectedFiles[1] : null)}
        deleteMode={deleteMode}
        onDeleteFile={handleDeleteFromViewer}
      />

      {/* Canvas Photo Editor Modal */}
      <ImageEditorModal
        file={focusedFile && !focusedFile.isDirectory ? focusedFile : selectedFiles[0] || null}
        isOpen={editorOpen}
        onClose={() => setEditorOpen(false)}
        onSave={(updatedFile) => {
          setFileSystemMap((prev) => ({
            ...prev,
            [currentPath]: (prev[currentPath] || []).map((f) =>
              f.id === updatedFile.id ? updatedFile : f
            ),
          }));
        }}
      />

      {/* Batch Format Converter Modal */}
      <BatchConverterModal
        files={currentFiles}
        selectedFiles={selectedFiles}
        isOpen={batchConvertOpen}
        onClose={() => setBatchConvertOpen(false)}
      />

      {/* Keyboard Shortcuts Guide Modal */}
      <ShortcutsModal
        isOpen={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />

      {/* App Settings Modal */}
      <SettingsModal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        deleteMode={deleteMode}
        onChangeDeleteMode={handleChangeDeleteMode}
        showFormatBadge={showFormatBadge}
        onChangeShowFormatBadge={handleChangeShowFormatBadge}
      />

      {/* Inline Dark Delete Confirmation Overlay for Grid/List View */}
      {inlineDeletePendingIds && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 select-none"
          onClick={() => setInlineDeletePendingIds(null)}
        >
          <div
            className="bg-neutral-900 border border-neutral-700 rounded-xl w-full max-w-sm p-5 shadow-2xl space-y-4 animate-in fade-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-red-500/15 border border-red-500/30 flex items-center justify-center shrink-0">
                <Trash2 className="w-4 h-4 text-red-400" />
              </div>
              <div className="space-y-1 min-w-0">
                <h3 className="text-sm font-semibold text-neutral-100">
                  선택한 {inlineDeletePendingIds.length}개 이미지를 삭제할까요?
                </h3>
                <p className="text-[11px] text-neutral-400">
                  {window.electronAPI
                    ? 'OS 휴지통으로 이동되며 필요 시 복구할 수 있습니다.'
                    : '현재 목록에서 선택한 이미지를 제거합니다.'}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setInlineDeletePendingIds(null)}
                className="px-3 py-1.5 rounded-lg text-xs font-medium bg-neutral-800 hover:bg-neutral-700 text-neutral-200 transition-colors"
              >
                취소 (Esc)
              </button>
              <button
                type="button"
                onClick={() => {
                  const ids = inlineDeletePendingIds;
                  setInlineDeletePendingIds(null);
                  executeDeleteIds(ids);
                }}
                className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-red-600 hover:bg-red-500 text-white transition-colors"
              >
                삭제 (Enter)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Installation & Portable Build Guide Modal */}
      <InstallGuideModal
        isOpen={installGuideOpen}
        onClose={() => setInstallGuideOpen(false)}
        onInstallPWA={deferredPrompt ? handleInstallPWA : undefined}
        isPWAInstallable={isInstallable}
      />
    </div>
  );
}

