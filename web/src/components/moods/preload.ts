import { safeJson } from '../../lib/safeJson'
import { createMoodCycle, MOOD_CYCLE_KEY } from './cycle'
import { DESKTOP_MQ } from './media'
import type { MoodSlot } from './types'

/**
 * Runs inline in <head> (serialized with toString, so it must stay
 * self-contained): picks the first mood exactly as HeroMoodShell would —
 * `#mood=<id>` (or the older `?mood=<id>`) wins, else the one listed after the last seen — and starts its download
 * before the plate script runs. Desktop only; the plate is display:none below it.
 * The pick is saved as seen and handed over on window.__heroMoodFirst, so the
 * plate does not advance again.
 */
function preloadFirstMood(
  moods: Pick<MoodSlot, 'id' | 'src' | 'avif'>[],
  key: string,
  desktopMq: string,
  makeCycle: typeof createMoodCycle,
): void {
  try {
    if (!window.matchMedia(desktopMq).matches) return
    const ids = moods.map((m) => m.id)
    const forced =
      new URLSearchParams((window.location.hash || '').slice(1)).get('mood') ||
      new URLSearchParams(window.location.search).get('mood')
    const cycle = makeCycle(key)
    const id =
      forced && ids.indexOf(forced) !== -1 ? cycle.save(forced) : cycle.advance(ids, cycle.read())
    window.__heroMoodFirst = id
    const hit = moods.find((m) => m.id === id)
    if (hit && hit.src) {
      const link = document.createElement('link')
      link.rel = 'preload'
      link.as = 'image'
      // A browser without AVIF skips a preload of that type; the plate then
      // loads the WebP itself.
      link.href = hit.avif || hit.src
      if (hit.avif) link.type = 'image/avif'
      else if (/\.webp$/.test(hit.src)) link.type = 'image/webp'
      link.setAttribute('fetchpriority', 'high')
      link.setAttribute('data-hero-mood', id)
      document.head.appendChild(link)
    }
  } catch {
    /* never block the page over a preload */
  }
}

/** The inline script source for index.astro's <head>. */
export function firstMoodPreloadScript(moods: MoodSlot[]): string {
  // Only what the script needs; `<` escaped so data can't close the tag.
  const args = [moods.map(({ id, src, avif }) => ({ id, src, avif })), MOOD_CYCLE_KEY, DESKTOP_MQ]
    .map((v) => safeJson(v))
    .join(',')
  return `(${preloadFirstMood})(${args},${createMoodCycle})`
}
