import { type ChildProcess, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { JobFile } from '../shared/types'

const TIMEOUT_MS = 90_000
const MAX_BYTES = 20 * 1024 * 1024

/** Run by macOS itself: takes a PDF's text, or recognises it when the page is only a picture. */
const READER = `
ObjC.import('PDFKit'); ObjC.import('AppKit'); ObjC.import('Vision')
function recognise(data) {
  const request = $.VNRecognizeTextRequest.alloc.init
  request.recognitionLevel = 0
  request.usesLanguageCorrection = true
  if (!$.VNImageRequestHandler.alloc.initWithDataOptions(data, $({})).performRequestsError($([request]), null)) return ''
  const lines = []
  for (let i = 0; i < request.results.count; i++) lines.push(request.results.objectAtIndex(i).topCandidates(1).objectAtIndex(0).string.js)
  return lines.join('\\n')
}
function run(argv) {
  const url = $.NSURL.fileURLWithPath(argv[0])
  const done = (o) => JSON.stringify(o)
  if (argv[1] === 'image') return done({ text: recognise($.NSData.dataWithContentsOfURL(url)), scanned: true })
  const pdf = $.PDFDocument.alloc.initWithURL(url)
  if (pdf.isNil()) return done({ error: 'damaged' })
  if (pdf.isLocked) return done({ error: 'locked' })
  const text = pdf.string.isNil() ? '' : pdf.string.js
  if (text.replace(/\\s/g, '').length > 60) return done({ text, scanned: false })
  const pages = []
  for (let i = 0; i < Math.min(pdf.pageCount, 10); i++) {
    const page = pdf.pageAtIndex(i)
    const size = page.boundsForBox(0).size
    const k = 2200 / Math.max(size.width, size.height)
    pages.push(recognise(page.thumbnailOfSizeForBox($.NSMakeSize(size.width * k, size.height * k), 0).TIFFRepresentation))
  }
  return done({ text: pages.join('\\n\\n'), scanned: true })
}`

type Kind = 'pdf' | 'image' | 'docx' | 'doc' | 'rtf' | 'text'

/** Decided by the file's contents, since names can be wrong. */
export function kindOf(name: string, bytes: Uint8Array): Kind | null {
  const start = Buffer.from(bytes.subarray(0, 1024)).toString('latin1')
  const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase()
  if (start.includes('%PDF-')) return 'pdf'
  if (/^\x89PNG|^\xff\xd8\xff|^....ftyp(?:hei|mif)/s.test(start)) return 'image'
  if (start.startsWith('PK') && ext === 'docx') return 'docx'
  if (start.startsWith('\xd0\xcf\x11\xe0') && ext === 'doc') return 'doc'
  if (start.startsWith('{\\rtf')) return 'rtf'
  if ((ext === 'txt' || ext === 'md') && !start.includes('\0')) return 'text'
  return null
}

/** Gets the text out of a job description file, entirely on this Mac. */
export class JobReader {
  private child: ChildProcess | null = null
  private generation = 0
  constructor(private dir: string) {}

  cancel(): void {
    this.generation++
    this.child?.kill('SIGKILL')
    this.child = null
  }

  /** Null when cancelled. */
  async read(name: string, bytes: Uint8Array): Promise<JobFile | null> {
    this.cancel()
    const mine = this.generation
    if (!(bytes instanceof Uint8Array) || bytes.length === 0) throw new Error('That file is empty.')
    if (bytes.length > MAX_BYTES) throw new Error('That file is over 20 MB. Try a smaller one, or paste the text.')
    const kind = kindOf(String(name), bytes)
    if (!kind) {
      const word = /\.docx?$/i.test(name)
      const pdf = /\.pdf$/i.test(name)
      throw new Error(word || pdf ? damaged : 'That kind of file can’t be read. Use a PDF, Word document, text file or image.')
    }
    let got: { text?: string; scanned?: boolean; error?: string }
    if (kind === 'text') got = { text: new TextDecoder().decode(bytes) }
    else {
      await mkdir(this.dir, { recursive: true })
      const path = join(this.dir, `${randomBytes(6).toString('hex')}.${kind}`)
      try {
        await writeFile(path, bytes)
        if (mine !== this.generation) return null
        if (kind === 'pdf' || kind === 'image') {
          const out = await this.run('/usr/bin/osascript', ['-l', 'JavaScript', '-e', READER, path, kind])
          if (mine !== this.generation) return null
          try { got = JSON.parse(out) as typeof got } catch { got = { error: 'damaged' } }
        } else got = { text: await this.run('/usr/bin/textutil', ['-convert', 'txt', '-stdout', '-format', kind, path]) }
      } finally {
        await rm(path, { force: true })
      }
    }
    if (mine !== this.generation) return null
    if (got.error === 'locked') throw new Error('That PDF needs a password. Save an unlocked copy, or paste the text.')
    if (got.error) throw new Error(damaged)
    const text = clean(got.text ?? '')
    if (text.length < 20) throw new Error('No text was found in that file. Try another copy, or paste the text.')
    return { text, scanned: got.scanned === true }
  }

  private run(bin: string, args: string[]): Promise<string> {
    return new Promise((resolve, reject) => {
      const child = spawn(bin, args, { stdio: ['ignore', 'pipe', 'ignore'] })
      this.child = child
      let out = ''
      let late = false
      const timer = setTimeout(() => { late = true; child.kill('SIGKILL') }, TIMEOUT_MS)
      child.stdout.setEncoding('utf8').on('data', (d: string) => { out += d })
      child.on('error', () => { clearTimeout(timer); reject(new Error('That file couldn’t be read. Paste the text instead.')) })
      child.on('close', () => {
        clearTimeout(timer)
        if (this.child === child) this.child = null
        if (late) reject(new Error('Reading that file took too long. Paste the text instead.'))
        else resolve(out)
      })
    })
  }
}

const damaged = 'That file couldn’t be opened. It may be damaged. Try another copy, or paste the text.'

function clean(text: string): string {
  return text
    .replace(/\r\n?|[\u2028\u2029\f\v]/g, '\n')
    .replace(/[\0-\x08\x0e-\x1f\ufffc]/g, '')
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}
