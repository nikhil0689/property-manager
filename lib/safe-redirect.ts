const BASE = 'https://same-site.invalid'

/**
 * Turns a `next` value from a link into a path on this site.
 * Anything that could leave the site (`//evil.com`, `@evil.com`, `https://…`,
 * `/\evil.com`, tabs or newlines that browsers strip) falls back to `fallback`.
 */
export function safeNextPath(next: string | null | undefined, fallback = '/dashboard'): string {
  if (!next || !next.startsWith('/')) return fallback
  let url: URL
  try {
    url = new URL(next, BASE)
  } catch {
    return fallback
  }
  if (url.origin !== BASE) return fallback
  return url.pathname + url.search + url.hash
}
