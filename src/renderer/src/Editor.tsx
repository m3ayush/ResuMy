import type { PDFDocumentProxy } from 'pdfjs-dist'
import { type PointerEvent, useCallback, useEffect, useRef, useState } from 'react'
import type { CompileResult, FitSuggestion, OpenedResume, TexIssue } from '../../shared/types'
import { CodeEditor, type CodeHandle } from './CodeEditor'
import { FitPanel } from './FitPanel'
import { NameDialog } from './Home'
import { LayoutPanel } from './LayoutPanel'
import { findLine } from '../../shared/findText'
import { MatchPanel } from './MatchPanel'
import { loadPdf, type PageText, readText, runsOff } from './pdf'
import { PdfPreview } from './PdfPreview'
import { SkillsPanel } from './SkillsPanel'
import { AtsPanel, VersionsPanel } from './SidePanels'
import { errorText, titleOf } from './util'

type Tab = 'layout' | 'skills' | 'match' | 'fit' | 'versions' | 'ats'
const TABS: [Tab, string][] = [['layout', 'Layout'], ['skills', 'Skills'], ['match', 'Match'], ['fit', 'Fit'], ['versions', 'Versions'], ['ats', 'ATS']]
interface Shown { doc: PDFDocumentProxy; pages: PageText[]; tex: string }

export function Editor({ opened, onBack }: { opened: OpenedResume; onBack(): void }) {
  const [meta, setMeta] = useState(opened.meta)
  const { id } = meta
  const isBase = id === 'base'
  const [tex, setTex] = useState(opened.tex)
  const [saved, setSaved] = useState(opened.tex)
  const [saveError, setSaveError] = useState('')
  const [shown, setShown] = useState<Shown | null>(null)
  const [issues, setIssues] = useState<TexIssue[]>([])
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [auto, setAuto] = useState(() => localStorage.getItem('auto') !== 'off')
  const [tab, setTab] = useState<Tab | null>('layout')
  const [trial, setTrial] = useState<{ fix: FitSuggestion; doc: PDFDocumentProxy | null } | null>(null)
  const [zoom, setZoom] = useState<number | 'fit'>('fit')
  const [scale, setScale] = useState(1)
  const [split, setSplit] = useState(() => Number(localStorage.getItem('split')) || 46)
  const [renaming, setRenaming] = useState(false)
  const [logOpen, setLogOpen] = useState(false)
  const [versionsKey, setVersionsKey] = useState(0)
  const [toast, setToast] = useState<{ text: string; path?: string; bad?: boolean } | null>(null)
  const code = useRef<CodeHandle>(null)
  const panes = useRef<HTMLDivElement>(null)
  const texRef = useRef(tex)
  const savedRef = useRef(saved)
  const run = useRef(0)
  const versioned = useRef(false)

  const flush = useCallback(async () => {
    const now = texRef.current
    if (now === savedRef.current) return true
    try {
      await window.api.save(id, now)
      savedRef.current = now
      setSaved(now)
      setSaveError('')
      return true
    } catch (e) {
      setSaveError(errorText(e))
      return false
    }
  }, [id])

  const compile = useCallback(async () => {
    const mine = ++run.current
    const source = texRef.current
    setBusy(true)
    try {
      const r: CompileResult = await window.api.compile('main', source)
      if (mine !== run.current || r.status === 'cancelled') return
      setIssues(r.issues)
      setFailed(r.status !== 'ok')
      if (r.pdf) {
        const doc = await loadPdf(r.pdf)
        const pages = await readText(doc)
        if (mine !== run.current) return
        setShown((before) => {
          if (pages.length > 1 && (before?.pages.length ?? 1) === 1) setTab((t) => (t === 'match' || t === 'skills' ? t : 'fit'))
          return { doc, pages, tex: source }
        })
      }
    } catch (e) {
      if (mine === run.current) setToast({ text: errorText(e), bad: true })
    } finally {
      if (mine === run.current) setBusy(false)
    }
  }, [])

  useEffect(() => { void compile() }, [compile])
  useEffect(() => {
    if (tex === savedRef.current) return
    const t = setTimeout(() => void flush(), 400)
    return () => clearTimeout(t)
  }, [tex, flush])
  useEffect(() => {
    if (!auto || tex === shown?.tex) return
    const t = setTimeout(() => void compile(), 500)
    return () => clearTimeout(t)
    // Only typing (or turning auto on) should schedule a compile, not its own result.
  }, [tex, auto, compile])
  useEffect(() => {
    window.api.onFlush(async () => { await flush() })
    return () => { run.current++; window.api.onFlush(async () => {}) }
  }, [flush])
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 8000)
    return () => clearTimeout(t)
  }, [toast])
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (!e.metaKey || e.defaultPrevented) return
      if (e.key === 's' || e.key === 'Enter') { e.preventDefault(); void flush(); void compile() }
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  }, [flush, compile])

  const changed = (next: string) => { texRef.current = next; setTex(next); setTrial(null) }
  const apply = (next: string) => code.current?.replace(next)
  /** The resume as it was before any job description change is kept once per visit. */
  const applyMatch = async (next: string) => {
    if (!versioned.current) {
      await window.api.saveVersion(id, texRef.current, 'match')
      versioned.current = true
      setVersionsKey((k) => k + 1)
    }
    apply(next)
  }
  const leave = async () => { if (await flush()) onBack() }

  const tryFix = async (fix: FitSuggestion | null) => {
    if (!fix) return setTrial(null)
    setTrial({ fix, doc: null })
    try {
      const r = await window.api.compile('preview', fix.tex)
      if (!r.pdf) return
      const doc = await loadPdf(r.pdf)
      setTrial((t) => (t?.fix === fix ? { fix, doc } : t))
    } catch (e) {
      setTrial(null)
      setToast({ text: errorText(e), bad: true })
    }
  }
  const pick = async (page: number, x: number, y: number) => {
    if (trial) return
    // Match the clicked text first; SyncTeX often only knows the enclosing block.
    const hit = shown?.pages[page - 1]?.lines.find((l) => y <= l.y + 4 && y >= l.y - 14 && x >= l.x - 20 && x <= l.right + 20)
    const line = (hit && findLine(texRef.current, hit.text)) ?? (await window.api.locate('main', page, x, y))
    if (line) code.current?.goTo(line)
  }
  const act = async (work: () => Promise<{ text: string; path?: string; bad?: boolean } | null>) => {
    try {
      const t = await work()
      if (t) setToast(t)
    } catch (e) {
      setToast({ text: errorText(e), bad: true })
    }
  }
  const nameOf = (p: string) => p.slice(p.lastIndexOf('/') + 1)
  const download = () => act(async () => {
    await flush()
    const r = await window.api.download(id, texRef.current)
    setVersionsKey((k) => k + 1)
    if (!r.path) return { text: `No PDF was made. ${r.error}`, bad: true }
    return { text: `Saved ${nameOf(r.path)} to Downloads${r.pages > 1 ? `. It has ${r.pages} pages` : ''}`, path: r.path }
  })
  const exportTex = () => act(async () => {
    const path = await window.api.exportTex(id, texRef.current)
    return path ? { text: `Saved ${nameOf(path)} to Downloads`, path } : null
  })
  const makeBase = () => act(async () => ((await window.api.setAsBase(texRef.current)) ? { text: 'This is now your base resume' } : null))

  const resize = (e: PointerEvent<HTMLDivElement>) => {
    const bar = e.currentTarget
    bar.setPointerCapture(e.pointerId)
    const box = panes.current!.getBoundingClientRect()
    let value = split
    bar.onpointermove = (m) => { value = Math.min(75, Math.max(25, ((m.clientX - box.left) / box.width) * 100)); setSplit(value) }
    bar.onpointerup = () => { bar.onpointermove = null; bar.onpointerup = null; localStorage.setItem('split', String(value)) }
  }
  /** To the next multiple of 5%, since fitting to the width gives odd numbers like 98%. */
  const zoomStep = (up: boolean) => {
    const now = Math.round(scale * 100)
    const next = up ? Math.floor(now / 5) * 5 + 5 : Math.ceil(now / 5) * 5 - 5
    setZoom(Math.min(400, Math.max(30, next)) / 100)
  }
  const errors = issues.filter((i) => i.severity === 'error').length
  const pageCount = shown?.pages.length ?? 0

  return (
    <div className="editor">
      <header className="bar drag">
        <button onClick={() => void leave()}>‹ All resumes</button>
        <div className="title">
          <b>{isBase ? 'Base resume' : titleOf(meta)}</b>
          {!isBase && meta.company && <span>{meta.role}</span>}
          {!isBase && <button className="plain" onClick={() => setRenaming(true)}>Rename</button>}
        </div>
        <span className={`status ${saveError ? 'bad' : ''}`} role="status">{saveError ? `Not saved: ${saveError}` : tex === saved ? 'Saved' : 'Saving…'}</span>
        <button onClick={() => void exportTex()}>Export .tex</button>
        {!isBase && <button onClick={() => void makeBase()}>Set as base</button>}
        <button className="primary" onClick={() => void download()}>Download PDF</button>
      </header>
      {isBase && <div className="notice">You’re editing the base. Changes here apply to every new resume, not to existing ones.</div>}

      <div className="work">
        <div className="panes" ref={panes} style={{ gridTemplateColumns: `minmax(0, ${split}fr) 7px minmax(0, ${100 - split}fr)` }}>
          <section className="pane">
            <div className="tools">
              <button title="Bold (⌘B)" aria-label="Bold" onClick={() => code.current?.command('bold')}><b>B</b></button>
              <button title="Italic (⌘I)" aria-label="Italic" onClick={() => code.current?.command('italic')}><i>I</i></button>
              <button onClick={() => code.current?.command('link')}>Link</button>
              <span className="grow" />
              <span className="quiet">⌘F to find</span>
            </div>
            <CodeEditor ref={code} initial={opened.tex} issues={issues} onChange={changed} onRun={() => void compile()} />
          </section>
          <div className="divider" onPointerDown={resize} role="separator" aria-orientation="vertical" />
          <section className="pane preview">
            <div className="tools">
              <button className="run" onClick={() => void compile()} title="⌘Enter">{busy ? 'Compiling…' : 'Recompile'}</button>
              <label className="check"><input type="checkbox" checked={auto} onChange={(e) => { setAuto(e.target.checked); localStorage.setItem('auto', e.target.checked ? 'on' : 'off') }} />Auto</label>
              {issues.length > 0 && <button className={`pill ${errors ? 'bad' : ''}`} aria-expanded={logOpen} onClick={() => setLogOpen(!logOpen)}>{issues.length} issue{issues.length === 1 ? '' : 's'}</button>}
              <span className="grow" />
              {pageCount > 0 && <button className={`pill ${pageCount > 1 || runsOff(shown!.pages) ? 'warn' : ''}`} onClick={() => setTab('fit')}>{pageCount} page{pageCount === 1 ? '' : 's'}</button>}
              <button aria-label="Zoom out" onClick={() => zoomStep(false)}>−</button>
              <button onClick={() => setZoom('fit')} title="Fit to width">{Math.round(scale * 100)}%</button>
              <button aria-label="Zoom in" onClick={() => zoomStep(true)}>+</button>
            </div>
            {failed && <div className="notice bad" role="alert">{errors ? 'This code can’t be turned into a PDF yet.' : 'No PDF was made.'}{shown && ' Showing the last version that worked.'}</div>}
            {(logOpen || errors > 0) && issues.length > 0 && (
              <ul className="issues">
                {issues.map((i, n) => (
                  <li key={n}><span>{i.message}</span>{i.line && <button onClick={() => code.current?.goTo(i.line!)}>Line {i.line}</button>}</li>
                ))}
              </ul>
            )}
            {trial && (
              <div className="notice trial">
                <span>{trial.doc ? 'Previewing' : 'Preparing'}: <b>{trial.fix.title}</b></span>
                <button onClick={() => setTrial(null)}>Cancel</button>
                <button className="primary" onClick={() => void act(async () => { await (trial.fix.id.startsWith('match-') ? applyMatch(trial.fix.tex) : apply(trial.fix.tex)); return null })}>Apply</button>
              </div>
            )}
            <PdfPreview doc={trial?.doc ?? shown?.doc ?? null} zoom={zoom} onScale={setScale} onPick={(p, x, y) => void pick(p, x, y)} />
          </section>
        </div>
        <aside className={`side ${tab ? '' : 'closed'}`}>
          <div className="tabs" role="tablist">
            {TABS.filter(([t]) => !isBase || t !== 'match').map(([t, label]) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(tab === t ? null : t)}>{label}</button>)}
          </div>
          {tab === 'skills' && <SkillsPanel tex={tex} pages={pageCount} onApply={apply} onShowFit={() => setTab('fit')} />}
          {tab === 'layout' && <LayoutPanel tex={tex} isBase={isBase} onApply={apply} />}
          {!isBase && (
            <MatchPanel id={id} tex={tex} pages={pageCount} hidden={tab !== 'match'} trialId={trial?.fix.id ?? null}
              onTry={(s) => void tryFix(s)} onApply={applyMatch} onShowFit={() => setTab('fit')} onEditHeadings={() => setTab('skills')} />
          )}
          {tab === 'fit' && (
            <FitPanel tex={tex} compiledTex={shown?.tex ?? ''} pages={shown?.pages ?? []} trialId={trial?.fix.id ?? null}
              onTry={(s) => void tryFix(s)} onApply={apply} onGoTo={(t) => { const line = findLine(tex, `${t.before.split(' ').slice(-4).join(' ')} ${t.spill}`); if (line) code.current?.goTo(line) }} />
          )}
          {tab === 'versions' && <VersionsPanel id={id} tex={tex} refresh={versionsKey} onRestore={apply} />}
          {tab === 'ats' && <AtsPanel pages={shown?.pages ?? []} />}
        </aside>
      </div>

      {toast && (
        <div className={`toast ${toast.bad ? 'bad' : ''}`} role="status">
          <span>{toast.text}</span>
          {toast.path && <button onClick={() => void window.api.reveal(toast.path!)}>Show in Finder</button>}
          <button className="plain" aria-label="Dismiss" onClick={() => setToast(null)}>✕</button>
        </div>
      )}
      {renaming && (
        <NameDialog heading="Rename resume" button="Save" company={meta.company} role={meta.role} onClose={() => setRenaming(false)}
          onDone={(c, r) => void act(async () => { setMeta(await window.api.rename(id, c, r)); setRenaming(false); return null })} />
      )}
    </div>
  )
}
