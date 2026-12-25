import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import './index.css';

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  const CSS_RELOAD_KEY = 'bh_css_reload_once';
  const triggerStaleCssRecovery = () => {
    try {
      if (window.sessionStorage?.getItem(CSS_RELOAD_KEY) === '1') return;
      window.sessionStorage?.setItem(CSS_RELOAD_KEY, '1');
    } catch {
      return;
    }
    const clearAndReload = () => {
      window.location.reload();
    };
    if (typeof caches !== 'undefined' && caches.keys) {
      caches
        .keys()
        .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
        .catch(() => {})
        .finally(clearAndReload);
    } else {
      clearAndReload();
    }
  };

  window.addEventListener(
    'error',
    (event) => {
      const target = event?.target;
      if (
        target &&
        target.tagName === 'LINK' &&
        target.rel === 'stylesheet' &&
        String(target.href || '').includes('/assets/')
      ) {
        triggerStaleCssRecovery();
      }
    },
    true
  );

  const verifyLoadedStylesheets = () => {
    const assetLinks = Array.from(document.querySelectorAll('link[rel="stylesheet"]')).filter((l) =>
      String(l.getAttribute('href') || '').includes('/assets/')
    );
    if (assetLinks.length === 0) return;
    if (assetLinks.some((l) => !l.sheet)) {
      window.setTimeout(() => {
        if (assetLinks.some((l) => !l.sheet)) {
          triggerStaleCssRecovery();
        }
      }, 150);
    } else {
      try {
        window.sessionStorage?.removeItem(CSS_RELOAD_KEY);
      } catch {
        // ignore
      }
    }
  };

  if (document.readyState === 'complete') {
    verifyLoadedStylesheets();
  } else {
    window.addEventListener('load', verifyLoadedStylesheets, { once: true });
  }

  if ('serviceWorker' in window.navigator) {
    const sw = window.navigator.serviceWorker;
    let hadActiveController = Boolean(sw.controller);
    const markUpdatePending = () => {
      window.__bhSwUpdatePending = true;
      window.dispatchEvent(new CustomEvent('bh:sw-update-ready'));
    };

    sw.addEventListener('controllerchange', () => {
      if (hadActiveController) {
        markUpdatePending();
      } else {
        hadActiveController = true;
      }
    });

    sw.register('/sw.js', { updateViaCache: 'none' })
      .then((reg) => {
        if (!reg) return;
        if (reg.waiting && hadActiveController) {
          markUpdatePending();
        }
        reg.addEventListener('updatefound', () => {
          const installing = reg.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed' && sw.controller) {
              markUpdatePending();
            }
          });
        });
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            reg.update().catch(() => {});
          }
        });
      })
      .catch(() => {});
  }
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);
