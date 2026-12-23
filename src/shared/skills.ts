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
