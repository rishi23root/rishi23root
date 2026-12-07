import assert from 'node:assert'
import { createRequire } from 'node:module'
import { safeJson } from '../src/lib/safeJson'
import { findGithubRefs, parseGithubUrl, refKey } from '../src/lib/githubRefs'
import { excerpt } from '../src/lib/github'
import { findLinkRefs, linkKey, parseLink } from '../src/lib/linkRefs'
import { parseMeta } from '../src/lib/linkPreview'
import { publicImageSize, sniff } from '../src/lib/imageSize'
import { externalLinkAttrs, isExternalHref } from '../src/lib/links'
import { rehypeExternalLinks } from '../src/lib/rehypeExternalLinks'
import { rehypePublicImageSize } from '../src/lib/rehypePublicImageSize'
import { score } from '../src/components/command-palette/palette'
import { advanceMood, createMoodCycle, MOOD_CYCLE_KEY, peekNextMood, showMood } from '../src/components/moods/cycle'
import { firstMoodPreloadScript } from '../src/components/moods/preload'
import { computePageTags, latestPostChange, resolveRelatedProjects, selectRelatedPosts } from '../src/lib/postsLogic'
import { projectHref, type Project } from '../src/lib/site'
import siteContent from '../../content/site.json'
import { existsSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { initSocialsMenu } from '../src/scripts/socials-menu'

// 7. safeJson escapes `<` against </script> breakout and handles undefined
const escaped = safeJson({ html: '</script><!--x' })
assert.ok(!escaped.includes('<'))
assert.deepStrictEqual(JSON.parse(escaped), { html: '</script><!--x' })
assert.strictEqual(safeJson(undefined), 'null')

// 8. githubRefs strips fences, inline code, comments, and trailing punctuation
const refs = findGithubRefs(
  [
    '<!-- https://github.com/a/ignored-html -->',
    '{/* https://github.com/a/ignored-mdx */}',
    '```ts\nhttps://github.com/a/ignored-fence\n```',
    '~~~\nhttps://github.com/a/ignored-tilde\n~~~',
    'Inline `https://github.com/a/ignored-inline` stays out.',
    'Use `<!-- recent_posts_inject -->` from https://github.com/rishi23root/rishi23root and `<!-- toolbox_inject -->`.',
    'See https://github.com/rishi23root/pyblink. and https://github.com/rishi23root/rishi23root/pull/21/files).',
    'Ignored https://github.com/orgs/something',
  ].join('\n'),
)
assert.deepStrictEqual(refs.map(refKey), ['rishi23root/rishi23root', 'rishi23root/pyblink', 'rishi23root/rishi23root#21'])
assert.strictEqual(parseGithubUrl('https://github.com/features/actions'), null)

// 8b. linkRefs: GitHub profiles, X profiles and websites; skips self, local hosts, files and code
const linkRefs = findLinkRefs(
  [
    'Profiles: https://github.com/rishi23root, [Theo](https://x.com/theo), https://twitter.com/pingdotgg/.',
    'Sites: [T3 Code](https://t3.codes), https://www.example.org/docs/?a=1 and https://rishi23root.in/writing/x.',
    'Skipped: https://github.com/features, https://x.com/home, https://claude.ai/install.sh, http://127.0.0.1:3773, https://homeserver.local',
    '`https://ignored.example.com` stays out. Repo https://github.com/rishi23root/pyblink keeps its key.',
  ].join('\n'),
  'https://rishi23root.in',
)
assert.deepStrictEqual(linkRefs.map(linkKey), [
  'gh:rishi23root',
  'x:theo',
  'x:pingdotgg',
  'site:t3.codes/',
  'site:example.org/docs?a=1',
  'rishi23root/pyblink',
])
assert.strictEqual(parseLink('https://x.com/theo/status/1'), null)
assert.strictEqual(parseLink('mailto:a@b.co'), null)
assert.deepStrictEqual(parseLink('https://www.example.org:8443/docs/'), { kind: 'site', url: 'https://www.example.org:8443/docs' })
assert.strictEqual(parseMeta('<head><meta property="og:title" content="Bad &#9999999; ok"></head>').title, 'Bad &#9999999; ok')
assert.deepStrictEqual(
  parseMeta(
    '<head><title>Fallback</title><meta content="OG &amp; title" property="og:title"><meta name=description content=\'One  line &#8212; ok\'></head><body><meta property="og:title" content="late">',
  ),
  { title: 'OG & title', description: 'One line — ok', siteName: null, image: null },
)

// 9. github.ts excerpt skips dividers/blockquotes, preserves generics in backticks, truncates spaceless strings
assert.strictEqual(
  excerpt('---\n\n> [!NOTE]\n> Meta\n\nReturn `Promise<RepoData | null>` from cache.'),
  'Return Promise<RepoData | null> from cache.',
)
const spaceless = 'a'.repeat(200)
assert.strictEqual(excerpt(spaceless, 50), 'a'.repeat(50) + '…')

// 10. imageSize & rehypePublicImageSize: real PNG/WebP, padded JPEG, traversal guard, MDX & HAST attributes
assert.deepStrictEqual(publicImageSize('/og-default.png?v=1#top'), { width: 1200, height: 630 })
assert.deepStrictEqual(publicImageSize('/mood/cyclist.webp'), { width: 720, height: 1280 })
assert.strictEqual(publicImageSize('/../package.json'), undefined)
assert.strictEqual(publicImageSize('/%2e%2e/package.json'), undefined)
assert.strictEqual(publicImageSize('/%ZZ'), undefined)
const paddedJpeg = Buffer.from([
  0xff, 0xd8, // SOI
  0xff, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, // APP0 with repeated 0xFF padding
  0xff, 0xc0, 0x00, 0x0b, 0x08, 0x01, 0xe0, 0x02, 0x80, 0x03, 0x01, 0x11, 0x00, // SOF0 640x480
  0xff, 0xd9,
])
assert.deepStrictEqual(sniff(paddedJpeg), { width: 640, height: 480 })

const mdxTree = {
  type: 'root',
  children: [
    {
      type: 'mdxJsxFlowElement',
      name: 'img',
      attributes: [{ type: 'mdxJsxAttribute', name: 'src', value: '/og-default.png' }],
    },
    {
      type: 'mdxJsxFlowElement',
      name: 'img',
      attributes: [
        { type: 'mdxJsxAttribute', name: 'src', value: '/og-default.png' },
        {
          type: 'mdxJsxAttribute',
          name: 'width',
          value: { type: 'mdxJsxAttributeValueExpression', value: '400' },
        },
      ],
    },
    {
      type: 'element',
      tagName: 'img',
      properties: { src: '/og-default.png' },
    },
  ],
}
rehypePublicImageSize()(mdxTree)
assert.deepStrictEqual(mdxTree.children[0].attributes, [
  { type: 'mdxJsxAttribute', name: 'src', value: '/og-default.png' },
  { type: 'mdxJsxAttribute', name: 'width', value: '1200' },
  { type: 'mdxJsxAttribute', name: 'height', value: '630' },
])
assert.strictEqual(mdxTree.children[1].attributes?.length, 2)
assert.deepStrictEqual(mdxTree.children[2].properties, {
  src: '/og-default.png',
  width: 1200,
  height: 630,
})

// 11. palette.ts score ranks prefix > late substring (>50 chars) > subsequence > miss
const longTitle = 'a'.repeat(60) + 'target'
assert.strictEqual(score('target item', 'target'), 100)
assert.ok(score(longTitle, 'target') > 50)
assert.strictEqual(score('writing', 'wtg'), 20)
assert.strictEqual(score('home', 'zzz'), 0)

// 12. cycle.ts: listed order, wrap, resume (current and old shuffled state), removed mood
const stored = new Map<string, string>()
const storage = {
  getItem: (k: string) => stored.get(k) ?? null,
  setItem: (k: string, v: string) => void stored.set(k, v),
}
Object.assign(globalThis, { window: { localStorage: storage } })
const cycle = createMoodCycle('test-cycle')
const ids = ['a', 'b', 'c']
const load = (list = ids) => cycle.advance(list, cycle.read())
assert.deepStrictEqual([load(), load(), load(), load()], ['a', 'b', 'c', 'a'])
stored.set('test-cycle', JSON.stringify({ order: ['c', 'a', 'b'], index: 1 }))
assert.strictEqual(load(), 'b', 'old shuffled state resumes at the listed successor')
assert.strictEqual(load(['a', 'c']), 'a', 'saved mood no longer listed: start from the first')
stored.set('test-cycle', 'not json')
assert.strictEqual(load(), 'a')

// 12b. the plate's side: Next walks from the mood on screen, and the peek matches it
const slots = ids.map((id) => ({ id }))
showMood('b')
for (const expected of ['c', 'a', 'b']) {
  assert.strictEqual(peekNextMood(slots), expected)
  stored.clear() // another tab's writes do not move this page's place
  assert.strictEqual(advanceMood(slots), expected)
}
Reflect.deleteProperty(globalThis, 'window')

// 13. socials-menu.ts DOM state machine (pin, null-relatedTarget focusout, panel mousedown, Escape)
const require = createRequire(import.meta.url)
const { JSDOM } = require('jsdom') as {
  JSDOM: new (html: string, opts?: { url?: string }) => { window: Window & typeof globalThis & { close(): void } }
}
const dom = new JSDOM(
  `<div data-socials-menu>
    <button class="socials-menu-trigger" type="button" aria-expanded="false"><span>@</span></button>
    <div class="socials-menu-panel" role="menu" hidden>
      <a role="menuitem" href="mailto:test@example.com">Email</a>
      <a role="menuitem" href="https://github.com/rishi23root">GitHub</a>
    </div>
  </div>`,
  { url: 'https://rishi23root.in/' },
)
dom.window.matchMedia = (query: string) => ({ matches: query.includes('reduce') }) as unknown as MediaQueryList
const prevGlobals = {
  window: globalThis.window,
  document: globalThis.document,
  Node: globalThis.Node,
  HTMLElement: globalThis.HTMLElement,
}
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  Node: dom.window.Node,
  HTMLElement: dom.window.HTMLElement,
})
try {
  const menuRoot = dom.window.document.querySelector<HTMLElement>('[data-socials-menu]')!
  const trigger = menuRoot.querySelector<HTMLButtonElement>('.socials-menu-trigger')!
  const panel = menuRoot.querySelector<HTMLElement>('.socials-menu-panel')!
  const firstItem = panel.querySelector<HTMLAnchorElement>('[role="menuitem"]')!
  initSocialsMenu(menuRoot)

  trigger.click()
  assert.strictEqual(trigger.getAttribute('aria-expanded'), 'true')
  assert.ok(trigger.hasAttribute('data-pinned'))
  assert.strictEqual(panel.hidden, false)
  assert.strictEqual(dom.window.document.activeElement, firstItem)

  menuRoot.dispatchEvent(new dom.window.FocusEvent('focusout', { bubbles: true, relatedTarget: null }))
  assert.strictEqual(trigger.getAttribute('aria-expanded'), 'true')
  assert.strictEqual(panel.inert, false)

  const panelDown = new dom.window.MouseEvent('mousedown', { bubbles: true, cancelable: true })
  panel.dispatchEvent(panelDown)
  assert.strictEqual(panelDown.defaultPrevented, true)

  trigger.click()
  assert.strictEqual(trigger.getAttribute('aria-expanded'), 'false')
  assert.ok(!trigger.hasAttribute('data-pinned'))

  trigger.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }))
  assert.strictEqual(trigger.getAttribute('aria-expanded'), 'true')
  dom.window.document.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
  assert.strictEqual(trigger.getAttribute('aria-expanded'), 'false')
  assert.strictEqual(dom.window.document.activeElement, trigger)
} finally {
  dom.window.close()
  Object.assign(globalThis, prevGlobals)
}

// 14. links.ts + rehypeExternalLinks: external links open in new tab; internal/mailto/explicit targets stay intact
assert.strictEqual(isExternalHref('https://t3.codes'), true)
assert.strictEqual(isExternalHref('  HTTP://example.com/path '), true)
assert.strictEqual(isExternalHref('//x.com/theo'), true)
assert.strictEqual(isExternalHref('https://rishi23root.in/writing/how-this-site-works/'), false)
assert.strictEqual(isExternalHref('/writing/how-this-site-works/'), false)
assert.strictEqual(isExternalHref('#faq'), false)
assert.strictEqual(isExternalHref('?mood=cyclist'), false)
assert.strictEqual(isExternalHref('mailto:hi@rishi23root.in'), false)
assert.strictEqual(isExternalHref('tel:+15551234567'), false)
assert.strictEqual(isExternalHref('javascript:void(0)'), false)
assert.strictEqual(isExternalHref(''), false)
assert.strictEqual(isExternalHref(undefined), false)
assert.deepStrictEqual(externalLinkAttrs('https://t3.codes'), {
  target: '_blank',
  rel: 'noopener noreferrer',
})
assert.deepStrictEqual(externalLinkAttrs('/writing/'), {})
assert.deepStrictEqual(externalLinkAttrs('mailto:hi@rishi23root.in'), {})

const linksTree = {
  type: 'root',
  children: [
    {
      type: 'element',
      tagName: 'a',
      properties: { href: 'https://t3.codes' },
    },
    {
      type: 'element',
      tagName: 'a',
      properties: { href: 'https://x.com/theo', rel: ['nofollow'] },
    },
    {
      type: 'element',
      tagName: 'a',
      properties: { href: 'https://x.com/pingdotgg', target: '_self' },
    },
    {
      type: 'element',
      tagName: 'a',
      properties: { href: '/writing/how-this-site-works/' },
    },
    {
      type: 'element',
      tagName: 'a',
      properties: { href: 'https://rishi23root.in/projects/' },
    },
    {
      type: 'element',
      tagName: 'a',
      properties: { href: 'mailto:hi@rishi23root.in' },
    },
    {
      type: 'mdxJsxTextElement',
      name: 'a',
      attributes: [{ type: 'mdxJsxAttribute', name: 'href', value: 'https://x.com/theo' }],
    },
    {
      type: 'mdxJsxFlowElement',
      name: 'a',
      attributes: [
        { type: 'mdxJsxAttribute', name: 'href', value: 'https://x.com/pingdotgg' },
        { type: 'mdxJsxAttribute', name: 'rel', value: 'ugc' },
      ],
    },
    {
      type: 'mdxJsxTextElement',
      name: 'a',
      attributes: [
        { type: 'mdxJsxAttribute', name: 'href', value: 'https://example.com' },
        { type: 'mdxJsxAttribute', name: 'target', value: '_self' },
      ],
    },
    {
      type: 'mdxJsxTextElement',
      name: 'a',
      attributes: [
        {
          type: 'mdxJsxAttribute',
          name: 'href',
          value: { type: 'mdxJsxAttributeValueExpression', value: 'someUrl' },
        },
      ],
    },
  ],
}
rehypeExternalLinks()(linksTree)
assert.deepStrictEqual(linksTree.children[0].properties, {
  href: 'https://t3.codes',
  target: '_blank',
  rel: 'noopener noreferrer',
})
assert.deepStrictEqual(linksTree.children[1].properties, {
  href: 'https://x.com/theo',
  target: '_blank',
  rel: 'nofollow noopener noreferrer',
})
assert.deepStrictEqual(linksTree.children[2].properties, {
  href: 'https://x.com/pingdotgg',
  target: '_self',
})
assert.deepStrictEqual(linksTree.children[3].properties, { href: '/writing/how-this-site-works/' })
assert.deepStrictEqual(linksTree.children[4].properties, { href: 'https://rishi23root.in/projects/' })
assert.deepStrictEqual(linksTree.children[5].properties, { href: 'mailto:hi@rishi23root.in' })
assert.deepStrictEqual(linksTree.children[6].attributes, [
  { type: 'mdxJsxAttribute', name: 'href', value: 'https://x.com/theo' },
  { type: 'mdxJsxAttribute', name: 'target', value: '_blank' },
  { type: 'mdxJsxAttribute', name: 'rel', value: 'noopener noreferrer' },
])
assert.deepStrictEqual(linksTree.children[7].attributes, [
  { type: 'mdxJsxAttribute', name: 'href', value: 'https://x.com/pingdotgg' },
  { type: 'mdxJsxAttribute', name: 'rel', value: 'ugc noopener noreferrer' },
  { type: 'mdxJsxAttribute', name: 'target', value: '_blank' },
])
assert.deepStrictEqual(linksTree.children[8].attributes, [
  { type: 'mdxJsxAttribute', name: 'href', value: 'https://example.com' },
  { type: 'mdxJsxAttribute', name: 'target', value: '_self' },
])
assert.strictEqual(linksTree.children[9].attributes?.length, 1)

// 14. mood stills: each AVIF keeps its WebP fallback and is at least 30% smaller
const publicSize = (src: string) => statSync(new URL(`../public${src}`, import.meta.url)).size
const moodSlots: { id: string; src: string; avif?: string }[] = siteContent.moods
assert.ok(moodSlots.some((m) => m.avif))
for (const mood of moodSlots) {
  assert.match(mood.src, /\.webp$/)
  if (!mood.avif) continue
  assert.match(mood.avif, /\.avif$/)
  assert.ok(publicSize(mood.avif) <= publicSize(mood.src) * 0.7, `${mood.id}: AVIF not 30% smaller`)
}

/** tsx wraps nested functions in `__name` (esbuild keepNames); the Astro build does not. */
const headScript = (slots: Parameters<typeof firstMoodPreloadScript>[0]) =>
  `var __name = (fn) => fn;${firstMoodPreloadScript(slots)}`

// 15. preload.ts: the head preload asks for the AVIF when there is one, else the WebP
for (const mood of moodSlots) {
  const page = new JSDOM('<!doctype html><head></head>', { url: `https://example.com/#mood=${mood.id}` })
  const win = page.window
  new Function('window', 'document', headScript(moodSlots))(
    { matchMedia: () => ({ matches: true }), location: win.location, localStorage: win.localStorage },
    win.document,
  )
  const links = win.document.head.querySelectorAll('link[rel="preload"]')
  assert.strictEqual(links.length, 1)
  assert.strictEqual(links[0].getAttribute('href'), mood.avif ?? mood.src)
  assert.strictEqual(links[0].getAttribute('type'), mood.avif ? 'image/avif' : 'image/webp')
  win.close()
}

// 16. preload.ts: seven loads follow site.json order, the eighth wraps; `#mood=` (or the older `?mood=`) is remembered
{
  const home = new JSDOM('<!doctype html><head></head>', { url: 'https://example.com/' })
  const run = (search = '', hash = '') => {
    const win: { __heroMoodFirst?: string } & Record<string, unknown> = {
      matchMedia: () => ({ matches: true }),
      location: { search, hash },
      localStorage: home.window.localStorage,
    }
    new Function('window', 'document', headScript(moodSlots))(win, home.window.document)
    return win.__heroMoodFirst
  }
  const listed = moodSlots.map((m) => m.id)
  assert.deepStrictEqual(Array.from({ length: 8 }, () => run()), [...listed, listed[0]])
  home.window.localStorage.setItem(MOOD_CYCLE_KEY, JSON.stringify({ order: [...listed].reverse(), index: 2 }))
  const saw = [...listed].reverse()[2]
  assert.strictEqual(run(), listed[(listed.indexOf(saw) + 1) % listed.length])
  assert.strictEqual(run('?mood=tennis'), 'tennis')
  assert.strictEqual(run('', '#mood=park'), 'park')
  assert.strictEqual(run('?mood=tennis'), 'tennis')
  assert.strictEqual(run(), listed[(listed.indexOf('tennis') + 1) % listed.length])
  home.window.close()
}

// 17. postsLogic.ts: tag threshold, draft exclusion, Related posts cap (<=3), and unknown project guard (#171)
{
  const makePost = (slug: string, date: string, tags: string[], draft = false) => ({
    id: `${slug}.mdx`,
    data: { slug, date: new Date(date), draft, tags },
  })
  const posts = [
    makePost('p1', '2026-11-01', ['meta', 'astro', 'solo']),
    makePost('p2', '2026-11-02', ['meta', 'astro']),
    makePost('p3', '2026-11-03', ['meta']),
    makePost('p4', '2026-11-04', ['meta']),
    makePost('p5', '2026-11-05', ['meta']),
    makePost('draft-a', '2026-11-06', ['meta', 'solo', 'draft-only'], true),
    makePost('draft-b', '2026-11-07', ['draft-only'], true),
  ]

  // Only tags on >= 2 published posts qualify; drafts never count.
  assert.deepStrictEqual([...computePageTags(posts)].sort(), ['astro', 'meta'])

  // At most 3 published posts sharing tags: most shared tags first, then newest; drafts excluded.
  assert.deepStrictEqual(
    selectRelatedPosts(posts[0], posts).map((p) => p.data.slug),
    ['p2', 'p5', 'p4'],
  )
  assert.deepStrictEqual(selectRelatedPosts(makePost('untagged', '2026-11-10', ['none']), posts), [])

  // Named projects resolve to page href when slug exists, else external URL; unknown throws.
  const projects: Project[] = [
    { title: 'ccserver', url: 'https://github.com/rishi23root/ccserver', slug: 'ccserver' },
    { title: 'Manga Recap', url: 'https://github.com/rishi23root/comic-to-video' },
  ]
  assert.deepStrictEqual(
    resolveRelatedProjects('p1', ['ccserver', 'manga-recap', 'ccserver'], projects).map(projectHref),
    ['/projects/ccserver/', 'https://github.com/rishi23root/comic-to-video'],
  )
  assert.throws(
    () => resolveRelatedProjects('p1', ['does-not-exist'], projects),
    /names unknown project "does-not-exist"/,
  )
}

// 18. github.com site pages are never a repo or a profile, in either parser
for (const url of ['https://github.com/trending/typescript', 'https://github.com/search/advanced', 'https://github.com/orgs/x']) {
  assert.strictEqual(parseGithubUrl(url), null, `${url} is not a repo`)
  assert.strictEqual(parseLink(url), null, `${url} gets no preview`)
}
assert.strictEqual(parseLink('https://github.com/trending'), null)

// 19. latestPostChange: an updated older post wins; no posts gives no date
assert.strictEqual(
  latestPostChange([
    { date: new Date('2026-11-28'), updated: undefined },
    { date: new Date('2026-11-14'), updated: '2026-12-05' },
  ])?.toISOString(),
  '2026-12-05T00:00:00.000Z',
)
assert.strictEqual(latestPostChange([]), undefined)

// 20. post share images live in content/posts/<slug>/og.png, never in web/public
{
  const publicWriting = fileURLToPath(new URL('../public/writing', import.meta.url))
  const strays = existsSync(publicWriting)
    ? readdirSync(publicWriting).filter((slug) => existsSync(join(publicWriting, slug, 'og.png')))
    : []
  assert.deepStrictEqual(strays, [], 'move og.png to content/posts/<slug>/og.png')
}

console.log('web.test.ts: all assertions passed')
