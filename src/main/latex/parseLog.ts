import type { TexIssue } from '../../shared/types'

const STOPPED = 'LaTeX stopped early. Fix the first error above, or check that \\end{document} is still there.'

/** Turns pdfLaTeX's log into short messages a non-LaTeX person can act on. */
export function parseLog(log: string): TexIssue[] {
  const issues: TexIssue[] = []
  const lines = log.split('\n')
  lines.forEach((text, i) => {
    const m = /^(?:\.\/)?main\.tex:(\d+): (.*)$/.exec(text)
    if (m) {
      const after = lines.slice(i + 1, i + 12).join('\n')
      issues.push({ severity: /no line here to end/.test(m[2]) ? 'warning' : 'error', line: Number(m[1]), raw: m[2], message: explain(m[2], after) })
    } else if (/^! /.test(text)) {
      const at = /^l\.(\d+)/m.exec(lines.slice(i + 1, i + 14).join('\n'))
      issues.push({ severity: 'error', line: at ? Number(at[1]) : null, raw: text.slice(2), message: explain(text.slice(2), '') })
    }
  })
  if (/requires either XeTeX or|cannot-use-pdftex/.test(log)) {
    issues.length = 0
    issues.push({ severity: 'error', line: null, raw: 'needs xelatex', message: 'This template is made for XeLaTeX (it uses the fontspec package). ResuMy uses pdfLaTeX, so remove fontspec and its font commands, or start from the sample resume.' })
  }
  const seen = new Set<string>()
  return issues.filter((x) => {
    const key = STOPPED === x.message ? STOPPED : `${x.line}|${x.raw}`
    return seen.has(key) ? false : (seen.add(key), true)
  })
}

function explain(raw: string, after: string): string {
  if (/Undefined control sequence/.test(raw)) {
    const line = /^l\.\d+ (.*)$/m.exec(after)?.[1] ?? ''
    const cmd = /(\\[a-zA-Z@]+)\s*$/.exec(line)?.[1]
    return cmd ? `LaTeX doesn't know the command ${cmd}. Check its spelling.` : `There's a command here LaTeX doesn't know. Check its spelling.`
  }
  if (/There's no line here to end/.test(raw)) return 'A line break (\\\\) comes right after a blank line. Harmless: it is ignored. Remove the blank line above to clear this.'
  if (/Missing \\begin\{document\}/.test(raw)) return 'There is text before \\begin{document}, or that line is missing. Resume text has to come after it.'
  if (/Missing \$ inserted/.test(raw)) return 'A special character needs a backslash. Write \\_ for an underscore, or \\^{} for a caret.'
  if (/Misplaced alignment tab/.test(raw)) return 'Write \\& instead of & in normal text.'
  if (/macro parameter character/.test(raw)) return 'Write \\# instead of # in normal text.'
  if (/File `([^']+)' not found/.test(raw)) {
    const file = /`([^']+)'/.exec(raw)![1]
    const name = /^([\w-]+)\.sty$/.exec(file)?.[1]
    return `The LaTeX file ${file} isn't installed on this Mac.${name ? ` To add it, open Terminal and run: ~/Library/TinyTeX/bin/*/tlmgr install ${name}` : ''}`
  }
  if (/Extra \}|Too many \}/.test(raw)) return 'There is a closing brace } with no matching opening brace {.'
  if (/Runaway argument|Paragraph ended before|File ended while|Missing \} inserted/.test(raw)) return 'An opening brace { is never closed. Add the missing }.'
  const env = /\\begin\{([^}]+)\}.*ended by \\end\{([^}]+)\}/.exec(raw)
  if (env) return `A "${env[1]}" block is closed as "${env[2]}". Each \\begin needs a matching \\end.`
  if (/perhaps a missing \\item|missing \\item/.test(raw)) return 'Text inside a list has to start with \\item (or \\resumeItem).'
  if (/Unicode character/.test(raw)) return `The font can't show this character: ${/character (.*?) \(/.exec(raw)?.[1] ?? 'unknown'}. Replace it with plain text.`
  if (/Emergency stop|no legal \\end|Fatal error/.test(raw)) return STOPPED
  return raw.replace(/^LaTeX Error: /, '')
}

/** Catches a mistake LaTeX accepts silently: "50% faster" hides the rest of the line. */
export function lint(tex: string): TexIssue[] {
  return tex.split('\n').flatMap((text, i) => {
    const at = /(?<!\\)%/.exec(text)
    if (!at || !/\d$/.test(text.slice(0, at.index)) || !/\S/.test(text.slice(at.index + 1))) return []
    return [{
      severity: 'warning' as const,
      line: i + 1,
      raw: text,
      message: 'Everything after % on this line is hidden from your resume. Write \\% for a percent sign.'
    }]
  })
}
