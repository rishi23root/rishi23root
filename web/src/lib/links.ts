export const DEFAULT_SITE_ORIGIN = 'https://rishi23root.in'

/** True when `href` points to an http(s) origin other than `siteUrl` (including protocol-relative `//`). */
export function isExternalHref(
  href: string | undefined,
  siteUrl = DEFAULT_SITE_ORIGIN,
): boolean {
  if (!href) return false
  const trimmed = href.trim()
  if (!trimmed || !/^(https?:)?\/\//i.test(trimmed)) return false
  try {
    const base = new URL(siteUrl)
    const parsed = new URL(trimmed, base)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false
    return parsed.origin !== base.origin
  } catch {
    return false
  }
}

/** Attributes for opening external links in a new tab safely; empty object for internal or non-http(s) links. */
export function externalLinkAttrs(
  href: string | undefined,
  siteUrl = DEFAULT_SITE_ORIGIN,
): { target: '_blank'; rel: 'noopener noreferrer' } | Record<string, never> {
  return isExternalHref(href, siteUrl)
    ? { target: '_blank', rel: 'noopener noreferrer' }
    : {}
}
