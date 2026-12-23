import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Compiler } from '../src/main/latex/compile'
import { JobReader } from '../src/main/readJob'

const root = mkdtempSync(join(tmpdir(), 'resumy-job-'))
afterAll(() => rmSync(root, { recursive: true, force: true }))
const at = (n: string) => join(root, n)
const reader = () => new JobReader(at('work'))
const read = (n: string, as = n) => reader().read(as, new Uint8Array(readFileSync(at(n))))
const RASTER = `ObjC.import('PDFKit'); ObjC.import('AppKit')
function run(a) {
  const doc = $.PDFDocument.alloc.initWithURL($.NSURL.fileURLWithPath(a[0])), p = doc.pageAtIndex(0), s = p.boundsForBox(0).size, k = 200 / 72
  const t = p.thumbnailOfSizeForBox($.NSMakeSize(s.width * k, s.height * k), 0).TIFFRepresentation
  $.NSBitmapImageRep.imageRepWithData(t).representationUsingTypeProperties($.NSBitmapImageFileTypePNG, $({})).writeToFileAtomically(a[1], true)
  doc.writeToFileWithOptions(a[2], $({ '/Encrypt': 1, UserPassword: 'x', OwnerPassword: 'y', PDFDocumentUserPasswordOption: 'x', PDFDocumentOwnerPasswordOption: 'y' }))
}`

beforeAll(async () => {
  writeFileSync(at('jd.txt'), 'Backend Engineer Intern\nRequired: Node.js, TypeScript, PostgreSQL and Docker.\nNice to have: AWS – Kubernetes “K8s”.\n')
  for (const f of ['docx', 'doc', 'rtf']) execFileSync('textutil', ['-convert', f, '-inputencoding', 'UTF-8', at('jd.txt'), '-output', at(`jd.${f}`)])
  const { pdf } = await new Compiler(at('tex')).compile('jd', '\\documentclass{article}\\begin{document}\\section*{Backend Engineer Intern}Required: Node.js, TypeScript, PostgreSQL and Docker.\n\nNice to have: AWS and Kubernetes. Work with an agile team.\\end{document}')
  writeFileSync(at('jd.pdf'), pdf!)
  execFileSync('osascript', ['-l', 'JavaScript', '-e', RASTER, at('jd.pdf'), at('scan.png'), at('locked.pdf')])
  execFileSync('sips', ['-s', 'format', 'pdf', at('scan.png'), '--out', at('scan.pdf')])
  execFileSync('sips', ['-s', 'format', 'jpeg', at('scan.png'), '--out', at('scan.jpg')])
  writeFileSync(at('bad.pdf'), '%PDF-1.7 broken')
  writeFileSync(at('bad.docx'), 'broken')
  writeFileSync(at('empty.txt'), '')
})

describe('JobReader', () => {
  it.each(['jd.txt', 'jd.docx', 'jd.doc', 'jd.rtf', 'jd.pdf'])('reads %s', async (f) => {
    const r = await read(f)
    expect(r!.scanned).toBe(false)
    for (const w of ['Backend Engineer Intern', 'TypeScript', 'PostgreSQL', 'Docker', 'Kubernetes']) expect(r!.text).toContain(w)
  })
  it.each(['scan.pdf', 'scan.png', 'scan.jpg'])('recognises %s', async (f) => {
    const r = await read(f)
    expect(r!.scanned).toBe(true)
    for (const w of ['TypeScript', 'PostgreSQL', 'Docker', 'Kubernetes']) expect(r!.text).toContain(w)
  }, 60_000)
  it.each([
    ['bad.pdf', 'bad.pdf', /damaged/], ['bad.docx', 'bad.docx', /damaged/], ['empty.txt', 'empty.txt', /empty/],
    ['locked.pdf', 'locked.pdf', /password/], ['jd.docx', 'jd.xlsx', /kind of file/], ['jd.doc', 'x.txt', /kind of file/]
  ])('explains %s as %s', async (f, as, message) => {
    await expect(read(f, as)).rejects.toThrow(message)
  })
  it('goes by contents, not the name, and leaves nothing behind', async () => {
    expect((await read('jd.pdf', '../../evil.docx'))!.text).toContain('Docker')
    expect(readdirSync(at('work'))).toEqual([])
  })
  it('cancels', async () => {
    const r = reader()
    const going = r.read('scan.pdf', new Uint8Array(readFileSync(at('scan.pdf'))))
    setTimeout(() => r.cancel(), 30)
    expect(await going).toBeNull()
  })
})
