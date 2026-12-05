// Titles and descriptions of every indexable page in web/dist. Needs a build first.
import assert from 'node:assert'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
// @ts-expect-error jsdom ships no types
import { JSDOM } from 'jsdom'

/** `noindex` pages and redirect stubs are not checked. */
function metaViolations(pages: Record<string, string>) {
  const violations: string[] = []
  const titles = new Map<string, string>()
  let checked = 0
  for (const [file, html] of Object.entries(pages)) {
    const doc: Document = new JSDOM(html).window.document
    const meta = (selector: string) => doc.querySelector(selector)?.getAttribute('content')?.trim() ?? ''
    if (doc.querySelector('meta[http-equiv="refresh" i]') || /\bnoindex\b/i.test(meta('meta[name="robots" i]'))) continue
    checked++
    const fail = (problem: string) => violations.push(`${file}: ${problem}`)

    const title = doc.querySelector('head > title')?.textContent?.trim()
    if (!title) fail('no <title>')
    else if (titles.has(title)) fail(`title "${title}" is also on ${titles.get(title)}`)
    else titles.set(title, file)

    const description = meta('meta[name="description" i]')
    if (!description) fail('no meta description')
    else if (description.length < 50 || description.length > 170)
      fail(`meta description is ${description.length} characters, want 50 to 170`)

    if (!doc.querySelector('link[rel="canonical" i]')?.getAttribute('href')?.trim()) fail('no canonical')
    const h1s = doc.querySelectorAll('h1').length
    if (h1s > 1) fail(`${h1s} <h1> elements`)
  }
  if (!checked) violations.push('no indexable page found')
  return violations
}

// The rules themselves, on hand-written pages.
const page = ({ title = 'A', description = 'd'.repeat(50), head = '<link rel="canonical" href="https://x.test/">', body = '<h1>A</h1>' }) =>
  `<html><head><title>${title}</title><meta name="description" content="${description}">${head}</head><body>${body}</body></html>`
assert.deepStrictEqual(metaViolations({ a: page({}), b: page({ title: 'B', description: 'd'.repeat(170) }) }), [])
assert.deepStrictEqual(
  metaViolations({
    a: page({}),
    skipped: page({ head: '<meta name="robots" content="noindex, nofollow">' }),
    stub: page({ head: '<meta http-equiv="refresh" content="0;url=/">' }),
    dup: page({}),
    empty: page({ title: '', description: '', head: '', body: '<h1>1</h1><h1>2</h1>' }),
    short: page({ title: 'C', description: 'd'.repeat(49) }),
    long: page({ title: 'D', description: 'd'.repeat(171) }),
  }),
  [
    'dup: title "A" is also on a',
    'empty: no <title>',
    'empty: no meta description',
    'empty: no canonical',
    'empty: 2 <h1> elements',
    'short: meta description is 49 characters, want 50 to 170',
    'long: meta description is 171 characters, want 50 to 170',
  ],
)
assert.deepStrictEqual(metaViolations({}), ['no indexable page found'])

const dist = fileURLToPath(new URL('../dist', import.meta.url))
if (existsSync(dist)) {
  const pages = Object.fromEntries(
    readdirSync(dist, { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.html'))
      .sort()
      .map((file) => [relative(dist, join(dist, file)), readFileSync(join(dist, file), 'utf8')]),
  )
  const violations = metaViolations(pages)
  assert.ok(!violations.length, `web/dist page metadata:\n${violations.join('\n')}`)
  console.log('dist-meta.test.ts: all assertions passed')
} else {
  assert.ok(!process.env.CI, 'web/dist is missing: run `npm run build:web` before `npm test`')
  console.log('dist-meta.test.ts: web/dist is missing, built pages not checked (run `npm run build:web` first)')
}
