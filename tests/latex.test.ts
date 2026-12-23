import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { fitToOnePage } from '../src/main/fit'
import { Compiler } from '../src/main/latex/compile'
import { Storage } from '../src/main/storage'
import { FONTS, LIMITS, writeSettings, type FontId, type Settings, type Spacing } from '../src/shared/texSettings'

const base = readFileSync(new URL('../resources/base.tex', import.meta.url), 'utf8')
const root = mkdtempSync(join(tmpdir(), 'resumy-test-'))
const compiler = new Compiler(join(root, 'tex'))
afterAll(() => rmSync(root, { recursive: true, force: true }))

const bullets = (n: number) =>
  base.replace('\\resumeItem{Studied Unity', () =>
    `${'\\resumeItem{Added an extra bullet to push the resume onto a second page.}\n'.repeat(n)}\\resumeItem{Studied Unity`)
const box = (pdf: Uint8Array) => /\/MediaBox\s*\[([^\]]+)\]/.exec(Buffer.from(pdf).toString('latin1'))?.[1].trim().split(/\s+/).map((n) => Math.round(Number(n)))

describe('compile', () => {
  it('makes the base one Letter page with one harmless issue', async () => {
    const r = await compiler.compile('base', base)
    expect(r).toMatchObject({ status: 'ok', pages: 1 })
    expect(r.issues.map((i) => i.line)).toEqual([137])
  })
  const cases: [string, Partial<Settings>][] = [
    ['a4', { paper: 'a4' }],
    ...([10, 12] as const).map((size): [string, Partial<Settings>] => [`${size}pt`, { size }]),
    ...(Object.keys(FONTS) as FontId[]).map((font): [string, Partial<Settings>] => [font, { font }]),
    ...(Object.keys(LIMITS) as (keyof Spacing)[]).flatMap((k): [string, Partial<Settings>][] => [
      [`${k}-min`, { [k]: LIMITS[k].min }], [`${k}-max`, { [k]: LIMITS[k].max }]
    ])
  ]
  it.concurrent.each(cases)('setting %s compiles with no new errors', async (name, change) => {
    const r = await compiler.compile(name, writeSettings(base, change))
    expect(r.status).toBe('ok')
    expect(r.issues).toHaveLength(1)
  })
  it('really changes the page size', async () => {
    // Uncompressed objects make the page size readable.
    const plain = (t: string) => '\\pdfobjcompresslevel=0\n' + t
    const size = async (p: 'a4' | 'letter') => box((await compiler.compile('box', plain(writeSettings(base, { paper: p })))).pdf!)
    expect(await size('letter')).toEqual([0, 0, 612, 792])
    expect(await size('a4')).toEqual([0, 0, 595, 842])
  })
  it('reports broken LaTeX and recovers', async () => {
    const bad = await compiler.compile('x', base.replace('\\begin{document}', '\\begin{document}\\nosuch'))
    expect(bad.issues[0].message).toContain('\\nosuch')
    expect((await compiler.compile('x', 'not latex')).status).toBe('failed')
    expect((await compiler.compile('x', base)).status).toBe('ok')
  })
  it('keeps only the newest request', async () => {
    const [a, b] = await Promise.all([compiler.compile('race', base), compiler.compile('race', base)])
    expect([a.status, b.status]).toEqual(['cancelled', 'ok'])
  })
})

describe('fit', () => {
  it('every suggestion compiles to one page', async () => {
    const tex = bullets(3)
    expect((await compiler.compile('two', tex)).pages).toBe(2)
    const { suggestions } = await fitToOnePage(compiler, tex)
    console.log(suggestions.map((s) => `${s.title}: ${s.detail}`))
    expect(suggestions.length).toBeGreaterThan(1)
    for (const s of suggestions) expect((await compiler.compile('check', s.tex)).pages, s.title).toBe(1)
  })
  it('says so when nothing is enough', async () => {
    const r = await fitToOnePage(compiler, bullets(40))
    expect(r.suggestions).toEqual([])
    expect(r.tightestPdf).not.toBeNull()
  })
  it('stops when replaced', async () => {
    const [a] = await Promise.all([fitToOnePage(compiler, bullets(3)), fitToOnePage(compiler, bullets(3))])
    expect(a.cancelled).toBe(true)
  })
})

describe('storage', () => {
  it('creates from the base, versions, restores and rejects bad ids', async () => {
    const s = new Storage(join(root, 'data'), base)
    await s.init()
    const m = await s.create('Google / India', 'SDE')
    expect((await s.open(m.id)).tex).toBe(base)
    await s.save(m.id, 'v2')
    await s.saveVersion(m.id, 'v2', 'manual')
    await s.saveVersion(m.id, 'v2', 'manual')
    await s.saveVersion(m.id, 'v3', 'download')
    const v = await s.versions(m.id)
    expect(v.map((x) => x.kind)).toEqual(['download', 'manual'])
    expect(await s.readVersion(m.id, v[1].file)).toBe('v2')
    expect((await s.open('base')).tex).toBe(base)
    await s.setBase('new base')
    expect(await s.readVersion('base', (await s.versions('base'))[0].file)).toBe(base)
    expect((await s.list()).map((x) => x.company)).toEqual(['Google / India'])
    await expect(s.open('../base')).rejects.toThrow()
    await expect(s.readVersion(m.id, '../main.tex')).rejects.toThrow()
    await expect(s.save('gone-1', 'x')).rejects.toThrow()
  })
})
