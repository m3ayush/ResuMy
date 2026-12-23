import { useEffect, useMemo, useState } from 'react'
import { readSettings, LIMITS } from '../../shared/texSettings'
import type { FitResult, FitSuggestion } from '../../shared/types'
import { loadPdf, type PageText, linesOver, readText, runsOff, shortWraps, spareLines, type Trim } from './pdf'
import { errorText } from './util'

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`

export function FitPanel(props: {
  tex: string; compiledTex: string; pages: PageText[]; trialId: string | null
  onTry(s: FitSuggestion | null): void; onApply(tex: string): void; onGoTo(t: Trim): void
}) {
  const [result, setResult] = useState<FitResult | null>(null)
  const [stillOver, setStillOver] = useState(0)
  const [error, setError] = useState('')
  const count = props.pages.length
  const margin = readSettings(props.compiledTex).top ?? LIMITS.top.base
  const over = linesOver(props.pages, margin)
  const spare = spareLines(props.pages, margin)
  const cut = runsOff(props.pages)
  const trims = useMemo(() => shortWraps(props.pages), [props.pages])
  const settled = props.tex === props.compiledTex

  useEffect(() => {
    setResult(null)
    setError('')
    if (count < 2 || !settled) return
    let live = true
    window.api.fit(props.tex).then(async (r) => {
      if (!live || r.cancelled) return
      const left = r.tightestPdf ? linesOver(await readText(await loadPdf(r.tightestPdf)), LIMITS.top.min) : 0
      if (!live) return
      setStillOver(left)
      setResult(r)
    }).catch((e: unknown) => { if (live) setError(errorText(e)) })
    return () => { live = false; void window.api.cancelFit() }
  }, [props.tex, settled, count])

  return (
    <div className="panel-body">
      {count === 0 && <p className="quiet">Waiting for a preview.</p>}
      {cut && <p className="verdict warn"><b>Text runs off the bottom of the page.</b> Check the issues list for an error in the code.</p>}
      {count === 1 && !cut && <p className="verdict good"><b>Fits on one page.</b> {spare > 0 ? `Room for about ${plural(spare, 'more line')}.` : 'It’s full, or very close to it.'}</p>}
      {count > 1 && (
        <>
          <p className="verdict warn"><b>Runs to page {count}.</b> At most {plural(over, 'line')} over. LaTeX moves whole blocks, so it’s often less.</p>
          <h3>Change the layout</h3>
          {!result && !error && <p className="quiet" role="status">Testing layouts that fit…</p>}
          {error && <p className="notice bad">{error}</p>}
          {result && result.suggestions.length === 0 && (
            <p>Tighter spacing alone isn’t enough. At the smallest readable layout it’s still up to {plural(stillOver, 'line')} over. Cut about that much text, or hide a section.</p>
          )}
          <ul className="fixes">
            {result?.suggestions.map((s) => (
              <li key={s.id} className={props.trialId === s.id ? 'on' : ''}>
                <b>{s.title}</b>
                <span>{s.detail}</span>
                <div className="row">
                  <button onClick={() => props.onTry(props.trialId === s.id ? null : s)}>{props.trialId === s.id ? 'Stop preview' : 'Preview'}</button>
                  <button className="primary" onClick={() => props.onApply(s.tex)}>Apply</button>
                </div>
              </li>
            ))}
          </ul>
          {result && result.suggestions.length > 0 && <p className="quiet">Each of these was compiled and fits on one page.</p>}
        </>
      )}
      {count > 0 && (
        <>
          <h3>Trim text</h3>
          {trims.length === 0 && <p className="quiet">No line wraps for just a word or two.</p>}
          {trims.length > 0 && <p className="quiet">These lines wrap for only a few words. Shorten each to save a line.</p>}
          <ul className="fixes">
            {trims.map((t, i) => (
              <li key={i}>
                <span>…{t.before.slice(-48)} <mark>{t.spill}</mark></span>
                <div className="row spread">
                  <span className="quiet">Cut about {plural(t.words, 'word')}</span>
                  <button onClick={() => props.onGoTo(t)}>Go to line</button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
