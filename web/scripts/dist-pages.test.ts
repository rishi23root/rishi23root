// Built-site regression checks for project pages (#162), /about/ (#164), and tags + Related (#171).
import assert from 'node:assert'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
// @ts-expect-error jsdom ships no types
import { JSDOM } from 'jsdom'
import {
  absoluteUrl,
  getOrderedProjects,
  projectHref,
  projectPath,
  site,
} from '../src/lib/site'
import {
  computePageTags,
  resolveRelatedProjects,
  selectRelatedPosts,
  type TagPostLike,
  latestPostChange,
} from '../src/lib/postsLogic'

type JsonLdNode = Record<string, unknown>

function parseJsonLd(doc: Document): JsonLdNode[] {
  const nodes: JsonLdNode[] = []
  for (const script of doc.querySelectorAll('script[type="application/ld+json"]')) {
    const parsed = JSON.parse(script.textContent ?? 'null')
    if (Array.isArray(parsed)) nodes.push(...(parsed as JsonLdNode[]))
    else if (parsed && typeof parsed === 'object') nodes.push(parsed as JsonLdNode)
  }
  return nodes
}

function parseListValue(raw: string): string[] {
  const trimmed = raw.trim()
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    return trimmed
      .slice(1, -1)
      .split(',')
      .map((item) => item.trim().replace(/^["']|["']$/g, ''))
      .filter(Boolean)
  }
  return trimmed ? [trimmed.replace(/^["']|["']$/g, '')] : []
}

function loadContentPosts(postsDir: string): TagPostLike[] {
  const files = readdirSync(postsDir)
    .filter((f) => f.endsWith('.mdx') || f.endsWith('.md'))
    .sort()
  return files.map((file) => {
    const text = readFileSync(join(postsDir, file), 'utf8')
    const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---/)
    assert.ok(match, `${file}: missing frontmatter`)
    const fm = match[1]
    const field = (name: string) => fm.match(new RegExp(`^${name}:\\s*(.+)$`, 'm'))?.[1]?.trim()
    const slug = field('slug')?.replace(/^["']|["']$/g, '') ?? ''
    const dateRaw = field('date')?.replace(/^["']|["']$/g, '') ?? ''
    const draft = /^true$/i.test(field('draft') ?? '')
    const tags = parseListValue(field('tags') ?? '')
    const projects = parseListValue(field('projects') ?? '')
    return {
      id: file,
      data: {
        slug,
        date: new Date(dateRaw),
        draft,
        tags,
        projects,
      },
    }
  })
}

const dist = fileURLToPath(new URL('../dist', import.meta.url))
if (!existsSync(dist)) {
  assert.ok(!process.env.CI, 'web/dist is missing: run `npm run build:web` before `npm test`')
  console.log('dist-pages.test.ts: web/dist is missing, built pages not checked (run `npm run build:web` first)')
  process.exit(0)
}

const readDist = (rel: string) => {
  const full = join(dist, rel)
  assert.ok(existsSync(full), `expected built file ${rel}`)
  return readFileSync(full, 'utf8')
}
const domOf = (rel: string): Document => new JSDOM(readDist(rel)).window.document

const sitemap = readDist('sitemap-0.xml')
const llms = readDist('llms.txt')
const postsDir = fileURLToPath(new URL('../../content/posts', import.meta.url))
const allPosts = loadContentPosts(postsDir)
const publishedPosts = allPosts.filter((p) => !p.data.draft)
const draftPosts = allPosts.filter((p) => p.data.draft)

// --- #164: /about/ page and post author links ---
{
  const aboutDoc = domOf('about/index.html')
  const aboutLd = parseJsonLd(aboutDoc)
  const profilePage = aboutLd.find((n) => n['@type'] === 'ProfilePage')
  assert.ok(profilePage, '/about/ must emit ProfilePage JSON-LD')
  assert.strictEqual(
    (profilePage.mainEntity as JsonLdNode | undefined)?.['@id'],
    `${site.siteUrl}/#person`,
    '/about/ ProfilePage.mainEntity must point at #person',
  )
  assert.ok(
    aboutLd.some((n) => n['@type'] === 'Person' && n['@id'] === `${site.siteUrl}/#person`),
    '/about/ must emit Person JSON-LD with @id #person',
  )

  const homeLd = parseJsonLd(domOf('index.html'))
  assert.ok(
    !homeLd.some((n) => n['@type'] === 'ProfilePage'),
    'home page must not emit ProfilePage JSON-LD',
  )

  const aboutUrl = absoluteUrl('/about/')
  assert.ok(sitemap.includes(`<loc>${aboutUrl}</loc>`), 'sitemap must include /about/')
  assert.ok(llms.includes(aboutUrl), 'llms.txt must include /about/')

  for (const post of publishedPosts) {
    const rel = `writing/${post.data.slug}/index.html`
    const doc = domOf(rel)
    const authorLink = doc.querySelector('.post-meta a[rel="author"]')
    assert.ok(authorLink, `${rel}: missing .post-meta a[rel="author"]`)
    assert.strictEqual(authorLink.getAttribute('href'), '/about/', `${rel}: author link must point to /about/`)

    const blogPosting = parseJsonLd(doc).find((n) => n['@type'] === 'BlogPosting')
    assert.ok(blogPosting, `${rel}: missing BlogPosting JSON-LD`)
    assert.strictEqual(
      (blogPosting.author as JsonLdNode | undefined)?.url,
      aboutUrl,
      `${rel}: BlogPosting.author.url must be ${aboutUrl}`,
    )
  }
}

// --- #162: project pages, card links, JSON-LD authorship, llms.txt ---
{
  const projects = getOrderedProjects()
  const projectPages = projects.filter((p) => p.slug)
  assert.ok(projectPages.length >= 1, 'expected at least one project with a slug')

  const projectsIndexDoc = domOf('projects/index.html')
  const projectsIndexHrefs = new Set(
    [...projectsIndexDoc.querySelectorAll('a[href]')].map((a) => a.getAttribute('href')),
  )

  assert.ok(llms.includes('## Project pages'), 'llms.txt must include "## Project pages"')

  for (const project of projectPages) {
    const slug = project.slug!
    const path = projectPath(slug)
    const rel = `projects/${slug}/index.html`
    const url = absoluteUrl(path)

    assert.ok(
      projectsIndexHrefs.has(path),
      `/projects/ must link to ${path} for project "${project.title}"`,
    )
    assert.ok(sitemap.includes(`<loc>${url}</loc>`), `sitemap must include ${url}`)
    assert.ok(
      llms.includes(`- ${project.title}: `) && llms.includes(`(${url})`),
      `llms.txt must list project page "${project.title}" with ${url}`,
    )

    const doc = domOf(rel)
    const ld = parseJsonLd(doc)
    const expectedType = project.repo ? 'SoftwareSourceCode' : 'CreativeWork'
    const main = ld.find((n) => n['@type'] === expectedType)
    assert.ok(main, `${rel}: missing ${expectedType} JSON-LD`)
    if (project.role === 'Author') {
      assert.ok(main.author, `${rel}: Author role must emit author in JSON-LD`)
      assert.strictEqual(main.contributor, undefined, `${rel}: Author role must not emit contributor`)
    } else {
      assert.ok(main.contributor, `${rel}: non-Author role must emit contributor in JSON-LD`)
      assert.strictEqual(main.author, undefined, `${rel}: non-Author role must not emit author`)
    }
    assert.ok(
      ld.some((n) => n['@type'] === 'BreadcrumbList'),
      `${rel}: missing BreadcrumbList JSON-LD`,
    )
  }
}

// --- #171: tag pages, tag chips, draft exclusion, and Related block ---
{
  const pageTags = computePageTags(publishedPosts)
  const tagCounts = new Map<string, number>()
  for (const post of publishedPosts) {
    for (const tag of post.data.tags) tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1)
  }

  // Drafts never appear in dist writing pages, sitemap, or llms.txt.
  for (const draft of draftPosts) {
    const slug = draft.data.slug
    assert.ok(!existsSync(join(dist, 'writing', slug, 'index.html')), `draft ${slug} must not be built`)
    assert.ok(!sitemap.includes(`/writing/${slug}/`), `draft ${slug} must not be in sitemap`)
    assert.ok(!llms.includes(`/writing/${slug}/`), `draft ${slug} must not be in llms.txt`)
  }

  // Tags on >= 2 published posts have a page with BreadcrumbList JSON-LD and are in sitemap + llms.txt.
  for (const tag of pageTags) {
    const rel = `writing/tags/${tag}/index.html`
    const url = absoluteUrl(`/writing/tags/${tag}/`)
    const doc = domOf(rel)
    const ld = parseJsonLd(doc)
    const crumb = ld.find((n) => n['@type'] === 'BreadcrumbList')
    assert.ok(crumb, `${rel}: missing BreadcrumbList JSON-LD`)
    const items = crumb.itemListElement as JsonLdNode[]
    assert.strictEqual(items[items.length - 1]?.item, url, `${rel}: BreadcrumbList last item must be ${url}`)
    assert.ok(sitemap.includes(`<loc>${url}</loc>`), `sitemap must include ${url}`)
    assert.ok(llms.includes(url), `llms.txt must include ${url}`)

    const tagHrefs = [...doc.querySelectorAll('a[href]')].map((a) => a.getAttribute('href') ?? '')
    for (const draft of draftPosts) {
      assert.ok(
        !tagHrefs.some((h) => h.includes(`/writing/${draft.data.slug}/`)),
        `${rel}: must not link to draft ${draft.data.slug}`,
      )
    }
  }

  // Tags on only 1 published post have no page and are not in the sitemap.
  for (const [tag, count] of tagCounts) {
    if (count >= 2) continue
    assert.ok(!existsSync(join(dist, 'writing', 'tags', tag, 'index.html')), `tag "${tag}" (count ${count}) must not have a page`)
    assert.ok(!sitemap.includes(`/writing/tags/${tag}/`), `tag "${tag}" (count ${count}) must not be in sitemap`)
  }

  // Each published post: tag chips (linked iff pageTags.has(tag)) + Related block.
  const projects = getOrderedProjects()
  for (const post of publishedPosts) {
    const rel = `writing/${post.data.slug}/index.html`
    const doc = domOf(rel)

    // Tag chips
    const chips = [...doc.querySelectorAll('.post-tags .post-tag')]
    assert.strictEqual(chips.length, post.data.tags.length, `${rel}: tag chip count mismatch`)
    for (const chip of chips) {
      const tag = chip.textContent?.trim() ?? ''
      const link = chip.querySelector('a')
      if (pageTags.has(tag)) {
        assert.ok(link, `${rel}: tag "${tag}" must be linked`)
        assert.strictEqual(link.getAttribute('href'), `/writing/tags/${tag}/`)
      } else {
        assert.strictEqual(link, null, `${rel}: single-post tag "${tag}" must stay plain text`)
      }
    }

    // Related block
    const expectedPosts = selectRelatedPosts(post, publishedPosts)
    assert.ok(expectedPosts.length <= 3)
    const expectedProjects = resolveRelatedProjects(post.data.slug, post.data.projects ?? [], projects)
    const expectedRows = [
      ...expectedPosts.map((other) => ({ kind: 'Post', href: `/writing/${other.data.slug}/` })),
      ...expectedProjects.map((project) => ({ kind: 'Project', href: projectHref(project) })),
    ]

    const section = doc.querySelector('section.post-related')
    if (!expectedRows.length) {
      assert.strictEqual(section, null, `${rel}: expected no Related section`)
    } else {
      assert.ok(section, `${rel}: missing Related section`)
      const actualRows = [...section.querySelectorAll('li')].map((li) => ({
        kind: li.querySelector('.post-related-kind')?.textContent?.trim() ?? '',
        href: li.querySelector('a.row-link')?.getAttribute('href') ?? '',
      }))
      assert.deepStrictEqual(actualRows, expectedRows, `${rel}: Related block mismatch`)
    }
  }
}

// Feed dates follow the latest `updated ?? date`, not just the newest post
{
  const latest = latestPostChange(
    publishedPosts.map((post) => {
      const fm = readFileSync(join(postsDir, post.id), 'utf8').match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? ''
      const updated = fm.match(/^updated:\s*(.+)$/m)?.[1]?.trim().replace(/^["']|["']$/g, '')
      return { date: post.data.date, updated }
    }),
  )
  assert.ok(latest, 'expected at least one published post')
  for (const path of ['/', '/writing/']) {
    assert.ok(
      sitemap.includes(`<loc>${site.siteUrl}${path}</loc><lastmod>${latest.toISOString()}</lastmod>`),
      `sitemap lastmod for ${path} must be ${latest.toISOString()}`,
    )
  }
  assert.ok(
    readDist('rss.xml').includes(`<lastBuildDate>${latest.toUTCString()}</lastBuildDate>`),
    `rss lastBuildDate must be ${latest.toUTCString()}`,
  )
}

// Category listings repeat /projects/ cards: noindex, follow and out of the sitemap
assert.ok(!sitemap.includes('/projects/type/'), 'category pages must not be in the sitemap')
for (const dir of readdirSync(join(dist, 'projects/type'))) {
  const robots = domOf(`projects/type/${dir}/index.html`).querySelector('meta[name="robots"]')?.getAttribute('content')
  assert.strictEqual(robots, 'noindex, follow', `/projects/type/${dir}/ robots`)
}

// Home links to /about/; /mood/ links to home by fragment, so crawlers see one home URL
assert.ok(domOf('index.html').querySelector('.home-copy a[href="/about/"]'), 'home must link to /about/')
for (const link of domOf('mood/index.html').querySelectorAll('a.mood-index-link')) {
  assert.match(link.getAttribute('href') ?? '', /^\/#mood=[\w-]+$/)
}
assert.match(readDist('robots.txt'), /^Disallow: \/cdn-cgi\/$/m)

// A project page that shows an FAQ also emits FAQPage JSON-LD with the same questions
for (const project of getOrderedProjects().filter((p) => p.slug)) {
  const doc = domOf(`projects/${project.slug}/index.html`)
  const shown = doc.querySelectorAll('.post-faq dt').length
  const faqPage = parseJsonLd(doc).find((n) => n['@type'] === 'FAQPage')
  if (doc.querySelector('.post-faq')) {
    assert.ok(faqPage, `/projects/${project.slug}/ shows an FAQ but has no FAQPage JSON-LD`)
    assert.strictEqual((faqPage.mainEntity as unknown[]).length, shown)
  } else {
    assert.strictEqual(faqPage, undefined, `/projects/${project.slug}/ has FAQPage JSON-LD but no FAQ`)
  }
}

console.log('dist-pages.test.ts: all assertions passed')
