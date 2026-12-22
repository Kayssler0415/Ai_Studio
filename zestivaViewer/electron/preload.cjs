const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  isDesktop: true,
  getDesktopPath: () => ipcRenderer.invoke('get-desktop-path'),
  getSpecialPaths: () => ipcRenderer.invoke('get-special-paths'),
  getDrives: () => ipcRenderer.invoke('get-drives'),
  readDirectory: (dirPath) => ipcRenderer.invoke('read-dir', dirPath),
  readSubfolders: (dirPath) => ipcRenderer.invoke('read-subfolders', dirPath),
  openFolderDialog: () => ipcRenderer.invoke('open-native-folder-dialog'),
  trashFile: (filePath) => ipcRenderer.invoke('trash-file', filePath),
  getInitialFile: () => ipcRenderer.invoke('get-initial-file'),
  minimizeWindow: () => ipcRenderer.invoke('window-minimize'),
  toggleMaximizeWindow: () => ipcRenderer.invoke('window-toggle-maximize'),
  closeWindow: () => ipcRenderer.invoke('window-close'),
  onOpenFile: (callback) => {
    const handler = (_event, filePath) => callback(filePath);
    ipcRenderer.on('open-external-file', handler);
    return () => {
      ipcRenderer.removeListener('open-external-file', handler);
    };
  },
});
