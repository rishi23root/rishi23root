import { defineCollection } from 'astro:content'
import { z } from 'astro/zod'
import { glob } from 'astro/loaders'

/** kebab-case slug; must also equal the file name (checked in lib/posts.ts). */
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

const faqItem = z.object({
  q: z.string().min(1),
  /** Stand-alone answer: quotable without the rest of the post. */
  a: z.string().min(1),
})

const posts = defineCollection({
  loader: glob({ pattern: '**/*.{md,mdx}', base: '../content/posts' }),
  schema: z.object({
    title: z.string().min(1).max(90),
    date: z.coerce.date(),
    slug: z.string().regex(slugPattern, 'slug must be kebab-case'),
    /** One sentence (50–170 chars). Used for meta description, OG, RSS and llms.txt. */
    summary: z.string().min(50).max(170),
    draft: z.boolean().default(false),
    author: z.string().default('Rishabh'),
    /** Set when a published post materially changes. */
    updated: z.coerce.date().optional(),
    /** Kebab-case, since a tag is a URL: `/writing/tags/<tag>/`. Repeats are dropped. */
    tags: z
      .array(z.string().max(40).regex(slugPattern, 'tags must be kebab-case'))
      .default([])
      .transform((tags) => [...new Set(tags)]),
    /** Projects from `content/site.json` listed under "Related" (see `relatedProjects`). */
    projects: z.array(z.string().regex(slugPattern, 'projects entries must be kebab-case')).default([]),
    /** Focus phrase for meta keywords + JSON-LD (optional). */
    primaryKeyword: z.string().optional(),
    secondaryKeywords: z.array(z.string()).default([]),
    /** Override the <title> only (keep the H1 human). */
    seoTitle: z.string().optional(),
    /** Optional cover shown under the header (path in web/public or URL). */
    cover: z.string().optional(),
    /** Optional per-post OG/Twitter image path or absolute URL; falls back to cover, then site default */
    image: z.string().optional(),
    /** Visible FAQ + FAQPage JSON-LD (answer engines). */
    faq: z.array(faqItem).default([]),
  }),
})

/** One page per `content/site.json` project with a matching `slug`. */
const projects = defineCollection({
  loader: glob({ pattern: '*.mdx', base: '../content/projects' }),
  schema: z.object({
    slug: z.string().regex(slugPattern, 'slug must be kebab-case'),
    /** Answer-first "what it is", shown under the H1; also JSON-LD description. */
    summary: z.string().refine((text) => {
      const words = text.trim().split(/\s+/).length
      return words >= 40 && words <= 70
    }, 'summary must be 40 to 70 words'),
    /** Meta description and llms.txt line. */
    description: z.string().min(50).max(170),
    stack: z.array(z.string().min(1)).min(1),
    faq: z.array(faqItem).default([]),
  }),
})

export const collections = { posts, projects }
