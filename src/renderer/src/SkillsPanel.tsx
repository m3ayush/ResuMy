import { type FormEvent, useEffect, useState } from 'react'
import { headingProblem, moveItems, plainText, readSkillGroups, renameGroup, type SkillGroup, swapGroups, writeSkillGroups } from '../../shared/skills'

const NEW = '\0new'

export function SkillsPanel(props: { tex: string; pages: number; onApply(tex: string): void; onShowFit(): void }) {
  const { tex } = props
  const groups = readSkillGroups(tex)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [editing, setEditing] = useState<{ at: number; name: string } | null>(null)
  const [removing, setRemoving] = useState<number | null>(null)
  const [target, setTarget] = useState('')
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  // Positions only mean something for the text they were chosen in.
  useEffect(() => { setPicked(new Set()); setEditing(null); setRemoving(null); setError('') }, [tex])

  if (!groups) {
    return (
      <div className="panel-body">
        <p>Your skill headings can’t be edited here.</p>
        <p className="quiet">This works when the skills section is visible and each line is written as \textbf&#123;Heading&#125;&#123;: skill, skill&#125;. You can still edit it in the code.</p>
      </div>
    )
  }
  const write = (next: SkillGroup[]) => {
    const out = writeSkillGroups(tex, next)
    if (out === null) setError('That change couldn’t be made. Edit it in the code instead.')
    else props.onApply(out)
  }
  const toggle = (key: string) => {
    const next = new Set(picked)
    if (!next.delete(key)) next.add(key)
    setPicked(next)
  }
  const rename = (e: FormEvent) => {
    e.preventDefault()
    if (!editing) return
    const problem = headingProblem(groups, editing.name, groups[editing.at].label)
    if (problem) return setError(problem)
    if (editing.name.trim() === groups[editing.at].label) return setEditing(null)
    write(renameGroup(groups, editing.at, editing.name))
  }
  const create = (e: FormEvent) => {
    e.preventDefault()
    const problem = headingProblem(groups, name)
    if (problem) return setError(problem)
    setName('')
    setTarget('')
    write(picked.size ? moveItems(groups, picked, name) : [...groups, { label: name.trim(), items: [] }])
  }
  const choice = target === NEW || groups.some((g) => g.label === target) ? target : ''
  const count = `${picked.size} skill${picked.size === 1 ? '' : 's'}`

  return (
    <div className="panel-body">
      <p className="quiet">Click skills to select them, then move them to another heading or a new one. ⌘Z in the code undoes any change.</p>
      {props.pages > 1 && <div className="verdict warn row spread"><b>Now {props.pages} pages</b><button onClick={props.onShowFit}>See Fit</button></div>}
      {error && <p className="notice bad" role="alert">{error}</p>}
      <ul className="fixes groups">
        {groups.map((g, i) => (
          <li key={i} aria-label={g.label}>
            {editing?.at === i ? (
              <form className="row" onSubmit={rename}>
                <input className="grow" autoFocus aria-label="Heading name" value={editing.name} onChange={(e) => setEditing({ at: i, name: e.target.value })}
                  onKeyDown={(e) => { if (e.key === 'Escape') setEditing(null) }} />
                <button className="primary">Save</button>
              </form>
            ) : (
              <div className="row">
                <b className="grow">{g.label}</b>
                <button className="plain" aria-label={`Move ${g.label} up`} disabled={i === 0} onClick={() => write(swapGroups(groups, i, i - 1))}>↑</button>
                <button className="plain" aria-label={`Move ${g.label} down`} disabled={i === groups.length - 1} onClick={() => write(swapGroups(groups, i, i + 1))}>↓</button>
                <button className="plain" aria-label={`Rename ${g.label}`} onClick={() => { setError(''); setEditing({ at: i, name: g.label }) }}>Rename</button>
                <button className="plain danger" aria-label={`Remove ${g.label}`} disabled={groups.length === 1}
                  onClick={() => (g.items.length ? setRemoving(i) : write(groups.filter((_, n) => n !== i)))}>✕</button>
              </div>
            )}
            {removing === i && (
              <div className="notice bad">
                <p>Remove “{g.label}” and its {g.items.length} skill{g.items.length === 1 ? '' : 's'}? To keep any, move them first.</p>
                <div className="row end"><button onClick={() => setRemoving(null)}>Keep</button><button onClick={() => write(groups.filter((_, n) => n !== i))}>Remove</button></div>
              </div>
            )}
            <div className="chips">
              {g.items.map((item, n) => {
                const key = `${i}:${n}`
                return <button key={key} aria-pressed={picked.has(key)} onClick={() => toggle(key)}>{plainText(item)}</button>
              })}
              {g.items.length === 0 && <span className="quiet">Empty. Move skills here, or remove it.</span>}
            </div>
          </li>
        ))}
      </ul>
      {picked.size > 0 && (
        <div className="picked">
          <label className="field">Move {count} to
            <select value={choice} onChange={(e) => setTarget(e.target.value)}>
              <option value="" disabled>Choose…</option>
              {groups.map((g) => <option key={g.label} value={g.label}>{g.label}</option>)}
              <option value={NEW}>New heading…</option>
            </select>
          </label>
          <div className="row end">
            <button className="plain danger" onClick={() => write(moveItems(groups, picked, null))}>Remove {count}</button>
            {choice !== NEW && <button className="primary" disabled={!choice} onClick={() => { setTarget(''); write(moveItems(groups, picked, choice)) }}>Move</button>}
          </div>
        </div>
      )}
      {(picked.size === 0 || choice === NEW) && (
        <form className="row" onSubmit={create}>
          <input className="grow" aria-label="New heading" placeholder="New heading, e.g. Cloud & DevOps" value={name} onChange={(e) => { setName(e.target.value); setError('') }} />
          <button className={picked.size ? 'primary' : ''} disabled={!name.trim()}>{picked.size ? 'Create and move' : 'Add heading'}</button>
        </form>
      )}
    </div>
  )
}
