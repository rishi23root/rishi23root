import { DEFAULT_SITE_ORIGIN, isExternalHref } from './links'

type MdxAttr = { type?: string; name?: string; value?: unknown }

type Node = {
  type?: string
  tagName?: string
  name?: string
  properties?: Record<string, unknown>
  attributes?: MdxAttr[]
  children?: Node[]
}

export type RehypeExternalLinksOptions = {
  siteUrl?: string
}

/** Open external `<a>` links in Markdown/MDX in a new tab with `rel="noopener noreferrer"`. */
export function rehypeExternalLinks(options: RehypeExternalLinksOptions = {}) {
  const siteUrl = options.siteUrl ?? DEFAULT_SITE_ORIGIN

  return (tree: Node) => {
    walk(tree, (node) => {
      if (!isAnchor(node)) return
      const href = getAttr(node, 'href')
      if (typeof href !== 'string' || !isExternalHref(href, siteUrl)) return

      const existingTarget = getAttr(node, 'target')
      const hasExplicitTarget = hasAttrValue(existingTarget)
      if (!hasExplicitTarget) {
        setAttr(node, 'target', '_blank')
      }

      const effectiveTarget = hasExplicitTarget ? existingTarget : '_blank'
      if (typeof effectiveTarget === 'string' && effectiveTarget.trim().toLowerCase() === '_blank') {
        const existingRel = getAttr(node, 'rel')
        if (!isMdxExpression(existingRel)) {
          setAttr(node, 'rel', mergeRel(existingRel))
        }
      }
    })
  }
}

function isMdxJsx(node: Node): boolean {
  return node.type === 'mdxJsxFlowElement' || node.type === 'mdxJsxTextElement'
}

function isAnchor(node: Node): boolean {
  if (node.tagName === 'a') return true
  return isMdxJsx(node) && node.name === 'a'
}

function isMdxExpression(value: unknown): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as { type?: unknown }).type === 'mdxJsxAttributeValueExpression'
  )
}

function hasAttrValue(value: unknown): boolean {
  if (typeof value === 'string') return value.trim().length > 0
  return isMdxExpression(value)
}

function getAttr(node: Node, name: string): unknown {
  if (isMdxJsx(node)) {
    const attr = node.attributes?.find((a) => a && a.name === name)
    return attr?.value
  }
  return node.properties?.[name]
}

function setAttr(node: Node, name: string, value: string) {
  if (isMdxJsx(node)) {
    if (!node.attributes) node.attributes = []
    const attr = node.attributes.find((a) => a && a.name === name)
    if (attr) attr.value = value
    else node.attributes.push({ type: 'mdxJsxAttribute', name, value })
    return
  }
  if (!node.properties) node.properties = {}
  node.properties[name] = value
}

function mergeRel(existing: unknown): string {
  const tokens = Array.isArray(existing)
    ? existing.flatMap((v) => (typeof v === 'string' ? v.split(/\s+/) : []))
    : typeof existing === 'string'
      ? existing.split(/\s+/)
      : []
  const out = tokens.filter(Boolean)
  const lower = new Set(out.map((t) => t.toLowerCase()))
  for (const required of ['noopener', 'noreferrer']) {
    if (!lower.has(required)) {
      out.push(required)
      lower.add(required)
    }
  }
  return out.join(' ')
}

function walk(node: Node, visit: (node: Node) => void) {
  visit(node)
  node.children?.forEach((child) => walk(child, visit))
}
