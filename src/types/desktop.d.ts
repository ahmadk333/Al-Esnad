export interface DesktopUpdatePayload {
  status: 'checking' | 'available' | 'not-available' | 'downloading' | 'downloaded' | 'error' | 'unconfigured';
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
  checkForUpdates?: () => Promise<void>;
  downloadUpdate?: () => Promise<void>;
  installUpdate?: () => Promise<void>;
  onUpdateStatus?: (callback: (payload: DesktopUpdatePayload) => void) => () => void;
}

declare global {
  interface Window {
    alEsnadDesktop?: AlEsnadDesktopBridge;
  }
}

export {};
