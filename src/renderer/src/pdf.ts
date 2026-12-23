import * as pdfjs from 'pdfjs-dist'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

// pdf.js takes ownership of the bytes, so hand it a copy.
export const loadPdf = (bytes: Uint8Array): Promise<PDFDocumentProxy> => pdfjs.getDocument({ data: bytes.slice() }).promise

export interface Line {
  page: number
  x: number
  right: number
  /** Baseline, in points from the top of the page. */
  y: number
  text: string
  bullet: boolean
  size: number
  /** Has a right-hand column, such as a date. */
  columns: boolean
}
export interface PageText {
  lines: Line[]
  height: number
}

export async function readText(doc: PDFDocumentProxy): Promise<PageText[]> {
  const pages: PageText[] = []
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n)
    const { height } = page.getViewport({ scale: 1 })
    const { items } = await page.getTextContent()
    const rows: { y: number; parts: { x: number; w: number; s: string; size: number }[] }[] = []
    for (const it of items) {
      if (!('str' in it) || !it.str.trim()) continue
      const y = height - it.transform[5]
      const part = { x: it.transform[4], w: it.width, s: it.str, size: Math.abs(it.transform[3]) }
      const row = rows.find((r) => Math.abs(r.y - y) < 3)
      if (row) row.parts.push(part)
      else rows.push({ y, parts: [part] })
    }
    const lines = rows.sort((a, b) => a.y - b.y).flatMap(({ y, parts }): Line[] => {
      parts.sort((a, b) => a.x - b.x)
      const bullet = /^[•·∙]$/.test(parts[0].s.trim())
      const words = bullet ? parts.slice(1) : parts
      if (words.length === 0) return []
      let text = ''
      let end = words[0].x
      let columns = false
      for (const p of words) {
        if (p.x - end > 20) columns = true
        if (text && p.x - end > 1 && !text.endsWith(' ') && !p.s.startsWith(' ')) text += p.x - end > 20 ? '   ' : ' '
        text += p.s
        end = p.x + p.w
      }
      return [{ page: n, x: words[0].x, right: end, y, text: text.trim(), bullet, size: words[0].size, columns }]
    })
    pages.push({ lines, height })
  }
  return pages
}

export interface Trim {
  before: string
  spill: string
  words: number
}

/** Lines that wrapped for only a word or two, so a tiny cut saves a whole line. */
export function shortWraps(pages: PageText[]): Trim[] {
  return pages.flatMap(({ lines }) => {
    const edge = Math.max(0, ...lines.map((l) => l.right))
    return lines.flatMap((line, i): Trim[] => {
      const prev = lines[i - 1]
      const words = line.text.split(/\s+/)
      if (!prev || prev.columns || line.bullet || Math.abs(line.size - prev.size) > 0.5 || words.length > 3 || Math.abs(line.x - prev.x) > 1.5 || line.y - prev.y > 18) return []
      // It is a wrap only if its first word could not have fitted on the line above.
      const first = ((line.right - line.x) * words[0].length) / line.text.length
      if (prev.right + 3 + first < edge - 2) return []
      return [{ before: prev.text, spill: line.text, words: words.length }]
    })
  })
}

const LINE = 13.6

/** Whole lines of free space at the bottom of page 1. */
export function spareLines(pages: PageText[], marginInches: number): number {
  const p = pages[0]
  const last = p?.lines.at(-1)
  return last ? Math.max(0, Math.floor((p.height - marginInches * 72 - last.y) / LINE)) : 0
}

/** Lines to lose to get back to one page. LaTeX moves whole blocks, so space left on page 1 counts. */
export function linesOver(pages: PageText[], marginInches: number): number {
  const spilled = pages.slice(1).reduce((n, p) => n + p.lines.length, 0)
  return spilled === 0 ? 0 : Math.max(1, spilled - spareLines(pages, marginInches))
}

/** True when text is cut off by the bottom edge, which only odd or broken code can cause. */
export const runsOff = (pages: PageText[]): boolean => pages.some((p) => p.lines.some((l) => l.y > p.height - 7))
