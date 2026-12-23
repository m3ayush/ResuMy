import { type DragEvent, useEffect, useRef, useState } from 'react'
import { addSkillUnder, hasSkill, headingProblem, isListed, plainText, readSkillGroups, readSkillLines, replaceBullet, visibleBody } from '../../shared/skills'
import type { BulletMatch, FitSuggestion, SavedMatch, SkillMatch } from '../../shared/types'
import { errorText } from './util'

const NEW = '\0new'
const EMPTY: SavedMatch = { jd: '', resultFor: '', result: null, skipped: [] }

/** One side of a rewording, with every word the other side lacks marked. */
function Changed({ before, after, gone }: { before: string; after: string; gone?: boolean }) {
  const key = (w: string) => w.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
  const old = new Set(before.split(' ').map(key))
  return <>{after.split(' ').map((w, i) => <span key={i}>{i > 0 && ' '}{old.has(key(w)) ? w : gone ? <s>{w}</s> : <mark>{w}</mark>}</span>)}</>
}

export function MatchPanel(props: {
  id: string; tex: string; pages: number; hidden: boolean; trialId: string | null
  onTry(s: FitSuggestion | null): void; onApply(tex: string): Promise<void>; onShowFit(): void; onEditHeadings(): void
}) {
  const { id, tex } = props
  const [saved, setSaved] = useState<SavedMatch | null>(null)
  const [busy, setBusy] = useState<'' | 'reading' | 'matching'>('')
  const [scanned, setScanned] = useState(false)
  const [over, setOver] = useState(false)
  const [error, setError] = useState('')
  const [lines, setLines] = useState<Record<string, string>>({})
  /** Headings typed by the user, by skill. */
  const [typed, setTyped] = useState<Record<string, string>>({})
  const latest = useRef<SavedMatch | null>(null)
  const dirty = useRef(false)
  const live = useRef(true)
  const run = useRef(0)
  const picker = useRef<HTMLInputElement>(null)

  const store = async () => {
    if (!dirty.current || !latest.current) return
    dirty.current = false
    await window.api.saveMatch(id, latest.current).catch((e: unknown) => { if (live.current) setError(errorText(e)) })
  }
  const update = (change: Partial<SavedMatch>) => {
    latest.current = { ...(latest.current ?? EMPTY), ...change }
    dirty.current = true
    setSaved(latest.current)
  }
  useEffect(() => {
    live.current = true
    window.api.readMatch(id).catch(() => null).then((m) => {
      if (!live.current) return
      latest.current = m ?? EMPTY
      setSaved(latest.current)
    })
    return () => { live.current = false; void store(); void window.api.cancelMatch() }
  }, [id])
  useEffect(() => {
    const t = setTimeout(() => void store(), 400)
    return () => clearTimeout(t)
  }, [saved])

  /** Compares what's in the box, or first fills the box from a file. */
  const find = async (file?: File) => {
    const mine = ++run.current
    const going = () => live.current && mine === run.current
    setBusy(file ? 'reading' : 'matching')
    setError('')
    try {
      if (file) {
        const got = await window.api.readJobFile(file.name, new Uint8Array(await file.arrayBuffer()))
        if (!going() || !got) return
        update({ jd: got.text })
        setScanned(got.scanned)
        setBusy('matching')
      }
      const jd = latest.current?.jd ?? ''
      const result = await window.api.match(jd, tex)
      if (!going() || !result) return
      setLines({})
      setTyped({})
      update({ result, resultFor: jd, skipped: [] })
      await store()
    } catch (e) {
      if (going()) setError(errorText(e))
    } finally {
      if (going()) setBusy('')
    }
  }
  const cancel = () => { run.current++; void window.api.cancelMatch(); setBusy('') }
  const drop = (e: DragEvent) => {
    if (!e.dataTransfer.types.includes('Files')) return
    e.preventDefault()
    setOver(false)
    const files = [...e.dataTransfer.files]
    if (busy) return
    if (files.length === 1) void find(files[0])
    else setError('Drop one file at a time.')
  }

  if (!saved) return <div className="panel-body" hidden={props.hidden} />
  const { jd, result, resultFor, skipped } = saved
  const labels = readSkillLines(tex).map((l) => l.label)
  const groups = readSkillGroups(tex)
  const known = (l?: string) => l && labels.find((x) => x.toLowerCase() === l.trim().toLowerCase())
  // New headings on offer: Claude's suggestions, while they don't exist yet.
  const offered = groups ? [...new Set(result?.skills.flatMap((s) => (s.heading && !known(s.heading) ? [s.heading] : [])))] : []
  const lineOf = (s: SkillMatch): string => {
    const chosen = lines[s.name]
    if (chosen === NEW && groups) return NEW
    if (chosen && (known(chosen) || offered.includes(chosen))) return known(chosen) || chosen
    if (s.heading && (known(s.heading) || offered.includes(s.heading))) return known(s.heading) || s.heading
    return known(s.line) || labels.at(-1) || ''
  }
  const headingOf = (s: SkillMatch) => (lineOf(s) === NEW ? (typed[s.name] ?? '') : lineOf(s))
  const of = (g: SkillMatch['group']) => result?.skills.filter((s) => s.group === g) ?? []
  const body = plainText(visibleBody(tex) ?? '')
  const total = result?.skills.length ?? 0
  const named = result?.skills.filter((s) => !s.jobQuote) ?? []
  const present = named.filter((s) => hasSkill(body, s.name)).length
  const open = of('supported').filter((s) => !isListed(tex, s.name))
  const described = of('described').filter((s) => !skipped.includes(s.name))
  const unknown = of('unknown').filter((s) => !skipped.includes(s.name))
  const act = (work: Promise<void>) => void work.catch((e: unknown) => setError(errorText(e)))

  const addAll = () => {
    const next = open.reduce((t, s) => addSkillUnder(t, headingOf(s), s.name) ?? t, tex)
    act(props.onApply(next))
  }
  const buttons = (key: string, title: string, next: string | null, add: string, skip?: () => void) => {
    const trial = `match-${key}`
    return (
      <div className="row">
        {next && <button onClick={() => props.onTry(props.trialId === trial ? null : { id: trial, title, detail: '', tex: next })}>{props.trialId === trial ? 'Stop preview' : 'Preview'}</button>}
        {next && <button className="primary" onClick={() => act(props.onApply(next))}>{add}</button>}
        {skip && <button className="plain" onClick={skip}>Skip</button>}
      </div>
    )
  }
  const skill = (s: SkillMatch, add: string, skip?: () => void) => {
    const added = isListed(tex, s.name)
    return (
      <li key={s.name} className={props.trialId === `match-${s.name}` ? 'on' : ''}>
        <div className="row spread"><b>{s.name}</b><span className={added ? 'done' : 'quiet'}>{added ? '✓ Added' : s.jobQuote ? 'Described' : s.must ? 'Required' : 'Nice to have'}</span></div>
        {s.jobQuote && !added && <span className="quiet">The job says: “{s.jobQuote}”</span>}
        {s.evidence && !added && <span className="quiet">Your resume says: “{s.evidence}”</span>}
        {!added && labels.length > 0 && (
          <label className="field">Add to
            <select value={lineOf(s)} onChange={(e) => setLines({ ...lines, [s.name]: e.target.value })}>
              {labels.map((l) => <option key={l} value={l}>{l}</option>)}
              {offered.map((h) => <option key={h} value={h}>New: {h}</option>)}
              {groups && <option value={NEW}>New heading…</option>}
            </select>
          </label>
        )}
        {!added && lineOf(s) === NEW && (
          <input autoFocus aria-label={`New heading for ${s.name}`} placeholder="Name the heading, e.g. Cloud & DevOps" value={typed[s.name] ?? ''} onChange={(e) => setTyped({ ...typed, [s.name]: e.target.value })} />
        )}
        {!added && lineOf(s) === NEW && typed[s.name]?.trim() && !known(typed[s.name]) && headingProblem(groups!, typed[s.name]) && <span className="quiet">{headingProblem(groups!, typed[s.name])}</span>}
        {!added && labels.length > 0 && buttons(s.name, `Add ${s.name}`, addSkillUnder(tex, headingOf(s), s.name), add, skip)}
        {!added && labels.length === 0 && <div className="row"><button onClick={() => act(navigator.clipboard.writeText(s.name))}>Copy</button></div>}
      </li>
    )
  }
  const bullet = (b: BulletMatch, i: number) => {
    const next = replaceBullet(tex, b.before, b.after)
    const added = !next && replaceBullet(tex, b.after, b.after) !== null
    return (
      <li key={i} className={props.trialId === `match-bullet-${i}` ? 'on' : ''}>
        <div className="row spread"><span className="quiet">{b.reason}</span>{added && <span className="done">✓ Added</span>}</div>
        {!added && <span className="was"><b>Now</b> <Changed before={plainText(b.after)} after={plainText(b.before)} gone /></span>}
        <span><b>{added ? '' : 'New '}</b><Changed before={plainText(b.before)} after={plainText(b.after)} /></span>
        {next && buttons(`bullet-${i}`, 'Reworded bullet', next, 'Add')}
        {!next && !added && <span className="quiet">You’ve changed this bullet since, so this no longer applies.</span>}
      </li>
    )
  }

  return (
    <div className={`panel-body ${over ? 'dropping' : ''}`} hidden={props.hidden} onDrop={drop} onDragLeave={() => setOver(false)}
      onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true) } }}>
      <input ref={picker} type="file" hidden aria-label="Job description file" accept=".pdf,.docx,.doc,.rtf,.txt,.md,.png,.jpg,.jpeg,.heic"
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void find(f) }} />
      <button className={`upload ${result ? 'small' : ''}`} disabled={!!busy} onClick={() => picker.current?.click()}>
        <b>Upload job description</b><span>PDF, Word or image. You can also drop it here.</span>
      </button>
      <label className="jd"><b>Text</b>
        <textarea aria-label="Job description text" rows={result ? 5 : 10} value={jd} placeholder="Or paste the job description" readOnly={busy === 'reading'} onChange={(e) => { setScanned(false); update({ jd: e.target.value }) }} />
      </label>
      {busy
        ? <div className="row"><span className="grow quiet" role="status">{busy === 'reading' ? 'Reading the file…' : 'Comparing with your resume. This usually takes about a minute.'}</span><button onClick={cancel}>Cancel</button></div>
        : <button className={`wide ${!result || jd !== resultFor ? 'primary' : ''}`} disabled={!jd.trim()} onClick={() => void find()}>{result ? 'Check again' : 'Find what to add'}</button>}
      <p className="quiet">Uses your Claude plan. Sends the job description and your resume’s sections, not the heading with your phone and email.</p>
      {scanned && <p className="quiet">This text was read from a picture. Check it for mistakes, then use {result ? 'Check again' : 'Find what to add'} if you fix any.</p>}
      {error && <p className="notice bad" role="alert">{error}</p>}
      {result && jd !== resultFor && !busy && <p className="quiet">These results are for the previous job description.</p>}
      {props.pages > 1 && <div className="verdict warn row spread"><b>Now {props.pages} pages</b><button onClick={props.onShowFit}>See Fit</button></div>}

      {result && total === 0 && <p>No specific skills were found in this job description.</p>}
      {named.length > 0 && <p className="verdict good"><b>{present} of {named.length}</b> skills named in this job are on your resume.</p>}
      {result && total > 0 && groups && <button className="wide" onClick={props.onEditHeadings}>Edit skill headings</button>}
      {result && total > 0 && labels.length === 0 && <p className="quiet">Your skills section isn’t in the usual “Label: skill, skill” form, so skills can’t be added for you. Copy them instead.</p>}

      {of('supported').length > 0 && (
        <>
          <h3>Add to skills</h3>
          <p className="quiet">Your resume mentions these, but your skills section doesn’t list them.</p>
          <ul className="fixes">{of('supported').map((s) => skill(s, 'Add'))}</ul>
          {open.length > 1 && labels.length > 0 && <button className="wide" onClick={addAll}>Add all {open.length}</button>}
        </>
      )}
      {described.length > 0 && (
        <>
          <h3>The job describes these</h3>
          <p className="quiet">The job asks for these in other words, and your resume shows similar work. Check that both quotes fit before you add one.</p>
          <ul className="fixes">{described.map((s) => skill(s, 'Add', () => update({ skipped: [...skipped, s.name] })))}</ul>
        </>
      )}
      {unknown.length > 0 && (
        <>
          <h3>Do you know this?</h3>
          <p className="quiet">The job asks for these and your resume doesn’t name them. Add only what you could talk about in an interview.</p>
          <ul className="fixes">{unknown.map((s) => skill(s, 'I know this, add it', () => update({ skipped: [...skipped, s.name] })))}</ul>
        </>
      )}
      {result && result.bullets.length > 0 && (
        <>
          <h3>Reword a bullet</h3>
          <p className="quiet">New words are marked and removed ones crossed out. Check each is still true.</p>
          <ul className="fixes">{result.bullets.map(bullet)}</ul>
        </>
      )}
      {of('have').length > 0 && (
        <>
          <h3>Already there</h3>
          <p>{of('have').map((s) => s.name).join(', ')}</p>
        </>
      )}
    </div>
  )
}
