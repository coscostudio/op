import { closeMobileNav } from './mobileNav';

/**
 * Barba (2.10) ignores a click on a link to the page you're already on, but without
 * preventDefault (there's no "self" transition), so the browser does a full reload.
 * Plain clicks on such links scroll back to the top instead. Hash links to the same page
 * (#section) are left to the browser, as are clicks that open a new tab/window.
 */

const normalizePath = (path: string) => (path.length > 1 ? path.replace(/\/+$/, '') : path);

const isCurrentPageUrl = (url: URL) =>
  url.origin === window.location.origin &&
  normalizePath(url.pathname) === normalizePath(window.location.pathname) &&
  url.search === window.location.search;

const getSamePageLink = (event: MouseEvent): HTMLAnchorElement | null => {
  if (event.defaultPrevented || event.button !== 0) return null;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null;

  const link = (event.target as Element | null)?.closest?.<HTMLAnchorElement>('a[href]');
  if (!link) return null;
  if (link.target && link.target !== '_self') return null;
  if (link.hasAttribute('download') || link.hasAttribute('data-barba-prevent')) return null;

  const raw = link.getAttribute('href') ?? '';
  if (!raw || raw.startsWith('#')) return null;

  let url: URL;
  try {
    url = new URL(link.href, window.location.href);
  } catch {
    return null;
  }

  if (!/^https?:$/.test(url.protocol) || url.hash) return null;
  return isCurrentPageUrl(url) ? link : null;
};

const handleClick = (event: MouseEvent) => {
  if (!getSamePageLink(event)) return;

  event.preventDefault();
  closeMobileNav();

  if (window.scrollY <= 0) return;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
};

let initialized = false;

/** Call once. Capture phase, so it runs before barba's own document click listener. */
export const initSamePageLinks = () => {
  if (initialized) return;
  initialized = true;
  document.addEventListener('click', handleClick, true);
};
