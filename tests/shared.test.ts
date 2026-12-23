import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { fileBase, FONTS, NO_SPACING, ownerName, readSettings, writeSettings, type FontId } from '../src/shared/texSettings'
import { joinSections, moveSection, splitSections, toggleSection } from '../src/shared/sections'
import { findLine } from '../src/shared/findText'
import { lint, parseLog } from '../src/main/latex/parseLog'

const base = readFileSync(new URL('../resources/base.tex', import.meta.url), 'utf8')

describe('settings', () => {
  it('reads the base resume as Letter, 11pt, Roboto, no overrides', () => {
    expect(readSettings(base)).toEqual({ paper: 'letter', size: 11, font: 'roboto', ...NO_SPACING })
  })
  it('switches to A4 and back without changing anything else', () => {
    const a4 = writeSettings(base, { paper: 'a4' })
    expect(a4).toContain('\\documentclass[a4paper,11pt]{article}')
    expect(writeSettings(a4, { paper: 'letter' })).toBe(base)
  })
  it('round-trips every font', () => {
    for (const f of Object.keys(FONTS) as FontId[]) {
      const t = writeSettings(base, { font: f })
      expect(readSettings(t).font).toBe(f)
      expect(writeSettings(t, { font: 'roboto' })).toBe(base)
    }
  })
  it('writes one block, keeps other values, and removes it cleanly', () => {
    const a = writeSettings(base, { line: 0.96 })
    const b = writeSettings(a, { section: -3 })
    expect(readSettings(b)).toMatchObject({ line: 0.96, section: -3, item: null })
    expect(b.match(/>>> ResuMy/g)).toHaveLength(1)
    expect(writeSettings(b, NO_SPACING)).toBe(base)
  })
  it('clamps values and survives a damaged block', () => {
    expect(readSettings(writeSettings(base, { line: 0.1 })).line).toBe(0.92)
    const broken = writeSettings(base, { line: 0.96 }).replace('{"line":0.96}', '{oops}')
    expect(readSettings(broken).line).toBeNull()
    expect(writeSettings(broken, NO_SPACING)).toBe(base)
  })
  it('names downloads', () => {
    expect(ownerName(base)).toBe('Alex Sample')
    expect(ownerName('\\begin{document}{\\LARGE \\textbf{Priya Example}}\\\\ x')).toBe('Priya Example')
    expect(ownerName('\\begin{document}\\textbf{\\Huge \\scshape Jake Ryan} \\\\')).toBe('Jake Ryan')
    expect(ownerName('\\name{Ada}{Sample}\n\\begin{document}% {\\Huge No}\nx')).toBe('Ada Sample')
    expect(ownerName('\\begin{document}x')).toBe('Resume')
    expect(fileBase(base, 'Google / India', 'SDE-1')).toBe('Alex_Sample_Google_India_SDE_1')
    expect(fileBase(base, '../../etc', '')).toBe('Alex_Sample_etc')
  })
})

describe('sections', () => {
  const split = splitSections(base)!
  it('finds all six and rejoins exactly', () => {
    expect(split.sections.map((s) => s.title)).toEqual(['Education', 'Technical Skills', 'Projects', 'Achievements', 'Certifications', 'Experience'])
    expect(joinSections(split)).toBe(base)
  })
  it('hide then show restores the exact text, for every section', () => {
    split.sections.forEach((_, i) => {
      const hidden = joinSections(toggleSection(split, i))
      const again = splitSections(hidden)!
      expect(again.sections.map((s) => s.hidden)).toEqual(split.sections.map((_s, j) => j === i))
      expect(joinSections(toggleSection(again, i))).toBe(base)
    })
  })
  it('hides neighbours independently', () => {
    let s = split
    for (const i of [1, 2, 3]) s = splitSections(joinSections(toggleSection(s, i)))!
    expect(s.sections.map((x) => x.hidden)).toEqual([false, true, true, true, false, false])
    for (const i of [2, 1, 3]) s = splitSections(joinSections(toggleSection(s, i)))!
    expect(joinSections(s)).toBe(base)
  })
  it('reorder then undo restores the exact text', () => {
    const moved = splitSections(joinSections(moveSection(split, 5, 1)))!
    expect(moved.sections[1].title).toBe('Experience')
    expect(moved.sections[1].text).toContain('%-----------EXPERIENCE')
    expect(joinSections(moveSection(moved, 1, 5))).toBe(base)
  })
  it('refuses source it cannot split safely', () => {
    expect(splitSections(base.replace('\\end{itemize}\n\\vspace{-13pt}\n\n%-----------PROJECTS', '\n%-----------PROJECTS'))).toBeNull()
    expect(splitSections('hello')).toBeNull()
  })
})

describe('log', () => {
  it('explains errors with their line', () => {
    const log = "./main.tex:12: Undefined control sequence.\nl.12 \\textbff\n             {x}\n./main.tex:137: LaTeX Error: There's no line here to end.\n"
    const got = parseLog(log)
    expect(got.map((x) => x.line)).toEqual([12, 137])
    expect(got[0].message).toContain('\\textbff')
  })
  it('says how to fix a missing package or a XeLaTeX template', () => {
    expect(parseLog("./main.tex:2: LaTeX Error: File `tikzducks.sty' not found.\n")[0].message).toMatch(/tlmgr install tikzducks$/)
    const xe = parseLog('/x/fontspec.sty:45: Fatal Package fontspec Error: The fontspec package requires either XeTeX or\n(fontspec)                      LuaTeX.\n')
    expect(xe).toHaveLength(1)
    expect(xe[0].message).toContain('XeLaTeX')
  })
  it('warns about an unescaped percent sign only', () => {
    expect(lint(base)).toEqual([])
    expect(lint('Made it 50% faster')).toHaveLength(1)
    expect(lint('Made it 50\\% faster')).toHaveLength(0)
  })
})

describe('findLine', () => {
  const at = (s: string) => base.split('\n')[(findLine(base, s) ?? 0) - 1] ?? ''
  it('finds the source of text seen in the PDF', () => {
    expect(at('Operating Systems, Computer Networks')).toContain('Core CS')
    expect(at('verification and reduce duplicate records.')).toContain('Automated renewal alerts')
    expect(at('TravelBoard | Next.js, TypeScript, Firebase   Jul. 2026 – Present')).toContain('TravelBoard')
    expect(at('Alex Sample')).toContain('\\Huge')
    expect(findLine(base, 'zebra quartz')).toBeNull()
  })
})
