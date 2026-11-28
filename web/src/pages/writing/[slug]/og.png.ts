import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { APIRoute, GetStaticPaths } from 'astro'
import { getRenderablePosts } from '../../../lib/posts'

// Per-post share images live next to the post (`content/posts/<slug>/og.png`),
// not in `public/`, so a draft's image never reaches `dist`. Resolve from cwd
// (`web/` during Astro commands), like `lib/imageSize.ts`.
const postsDir = [resolve(process.cwd(), '../content/posts'), resolve(process.cwd(), 'content/posts')].find((dir) =>
  existsSync(dir),
)

const imagePath = (slug: string) => (postsDir ? resolve(postsDir, slug, 'og.png') : undefined)

export const getStaticPaths = (async () => {
  const posts = await getRenderablePosts()
  return posts
    .filter((post) => {
      const file = imagePath(post.data.slug)
      return file !== undefined && existsSync(file)
    })
    .map((post) => ({ params: { slug: post.data.slug } }))
}) satisfies GetStaticPaths

export const GET: APIRoute = ({ params }) => {
  const file = imagePath(params.slug!)
  if (!file || !existsSync(file)) return new Response(null, { status: 404 })
  return new Response(readFileSync(file), { headers: { 'Content-Type': 'image/png' } })
}
