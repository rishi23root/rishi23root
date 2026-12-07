/**
 * `?q=` search for a filtered listing (`/projects/`, `/writing/`). On a
 * category or tag page the first search swaps in the full listing, fetched
 * from `allPath`, so a search always spans everything.
 */

export type DirectorySearchOptions = {
  /** `project` or `writing`: the `data-<name>-*` hooks in the markup. */
  name: string
  /** The unfiltered listing, e.g. `/projects/`. */
  allPath: string
  /** Label of the active category or tag; empty on the unfiltered listing. */
  activeLabel: string
  /** Text for the empty state; `label` is empty once the full listing is shown. */
  emptyMessage: (query: string, label: string) => string
  /** Called with the list after its items were replaced by the full listing. */
  onItemsReplaced?: (list: Element) => void
}

type AllListing = { items: Element[]; intro: Element | null; title: string }

export function initDirectorySearch(options: DirectorySearchOptions): void {
  const { name, allPath, emptyMessage, onItemsReplaced } = options
  const filtersRoot = document.querySelector(`[data-${name}-filters]`)
  const list = document.querySelector(`[data-${name}-list]`)
  if (!filtersRoot || !list) return

  const itemSelector = `[data-${name}-item]`
  const searchInput = filtersRoot.querySelector<HTMLInputElement>(`[data-${name}-search]`)
  const filterLinks = Array.from(filtersRoot.querySelectorAll<HTMLAnchorElement>('.project-cat'))
  const statusEl = document.querySelector<HTMLElement>(`[data-${name}-status]`)
  const statusText = document.querySelector(`[data-${name}-status-text]`)
  const emptyEl = document.querySelector<HTMLElement>(`[data-${name}-empty]`)
  const emptyText = document.querySelector(`[data-${name}-empty-text]`)
  const resetBtns = Array.from(document.querySelectorAll(`[data-${name}-reset]`))
  let items = Array.from(list.querySelectorAll<HTMLElement>(itemSelector))
  let activeLabel = options.activeLabel

  let allPromise: Promise<AllListing | null> | null = null
  let switchedToAll = !activeLabel
  const preloadAll = (): Promise<AllListing | null> => {
    if (switchedToAll) return Promise.resolve(null)
    if (allPromise) return allPromise
    const request = fetch(allPath)
      .then((res) => (res.ok ? res.text() : null))
      .then((html) => {
        if (!html) return null
        const doc = new DOMParser().parseFromString(html, 'text/html')
        const fetched = Array.from(doc.querySelectorAll(`[data-${name}-list] ${itemSelector}`))
        return fetched.length ? { items: fetched, intro: doc.querySelector('.page-intro'), title: doc.title } : null
      })
      .catch(() => null)
      .then((data) => {
        // A failed load is not kept, so the next search tries again.
        if (!data && allPromise === request) allPromise = null
        return data
      })
    allPromise = request
    return request
  }

  const switchToAll = async () => {
    if (switchedToAll) return
    const data = await preloadAll()
    if (!data || switchedToAll) return
    switchedToAll = true
    activeLabel = ''
    const adopted = data.items.map((el) => document.importNode(el, true) as HTMLElement)
    list.replaceChildren(...adopted)
    items = adopted
    onItemsReplaced?.(list)

    const intro = document.querySelector('.page-intro')
    if (intro && data.intro) intro.innerHTML = data.intro.innerHTML
    if (data.title) document.title = data.title

    for (const link of filterLinks) {
      const isAll = link.getAttribute('href') === allPath
      link.classList.toggle('is-active', isAll)
      if (isAll) link.setAttribute('aria-current', 'page')
      else link.removeAttribute('aria-current')
    }
  }

  let query = (new URLSearchParams(window.location.search).get('q') ?? '').trim()
  if (searchInput && query) searchInput.value = query

  const syncUrl = () => {
    const next = new URLSearchParams()
    if (query) next.set('q', query)
    const qs = next.toString()
    const basePath = switchedToAll ? allPath : window.location.pathname
    window.history.replaceState(null, '', `${basePath}${qs ? `?${qs}` : ''}${window.location.hash}`)
  }

  const apply = (updateUrl: boolean) => {
    if (updateUrl) syncUrl()
    const tokens = query.toLowerCase().split(/\s+/).filter(Boolean)
    let shown = 0
    for (const item of items) {
      const haystack = item.dataset.search ?? ''
      const match = tokens.every((token) => haystack.includes(token))
      item.hidden = !match
      if (match) shown++
    }

    if (statusEl && statusText) {
      statusEl.hidden = !tokens.length || shown === 0
      const parts = [`${shown} of ${items.length}`]
      if (activeLabel) parts.push(activeLabel)
      if (tokens.length) parts.push(`“${query}”`)
      statusText.textContent = parts.join(' · ')
    }
    if (emptyEl) {
      emptyEl.hidden = shown > 0
      if (emptyText) emptyText.textContent = emptyMessage(query, activeLabel)
    }
  }

  const clear = () => {
    query = ''
    if (searchInput) searchInput.value = ''
    apply(true)
  }

  searchInput?.addEventListener('focus', () => {
    void preloadAll()
  })

  searchInput?.addEventListener('input', async () => {
    query = searchInput.value.trim()
    if (query && !switchedToAll) await switchToAll()
    apply(true)
  })

  searchInput?.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && searchInput.value) clear()
  })

  for (const btn of resetBtns) {
    btn.addEventListener('click', () => {
      clear()
      searchInput?.focus()
    })
  }

  if (query && !switchedToAll) {
    void switchToAll().then(() => apply(true))
  } else {
    apply(false)
  }
}
