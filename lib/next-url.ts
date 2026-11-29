// Where to send someone after login/signup.
// Reads ?next= from the current URL and only accepts same-site paths
// (must start with a single "/"), so it cannot be used as an open redirect.
export function getNextPath(fallback = '/dashboard'): string {
  if (typeof window === 'undefined') return fallback;
  const next = new URLSearchParams(window.location.search).get('next');
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return fallback;
  return next;
}

// Keeps ?next= (and ?from=) when linking between /signup and /login.
export function authSwitchHref(path: '/signup' | '/login'): string {
  if (typeof window === 'undefined') return path;
  const qs = new URLSearchParams(window.location.search);
  const keep = new URLSearchParams();
  for (const k of ['next', 'from']) {
    const v = qs.get(k);
    if (v) keep.set(k, v);
  }
  const s = keep.toString();
  return s ? `${path}?${s}` : path;
}
