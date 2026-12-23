/** Splits the resume body into sections so they can be moved or hidden without losing a character. */

export interface Section {
  title: string
  hidden: boolean
  text: string
}
export interface Split {
  head: string
  sections: Section[]
  tail: string
}

const HIDE = '%~ '
const SECTION = /^[ \t]*\\section\*?\{((?:[^{}]|\{[^{}]*\})*)\}/

const isHidden = (line: string) => line.startsWith(HIDE)
const strip = (line: string) => (isHidden(line) ? line.slice(HIDE.length) : line)

/** Returns null when the source can't be split safely. */
export function splitSections(tex: string): Split | null {
  const begin = /^[ \t]*\\begin\{document\}[^\n]*\n/m.exec(tex)
  const end = /^[ \t]*\\end\{document\}/m.exec(tex)
  if (!begin || !end || end.index < begin.index) return null
  const bodyStart = begin.index + begin[0].length
  const lines = tex.slice(bodyStart, end.index).split(/(?<=\n)/)

  const starts: { at: number; title: string; hidden: boolean }[] = []
  lines.forEach((line, i) => {
    const m = SECTION.exec(strip(line))
    if (!m) return
    const hidden = isHidden(line)
    let at = i
    // The comment banner directly above a section travels with it.
    while (at > 0 && isHidden(lines[at - 1]) === hidden && /^[ \t]*%/.test(strip(lines[at - 1]))) at--
    starts.push({ at, title: plainTitle(m[1]), hidden })
  })
  if (starts.length === 0) return null

  const sections = starts.map((s, i) => ({
    title: s.title,
    hidden: s.hidden,
    text: lines.slice(s.at, starts[i + 1]?.at ?? lines.length).join('')
  }))
  if (!sections.every((s) => s.text.endsWith('\n') && balanced(s.text))) return null
  return {
    head: tex.slice(0, bodyStart) + lines.slice(0, starts[0].at).join(''),
    sections,
    tail: tex.slice(end.index)
  }
}

export const joinSections = (s: Split): string => s.head + s.sections.map((x) => x.text).join('') + s.tail

export function moveSection(split: Split, from: number, to: number): Split {
  const sections = [...split.sections]
  const [moved] = sections.splice(from, 1)
  sections.splice(to, 0, moved)
  return { ...split, sections }
}

export function toggleSection(split: Split, index: number): Split {
  const sections = split.sections.map((s, i) => {
    if (i !== index) return s
    const lines = s.text.split(/(?<=\n)/)
    const text = lines.map((l) => (s.hidden ? strip(l) : HIDE + l)).join('')
    return { ...s, hidden: !s.hidden, text }
  })
  return { ...split, sections }
}

function plainTitle(s: string): string {
  return s.replace(/\\([&%$#_])/g, '$1').replace(/\\[a-zA-Z]+\s*/g, '').replace(/[{}]/g, '').trim() || 'Untitled'
}

function balanced(text: string): boolean {
  const code = text.split('\n').map(strip).map((l) => l.replace(/(?<!\\)%.*$/, '')).join('\n')
  const stack: string[] = []
  // Template macros open and close lists in pairs, so only real environments are checked here.
  for (const m of code.matchAll(/\\(begin|end)\{([^}]*)\}/g)) {
    if (m[1] === 'begin') stack.push(m[2])
    else if (stack.pop() !== m[2]) return false
  }
  if (stack.length) return false
  let depth = 0
  for (const m of code.matchAll(/\\.|[{}]/g)) {
    if (m[0] === '{') depth++
    else if (m[0] === '}' && --depth < 0) return false
  }
  const count = (re: RegExp) => (code.match(re) ?? []).length
  return depth === 0 && count(/\\resume\w*ListStart\b/g) === count(/\\resume\w*ListEnd\b/g)
}
