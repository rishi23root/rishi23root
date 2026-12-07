/** github.com URL parsing shared by the build and the hover-preview script. */

export type GithubRef =
  | { kind: 'repo'; owner: string; repo: string }
  | { kind: 'pr'; owner: string; repo: string; number: number }

/** First path segments on github.com that are site pages, never a user or organisation. */
export const GITHUB_RESERVED = new Set([
  'orgs', 'settings', 'features', 'sponsors', 'topics', 'marketplace', 'apps', 'about', 'pricing',
  'login', 'join', 'explore', 'notifications', 'collections', 'trending', 'search', 'new', 'issues',
  'pulls', 'codespaces', 'enterprise', 'team', 'security', 'customer-stories', 'readme', 'events',
])

export function refKey(ref: GithubRef): string {
  return ref.kind === 'pr' ? `${ref.owner}/${ref.repo}#${ref.number}`.toLowerCase() : `${ref.owner}/${ref.repo}`.toLowerCase()
}

export function githubUrl(ref: GithubRef): string {
  const base = `https://github.com/${ref.owner}/${ref.repo}`
  return ref.kind === 'pr' ? `${base}/pull/${ref.number}` : base
}

/** Parse a github.com repo or pull request URL; anything else returns null. */
export function parseGithubUrl(href: string): GithubRef | null {
  const m = /^https?:\/\/(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:\/pull\/(\d+)(?:\/(?:files|commits))?)?\/?(?:[?#].*)?$/.exec(href)
  if (!m || GITHUB_RESERVED.has(m[1].toLowerCase())) return null
  return m[3] ? { kind: 'pr', owner: m[1], repo: m[2], number: Number(m[3]) } : { kind: 'repo', owner: m[1], repo: m[2] }
}

function stripFencedCode(source: string): string {
  const out: string[] = []
  let fence: { char: string; len: number } | null = null
  for (const line of source.split('\n')) {
    if (fence) {
      const close = /^[ \t]*(`{3,}|~{3,})[ \t]*\r?$/.exec(line)
      if (close && close[1][0] === fence.char && close[1].length >= fence.len) fence = null
      continue
    }
    const open = /^[ \t]*(`{3,}|~{3,})(.*)$/.exec(line)
    if (open && (open[1][0] === '~' || !open[2].includes('`'))) {
      fence = { char: open[1][0], len: open[1].length }
      continue
    }
    out.push(line)
  }
  return out.join('\n')
}

/** MDX source with fenced/inline code and HTML/MDX comments removed. */
export function stripCode(source: string): string {
  return stripFencedCode(source).replace(
    /(?<!`)(`+)(?!`)(?:(?!\r?\n[ \t]*\r?\n)[\s\S])*?(?<!`)\1(?!`)|<!--[\s\S]*?-->|\{\/\*[\s\S]*?\*\/\}/g,
    '',
  )
}

/** Every http(s) URL in a post's MDX source outside code and comments, trailing punctuation trimmed. */
export function findUrls(source: string): string[] {
  return [...stripCode(source).matchAll(/https?:\/\/[^\s)"'<>\]`{}]+/g)].map(([raw]) => raw.replace(/[.,;:!?)]+$/, ''))
}

/** Repo and PR links in a post's MDX source, ignoring fenced/inline code and comments. */
export function findGithubRefs(source: string): GithubRef[] {
  const seen = new Map<string, GithubRef>()
  for (const url of findUrls(source)) {
    const ref = parseGithubUrl(url)
    if (ref) seen.set(refKey(ref), ref)
  }
  return [...seen.values()]
}
