import type { Project } from './site'

/** A tag page needs this many published posts; below that it would be a thin page. */
export const MIN_TAG_POSTS = 2

export type TagPostLike = {
  id: string
  data: {
    slug: string
    date: Date
    draft?: boolean
    tags: string[]
    projects?: string[]
  }
}

/** Tags that appear on at least `MIN_TAG_POSTS` published posts. */
export function computePageTags(posts: Pick<TagPostLike, 'data'>[]): Set<string> {
  const counts = new Map<string, number>()
  for (const post of posts) {
    if (post.data.draft === true) continue
    for (const tag of post.data.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1)
  }
  return new Set([...counts].filter(([, count]) => count >= MIN_TAG_POSTS).map(([tag]) => tag))
}

/** Up to `limit` other published posts sharing a tag: most shared tags first, then newest. */
export function selectRelatedPosts<T extends TagPostLike>(
  post: T,
  posts: T[],
  limit = 3,
): T[] {
  const shared = (other: T) => other.data.tags.filter((tag) => post.data.tags.includes(tag)).length
  return posts
    .filter((other) => other.data.draft !== true && other.id !== post.id && shared(other) > 0)
    .sort((a, b) => shared(b) - shared(a) || b.data.date.valueOf() - a.data.date.valueOf())
    .slice(0, limit)
}

/** A project's `slug`, or its title in kebab-case when it has no page. */
export function projectKey(project: Project): string {
  return project.slug ?? project.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

/** Resolves project names from a post's `projects` frontmatter. Throws on an unknown name. */
export function resolveRelatedProjects(
  postSlug: string,
  names: string[],
  projects: Project[],
): Project[] {
  return [...new Set(names)].map((name) => {
    const project = projects.find((candidate) => projectKey(candidate) === name)
    if (!project) {
      throw new Error(
        `Post "${postSlug}" names unknown project "${name}". Known: ${projects.map(projectKey).join(', ')}`,
      )
    }
    return project
  })
}

/** The latest `updated ?? date` across posts; undefined when there are none. */
export function latestPostChange(
  posts: { date: Date | string; updated?: Date | string | null }[],
): Date | undefined {
  const times = posts.map((post) => new Date(post.updated ?? post.date).valueOf()).filter((time) => !Number.isNaN(time))
  return times.length ? new Date(Math.max(...times)) : undefined
}
