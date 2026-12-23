/** Reads and edits skills and bullets in the resume source. Nothing here guesses: unknown layouts return null or []. */
import { splitSections } from './sections'

export interface SkillLine {
  label: string
  /** Position of the line's closing brace in the source. */
  end: number
  text: string
}

const SPECIAL = /(?<!\\)[&%#_$]/g
export const escapeTex = (s: string): string => s.replace(SPECIAL, (c) => `\\${c}`)

/** The text a reader sees, without commands, links' addresses or comments. */
export function plainText(tex: string): string {
  return tex
    .replace(/(?<!\\)%.*$/gm, '')
    .replace(/\\href\s*\{[^{}]*\}/g, '')
    .replace(/\\(?:begin|end)\{[^}]*\}(?:\[[^\]]*\])?/g, ' ')
    .replace(/\\[vh]space\*?\{[^}]*\}/g, ' ')
    .replace(/\\\\(?:\[[^\]]*\])?/g, ' ')
    .replace(/\\[a-zA-Z]+\*?/g, '')
    .replace(/(?<!\\)\$/g, '')
    .replace(/\}\s*\{/g, ' ')
    .replace(/(?<!\\)[{}]/g, '')
    .replace(/\\([&%#_${}])/g, '$1')
    .replace(/---?/g, '–')
    .replace(/\s+/g, ' ')
    .trim()
}

const ALIASES = [
  ['node.js', 'nodejs', 'node'], ['react', 'react.js', 'reactjs'], ['next.js', 'nextjs'], ['express.js', 'expressjs', 'express'],
  ['vue.js', 'vuejs', 'vue'], ['javascript', 'js'], ['typescript', 'ts'], ['postgresql', 'postgres'], ['mongodb', 'mongo'],
  ['kubernetes', 'k8s'], ['rest api', 'restful api', 'rest', 'restful'], ['tailwind css', 'tailwindcss', 'tailwind'],
  ['object oriented programming', 'object oriented design', 'oop', 'oops'], ['database management systems', 'dbms'],
  ['data structures and algorithms', 'data structures & algorithms', 'dsa'], ['operating systems', 'os'],
  ['aws', 'amazon web services'], ['gcp', 'google cloud platform', 'google cloud'], ['machine learning', 'ml'],
  ['large language models', 'llm'], ['retrieval augmented generation', 'rag'], ['generative ai', 'genai', 'gen ai'],
  ['go', 'golang'], ['ci/cd', 'ci cd', 'continuous integration'], ['c#', 'csharp'], ['.net', 'dotnet']
]
/** Also ordinary English words or fragments, so they only count when capitalised. */
const AMBIGUOUS = new Set(['go', 'rest', 'express', 'react', 'node', 'js', 'ts', 'os', 'ml', 'c', 'r', 'swift', 'rust', 'spring', 'flask', 'spark', 'excel', 'oops', 'restful'])

const singular = (s: string) => (s.length > 3 && /[^s]s$/.test(s) && !/\.js$/.test(s) ? s.slice(0, -1) : s)
const tidy = (s: string) => s.replace(/(?<=\p{L})-(?=\p{L})/gu, ' ').replace(/\s+/g, ' ').trim()

function names(skill: string): string[] {
  // "Retrieval-Augmented Generation (RAG)" is either name.
  const both = /^(.+?)\s*\(([^()]+)\)$/.exec(skill.trim())
  if (both) return [...names(both[1]), ...names(both[2])]
  const s = singular(tidy(skill).toLowerCase().replace(/(?<=\S) (?:pipelines?|frameworks?|library|libraries|design|development)$/, (m, at: number, all: string) => (/^object oriented/.test(all) ? m : '')))
  const group = ALIASES.find((g) => g.some((a) => singular(a) === s))
  return group ? group.map(singular) : [s]
}

/** Whether plain text mentions the skill, under any common spelling. */
export function hasSkill(plain: string, skill: string): boolean {
  const text = tidy(plain)
  return names(skill).some((name) => {
    if (!name) return false
    const body = name.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')
    const re = new RegExp(`(?<![\\p{L}\\p{N}.+#])${body}s?(?![\\p{L}\\p{N}+#])`, 'giu')
    for (const m of text.matchAll(re)) if (!AMBIGUOUS.has(name) || /^\p{Lu}/u.test(m[0])) return true
    return false
  })
}

/** What the reader can see in the sections. The heading (name, phone, email) is never part of it. */
export function visibleBody(tex: string): string | null {
  const split = splitSections(tex)
  return split && split.sections.filter((s) => !s.hidden).map((s) => s.text).join('')
}

function closing(text: string, open: number): number {
  let depth = 0
  for (let i = open; i < text.length; i++) {
    if (text[i] === '\\') i++
    else if (text[i] === '{') depth++
    else if (text[i] === '}' && --depth === 0) return i
  }
  return -1
}

/** Hides comments without moving anything, so positions still match the source. */
const blankComments = (s: string) => s.replace(/(?<!\\)%.*$/gm, (m) => ' '.repeat(m.length))

/** Lines written as \textbf{Label}{: one, two} in the visible skills section. */
export function readSkillLines(tex: string): SkillLine[] {
  const split = splitSections(tex)
  if (!split) return []
  let at = split.head.length
  for (const s of split.sections) {
    if (!s.hidden && /skill|technolog/i.test(s.title)) {
      const text = blankComments(s.text)
      return [...text.matchAll(/\\textbf\{((?:\\.|[^{}\\])*)\}\s*(?=\{\s*:)/g)].flatMap((m) => {
        const open = m.index + m[0].length
        const end = closing(text, open)
        return end < 0 ? [] : [{ label: plainText(m[1]), end: at + end, text: plainText(text.slice(open + 1, end)).replace(/^:\s*/, '') }]
      })
    }
    at += s.text.length
  }
  return []
}

export const isListed = (tex: string, skill: string): boolean => readSkillLines(tex).some((l) => hasSkill(l.text, skill))

/** Adds the skill to the end of a line. Unchanged if already listed; null if that line isn't there. */
export function addSkill(tex: string, label: string, skill: string): string | null {
  if (isListed(tex, skill)) return tex
  const line = readSkillLines(tex).find((l) => l.label === label)
  if (!line) return null
  const before = tex.slice(0, line.end).trimEnd()
  const join = /:$|,$/.test(before) ? ' ' : ', '
  return before + join + escapeTex(skill) + tex.slice(before.length)
}

function bulletSpans(tex: string): { from: number; to: number }[] {
  const start = tex.search(/^[ \t]*\\begin\{document\}/m)
  const text = blankComments(tex)
  return [...text.matchAll(/\\resumeItem\s*\{/g)].flatMap((m) => {
    const open = m.index + m[0].length - 1
    const to = m.index > start ? closing(text, open) : -1
    return to < 0 ? [] : [{ from: open + 1, to }]
  })
}

/** The source of every visible \resumeItem. */
export const readBullets = (tex: string): string[] => bulletSpans(tex).map((b) => tex.slice(b.from, b.to))

/** Null when the original bullet is no longer there exactly as it was. */
export function replaceBullet(tex: string, before: string, after: string): string | null {
  const span = bulletSpans(tex).find((b) => tex.slice(b.from, b.to) === before)
  return span ? tex.slice(0, span.from) + after + tex.slice(span.to) : null
}

export interface SkillGroup {
  label: string
  /** Source of each skill. */
  items: string[]
  /** Exact source of an unchanged line. */
  raw?: string
}
interface Block { groups: SkillGroup[]; from: number; to: number; gap: string }

function splitItems(source: string): string[] {
  const items: string[] = []
  let depth = 0
  let start = 0
  for (let i = 0; i <= source.length; i++) {
    const c = source[i]
    if (c === '\\') i++
    else if (c === '{' || c === '(') depth++
    else if (c === '}' || c === ')') depth--
    else if (c === undefined || (c === ',' && depth <= 0)) {
      const item = source.slice(start, i).trim()
      if (item) items.push(item)
      start = i + 1
    }
  }
  return items
}

/** The headings as one editable block, or null if something else sits between them. */
function readBlock(tex: string): Block | null {
  const lines = readSkillLines(tex)
  if (lines.length === 0) return null
  const spans = lines.map((l) => {
    // The line runs from its \textbf to its closing brace.
    let from = l.end
    do from = tex.lastIndexOf('\\textbf{', from - 1)
    while (from >= 0 && !/^\\textbf\{(?:\\.|[^{}\\])*\}\s*\{\s*:/.test(tex.slice(from, l.end)))
    return { from, to: l.end + 1 }
  })
  if (spans.some((s) => s.from < 0)) return null
  const gaps = spans.slice(1).map((s, i) => tex.slice(spans[i].to, s.from))
  if (!gaps.every((g) => /^\s*\\\\(?:\[[^\]]*\])?\s*$/.test(g))) return null
  const groups = spans.map((s, i) => {
    const raw = tex.slice(s.from, s.to)
    const head = /^\\textbf\{(?:\\.|[^{}\\])*\}\s*\{\s*:/.exec(raw)![0]
    return { label: lines[i].label, items: splitItems(raw.slice(head.length, -1)), raw }
  })
  if (groups.some((g) => /(?<!\\)%/.test(g.raw))) return null
  return { groups, from: spans[0].from, to: spans.at(-1)!.to, gap: gaps[0] ?? ' \\\\\n' }
}

export const readSkillGroups = (tex: string): SkillGroup[] | null => readBlock(tex)?.groups ?? null

/** Null if the headings can't be edited safely, or none would be left. */
export function writeSkillGroups(tex: string, groups: SkillGroup[]): string | null {
  const block = readBlock(tex)
  if (!block || groups.length === 0) return null
  const text = groups.map((g) => g.raw ?? `\\textbf{${escapeTex(g.label)}}{: ${g.items.join(', ')}}`).join(block.gap)
  return tex.slice(0, block.from) + text + tex.slice(block.to)
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** Why a heading can't be used, or null if it can. */
export function headingProblem(groups: SkillGroup[], label: string, current?: string): string | null {
  const name = label.trim()
  if (!name) return 'Give the heading a name.'
  if (name.length > 40) return 'Keep the heading under 40 characters.'
  if (/[\\{}~^:]/.test(name)) return 'Use only letters, numbers and simple punctuation, without a colon.'
  if (groups.some((g) => g.label !== current && same(g.label, name))) return 'You already have that heading.'
  return null
}

export const renameGroup = (groups: SkillGroup[], at: number, label: string): SkillGroup[] =>
  groups.map((g, i) => (i === at && g.label !== label.trim() ? { label: label.trim(), items: g.items } : g))

export function swapGroups(groups: SkillGroup[], a: number, b: number): SkillGroup[] {
  const next = [...groups]
  ;[next[a], next[b]] = [next[b], next[a]]
  return next
}

/** Takes the picked skills ("group:item") out and, if a heading is given, adds them there. A new heading goes after the first one they came from. */
export function moveItems(groups: SkillGroup[], picked: Set<string>, to: string | null): SkillGroup[] {
  const taken: string[] = []
  let first = -1
  const next = groups.map((g, i) => {
    // Skills already under the chosen heading stay where they are.
    if (to !== null && same(g.label, to)) return g
    const items = g.items.filter((item, n) => {
      if (!picked.has(`${i}:${n}`)) return true
      taken.push(item)
      if (first < 0) first = i
      return false
    })
    return items.length === g.items.length ? g : { label: g.label, items }
  })
  if (to === null || taken.length === 0) return next
  const target = next.findIndex((g) => same(g.label, to))
  if (target >= 0) next[target] = { label: next[target].label, items: [...next[target].items, ...taken] }
  else next.splice(first + 1, 0, { label: to.trim(), items: taken })
  return next
}

/** Adds the skill under a heading, creating the heading at the end if it isn't there. */
export function addSkillUnder(tex: string, heading: string, skill: string): string | null {
  if (isListed(tex, skill)) return tex
  const existing = readSkillLines(tex).find((l) => same(l.label, heading))
  if (existing) return addSkill(tex, existing.label, skill)
  const groups = readSkillGroups(tex)
  if (!groups || headingProblem(groups, heading)) return null
  return writeSkillGroups(tex, [...groups, { label: heading.trim(), items: [escapeTex(skill)] }])
}
