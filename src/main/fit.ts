import type { FitResult, FitSuggestion } from '../shared/types'
import { LIMITS, readSettings, writeSettings, type Settings, type Spacing } from '../shared/texSettings'
import type { Compiler } from './latex/compile'

const PARALLEL = 3
const LABEL: Record<keyof Spacing, string> = {
  line: 'Line spacing', section: 'Section gap', item: 'Bullet gap', side: 'Side margins', top: 'Top and bottom margins'
}
const show = (k: keyof Spacing, v: number): string =>
  k === 'line' ? v.toFixed(2) : k === 'side' || k === 'top' ? `${v.toFixed(2)} in` : `${v > 0 ? '+' : ''}${v} pt`

let generation = 0

export function cancelFit(compiler: Compiler): void {
  generation++
  compiler.cancel('fit-')
}

/** Finds the smallest layout changes that really compile to one page. */
export async function fitToOnePage(compiler: Compiler, tex: string): Promise<FitResult> {
  cancelFit(compiler)
  const mine = generation
  const live = () => mine === generation
  const slots = Array.from({ length: PARALLEL }, (_, i) => `fit-${i}`)
  const waiting: (() => void)[] = []

  const compile = async (source: string) => {
    while (slots.length === 0) await new Promise<void>((r) => waiting.push(r))
    const key = slots.pop()!
    try {
      return live() ? await compiler.compile(key, source) : null
    } finally {
      slots.push(key)
      waiting.shift()?.()
    }
  }
  const fits = async (change: Partial<Settings>) => (await compile(writeSettings(tex, change)))?.pages === 1

  /** Smallest n in 1..max that fits, or null. Every returned n was compiled and checked. */
  const smallest = async (max: number, change: (n: number) => Partial<Settings>): Promise<number | null> => {
    if (max < 1 || !(await fits(change(max)))) return null
    let lo = 0
    let hi = max
    while (hi - lo > 1 && live()) {
      const mid = Math.floor((lo + hi) / 2)
      if (await fits(change(mid))) hi = mid
      else lo = mid
    }
    return hi
  }

  const now = readSettings(tex)
  const value = (k: keyof Spacing) => now[k] ?? LIMITS[k].base
  const stepsTo = (k: keyof Spacing) => Math.round((value(k) - LIMITS[k].min) / LIMITS[k].step)
  const at = (k: keyof Spacing, n: number) => Number(Math.max(LIMITS[k].min, value(k) - n * LIMITS[k].step).toFixed(3))

  const single = async (k: keyof Spacing): Promise<FitSuggestion | null> => {
    const n = await smallest(stepsTo(k), (i) => ({ [k]: at(k, i) }))
    if (n === null) return null
    const change = { [k]: at(k, n) }
    return { id: k, title: LABEL[k], detail: `${show(k, value(k))} → ${show(k, at(k, n))}`, tex: writeSettings(tex, change) }
  }

  const mixKeys = (['line', 'section', 'item', 'side', 'top'] as const).filter((k) => stepsTo(k) > 0)
  const mix = (n: number): Partial<Settings> => Object.fromEntries(mixKeys.map((k) => [k, at(k, Math.round((stepsTo(k) * n) / 10))]))
  const describe = (c: Partial<Settings>) =>
    mixKeys.filter((k) => c[k] !== value(k)).map((k) => `${LABEL[k].toLowerCase()} ${show(k, c[k] as number)}`).join(', ')

  const balanced = async (): Promise<FitSuggestion | null> => {
    const n = await smallest(mixKeys.length ? 10 : 0, mix)
    return n === null ? null : { id: 'mix', title: 'Balanced mix', detail: describe(mix(n)), tex: writeSettings(tex, mix(n)) }
  }

  const smaller = ([12, 11, 10] as const).filter((s) => now.size !== null && s < now.size)
  const textSize = async (): Promise<FitSuggestion | null> => {
    for (const size of smaller) {
      if (await fits({ size })) return { id: 'size', title: 'Text size', detail: `${now.size} pt → ${size} pt`, tex: writeSettings(tex, { size }) }
    }
    return null
  }

  const found = await Promise.all([balanced(), single('line'), single('section'), single('item'), single('side'), single('top'), textSize()])
  const suggestions = found.filter((s) => s !== null)

  let tightestPdf: Uint8Array | null = null
  if (suggestions.length === 0 && live()) {
    const tightest: Partial<Settings> = { ...mix(10), ...(smaller.length ? { size: 10 as const } : {}) }
    const last = await compile(writeSettings(tex, tightest))
    if (last?.pages === 1) {
      suggestions.push({ id: 'all', title: 'Everything at its smallest', detail: `${describe(mix(10))}, text 10 pt`, tex: writeSettings(tex, tightest) })
    } else tightestPdf = last?.pdf ?? null
  }
  return live() ? { suggestions, tightestPdf, cancelled: false } : { suggestions: [], tightestPdf: null, cancelled: true }
}
