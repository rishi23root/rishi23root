# Agent guide — profile README + static site

Generate `README.md` from `readme.template.md` + `content/site.json` (via `config.ts`) + `toolbox.ts` via `index.ts`. Static landing/writing site lives in `web/` and reads the same `content/`. Prefer small, on-demand edits; rebuild; push. Do not reinvent the layout.

## Architecture (skim)

| Piece | Role |
| --- | --- |
| `content/site.json` | Bio, mottos, stack line, Featured Work, socials, liked count, site URL |
| `content/posts/*.mdx` | Writing posts (`title`, `date`, `slug`, `summary`, `draft?`) |
| `content/projects/*.mdx` | Project pages at `/projects/<slug>/` (`slug`, `summary`, `description`, `stack`, `faq?`) |
| `config.ts` | Thin re-exports from `content/site.json` for the README build |
| `posts.ts` | Lists posts + renders README “Writing” markdown |
| `toolbox.ts` | Flat shields.io badge list + `renderToolbox()` |
| `readme.template.md` | Static layout + `<!-- … -->` inject markers / `{placeholders}` |
| `index.ts` | Fetches GitHub data, fills template → writes `README.md` |
| `web/` | Astro static site (landing, `/writing`, SEO) → `web/dist` |
| `web/src/pages/rss.xml.ts` | RSS feed from published posts |
| `web/src/pages/llms.txt.ts` | Generated `llms.txt` from `site.json` + posts (do not hand-edit a public copy) |
| `web/public/og-default.png` | Default Open Graph / Twitter card image; regenerate with `npm run og:image --prefix web` |
| `web/public/favicon.svg` | Site favicon |
| `web/src/components/ExcalidrawBoard.astro` | Read-only Excalidraw diagram for Writing posts. SVG is baked at dev/build; the component inlines it (see **Excalidraw boards**) |
| `web/diagrams/*.json` | Excalidraw scene files the boards load |
| `web/public/fonts/excalidraw/` | Self-hosted Excalifont + Virgil for board text |
| `web/src/components/github/` + `web/src/lib/github.ts` | `<RepoCard>` / `<PrCard>`; `web/src/components/links/` + `web/src/lib/linkPreview.ts` hover previews for GitHub, X and website links in Writing posts, from build-time API data (see **GitHub cards and link previews**) |
| `.github/workflows/build.yml` | README: `push` to `master` + weekly `schedule` (Sun 03:30 UTC) + `workflow_dispatch` |
| `.github/workflows/pages.yml` | Site: build `web/` → GitHub Pages (`rishi23root.in`) |

Flow: edit `content/` / toolbox / template → `GITHUB_TOKEN=… npm run build:readme` → commit `README.md` (or let Actions rebuild on `master`; it also refreshes weekly). Site: edit `content/` or `web/` → `npm run build:web` (or Pages workflow on `master`).

## Common edits (cheat sheet)

| Change | Where | Notes |
| --- | --- | --- |
| Bio / description / `$STACK` line | `content/site.json` → `shortBio`, `fullDescription`, `stackLine` | Keep whoami inside the ```bash fence |
| Mottos | `content/site.json` → `mottos` | Rendered as 「samp」 |
| Socials / email / site URL | `content/site.json` → `contact`, `siteUrl` | README: bottom text links (incl. Website). Site: chrome `@` `SocialsMenu` **after** theme toggle; hover opens / click pins; no website self-link (`web/src/lib/site.ts` `socialLinks`) |
| Phone header menu (≤ 40rem) | `web/src/scripts/chrome-menu.ts` + "Phone chrome" block in `global.css` | `.menu-toggle` opens `.chrome-end` as an overlay, with a full-viewport `.chrome-backdrop` (tint + `blur(3px)`; `html.chrome-menu-open` drops `.chrome-bar` to `z-index: auto` so only `.chrome` sits above it); gated on `html.js` (set in `BaseLayout.astro`), no-JS wraps instead; keep the 40rem query in sync in CSS and TS |
| Home section order | `web/src/pages/index.astro` | Voice bio (with a small `More about me →` link to `/about/`) → Capabilities → Writing (5, `→` to `/writing/`) → Work (3, `→` to `/projects/`). No under-bio contact strip |
| About page | `web/src/pages/about.astro` | `/about/` is the author profile: `ProfilePage` JSON-LD → `#person` (`personJsonLd()` in `web/src/lib/site.ts`, shared with home; `jobTitle` and `knowsAbout` come from `content/site.json`). The home bio, post bylines and `BlogPosting.author.url` link to it, as do `llms.txt`, the sitemap and the `ga` chord. Not in the top nav. Text only; add no claim that `content/` or the README doesn't already make |
| Featured Work / Projects | `content/site.json` → `projects` | Single source for `/`, `/projects/`, README Featured Work, and `llms.txt` (`title`, `blurb`, `url`, `order`, optional `slug` (the project has a page, see **Project page**), optional `repo` `owner/repo`, optional `featured` flag, required `categories[]` from `PROJECT_CATEGORIES` in `web/src/lib/site.ts` (`products`, `client`, `open-source`, `tools`; these drive the `/projects/` type filter and `/projects/type/<category>/` pages, which are `noindex, follow` and left out of the sitemap because they repeat `/projects/` cards), optional `tags[]` (detailed, shown on the card and searched), optional `image` + `imageAlt` (`/projects/<name>.webp` in `web/public/projects/`, ≤ 60 KB: a screenshot of the project's own site, or for a repo the GitHub social preview card saved locally, padded to 16:10; no client-app screenshots, never a remote URL). Card hover uses the same soft wash as listing rows, no lift or zoom. Set `repo` only for public repos: it adds the project to README Featured Work. The build fails on an unknown category or an image without alt |
| Project page | `content/projects/<slug>.mdx` + `slug` on the project in `content/site.json` | `/projects/<slug>/`: `summary` (40–70 words, answer-first, under the H1), `description` (meta + `llms.txt`, 50–170 chars), `stack`, optional `faq`; body holds `## The problem`, `## Architecture`, `## What was hard`. The page uses the Writing post layout (`.post-layout` + the shared rail `web/src/components/PostRail.astro`: On this page, progress, Share, All projects, Home). The template shows the project's `image` under the header and renders Stack, Links (`repo` as a `<RepoCard>`, a different live `url` as a plain link), FAQ and Write-ups (published posts naming the project in `projects:`; none, no section). Write only facts you have; drop a section with none, never invent. Cards on `/projects/` and home link to the page. JSON-LD claims `author` only when `role` is exactly `Author`, else `contributor`. The build fails when a `slug` and its file don't match one to one |
| Recently liked count | `content/site.json` → `recentLikedCount` | Filled from starred API |
| Writing post | `content/posts/<slug>.mdx` | Frontmatter required. Home and the Writing pages use `getRenderablePosts()`, so `draft: true` posts appear there (badged `Draft`) in `astro dev` only; RSS, `llms.txt` and redirects use `getPublishedPosts()` and never include drafts |
| Tag pages | `tags` in post frontmatter | `/writing/tags/<tag>/` (`web/src/pages/writing/tags/[tag].astro`) is built only for a tag on ≥ 2 published posts; drafts are listed on it in `astro dev` only. Chips on posts and post lists link to it, else stay plain text. Kebab-case; no near-duplicates (build fails on other casing or spaces). No nav item |
| Related block | automatic + `projects: [slug]` frontmatter | End of a post (`web/src/components/writing/RelatedLinks.astro`): up to 3 published posts sharing tags, then the named projects (`slug` in `content/site.json`, else the kebab-case title), linking to the project page or its URL. An unknown name fails the build; nothing to list, no block. Each named project also gets a button in the post's rail, and a published post is listed under Write-ups on that project's page |
| Post share image | `content/posts/<slug>/og.png` + frontmatter `image: /writing/<slug>/og.png` | Served by `web/src/pages/writing/[slug]/og.png.ts` only for published posts (drafts in `astro dev`); never put it in `web/public/` |
| Note added to a published post | `<Update date="5 December 2026">…</Update>` in the MDX | No import (`web/src/components/Update.astro`, `.update*` in `global.css`); a warm card for text added later, leaving the original as written; keep blank lines inside the tags so Markdown renders; also set `updated` |
| Excalidraw board in a post | `web/diagrams/<name>.json` + `<ExcalidrawBoard src="/diagrams/<name>.json" />` in the MDX | No import needed; see **Excalidraw boards** below |
| GitHub card in a post | `<RepoCard owner="…" repo="…" />` or `<PrCard owner="…" repo="…" number={21} />` in the MDX | No import; plain GitHub, X and website links get hover previews automatically; see **GitHub cards and link previews** |
| Add/remove Toolbox badge | `toolbox.ts` → `toolbox` array | `{ label, color, logo?, logoColor? }` |
| Landing / writing / projects UI | `web/src/` | Lee soft-dark folio; nav Home · Projects · Writing; chrome actions: theme then `@` socials; mood-left / text-right; `HeroMoodShell.astro` mood plate (vanilla `web/src/scripts/hero-mood.ts`, loaded on desktop only; no React on the site, `react` stays a dependency only for the Excalidraw bake); no on-site avatar; skip link first in `BaseLayout.astro` targets `#content` (`<main>`, or `.home-copy` on home, below the header) |
| Link prefetch | `web/astro.config.mjs` → `prefetch` | Same-site links are fetched on hover (touchstart on phones) so navigation feels instant; opt a link out with `data-astro-prefetch="false"` |
| Command palette (kbar) | `web/src/components/CommandPalette.astro` | Hidden UI; Cmd/Ctrl+K or `?`; chords `gh`/`gp`/`gw`/`ga`/`gm` navigate, `tt` toggles theme; boot is tiny, palette chunk lazy-loaded |
| Site-only content | `content/site.json` → `voiceBio`, `moods`, `capabilities` | README loaders ignore these; README shape unchanged |
| Site name, home title and description | `content/site.json` → `fullName`, `seoTitle`, `seoDescription` | Site only. `seoTitle` is the home `<title>`; `seoDescription` is the default meta description; `fullName` is `og:site_name`, the `WebSite` JSON-LD name and part of the hidden home H1. Other pages keep `<title> · rishi23root` |
| Mood still | `web/public/mood/<id>.webp` (+ `<id>.avif`), `content/site.json` → `moods[]` | The home plate shows moods in listed order, one per desktop load or Next click, continuing from the last one seen (`web/src/components/moods/cycle.ts`). 720×1280. `src` is the WebP and is required; optional `avif` is served first, WebP is the fallback (`<picture>` on the plate and `/mood/`, typed preload in `<head>`). Encode the AVIF from the best original, never from the shipped WebP, and add it only if it is ≥ 30% smaller (`npm test` checks) and looks the same |
| OG / Twitter / JSON-LD | `web/src/layouts/BaseLayout.astro` (+ page props) | Default OG image in `web/public`; posts use `og:type=article` |
| RSS / llms.txt | `web/src/pages/rss.xml.ts`, `llms.txt.ts` | Built from content — no stale hand copy in `public/` |
| Regenerate README locally | `GITHUB_TOKEN=… npm run build:readme` | Needs network + token for stats/featured/liked |
| Preview site locally | `npm run dev:web` (from repo root) | Astro binds to `0.0.0.0`; open it at localhost or another reachable interface |
| Build site locally | `npm run build:web` | Output: `web/dist` |
| Page title / description check | `npm run build:web && npm test` | `web/scripts/dist-meta.test.ts` fails on an indexable page in `web/dist` with no or a shared `<title>`, no meta description or one outside 50–170 characters, no canonical, or more than one `<h1>`; `noindex` pages and redirect stubs are skipped. Without `web/dist` the check is skipped locally and fails in CI |
| Regenerate README on GitHub | Actions → **README build** → **Run workflow** | Or push to `master`; also runs weekly (Sun 03:30 UTC) |
| Deploy site on GitHub | Actions → **Deploy site** → **Run workflow** | Or push `web/` / `content/` to `master` |

## Writing rules

Before writing or editing a post, read `web/BLOG_WRITING_GUIDE.md` (voice, answer-first structure, frontmatter rules, FAQ, callouts, guardrails, pre-publish checklist). There's a short Cursor rule for it in `.cursor/rules/blog-writing.mdc`. Start new posts from `content/posts/draft-template.mdx` (a draft that never ships).

Writing posts follow this section order (frontmatter `title` is the H1; the rest are `##` headings):

1. Title
2. TL;DR
3. What problem I had
4. What I tried
5. What worked
6. What failed
7. Architecture
8. Code
9. Results
10. What I recommend

Keep the order. A short qualifier after a colon is fine (`## What failed: exporting PNGs`); drop a section that has nothing real rather than pad it. Details per section are in `web/BLOG_WRITING_GUIDE.md` §2. `content/posts/how-this-site-works.mdx` is the reference published post in this structure. It replaced the old `on-shared-content` post; `/writing/on-shared-content` redirects to it (`web/astro.config.mjs`).

## Excalidraw boards

Writing posts can embed Excalidraw diagrams. `astro dev` and `astro build` render each scene to SVG with `exportToSvg` before pages render, and the board inlines that SVG. There's no editor canvas, and the browser does not download `@excalidraw/excalidraw`. A control pill (zoom out, %, zoom in, reset, expand) is hidden at rest (opacity 0; always visible on touch; do not bring back a faint resting state), appears on hover or keyboard focus, and stays pinned after any control is used, until the pointer has been off the board for ~1.2 s (or the modal closes). Drag pans. Expand shows the same SVG in a modal at ~85% of the viewport that closes on backdrop click, Escape or Close. Dark mode is a CSS `invert(93%) hue-rotate(180deg)` filter on the SVG, so theme switches are instant.

How it fits together:

- **Scenes:** `web/diagrams/<name>.json`. A scene is a full Excalidraw document (`type`, `version`, `elements`, `appState`, `files`). A `.excalidraw` download is already this format; just rename it. The JSON is the source; it is not fetched by the browser or copied to `web/dist/`.
- **Bake:** `web/scripts/bake-diagrams.mjs` calls `registerHooks({ resolve, load })` with hooks from `./excalidraw-loader.mjs` and only then imports `@excalidraw/excalidraw`. The loader uses the synchronous `node:module` `registerHooks()` API (Node 26 in `.nvmrc` / GitHub Pages / CI, `engines.node >=22.23.4`). It turns `.json` imports into modules and `.css` imports into empty modules. The script installs a jsdom `window` / `document` (plus `DOMParser`, `XMLSerializer`, `SVGElement`, `HTMLElement`, `navigator`) and calls `exportToSvg` with `exportBackground: false`, `exportWithDarkMode: false`, `viewBackgroundColor: 'transparent'`, `exportPadding: 16`, and `skipInliningFonts: true`. Output is `web/.generated/diagrams/<name>.svg`, gitignored. `web/scripts/excalidraw-integration.mjs` runs that bake from `astro:config:setup` on both `dev` and `build`. A scene that fails to export fails the build. No native `canvas` module. `@excalidraw/excalidraw` stays a dependency only for this Node bake.
- **Component:** `web/src/components/ExcalidrawBoard.astro` reads the baked SVG and inlines it for `<ExcalidrawBoard src="/diagrams/<name>.json" />`. A small inline script (MDX does not hoist a processed `<script>`) does pan, zoom, the pill, and the modal. One copy of that script per page.
- **MDX wiring:** `web/src/pages/writing/[slug].astro` passes `components={{ Callout, Update, ExcalidrawBoard, RepoCard, PrCard }}` to `<Content />`, so posts use the tag with no import.
- **Styles:** `.excal-board*`, `.excal-viewport`, `.excal-pill`, `.excal-modal*` in `web/src/styles/global.css`. Full article width, 500px tall (360px on mobile), transparent background, no card frame.
- **Fonts:** the SVG is exported with `skipInliningFonts: true`; text uses the `@font-face` rules for Excalifont and Virgil in `global.css` (files in `web/public/fonts/excalidraw/`). Other Excalidraw fonts fall back to system fonts.

Adding a board:

1. Draw at excalidraw.com in the **light** theme with **dark** strokes and the hand-drawn font (Excalifont, the default). Dark mode inverts colours, so light strokes go faint on the dark site.
2. Main menu → "Save to…" to download the `.excalidraw` file.
3. Save it as `web/diagrams/<name>.json` (kebab-case name).
4. Embed it in the post: `<ExcalidrawBoard src="/diagrams/<name>.json" />`. Optional `height={360}` (number = px).
5. `npm run dev:web` → check both themes, the hover pill and Expand → `npm run build:web`.

Examples: `content/posts/how-this-site-works.mdx` (`board-pipeline.json`, `site-architecture.json`); `draft-template.mdx` uses `example-stack.json`.

Don't:

- Add object storage, remote scene URLs, `ref:` indirection or diff/patch formats. Scenes are static files in the repo.
- Add in-browser editing, saving or a CMS for diagrams. Edits happen in Excalidraw and land by commit.
- Use boards on home, mood or projects pages, or outside Writing posts.
- Put the only copy of essential information in a board. The SVG is in the page, so no-JS readers see the drawing. RSS does not include the board, so the text must still stand on its own.
- Paste large screenshots into scenes; they're stored inline in the JSON as data URLs.
- Import `@excalidraw/excalidraw` (or its CSS) from the Astro component or any client script. The package is only for the Node bake.
- Drop `skipInliningFonts: true`. Inlining pulls a ~1.8 MB font-subsetting chunk and fetches fonts from esm.sh; the self-hosted `@font-face` rules cover it.

## GitHub cards and link previews

Writing posts can show a repository or pull request as a card, and plain GitHub, X and website links get a small preview on hover. Both are filled in at build time; the browser never calls GitHub, X or the linked site.

```mdx
<RepoCard owner="rishi23root" repo="rishi23root" />
<PrCard owner="rishi23root" repo="rishi23root" number={21} />
```

- **Data:** `web/src/lib/github.ts` fetches `GET /repos/{owner}/{repo}` and `GET /repos/{owner}/{repo}/pulls/{n}` once per build each (promise cache shared by cards and previews), with `GITHUB_TOKEN` when it's set. The Pages workflow passes the built-in `secrets.GITHUB_TOKEN`; locally it works unauthenticated (60 requests/hour). Any failure (offline, rate limit, 404) logs one warning and the card falls back to a plain labelled link, so the build never fails on GitHub.
- **Cards:** `web/src/components/github/RepoCard.astro` / `PrCard.astro`, sharing `GithubCardBody.astro`: mono eyebrow (Repository · owner / Pull request · owner/repo), stars (hidden at 0) or PR state, title, description or the first paragraph of the PR body, then language or `+adds −dels · files · commits · author · date`. The whole card is a link. No avatars (the site has no on-site avatar).
- **Previews:** `[slug].astro` scans the post's MDX source (`findLinkRefs` in `web/src/lib/linkRefs.ts`, fenced/inline code and comments ignored) and renders `web/src/components/links/LinkPreviews.astro` only when it finds previewable links: GitHub repos / PRs (same card body as the cards), GitHub profiles (`GET /users/{login}`), X profiles (`x.com` / `twitter.com/<handle>`, via the keyless `api.fxtwitter.com/<handle>`), and any other website (its `og:` / `twitter:` / `<title>` / meta description, read from the first 512 KB of `<head>`). Links to `siteUrl`, local / LAN / IP hosts and file downloads (`.sh`, `.zip`, …) are skipped. Data lives in `web/src/lib/linkPreview.ts`; every fetch is once per build with an 8 s timeout, and a failure just drops that link's preview. Non-GitHub cards are built by `LinkCardBody.astro`. Website cards show the page's `og:image` (https only), hotlinked live from the source site (`referrerpolicy="no-referrer"`; removed if it fails to load). This is the one exception to the no-remote-images rule below. No avatars. One `<template>` per link plus a small inline script: hover with a mouse (280 ms delay) or keyboard focus opens it under the link; leaving, blur or Escape closes it; it stays open while the pointer is on it. Touch devices just follow the link. Cards themselves never get previews.
- **Styles:** `.gh-card*` and `.gh-pop` in `web/src/styles/global.css`.

Don't:

- Call the GitHub API from the browser, or ship a token to the client.
- Make a build fail because GitHub is unreachable; keep the null fallback.
- Add avatars or other remote images to cards. The only exception is the live `og:image` on website link previews.

## SEO / frontmatter cheat (canonical site)

`https://rishi23root.in` is the **canonical source** for branding and writing. Syndicated copies elsewhere should point back here (canonical / OG / RSS / `llms.txt`).

Post frontmatter (`content/posts/*.mdx`):

| Field | Required | Notes |
| --- | --- | --- |
| `title` | yes | Page `<title>` + OG/Twitter title stem |
| `summary` | yes | Meta description + OG/Twitter description + RSS/llms one-liner (keep cite-able, one sentence) |
| `date` | yes | `article:published_time` + BlogPosting `datePublished` |
| `slug` | yes | URL path `/writing/<slug>` |
| `draft` | no | Default `false`; `true` hides from site, RSS, llms, README inject |
| `image` | no | Path or absolute URL for OG/Twitter; falls back to `cover`, then `/og-default.png` |
| `author`, `updated`, `tags`, `projects`, `primaryKeyword`, `secondaryKeywords`, `seoTitle`, `cover`, `faq` | no | See `web/BLOG_WRITING_GUIDE.md`; `slug` must equal the file name (build fails otherwise) |

Site-wide SEO lives in `web/src/layouts/BaseLayout.astro` (`og:site_name`, absolute `og:image` / Twitter `summary_large_image`, RSS `rel=alternate`). Feeds: `/rss.xml`, generated `/llms.txt`, `robots.txt` (+ AI crawler Allows), sitemap via `@astrojs/sitemap`.

## Placeholders & inject markers

**Text (braces):** `{USERNAME_HERE}`, `{shortBio}`, `{fullDescription}`, `{stackLine}`

**Inject comments:** `mottos_inject`, `GH_STATS_NODE`, `opensource_dashboard:active`, `recent_posts_inject`, `recent_star_inject`, `toolbox_inject`, `contact_inject`

## Do not

- Add other cron / schedule triggers (the weekly README refresh in `build.yml` is the only one), footer clocks, metrics/lowlighter, languages graphs, or PAT-only workflows
- Break the fenced ```bash whoami / `$ echo $STACK` / `$ stats` block (no markdown bold / inline `$` titles there)
- Scatter shield HTML back into the template — keep badges in `toolbox.ts`
- Change visual layout unless the user asks
- Add admin / CRM / auth / DB in this repo phase

## Setup pointer

Human setup steps: `SETUP.md`.
