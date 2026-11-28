/**
 * Build-time data for post link hover previews: GitHub (github.ts), X profiles
 * (public fxtwitter API, no key) and any other website (its OG / meta tags).
 * One request per link per build; every failure resolves to null, so the link
 * just gets no preview and the build never breaks.
 */

import { getPr, getRepo, getUser, type PrData, type RepoData, type UserData } from './github'
import { linkKey, type LinkRef } from './linkRefs'

export type XData = {
  kind: 'x'
  handle: string
  url: string
  name: string | null
  bio: string | null
  followers: number
  following: number
  posts: number
  location: string | null
}

export type SiteData = {
  kind: 'site'
  url: string
  host: string
  siteName: string | null
  title: string
  description: string | null
  /** The page's og:image (absolute https URL), loaded live by the browser when the preview opens. */
  image: string | null
}

export type PreviewData = RepoData | PrData | UserData | XData | SiteData

const UA = 'Mozilla/5.0 (compatible; rishi23root-site link preview; +https://rishi23root.in)'
const MAX_HTML = 512 * 1024
const cache = new Map<string, Promise<PreviewData | null>>()

function cached(key: string, load: () => Promise<PreviewData | null>): Promise<PreviewData | null> {
  if (!cache.has(key)) {
    cache.set(
      key,
      load().catch((err) => {
        console.warn(`[link-preview] ${key}: ${(err as Error).message}; no preview`)
        return null
      }),
    )
  }
  return cache.get(key)!
}

export function getXProfile(handle: string): Promise<PreviewData | null> {
  return cached(`x:${handle.toLowerCase()}`, async () => {
    const res = await fetch(`https://api.fxtwitter.com/${encodeURIComponent(handle)}`, {
      // fxtwitter answers browser-like UAs with an embed page; a plain one gets JSON.
      headers: { 'User-Agent': 'rishi23root-site', Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    })
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`)
    const u = ((await res.json()) as any)?.user
    if (!u?.screen_name) throw new Error('no user in response')
    return {
      kind: 'x',
      handle: u.screen_name,
      url: `https://x.com/${u.screen_name}`,
      name: u.name || null,
      bio: u.description ? String(u.description).replace(/\s+/g, ' ').trim() : null,
      followers: u.followers ?? 0,
      following: u.following ?? 0,
      posts: u.tweets ?? 0,
      location: u.location || null,
    }
  })
}

export function getSitePreview(url: string): Promise<PreviewData | null> {
  return cached(`site:${url}`, async () => {
    const res = await fetch(url, {
      headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml' },
      redirect: 'follow',
      signal: AbortSignal.timeout(8000),
    })
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`)
    if (!/html/i.test(res.headers.get('content-type') ?? '')) throw new Error('not an HTML page')
    const meta = parseMeta(await readCapped(res, MAX_HTML))
    const title = meta.title
    if (!title) throw new Error('no title or og:title')
    const base = res.url || url
    let imageSrc: string | null = null
    try {
      imageSrc = meta.image ? new URL(meta.image, base).href : null
    } catch {}
    const image = imageSrc && /^https:/.test(imageSrc) ? imageSrc : null
    return {
      kind: 'site',
      url,
      host: new URL(base).hostname.replace(/^www\./, ''),
      siteName: meta.siteName,
      title,
      description: meta.description,
      image,
    }
  })
}

/** Preview data for a post's links, keyed by `linkKey`; links that fail to load are left out. */
export async function getLinkPreviews(refs: LinkRef[]): Promise<Record<string, PreviewData>> {
  const load = (ref: LinkRef): Promise<PreviewData | null> => {
    switch (ref.kind) {
      case 'repo':
        return getRepo(ref.owner, ref.repo)
      case 'pr':
        return getPr(ref.owner, ref.repo, ref.number)
      case 'gh-user':
        return getUser(ref.login)
      case 'x':
        return getXProfile(ref.handle)
      case 'site':
        return getSitePreview(ref.url)
    }
  }
  const entries = await Promise.all(refs.map(async (ref) => [linkKey(ref), await load(ref)] as const))
  return Object.fromEntries(entries.filter((e): e is readonly [string, PreviewData] => e[1] != null))
}

async function readCapped(res: Response, max: number): Promise<string> {
  if (!res.body) return res.text()
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let html = ''
  while (html.length < max) {
    const { done, value } = await reader.read()
    if (done) break
    html += decoder.decode(value, { stream: true })
    if (/<\/head>/i.test(html)) break
  }
  reader.cancel().catch(() => {})
  return html
}

/** OG / Twitter / plain meta from a page's <head>, decoded and whitespace-collapsed. */
export function parseMeta(html: string): {
  title: string | null
  description: string | null
  siteName: string | null
  image: string | null
} {
  const head = html.split(/<\/head>/i)[0]
  const tags = new Map<string, string>()
  for (const [tag] of head.matchAll(/<meta\b[^>]*>/gi)) {
    const attrs = new Map<string, string>()
    for (const m of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) {
      attrs.set(m[1].toLowerCase(), m[2] ?? m[3] ?? m[4] ?? '')
    }
    const name = (attrs.get('property') ?? attrs.get('name'))?.toLowerCase()
    const content = attrs.get('content')
    if (name && content && !tags.has(name)) tags.set(name, clean(content))
  }
  const titleTag = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(head)?.[1]
  const pick = (...keys: (string | undefined)[]) => keys.find((v) => v && v.length > 0) ?? null
  return {
    title: pick(tags.get('og:title'), tags.get('twitter:title'), titleTag ? clean(titleTag) : undefined),
    description: pick(tags.get('og:description'), tags.get('twitter:description'), tags.get('description')),
    siteName: pick(tags.get('og:site_name'), tags.get('application-name')),
    image: pick(tags.get('og:image:secure_url'), tags.get('og:image'), tags.get('og:image:url'), tags.get('twitter:image'), tags.get('twitter:image:src')),
  }
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" }

function clean(s: string): string {
  return s
    .replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e: string) => {
      if (e[0] === '#') {
        const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
        return code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m
      }
      return ENTITIES[e.toLowerCase()] ?? m
    })
    .replace(/\s+/g, ' ')
    .trim()
}
