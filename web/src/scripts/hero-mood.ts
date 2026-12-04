import { adoptCurrentMood, advanceMood, peekNextMood } from '../components/moods/cycle'
import { DESKTOP_MQ } from '../components/moods/media'
import type { MoodSlot } from '../components/moods/types'
import { settleMoodLayout } from '../lib/settleMood'

/** Crossfade length; mirrored by --mood-xfade in global.css. */
const XFADE_MS = 420

/** `?mood=<id>` (links from /mood) forces the first mood shown. */
function readMoodParam(): string | null {
  return new URLSearchParams(window.location.search).get('mood')
}

const byId = (moods: MoodSlot[], id: string | null | undefined) =>
  id ? moods.find((m) => m.id === id) : undefined

/** Display-only title case. Does not change the underlying mood id. */
function displayName(id: string): string {
  return id
    .split(/[-_]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ')
}

function initialSlot(moods: MoodSlot[], forced?: string | null): MoodSlot | null {
  if (!moods.length) return null
  const early = window.__heroMoodFirst
  window.__heroMoodFirst = undefined
  const hit = byId(moods, forced)
  if (hit) return hit
  // The head script already advanced the bag for this load: adopt its pick.
  if (early) {
    const adopted = byId(moods, adoptCurrentMood(moods) ?? early)
    if (adopted) return adopted
  }
  return byId(moods, advanceMood(moods)) ?? moods[0]
}

/** `<picture>` that loads the AVIF where the browser can, else the WebP. */
function makePicture(
  mood: MoodSlot & { src: string },
  priority: 'high' | 'low',
): { picture: HTMLPictureElement; img: HTMLImageElement } {
  const picture = document.createElement('picture')
  // No box of its own: the img lays out as if it sat in the parent.
  picture.style.display = 'contents'
  if (mood.avif) {
    const source = document.createElement('source')
    source.type = 'image/avif'
    source.srcset = mood.avif
    picture.append(source)
  }
  const img = document.createElement('img')
  img.decoding = 'async'
  img.fetchPriority = priority
  picture.append(img)
  // Set last, inside the picture, so the WebP is not requested on its own.
  img.src = mood.src
  return { picture, img }
}

const prefetched = new Set<string>()

function prefetch(mood: MoodSlot) {
  const { src } = mood
  if (!src || prefetched.has(src)) return
  prefetched.add(src)
  makePicture({ ...mood, src }, 'low')
}

/** Run once the page (incl. the first mood image) has loaded, then idle. */
function afterLoad(fn: () => void): () => void {
  let cancelIdle: (() => void) | undefined
  const run = () => {
    if (window.requestIdleCallback) {
      const id = window.requestIdleCallback(fn, { timeout: 2000 })
      cancelIdle = () => window.cancelIdleCallback(id)
    } else {
      const id = window.setTimeout(fn, 200)
      cancelIdle = () => window.clearTimeout(id)
    }
  }
  if (document.readyState === 'complete') run()
  else window.addEventListener('load', run, { once: true })
  return () => {
    window.removeEventListener('load', run)
    cancelIdle?.()
  }
}

/** One still: scene > layer > picture > img. */
function makeStill(mood: MoodSlot & { src: string }, className: string): HTMLElement {
  const scene = document.createElement('div')
  scene.className = `mood-still-scene ${className}`.trim()
  const layer = document.createElement('div')
  layer.className = 'mood-layer'
  const { picture, img } = makePicture(mood, 'high')
  img.alt = ''
  img.width = 720
  img.height = 1280
  img.draggable = false
  layer.append(picture)
  scene.append(layer)
  return scene
}

/**
 * Portrait mood plate (HeroMoodShell.astro). Desktop only (≥1024px): the
 * plate is display:none below that, so nothing is built or downloaded there.
 * Each full desktop load advances the shuffle-bag cycle (no repeats until
 * every mood has been seen). "next" in the caption advances the same cycle in
 * place with a crossfade.
 */
export function initHeroMood(shell: HTMLElement) {
  const template = shell.querySelector<HTMLTemplateElement>('template')
  let moods: MoodSlot[] = []
  try {
    moods = JSON.parse(shell.dataset.moods ?? '[]') as MoodSlot[]
  } catch {
    /* no moods: leave the empty shell */
  }
  if (!template || !moods.length) return

  let mounted = false
  let slot: MoodSlot | null = null
  let revealed = false
  let timer: number | undefined
  let plateReady = false
  let cancelWarm: (() => void) | undefined
  let art: HTMLElement
  let nameEl: HTMLElement

  // The 2.5s await failsafe and <1024px listener live in index.astro's <head>
  // so a blocked script cannot stick in mood-await; settle smoothly once the
  // first still is ready.
  const onPlateReady = () => {
    if (plateReady) return
    plateReady = true
    settleMoodLayout()
  }

  const watchReady = (scene: HTMLElement) => {
    const img = scene.querySelector('img')
    if (!img) return
    if (img.complete) {
      onPlateReady()
      return
    }
    // A still that "next" has already replaced must not settle the layout.
    const ready = () => {
      if (scene.isConnected) onPlateReady()
    }
    img.addEventListener('load', ready, { once: true })
    img.addEventListener('error', ready, { once: true })
  }

  const syncMeta = () => {
    shell.dataset.moodId = slot?.id ?? 'none'
    art.setAttribute(
      'aria-label',
      slot ? slot.alt || `${slot.id} mood illustration` : 'Mood illustration placeholder',
    )
    nameEl.textContent = slot ? displayName(slot.id) : ' '
  }

  // Warm the cache for the one mood "next" will show, and only once the
  // current image has loaded so it never competes with it.
  const warmNext = () => {
    cancelWarm?.()
    cancelWarm = undefined
    const current = slot
    if (!current) return
    cancelWarm = afterLoad(() => {
      const target = byId(moods, peekNextMood(moods))
      if (target && target.id !== current.id) prefetch(target)
    })
  }

  const next = () => {
    let id = advanceMood(moods)
    if (id === slot?.id && moods.length > 1) id = advanceMood(moods)
    const target = byId(moods, id)
    if (!target || target.id === slot?.id) return
    window.clearTimeout(timer)
    const leaving = slot
    slot = target
    art.replaceChildren()
    if (leaving?.src) art.append(makeStill({ ...leaving, src: leaving.src }, 'is-leaving'))
    const entering = target.src ? makeStill({ ...target, src: target.src }, 'is-entering') : null
    if (entering) art.append(entering)
    syncMeta()
    warmNext()
    timer = window.setTimeout(() => {
      art.querySelector('.is-leaving')?.remove()
      if (entering) {
        entering.classList.remove('is-entering')
        watchReady(entering)
      }
    }, XFADE_MS)
  }

  const mount = () => {
    mounted = true
    shell.removeAttribute('aria-hidden')
    shell.dataset.revealed = 'false'
    shell.append(template.content.cloneNode(true))
    art = shell.querySelector<HTMLElement>('.hero-shell-art')!
    nameEl = shell.querySelector<HTMLElement>('.mood-caption-name')!

    // Tap the plate on touch to fully reveal the caption.
    shell.querySelector('.hero-shell-stage')?.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('a,button')) return
      revealed = !revealed
      shell.dataset.revealed = revealed ? 'true' : 'false'
    })

    const nextBtn = shell.querySelector<HTMLButtonElement>('.mood-caption-next')
    nextBtn?.addEventListener('click', (e) => {
      next()
      // A pointer click focuses the button; blur so the focus style doesn't
      // stick after the cursor leaves.
      if (e.detail > 0) nextBtn.blur()
    })

    slot = initialSlot(moods, readMoodParam())
    if (slot?.src) {
      const still = makeStill({ ...slot, src: slot.src }, '')
      art.append(still)
      watchReady(still)
    }
    syncMeta()
  }

  const mq = window.matchMedia(DESKTOP_MQ)
  const sync = () => {
    if (!mq.matches) {
      cancelWarm?.()
      cancelWarm = undefined
      return
    }
    if (!mounted) mount()
    warmNext()
  }
  sync()
  mq.addEventListener('change', sync)
}
