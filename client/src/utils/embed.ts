import './embed.css';

/**
 * True when this app instance is framed by itself — the Strategy "Trợ lý" panel loads the
 * chat in a same-origin iframe. Framed instances drop the navigation chrome (rail, banner,
 * chat header) and show only messages and the composer. X-Frame-Options keeps other sites
 * from framing the app, so a framed instance is always our own panel.
 */
export const isEmbeddedPanel: boolean = (() => {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
})();

/** Marks the framed document once, before first paint, so `embed.css` dresses it like CEO OS. */
if (isEmbeddedPanel) document.documentElement.setAttribute('data-ceo-embed', '');
