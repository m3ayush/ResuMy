import { useMemo, useState } from 'react'
import { joinSections, moveSection, splitSections, toggleSection } from '../../shared/sections'
import { FONTS, LIMITS, NO_SPACING, readSettings, supported, writeSettings, type FontId, type Settings, type Spacing } from '../../shared/texSettings'

const SLIDERS: { key: keyof Spacing; label: string; unit: string }[] = [
  { key: 'side', label: 'Side margins', unit: ' in' },
  { key: 'top', label: 'Top and bottom margins', unit: ' in' },
  { key: 'line', label: 'Line spacing', unit: '×' },
  { key: 'section', label: 'Gap between sections', unit: ' pt' },
  { key: 'item', label: 'Gap between bullets', unit: ' pt' }
]

export function LayoutPanel({ tex, isBase, onApply }: { tex: string; isBase: boolean; onApply(tex: string): void }) {
  const s = useMemo(() => readSettings(tex), [tex])
  const can = useMemo(() => supported(tex), [tex])
  const split = useMemo(() => splitSections(tex), [tex])
  const [drag, setDrag] = useState<number | null>(null)
  const [over, setOver] = useState<number | null>(null)
  const set = (change: Partial<Settings>) => onApply(writeSettings(tex, change))

  const reset = async () => {
    const b = readSettings(isBase ? '' : await window.api.baseTex())
    const spacing = Object.fromEntries((Object.keys(NO_SPACING) as (keyof Spacing)[]).map((k) => [k, b[k]]))
    set({
      ...(isBase ? { paper: 'letter' as const, size: 11 as const, font: 'roboto' as const } : {
        ...(b.paper && { paper: b.paper }), ...(b.size && { size: b.size }), ...(b.font && { font: b.font })
      }),
      ...spacing
    })
  }

  return (
    <div className="panel-body">
      <h3>Page</h3>
      <div className="field">
        <span>Page size</span>
        <div className="seg" role="group" aria-label="Page size">
          {(['letter', 'a4'] as const).map((p) => (
            <button key={p} aria-pressed={s.paper === p} disabled={!can.classOptions} onClick={() => set({ paper: p })}>{p === 'a4' ? 'A4' : 'US Letter'}</button>
          ))}
        </div>
      </div>
      <div className="field">
        <span>Text size</span>
        <div className="seg" role="group" aria-label="Text size">
          {([10, 11, 12] as const).map((n) => (
            <button key={n} aria-pressed={s.size === n} disabled={!can.classOptions} onClick={() => set({ size: n })}>{n} pt</button>
          ))}
        </div>
      </div>
      <label className="field">
        <span>Font</span>
        <select value={s.font ?? ''} disabled={!can.font} onChange={(e) => set({ font: e.target.value as FontId })}>
          {!s.font && <option value="">Set in the code</option>}
          {Object.entries(FONTS).map(([id, f]) => <option key={id} value={id}>{f.label}</option>)}
        </select>
      </label>
      {!can.classOptions && <p className="quiet">Page and text size need a <code>\documentclass[…]</code> line in the code.</p>}
      {!can.font && <p className="quiet">The font can’t be changed here because the code doesn’t use one of these font packages.</p>}

      <h3>Spacing</h3>
      {SLIDERS.map(({ key, label, unit }) => {
        const l = LIMITS[key]
        const v = s[key] ?? l.base
        const relative = key === 'section' || key === 'item'
        return (
          <label className="slider" key={key}>
            <span>{label}</span>
            <output>{relative ? (v === 0 ? 'Default' : `${v > 0 ? '+' : '−'}${Math.abs(v)}${unit}`) : `${v.toFixed(2)}${unit}`}</output>
            <input type="range" min={l.min} max={l.max} step={l.step} value={v} disabled={!can.spacing}
              onChange={(e) => { const n = Number(e.target.value); set({ [key]: n === l.base ? null : n }) }} />
          </label>
        )
      })}

      <h3>Sections</h3>
      {split ? (
        <>
          <p className="quiet">Drag to reorder. Hidden sections stay in the code.</p>
          <ul className="sections">
            {split.sections.map((sec, i) => (
              <li key={`${i}-${sec.title}`} draggable className={`${sec.hidden ? 'off' : ''} ${over === i && drag !== i ? 'over' : ''}`}
                onDragStart={(e) => { setDrag(i); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', sec.title) }}
                onDragOver={(e) => { if (drag !== null) { e.preventDefault(); setOver(i) } }}
                onDragEnd={() => { setDrag(null); setOver(null) }}
                onDrop={(e) => {
                  e.preventDefault()
                  if (drag !== null && drag !== i) onApply(joinSections(moveSection(split, drag, i)))
                  setDrag(null); setOver(null)
                }}>
                <span className="grip" aria-hidden="true">⠿</span>
                <span className="name">{sec.title}</span>
                <button className="plain" aria-label={`Move ${sec.title} up`} disabled={i === 0} onClick={() => onApply(joinSections(moveSection(split, i, i - 1)))}>↑</button>
                <button className="plain" aria-label={`Move ${sec.title} down`} disabled={i === split.sections.length - 1} onClick={() => onApply(joinSections(moveSection(split, i, i + 1)))}>↓</button>
                <button className="plain" aria-label={`${sec.hidden ? 'Show' : 'Hide'} ${sec.title}`} onClick={() => onApply(joinSections(toggleSection(split, i)))}>{sec.hidden ? 'Show' : 'Hide'}</button>
              </li>
            ))}
          </ul>
        </>
      ) : <p className="quiet">Sections can’t be moved right now because a brace or list in the code isn’t closed. Fix that and they’ll come back.</p>}
      <button className="wide" onClick={() => void reset()}>{isBase ? 'Reset layout to the original template' : 'Reset layout to match base'}</button>
      <p className="quiet">Resets page, font and spacing only. Your text and sections stay as they are.</p>
    </div>
  )
}
