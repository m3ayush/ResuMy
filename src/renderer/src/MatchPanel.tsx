import { useEffect, useRef, useState } from 'react'
import { addSkill, hasSkill, isListed, plainText, readSkillLines, replaceBullet, visibleBody } from '../../shared/skills'
import type { BulletMatch, FitSuggestion, SavedMatch, SkillMatch } from '../../shared/types'
import { errorText } from './util'

const EMPTY: SavedMatch = { jd: '', resultFor: '', result: null, skipped: [] }

/** One side of a rewording, with every word the other side lacks marked. */
function Changed({ before, after, gone }: { before: string; after: string; gone?: boolean }) {
  const key = (w: string) => w.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
  const old = new Set(before.split(' ').map(key))
  return <>{after.split(' ').map((w, i) => <span key={i}>{i > 0 && ' '}{old.has(key(w)) ? w : gone ? <s>{w}</s> : <mark>{w}</mark>}</span>)}</>
}

export function MatchPanel(props: {
  id: string; tex: string; pages: number; hidden: boolean; trialId: string | null
  onTry(s: FitSuggestion | null): void; onApply(tex: string): Promise<void>; onShowFit(): void
}) {
  const { id, tex } = props
  const [saved, setSaved] = useState<SavedMatch | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [lines, setLines] = useState<Record<string, string>>({})
  const latest = useRef<SavedMatch | null>(null)
  const dirty = useRef(false)
  const live = useRef(true)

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

  const find = async () => {
    const jd = latest.current?.jd ?? ''
    setBusy(true)
    setError('')
    try {
      const result = await window.api.match(jd, tex)
      if (!live.current || !result) return
      setLines({})
      update({ result, resultFor: jd, skipped: [] })
      await store()
    } catch (e) {
      if (live.current) setError(errorText(e))
    } finally {
      if (live.current) setBusy(false)
    }
  }

  if (!saved) return <div className="panel-body" hidden={props.hidden} />
  const { jd, result, resultFor, skipped } = saved
  const labels = readSkillLines(tex).map((l) => l.label)
  const lineOf = (s: SkillMatch) => [lines[s.name], s.line].find((l) => l && labels.includes(l)) ?? labels.at(-1) ?? ''
  const of = (g: SkillMatch['group']) => result?.skills.filter((s) => s.group === g) ?? []
  const body = plainText(visibleBody(tex) ?? '')
  const total = result?.skills.length ?? 0
  const present = result?.skills.filter((s) => hasSkill(body, s.name)).length ?? 0
  const open = of('supported').filter((s) => !isListed(tex, s.name))
  const unknown = of('unknown').filter((s) => !skipped.includes(s.name))
  const act = (work: Promise<void>) => void work.catch((e: unknown) => setError(errorText(e)))

  const addAll = () => {
    const next = open.reduce((t, s) => addSkill(t, lineOf(s), s.name) ?? t, tex)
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
        <div className="row spread"><b>{s.name}</b><span className={added ? 'done' : 'quiet'}>{added ? '✓ Added' : s.must ? 'Required' : 'Nice to have'}</span></div>
        {s.evidence && !added && <span className="quiet">Your resume says: “{s.evidence}”</span>}
        {!added && labels.length > 0 && (
          <label className="field">Add to
            <select value={lineOf(s)} onChange={(e) => setLines({ ...lines, [s.name]: e.target.value })}>{labels.map((l) => <option key={l}>{l}</option>)}</select>
          </label>
        )}
        {!added && labels.length > 0 && buttons(s.name, `Add ${s.name}`, addSkill(tex, lineOf(s), s.name), add, skip)}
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
    <div className="panel-body" hidden={props.hidden}>
      <label className="jd"><b>Job description</b>
        <textarea rows={result ? 5 : 12} value={jd} placeholder="Paste the whole job description" onChange={(e) => update({ jd: e.target.value })} />
      </label>
      {busy
        ? <div className="row"><span className="grow quiet" role="status">Comparing with your resume. This can take up to a minute.</span><button onClick={() => { void window.api.cancelMatch(); setBusy(false) }}>Cancel</button></div>
        : <button className={`wide ${!result || jd !== resultFor ? 'primary' : ''}`} disabled={!jd.trim()} onClick={() => void find()}>{result ? 'Check again' : 'Find what to add'}</button>}
      <p className="quiet">Uses your Claude plan. Sends the job description and your resume’s sections, not the heading with your phone and email.</p>
      {error && <p className="notice bad" role="alert">{error}</p>}
      {result && jd !== resultFor && !busy && <p className="quiet">These results are for the previous job description.</p>}
      {props.pages > 1 && <div className="verdict warn row spread"><b>Now {props.pages} pages</b><button onClick={props.onShowFit}>See Fit</button></div>}

      {result && total === 0 && <p>No specific skills were found in this job description.</p>}
      {result && total > 0 && <p className="verdict good"><b>{present} of {total}</b> skills in this job are on your resume.</p>}
      {result && total > 0 && labels.length === 0 && <p className="quiet">Your skills section isn’t in the usual “Label: skill, skill” form, so skills can’t be added for you. Copy them instead.</p>}

      {of('supported').length > 0 && (
        <>
          <h3>Add to skills</h3>
          <p className="quiet">Your resume mentions these, but your skills section doesn’t list them.</p>
          <ul className="fixes">{of('supported').map((s) => skill(s, 'Add'))}</ul>
          {open.length > 1 && labels.length > 0 && <button className="wide" onClick={addAll}>Add all {open.length}</button>}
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
