import { useCallback, useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt(): Promise<void>;
}

export type InstallPlatform = 'prompt-ready' | 'ios' | 'manual';

export function detectIsStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  if (nav.standalone === true) return true;
  if (window.matchMedia?.('(display-mode: standalone)').matches) return true;
  if (window.matchMedia?.('(display-mode: fullscreen)').matches) return true;
  if (typeof document !== 'undefined' && document.referrer.startsWith('android-app://')) {
    return true;
  }
  return false;
}

function isIosBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  const iOSDevice = /iPad|iPhone|iPod/i.test(ua);
  const iPadDesktopUa = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  return iOSDevice || iPadDesktopUa;
}

export function resolveInstallState(
  isInstalled: boolean,
  hasPromptEvent: boolean,
  isIos: boolean,
): { showInstallButton: boolean; installPlatform: InstallPlatform } {
  if (isInstalled) {
    return { showInstallButton: false, installPlatform: 'manual' };
  }
  if (hasPromptEvent) {
    return { showInstallButton: true, installPlatform: 'prompt-ready' };
  }
  if (isIos) {
    return { showInstallButton: true, installPlatform: 'ios' };
  }
  return { showInstallButton: true, installPlatform: 'manual' };
}

export interface PwaInstallState {
  isInstalled: boolean;
  offlineReady: boolean;
  installPlatform: InstallPlatform;
  showInstallButton: boolean;
  helpOpen: boolean;
  dismissHelp: () => void;
  triggerInstall: () => Promise<void>;
}

export function usePwaInstall(): PwaInstallState {
  const [isInstalled, setIsInstalled] = useState<boolean>(() => detectIsStandalone());
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [offlineReady, setOfflineReady] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  useEffect(() => {
    const updateStandalone = () => {
      const standalone = detectIsStandalone();
      setIsInstalled(standalone);
      if (standalone) {
        setDeferredPrompt(null);
        setHelpOpen(false);
      }
    };

    const mediaQuery = window.matchMedia?.('(display-mode: standalone)');
    mediaQuery?.addEventListener?.('change', updateStandalone);

    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      if (!detectIsStandalone()) {
        setDeferredPrompt(event as BeforeInstallPromptEvent);
      }
    };

    const onAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      setHelpOpen(false);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.ready
        .then(() => {
          setOfflineReady(true);
        })
        .catch(() => {});
    }

    return () => {
      mediaQuery?.removeEventListener?.('change', updateStandalone);
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  const { showInstallButton, installPlatform } = resolveInstallState(
    isInstalled,
    deferredPrompt !== null,
    isIosBrowser(),
  );

  const triggerInstall = useCallback(async () => {
    if (isInstalled) return;
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setDeferredPrompt(null);
        setIsInstalled(true);
        setHelpOpen(false);
      }
      return;
    }
    setHelpOpen((open) => !open);
  }, [deferredPrompt, isInstalled]);

  return {
    isInstalled,
    offlineReady,
    installPlatform,
    showInstallButton,
    helpOpen,
    dismissHelp: () => setHelpOpen(false),
    triggerInstall,
  };
}
