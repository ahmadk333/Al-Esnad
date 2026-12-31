export interface DesktopUpdatePayload {
  status:
    | 'checking'
    | 'available'
    | 'not-available'
    | 'downloading'
    | 'downloaded'
    | 'installing'
    | 'error'
    | 'unconfigured';
  version?: string;
  currentVersion?: string;
  percent?: number;
  message?: string;
  manual?: boolean;
}

export interface AlEsnadDesktopBridge {
  isDesktopApp: true;
  platform: string;
  getAppVersion?: () => Promise<string>;
  shouldRestoreSession?: () => Promise<boolean>;
  checkForUpdates?: () => Promise<void>;
  downloadUpdate?: () => Promise<void>;
  downloadAndInstallUpdate?: () => Promise<void>;
  installUpdate?: () => Promise<void>;
  savePdf?: (options?: {
    title?: string;
    paperSize?: 'A4' | 'Letter';
    landscape?: boolean;
  }) => Promise<{ ok: boolean; cancelled?: boolean; filePath?: string; error?: string }>;
  onUpdateStatus?: (callback: (payload: DesktopUpdatePayload) => void) => () => void;
}

declare global {
  interface Window {
    alEsnadDesktop?: AlEsnadDesktopBridge;
  }
}

export {};
