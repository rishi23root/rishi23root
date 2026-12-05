import type { MoodSlot } from './types'

/**
 * Mood rotation persisted in localStorage: moods show in the order they are
 * listed in site.json, one per desktop page load and one per "next", wrapping
 * from the last to the first. A returning visitor continues after the mood
 * they saw last.
 */
export const MOOD_CYCLE_KEY = 'mood-cycle:v1'

/**
 * The rotation itself. Self-contained on purpose (no references outside its
 * own body): index.astro inlines it with Function#toString so the head script
 * picks the first mood with exactly this code, before the plate script loads.
 */
export function createMoodCycle(key: string) {
  /** Id of the mood seen last, or null. */
  const read = (): string | null => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(key) ?? 'null')
      // Earlier visits saved { order, index }: the mood seen is order[index].
      const id = saved && saved.order ? saved.order[saved.index] : saved && saved.id
      return typeof id === 'string' ? id : null
    } catch {
      return null
    }
  }

  /** The mood listed after `last`; the first when `last` is null or gone. */
  const after = (ids: string[], last: string | null): string => ids[(ids.indexOf(last ?? '') + 1) % ids.length]

  const save = (id: string): string => {
    try {
      window.localStorage.setItem(key, JSON.stringify({ id }))
    } catch {
      /* private mode / storage full: the order still works for this page */
    }
    return id
  }

  /** Move to the mood after `last` and persist it. */
  const advance = (ids: string[], last: string | null): string => save(after(ids, last))

  return { read, after, save, advance }
}

const cycle = createMoodCycle(MOOD_CYCLE_KEY)
const idsOf = (moods: MoodSlot[]) => moods.map((m) => m.id)

/** The mood on this page's plate; other tabs' writes do not move it. */
let current: string | null = null

/** Record the mood now on the plate. */
export function showMood(id: string): void {
  current = cycle.save(id)
}

/** Move on by one and persist it. Returns the mood id to show. */
export function advanceMood(moods: MoodSlot[]): string | null {
  if (!moods.length) return null
  current = cycle.advance(idsOf(moods), current ?? cycle.read())
  return current
}

/** The mood the next advanceMood() will return, without advancing. */
export function peekNextMood(moods: MoodSlot[]): string | null {
  if (moods.length < 2) return null
  return cycle.after(idsOf(moods), current ?? cycle.read())
}
