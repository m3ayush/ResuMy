import { useCallback, useEffect, useState } from 'react'
import type { Version } from '../../shared/types'
import { type PageText } from './pdf'
import { errorText, when } from './util'

const KIND: Record<Version['kind'], string> = {
  download: 'Downloaded', restore: 'Before a restore', manual: 'Saved by you', replaced: 'Previous base', match: 'Before job description changes'
}

export function VersionsPanel(props: { id: string; tex: string; refresh: number; onRestore(tex: string): void }) {
  const [list, setList] = useState<Version[]>([])
  const [error, setError] = useState('')
  const load = useCallback(async () => setList(await window.api.versions(props.id)), [props.id])
  const run = (work: () => Promise<void>) => work().then(load).then(() => setError(''), (e: unknown) => setError(errorText(e)))
  useEffect(() => { void run(async () => {}) }, [props.id, props.refresh])

  const restore = (v: Version) => run(async () => {
    const old = await window.api.readVersion(props.id, v.file)
    await window.api.saveVersion(props.id, props.tex, 'restore')
    props.onRestore(old)
  })
  return (
    <div className="panel-body">
      <button className="wide" onClick={() => run(() => window.api.saveVersion(props.id, props.tex, 'manual'))}>Save this version</button>
      <p className="quiet">A version is also saved each time you download or restore.</p>
      {error && <p className="notice bad">{error}</p>}
      {list.length === 0 && <p className="empty">No versions yet.</p>}
      <ul className="versions">
        {list.map((v) => (
          <li key={v.file}>
            <div><b>{KIND[v.kind] ?? 'Version'}</b><time>{when(v.at)}</time></div>
            <button onClick={() => restore(v)}>Restore</button>
          </li>
        ))}
      </ul>
    </div>
  )
}

const HEADINGS = ['education', 'skills', 'projects', 'experience']

export function AtsPanel({ pages }: { pages: PageText[] }) {
  const text = pages.map((p) => p.lines.map((l) => (l.bullet ? '• ' : '') + l.text).join('\n')).join('\n\n')
  const odd = [...new Set(text.match(/[\uFFFD\uE000-\uF8FF\u0000-\u0008]/g) ?? [])].length
  const missing = HEADINGS.filter((h) => !new RegExp(`^.*${h}.*$`, 'im').test(text))
  const checks: [boolean, string][] = [
    [/[\w.+-]+@[\w-]+\.[\w.]+/.test(text), 'Email address can be read'],
    [/\+?\d[\d ()-]{8,}\d/.test(text), 'Phone number can be read'],
    [/linkedin\.com\/\S+/i.test(text), 'LinkedIn address can be read'],
    [missing.length === 0, missing.length ? `Standard headings not found: ${missing.join(', ')}` : 'Standard section headings found'],
    [odd === 0, odd ? `${odd} symbol${odd === 1 ? '' : 's'} can’t be read as text (often icons)` : 'No unreadable symbols'],
    [pages.length === 1, pages.length === 1 ? 'One page' : `${pages.length} pages`]
  ]
  if (pages.length === 0) return <div className="panel-body"><p className="quiet">Waiting for a preview.</p></div>
  return (
    <div className="panel-body">
      <ul className="checks">
        {checks.map(([ok, label]) => <li key={label} className={ok ? 'ok' : 'no'}><span aria-label={ok ? 'Pass' : 'Check'}>{ok ? '✓' : '!'}</span>{label}</li>)}
      </ul>
      <p className="quiet">These check that software can read your PDF. They aren’t a score: every company’s system ranks differently.</p>
      <h3>What a parser reads</h3>
      <pre className="plain-text">{text}</pre>
    </div>
  )
}
