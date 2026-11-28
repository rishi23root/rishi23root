/**
 * Hover-preview link classification shared by the build and the preview script.
 * A post link maps to one preview key: GitHub repo / PR (see githubRefs.ts),
 * GitHub profile, X profile, or any other website (OG metadata).
 */

import { findUrls, parseGithubUrl, refKey, type GithubRef } from './githubRefs'

export type LinkRef =
  | GithubRef
  | { kind: 'gh-user'; login: string }
  | { kind: 'x'; handle: string }
  | { kind: 'site'; url: string }

const GH_RESERVED = new Set([
  'orgs', 'settings', 'features', 'sponsors', 'topics', 'marketplace', 'apps', 'about', 'pricing',
  'login', 'join', 'explore', 'notifications', 'collections', 'trending', 'search', 'new', 'issues',
  'pulls', 'codespaces', 'enterprise', 'team', 'security', 'customer-stories', 'readme', 'events',
])
const X_RESERVED = new Set([
  'home', 'explore', 'search', 'i', 'settings', 'intent', 'share', 'hashtag', 'messages',
  'notifications', 'compose', 'login', 'signup', 'tos', 'privacy', 'about', 'jobs',
])
const X_HOSTS = new Set(['x.com', 'twitter.com', 'mobile.twitter.com', 'mobile.x.com'])
// Downloads and scripts have no page to preview.
const FILE_EXT = /\.(?:sh|ps1|zip|tar|gz|tgz|xz|bz2|7z|dmg|pkg|deb|rpm|exe|msi|apk|iso|img|bin|json|ya?ml|toml|txt|csv|xml|pdf|png|jpe?g|gif|webp|avif|svg|mp4|webm|mp3|wav)$/i

/** Classify an absolute link; null for anything that gets no preview. */
export function parseLink(href: string): LinkRef | null {
  let u: URL
  try {
    u = new URL(href)
  } catch {
    return null
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null
  const host = u.hostname.toLowerCase().replace(/^www\./, '')
  if (host === 'github.com') {
    const ref = parseGithubUrl(href)
    if (ref) return ref
    const m = /^\/([a-z\d](?:[a-z\d-]{0,38}))\/?$/i.exec(u.pathname)
    return m && !GH_RESERVED.has(m[1].toLowerCase()) ? { kind: 'gh-user', login: m[1] } : null
  }
  if (X_HOSTS.has(host)) {
    const m = /^\/(\w{1,15})\/?$/.exec(u.pathname)
    return m && !X_RESERVED.has(m[1].toLowerCase()) ? { kind: 'x', handle: m[1] } : null
  }
  // Local, LAN and placeholder hosts (no dot, IPs, .local / .internal) never resolve at build time.
  if (!host.includes('.') || /^[\d.]+$|^\[|\.(?:local|internal|lan|home|test|example|invalid|localhost)$/.test(host)) return null
  if (FILE_EXT.test(u.pathname)) return null
  return { kind: 'site', url: `${u.protocol}//${u.host.toLowerCase()}${u.pathname.replace(/\/+$/, '') || '/'}${u.search}` }
}

export function linkKey(ref: LinkRef): string {
  switch (ref.kind) {
    case 'repo':
    case 'pr':
      return refKey(ref)
    case 'gh-user':
      return `gh:${ref.login.toLowerCase()}`
    case 'x':
      return `x:${ref.handle.toLowerCase()}`
    case 'site':
      return `site:${ref.url.replace(/^https?:\/\/(?:www\.)?/, '')}`
  }
}

/** Previewable links in a post's MDX source (outside code and comments), skipping links to `siteUrl`. */
export function findLinkRefs(source: string, siteUrl?: string): LinkRef[] {
  const self = siteUrl ? new URL(siteUrl).hostname.replace(/^www\./, '') : null
  const seen = new Map<string, LinkRef>()
  for (const url of findUrls(source)) {
    const ref = parseLink(url)
    if (!ref) continue
    if (ref.kind === 'site' && self && new URL(ref.url).hostname.replace(/^www\./, '') === self) continue
    seen.set(linkKey(ref), ref)
  }
  return [...seen.values()]
}
