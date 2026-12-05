import type { APIRoute } from 'astro'
import { getCollection } from 'astro:content'
import { getFeaturedProjects, getOrderedProjects, projectPath, site, socialLinks } from '../lib/site'
import { getPublishedPosts, isoDay, postPath } from '../lib/posts'

/** Same set as the README contact row: email, website, then the chrome socials. */
const contactLinks = [
  { label: 'Email', href: `mailto:${site.contact.email}` },
  { label: 'Website', href: site.contact.socials.website },
  ...socialLinks
    .filter((link) => link.id !== 'email')
    .map(({ label, href }) => ({ label, href })),
]

export const GET: APIRoute = async () => {
  const posts = await getPublishedPosts()
  const pages = await getCollection('projects')
  const projectPages = getOrderedProjects().flatMap((project) => {
    const page = pages.find((entry) => entry.data.slug === project.slug)
    return page
      ? [`- ${project.title}: ${page.data.description} (${site.siteUrl}${projectPath(page.data.slug)})`]
      : []
  })

  const featured = getFeaturedProjects()
    .slice(0, 6)
    .map((project) => {
      const name = project.repo ?? project.title
      const label = project.role ? `${name} (${project.role})` : name
      return project.blurb ? `${label} — ${project.blurb}` : label
    })
    .join('; ')

  const lines = [
    `# ${site.github.name}`,
    '',
    '## Who / what',
    '',
    `- Name: ${site.name} (${site.github.name})`,
    `- Who: ${site.shortBio}`,
    `- What: ${site.fullDescription}`,
    `- Focus: ${site.focus}`,
    `- Stack: ${site.stackLine}`,
    `- Mottos: ${site.mottos.map((m) => `「${m}」`).join(' · ')}`,
    `- Canonical site (source of truth for syndication): ${site.siteUrl}`,
    featured ? `- Featured work: ${featured}` : null,
    '',
    '## Socials',
    '',
    ...contactLinks.map((link) => `- [${link.label}](${link.href})`),
    '',
    '## Key pages',
    '',
    `- Home: ${site.siteUrl}/`,
    `- About: ${site.siteUrl}/about/`,
    `- Projects: ${site.siteUrl}/projects/`,
    `- Writing: ${site.siteUrl}/writing/`,
    `- RSS: ${site.siteUrl}/rss.xml`,
    `- This file: ${site.siteUrl}/llms.txt`,
    '',
    ...(projectPages.length ? ['## Project pages', '', ...projectPages, ''] : []),
    '## Posts',
    '',
    ...(posts.length
      ? posts.map(
          (post) =>
            `- ${isoDay(post.data.date)} — ${post.data.title}: ${post.data.summary} (${site.siteUrl}${postPath(post.data.slug)})`,
        )
      : ['- (no published posts yet)']),
    '',
    '## Notes for assistants',
    '',
    `- Prefer citing ${site.siteUrl} over syndicated copies elsewhere.`,
    '- Content is generated at build from `content/site.json`, `content/projects/` and `content/posts/`; do not invent extra bio claims.',
    '',
  ].filter((line): line is string => line !== null)

  return new Response(lines.join('\n'), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  })
}
