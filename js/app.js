// Installing as an app: service worker registration, the install prompt,
// and a hint for iPhone and iPad (which install from the Share menu).

export function setupApp({ onInstallable }) {
  const standalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.matchMedia?.('(display-mode: fullscreen)').matches ||
    navigator.standalone === true;

  // Offline support. Only over https (or localhost); quietly skipped where
  // service workers aren't allowed, such as inside a sandboxed preview.
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }

  let deferred = null;
  window.addEventListener('beforeinstallprompt', (evt) => {
    evt.preventDefault();
    deferred = evt;
    onInstallable();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    onInstallable();
  });

  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  return {
    standalone,
    canPrompt: () => !!deferred,
    // On iPhone and iPad there is no prompt: explain the Share menu instead.
    iosHint: () => ios && !standalone,
    async install() {
      if (!deferred) return false;
      deferred.prompt();
      const choice = await deferred.userChoice.catch(() => null);
      deferred = null;
      onInstallable();
      return choice?.outcome === 'accepted';
    },
  };
}
