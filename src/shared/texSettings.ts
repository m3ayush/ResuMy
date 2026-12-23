/** Reads and writes layout settings directly in the LaTeX source. */

export type Paper = 'letter' | 'a4'
export type FontId = 'roboto' | 'fira' | 'noto' | 'source' | 'charter' | 'cormorant'

/** null means "whatever the template does", which writes nothing to the file. */
export interface Spacing {
  side: number | null
  top: number | null
  line: number | null
  section: number | null
  item: number | null
}
export interface Settings extends Spacing {
  paper: Paper | null
  size: 10 | 11 | 12 | null
  font: FontId | null
}

export const FONTS: Record<FontId, { label: string; line: string; pkg: string }> = {
  roboto: { label: 'Roboto', pkg: 'roboto', line: '\\usepackage[sfdefault]{roboto}' },
  fira: { label: 'Fira Sans', pkg: 'FiraSans', line: '\\usepackage[sfdefault]{FiraSans}' },
  noto: { label: 'Noto Sans', pkg: 'noto-sans', line: '\\usepackage[sfdefault]{noto-sans}' },
  source: { label: 'Source Sans', pkg: 'sourcesanspro', line: '\\usepackage[default]{sourcesanspro}' },
  charter: { label: 'Charter (serif)', pkg: 'charter', line: '\\usepackage{charter}' },
  cormorant: { label: 'Cormorant Garamond (serif)', pkg: 'CormorantGaramond', line: '\\usepackage{CormorantGaramond}' }
}

/** `base` is what the template itself uses, shown when the value is null. */
export const LIMITS: Record<keyof Spacing, { min: number; max: number; step: number; base: number }> = {
  side: { min: 0.4, max: 1.2, step: 0.05, base: 0.4 },
  top: { min: 0.3, max: 1.2, step: 0.05, base: 0.3 },
  line: { min: 0.92, max: 1.3, step: 0.01, base: 1 },
  section: { min: -6, max: 12, step: 0.5, base: 0 },
  item: { min: -2, max: 8, step: 0.5, base: 0 }
}

export const NO_SPACING: Spacing = { side: null, top: null, line: null, section: null, item: null }

const OPEN = '% >>> ResuMy layout settings (written by the app; delete this block to undo them)'
const CLOSE = '% <<< ResuMy layout settings'
const BLOCK = /^% >>> ResuMy layout settings[^\n]*\n% (\{[^\n]*\})\n[\s\S]*?^% <<< ResuMy layout settings\n/m
const CLASS = /^([ \t]*\\documentclass\[)([^\]]*)(\]\{[^}]*\})/m
const DOC = /^[ \t]*\\begin\{document\}/m
const fontRe = new RegExp(
  `^[ \\t]*\\\\usepackage(?:\\[[^\\]]*\\])?\\{(${Object.values(FONTS).map((f) => f.pkg).join('|')})\\}`,
  'm'
)

export function readSettings(tex: string): Settings {
  const opts = (CLASS.exec(tex)?.[2] ?? '').split(',').map((s) => s.trim())
  const size = opts.map((o) => /^(10|11|12)pt$/.exec(o)?.[1]).find(Boolean)
  const pkg = fontRe.exec(tex)?.[1]
  const font = (Object.keys(FONTS) as FontId[]).find((k) => FONTS[k].pkg === pkg) ?? null
  const spacing: Spacing = { ...NO_SPACING }
  const block = BLOCK.exec(tex)
  if (block) {
    try {
      const saved = JSON.parse(block[1]) as Record<string, unknown>
      for (const key of Object.keys(spacing) as (keyof Spacing)[]) {
        const v = saved[key]
        if (typeof v === 'number' && Number.isFinite(v)) spacing[key] = clamp(key, v)
      }
    } catch {
      // A hand-edited block: treat it as template defaults; the next change rewrites it.
    }
  }
  return {
    paper: opts.includes('a4paper') ? 'a4' : opts.includes('letterpaper') ? 'letter' : null,
    size: size ? (Number(size) as 10 | 11 | 12) : null,
    font,
    ...spacing
  }
}

function clamp(key: keyof Spacing, v: number): number {
  const { min, max } = LIMITS[key]
  return Number(Math.min(max, Math.max(min, v)).toFixed(3))
}

/** Which controls can work on this source. A false value disables the control. */
export function supported(tex: string): { classOptions: boolean; font: boolean; spacing: boolean } {
  return { classOptions: CLASS.test(tex), font: fontRe.test(tex), spacing: DOC.test(tex) }
}

export function writeSettings(tex: string, change: Partial<Settings>): string {
  let out = tex
  if (change.paper) out = setClassOption(out, /^(a4|letter)paper$/, change.paper === 'a4' ? 'a4paper' : 'letterpaper')
  if (change.size) out = setClassOption(out, /^\d+pt$/, `${change.size}pt`)
  if (change.font) out = out.replace(fontRe, () => FONTS[change.font!].line)
  const keys = Object.keys(NO_SPACING) as (keyof Spacing)[]
  if (keys.some((k) => k in change)) {
    const now = readSettings(out)
    const next = { ...NO_SPACING }
    for (const k of keys) {
      const v = k in change ? change[k]! : now[k]
      next[k] = v === null || v === undefined ? null : clamp(k, v)
    }
    out = writeBlock(out, next)
  }
  return out
}

function setClassOption(tex: string, match: RegExp, value: string): string {
  return tex.replace(CLASS, (_all, a: string, opts: string, c: string) => {
    const list = opts.split(',')
    const i = list.findIndex((o) => match.test(o.trim()))
    if (i >= 0) list[i] = value
    else if (opts.trim() === '') return a + value + c
    else list.push(value)
    return a + list.join(',') + c
  })
}

function writeBlock(tex: string, s: Spacing): string {
  const bare = tex.replace(BLOCK, '')
  const set = Object.fromEntries(Object.entries(s).filter(([, v]) => v !== null))
  if (Object.keys(set).length === 0) return bare
  const l = [OPEN, `% ${JSON.stringify(set)}`]
  if (s.side !== null) {
    l.push(
      `\\setlength{\\oddsidemargin}{\\dimexpr ${s.side}in-1in\\relax}`,
      '\\setlength{\\evensidemargin}{\\oddsidemargin}',
      `\\setlength{\\textwidth}{\\dimexpr\\paperwidth-${s.side}in-${s.side}in\\relax}`
    )
  }
  if (s.top !== null) {
    l.push(
      `\\setlength{\\topmargin}{\\dimexpr ${s.top}in-1in-\\headheight-\\headsep\\relax}`,
      `\\setlength{\\textheight}{\\dimexpr\\paperheight-${s.top}in-${s.top}in\\relax}`
    )
  }
  if (s.line !== null) l.push(`\\linespread{${s.line}}\\selectfont`)
  if (s.section !== null) {
    // Slip the extra space in *before* the last skip so LaTeX still merges that skip as usual.
    l.push(
      '\\let\\resumySection\\section',
      '\\renewcommand{\\section}{\\par\\begingroup\\skip0=\\lastskip\\relax' +
        `\\vskip-\\skip0\\relax\\vskip ${s.section}pt\\relax\\vskip\\skip0\\relax\\endgroup\\resumySection}`
    )
  }
  if (s.item !== null) {
    l.push(`\\ifdefined\\setlist\\setlist{first={\\addtolength{\\itemsep}{${s.item}pt}}}\\fi`)
  }
  l.push(CLOSE, '')
  return bare.replace(DOC, (m) => l.join('\n') + m)
}

/** The name on the resume, used for download file names. */
export function ownerName(tex: string): string {
  // The name is the first large text in the body, or a \name command.
  const code = tex.replace(/(?<!\\)%.*$/gm, '')
  const body = code.slice(Math.max(0, code.indexOf('\\begin{document}')))
  const large = /\\(?:Huge|huge|LARGE|Large)\b(?:[\s{]|\\[a-zA-Z]+)*([^{}\\\n]+)/.exec(body)?.[1]
  const name = /\\name\s*\{([^{}\\]+)\}(?:\s*\{([^{}\\]+)\})?/.exec(code)
  return large?.trim() || name?.slice(1).filter(Boolean).join(' ').trim() || 'Resume'
}

export function fileBase(tex: string, company: string, role: string): string {
  const clean = (s: string) =>
    s.normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_+|_+$/g, '').slice(0, 60)
  return [ownerName(tex), company, role].map(clean).filter(Boolean).join('_') || 'Resume'
}
