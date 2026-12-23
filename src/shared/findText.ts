/** Finds the source line for text seen in the PDF, ignoring LaTeX commands and punctuation. */
export function findLine(tex: string, seen: string): number | null {
  const want = seen.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
  if (want.length === 0) return null
  const start = Math.max(0, tex.search(/^[ \t]*\\begin\{document\}/m))
  const words: { w: string; at: number }[] = []
  for (const m of tex.slice(start).matchAll(/\\[a-zA-Z]+|^[ \t]*%[^\n]*|[\p{L}\p{N}]+/gmu)) {
    if (/^[\\%\s]/.test(m[0])) continue
    words.push({ w: m[0].toLowerCase(), at: start + m.index + m[0].length })
  }
  let best = { run: 0, end: 0 }
  for (let i = 0; i < words.length; i++) {
    // The seen text may start with something else (a date column, an icon), so any suffix may match.
    for (let j = 0; j < want.length && want.length - j > best.run; j++) {
      let n = 0
      while (j + n < want.length && words[i + n]?.w === want[j + n]) n++
      if (n > best.run) best = { run: n, end: words[i + n - 1].at }
    }
  }
  if (best.run < Math.min(2, want.length)) return null
  return tex.slice(0, best.end).split('\n').length
}
