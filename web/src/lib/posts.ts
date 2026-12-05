import { getCollection, type CollectionEntry } from 'astro:content'
import { getOrderedProjects, type Project } from './site'

export type Post = CollectionEntry<'posts'>

const isPublished = (entry: Post) => entry.data.draft !== true

async function postsNewestFirst(filter: (entry: Post) => boolean): Promise<Post[]> {
  const posts = await getCollection('posts', filter)
  return posts.sort((a, b) => b.data.date.valueOf() - a.data.date.valueOf())
}

/**
 * Published posts only, newest first, in dev and build alike. Used by the
 * command palette, RSS, llms.txt, and redirects.
 */
export function getPublishedPosts(): Promise<Post[]> {
  return postsNewestFirst(isPublished)
}

/**
 * Posts visible on home, `/writing/`, and `/writing/[slug]/`. Drafts are included
 * only in `astro dev`, so they can be seen on home and `/writing/` without
 * leaking into builds, command palette, RSS, llms.txt, or redirects.
 */
export function getRenderablePosts(): Promise<Post[]> {
  return postsNewestFirst((entry) => import.meta.env.DEV || isPublished(entry))
}

export function postPath(slug: string): string {
  return `/writing/${slug}/`
}

export function tagPath(tag: string): string {
  return `/writing/tags/${tag}/`
}

/** A tag page needs this many published posts; below that it would be a thin page. */
const MIN_TAG_POSTS = 2

/**
 * Tags that get a page. Only published posts count, so dev and build agree on
 * which chips are links.
 */
export async function getPageTags(): Promise<Set<string>> {
  const counts = new Map<string, number>()
  for (const post of await getPublishedPosts()) {
    for (const tag of post.data.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1)
  }
  return new Set([...counts].filter(([, count]) => count >= MIN_TAG_POSTS).map(([tag]) => tag))
}

/** Up to 3 other published posts sharing a tag: most shared tags first, then newest. */
export async function relatedPosts(post: Post): Promise<Post[]> {
  const shared = (other: Post) => other.data.tags.filter((tag) => post.data.tags.includes(tag)).length
  return (await getPublishedPosts())
    .filter((other) => other.id !== post.id && shared(other) > 0)
    .sort((a, b) => shared(b) - shared(a))
    .slice(0, 3)
}

/** A project's `slug`, or its title in kebab-case when it has no page. */
function projectKey(project: Project): string {
  return project.slug ?? project.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

/** The projects named in a post's `projects` frontmatter. Throws on an unknown name. */
export function relatedProjects(post: Post): Project[] {
  const projects = getOrderedProjects()
  return [...new Set(post.data.projects)].map((name) => {
    const project = projects.find((candidate) => projectKey(candidate) === name)
    if (!project) {
      throw new Error(
        `Post "${post.data.slug}" names unknown project "${name}". Known: ${projects.map(projectKey).join(', ')}`,
      )
    }
    return project
  })
}

/** Published posts that name this project in their `projects` frontmatter, newest first. */
export async function projectWriteUps(project: Project): Promise<Post[]> {
  const key = projectKey(project)
  return (await getPublishedPosts()).filter((post) => post.data.projects.includes(key))
}

/** YYYY-MM-DD */
export function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10)
}

/** "November 5, 2026" (UTC, so build machines agree). */
export function formatPostDate(date: Date): string {
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(date)
}

/** Guardrail: frontmatter slug must equal the file name (no silent URL drift). */
export function assertSlugMatchesFile(entry: Post): void {
  const file = entry.filePath ?? entry.id
  const stem = file.split('/').pop()!.replace(/\.(md|mdx)$/, '')
  if (stem !== entry.data.slug) {
    throw new Error(`Post slug "${entry.data.slug}" must match its file name "${stem}" (${file})`)
  }
}

/** Rough reading time (~200 wpm) from the raw post body + FAQ. */
export function readingTimeMinutes(post: Post): number {
  const body = (post.body ?? '')
    .replace(/^import .*$/gm, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[#>*_`~\-[\]()!]/g, ' ')
  const text = [body, ...post.data.faq.flatMap((f) => [f.q, f.a])].join(' ')
  const words = text.trim().split(/\s+/).filter(Boolean).length
  return Math.max(1, Math.ceil(words / 200))
}

/** Unique keywords for meta + JSON-LD: primary, secondary, then tags. */
export function postKeywords(post: Post): string[] {
  const { primaryKeyword, secondaryKeywords, tags } = post.data
  const all = [primaryKeyword, ...secondaryKeywords, ...tags].filter((k): k is string => Boolean(k))
  return [...new Set(all)]
}
