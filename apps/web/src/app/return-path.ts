const FALLBACK = '/';

function hasForbiddenCharacter(value: string) {
  for (const char of value) {
    const code = char.charCodeAt(0);
    if (code <= 31 || code === 127 || char === '\\' || char === ' ') return true;
  }
  return false;
}

/**
 * Cesta po přihlášení. Povolí jen relativní cestu v aplikaci, která začíná jedním „/“.
 * Odmítne /login, protocol-relative URL a cokoliv mimo aplikaci.
 */
export function safeReturnPath(candidate: unknown): string {
  if (typeof candidate !== 'string' || candidate.length === 0 || candidate.length > 2048) return FALLBACK;
  if (!candidate.startsWith('/') || candidate.startsWith('//') || candidate.startsWith('/\\'))
    return FALLBACK;
  if (hasForbiddenCharacter(candidate)) return FALLBACK;

  let url: URL;
  try {
    url = new URL(candidate, 'http://localhost');
  } catch {
    return FALLBACK;
  }
  if (url.origin !== 'http://localhost' || url.username || url.password) return FALLBACK;

  const pathname = url.pathname;
  if (/^\/login(?:\/|$)/.test(pathname)) return FALLBACK;
  try {
    const decoded = decodeURIComponent(pathname);
    if (decoded.startsWith('//') || decoded.startsWith('/\\')) return FALLBACK;
  } catch {
    return FALLBACK;
  }

  return `${pathname}${url.search}${url.hash}`;
}
