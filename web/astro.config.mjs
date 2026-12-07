import { defineConfig } from 'astro/config'
import { unified } from '@astrojs/markdown-remark'
import { rehypeExternalLinks } from './src/lib/rehypeExternalLinks.ts'
import { rehypePublicImageSize } from './src/lib/rehypePublicImageSize.ts'
import { rehypeTableLabels } from './src/lib/rehypeTableLabels.ts'
import mdx from '@astrojs/mdx'
import sitemap from '@astrojs/sitemap'
import { readdirSync, readFileSync } from 'node:fs'
import { latestPostChange } from './src/lib/postsLogic.ts'
import { excalidrawBake } from './scripts/excalidraw-integration.mjs'

const SITE_URL = 'https://rishi23root.in'

const posts = readdirSync(new URL('../content/posts/', import.meta.url))
  .filter((file) => /\.mdx?$/.test(file))
  .map((file) => {
    const source = readFileSync(new URL(`../content/posts/${file}`, import.meta.url), 'utf8')
    const frontmatter = source.match(/^---\s*\n([\s\S]*?)\n---/)?.[1] ?? ''
    const field = (name) =>
      frontmatter.match(new RegExp(`^${name}:\\s*([^\\n]+)`, 'm'))?.[1].trim().replace(/^['"]|['"]$/g, '')
    if (field('draft') === 'true') return null
    return { slug: field('slug'), date: new Date(field('date')), updated: field('updated') }
  })
  .filter(Boolean)
const postDates = new Map(posts.map((post) => [post.slug, new Date(post.updated ?? post.date)]))
// Home and /writing/ list every post, so they change when any post does.
const latestPostDate = latestPostChange(posts)

// Astro's 'hover' strategy has no touch listener, so phones need their own.
const prefetchOnTouch = {
  name: 'prefetch-on-touch',
  hooks: {
    'astro:config:setup': ({ injectScript }) => {
      injectScript(
        'page',
        `import { prefetch } from 'astro:prefetch'
document.addEventListener('touchstart', (e) => {
  const a = e.target.closest?.('a[href]:not([data-astro-prefetch="false"])')
  if (a) prefetch(a.href)
}, { passive: true })`,
      )
    },
  },
}

export default defineConfig({
  site: SITE_URL,
  output: 'static',
  trailingSlash: 'always',
  server: { host: '0.0.0.0' },
  // Fetch a same-site page while the pointer is on its link (touchstart on
  // phones, below), so the click lands on a cached document.
  prefetch: { prefetchAll: true, defaultStrategy: 'hover' },
  integrations: [
    prefetchOnTouch,
    excalidrawBake(),
    mdx(),
    sitemap({
      serialize(item) {
        const { pathname } = new URL(item.url)
        const slug = pathname.match(/^\/writing\/([^/]+)\/$/)?.[1]
        const lastmod = slug
          ? postDates.get(slug)
          : pathname === '/' || pathname === '/writing/'
            ? latestPostDate
            : undefined
        return lastmod ? { ...item, lastmod } : item
      },
      filter: (page) => {
        try {
          const { pathname } = new URL(page)
          if (pathname === '/mood' || pathname.startsWith('/mood/')) return false
          if (pathname === '/blog' || pathname.startsWith('/blog/')) return false
          // Category listings repeat /projects/ cards; they are noindex, follow.
          if (pathname.startsWith('/projects/type/')) return false
          if (pathname === '/404' || pathname === '/404/' || pathname === '/404.html') return false
          return true
        } catch {
          return true
        }
      },
    }),
  ],
  // Index redirect; per-slug redirects live in pages/blog/[slug].astro
  redirects: {
    '/blog': '/writing/',
    '/writing/on-shared-content': '/writing/how-this-site-works/',
  },
  markdown: {
    // Dual themes, no default colour: global.css picks --shiki-dark/--shiki-light
    // from html[data-theme] and paints the block with the site's --frame-bg.
    shikiConfig: {
      themes: { light: 'github-light', dark: 'github-dark-dimmed' },
      defaultColor: false,
    },
    processor: unified({
      rehypePlugins: [
        rehypePublicImageSize,
        rehypeTableLabels,
        [rehypeExternalLinks, { siteUrl: SITE_URL }],
      ],
    }),
  },
})
