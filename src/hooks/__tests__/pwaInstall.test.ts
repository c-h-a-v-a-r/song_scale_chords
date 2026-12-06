import { afterEach, describe, expect, it, vi } from 'vitest';
import { detectIsStandalone, resolveInstallState } from '../usePwaInstall';

describe('PWA install detection', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns false in non-browser Node environment', () => {
    expect(detectIsStandalone()).toBe(false);
  });

  it('returns true when display-mode: standalone matches', () => {
    vi.stubGlobal('window', {
      navigator: {},
      matchMedia: (q: string) => ({ matches: q === '(display-mode: standalone)' }),
    });
    expect(detectIsStandalone()).toBe(true);
  });

  it('returns true when iOS navigator.standalone is true', () => {
    vi.stubGlobal('window', {
      navigator: { standalone: true },
      matchMedia: () => ({ matches: false }),
    });
    expect(detectIsStandalone()).toBe(true);
  });

  it('shows install button whenever not installed, and hides it when installed', () => {
    expect(resolveInstallState(false, true, false)).toEqual({
      showInstallButton: true,
      installPlatform: 'prompt-ready',
    });
    expect(resolveInstallState(false, false, true)).toEqual({
      showInstallButton: true,
      installPlatform: 'ios',
    });
    expect(resolveInstallState(false, false, false)).toEqual({
      showInstallButton: true,
      installPlatform: 'manual',
    });
    expect(resolveInstallState(true, true, false).showInstallButton).toBe(false);
    expect(resolveInstallState(true, false, true).showInstallButton).toBe(false);
    expect(resolveInstallState(true, false, false).showInstallButton).toBe(false);
  });
});
