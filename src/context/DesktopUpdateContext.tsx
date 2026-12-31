import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { DesktopUpdatePayload } from '../types/desktop';

interface DesktopUpdateContextValue {
  isDesktopApp: boolean;
  installedVersion: string;
  payload: DesktopUpdatePayload | null;
  hasNotification: boolean;
  startingDownload: boolean;
  checking: boolean;
  checkForUpdates: () => Promise<void>;
  downloadAndInstallUpdate: () => Promise<void>;
  installUpdate: () => Promise<void>;
  dismiss: () => void;
}

const DesktopUpdateContext = createContext<DesktopUpdateContextValue | null>(null);

export function DesktopUpdateProvider({ children }: { children: React.ReactNode }) {
  const [payload, setPayload] = useState<DesktopUpdatePayload | null>(null);
  const [installedVersion, setInstalledVersion] = useState('');
  const [startingDownload, setStartingDownload] = useState(false);

  const bridge = typeof window !== 'undefined' ? window.alEsnadDesktop : undefined;
  const isDesktopApp = Boolean(bridge?.isDesktopApp);

  useEffect(() => {
    if (!bridge?.isDesktopApp) return;
    if (bridge.getAppVersion) {
      void bridge
        .getAppVersion()
        .then((v) => setInstalledVersion(v || ''))
        .catch(() => {});
    }
    if (!bridge.onUpdateStatus) return;

    const unsubscribe = bridge.onUpdateStatus((next) => {
      if (next.currentVersion) {
        setInstalledVersion(next.currentVersion);
      }
      if (
        next.status === 'downloading' ||
        next.status === 'downloaded' ||
        next.status === 'installing' ||
        next.status === 'error'
      ) {
        setStartingDownload(false);
      }
      setPayload(next);
    });

    return unsubscribe;
  }, [bridge]);

  const checkForUpdates = useCallback(async () => {
    if (!bridge?.checkForUpdates) return;
    setPayload((prev) => ({
      status: 'checking',
      currentVersion: prev?.currentVersion || installedVersion || undefined,
      manual: true,
    }));
    await bridge.checkForUpdates();
  }, [bridge, installedVersion]);

  const downloadAndInstallUpdate = useCallback(async () => {
    if (!bridge) return;
    setStartingDownload(true);
    if (bridge.downloadAndInstallUpdate) {
      await bridge.downloadAndInstallUpdate();
      return;
    }
    if (bridge.downloadUpdate) {
      await bridge.downloadUpdate();
    }
  }, [bridge]);

  const installUpdate = useCallback(async () => {
    if (!bridge?.installUpdate) return;
    await bridge.installUpdate();
  }, [bridge]);

  const dismiss = useCallback(() => {
    setPayload(null);
  }, []);

  const hasNotification = Boolean(
    payload &&
      (payload.status === 'available' ||
        payload.status === 'downloading' ||
        payload.status === 'downloaded' ||
        payload.status === 'installing')
  );

  const checking = payload?.status === 'checking';

  const value = useMemo<DesktopUpdateContextValue>(
    () => ({
      isDesktopApp,
      installedVersion,
      payload,
      hasNotification,
      startingDownload,
      checking,
      checkForUpdates,
      downloadAndInstallUpdate,
      installUpdate,
      dismiss,
    }),
    [
      isDesktopApp,
      installedVersion,
      payload,
      hasNotification,
      startingDownload,
      checking,
      checkForUpdates,
      downloadAndInstallUpdate,
      installUpdate,
      dismiss,
    ]
  );

  return <DesktopUpdateContext.Provider value={value}>{children}</DesktopUpdateContext.Provider>;
}

export function useDesktopUpdate(): DesktopUpdateContextValue {
  const ctx = useContext(DesktopUpdateContext);
  if (!ctx) {
    throw new Error('useDesktopUpdate must be used inside DesktopUpdateProvider');
  }
  return ctx;
}
