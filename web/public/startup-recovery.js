// Loaded before the versioned app module, so a missing entry file can recover.
(() => {
  const key = 'saathi:startup-refresh';

  function showRecovery() {
    const status = document.getElementById('startup-status');
    const retry = document.getElementById('startup-retry');
    if (status) status.textContent = 'ForLife Saathi could not load. Check your connection and reload.';
    if (retry) {
      retry.hidden = false;
      retry.addEventListener('click', () => window.location.reload(), { once: true });
    }
  }

  window.addEventListener('error', (event) => {
    const script = event.target;
    if (!(script instanceof HTMLScriptElement) || script.type !== 'module' || !script.src ||
        new URL(script.src).origin !== window.location.origin) return;

    try {
      const now = Date.now();
      if (navigator.onLine && now - Number(sessionStorage.getItem(key)) >= 30_000) {
        sessionStorage.setItem(key, String(now));
        window.location.reload();
        return;
      }
    } catch {
      // Show the manual retry if session storage is inaccessible.
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', showRecovery, { once: true });
    else showRecovery();
  }, true);
})();
