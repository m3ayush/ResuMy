import { HighlightStyle, StreamLanguage, syntaxHighlighting } from '@codemirror/language'
import { stex } from '@codemirror/legacy-modes/mode/stex'
import { setDiagnostics } from '@codemirror/lint'
import { EditorSelection, EditorState } from '@codemirror/state'
import { indentWithTab, isolateHistory } from '@codemirror/commands'
import { EditorView, keymap } from '@codemirror/view'
import { tags as t } from '@lezer/highlight'
import { basicSetup } from 'codemirror'
import { type Ref, useEffect, useImperativeHandle, useRef } from 'react'
import type { TexIssue } from '../../shared/types'

export interface CodeHandle {
  /** Replaces the text as one undoable edit, touching only what differs. */
  replace(tex: string): void
  goTo(line: number): void
  command(name: 'bold' | 'italic' | 'link'): void
}

const colours = HighlightStyle.define([
  { tag: t.comment, color: 'var(--code-comment)' },
  { tag: [t.tagName, t.keyword], color: 'var(--code-command)' },
  { tag: [t.atom, t.string, t.standard(t.name)], color: 'var(--code-atom)' },
  { tag: t.bracket, color: 'var(--code-bracket)' },
  { tag: t.number, color: 'var(--code-atom)' }
])

const WRAPS = { bold: ['\\textbf{', '}'], italic: ['\\textit{', '}'], link: ['\\href{https://}{', '}'] } as const

function wrap(view: EditorView, before: string, after: string): boolean {
  view.dispatch(
    view.state.changeByRange((r) => ({
      changes: [{ from: r.from, insert: before }, { from: r.to, insert: after }],
      range: EditorSelection.range(r.from + before.length, r.to + before.length)
    }))
  )
  view.focus()
  return true
}

export function CodeEditor(props: { ref: Ref<CodeHandle>; initial: string; issues: TexIssue[]; onChange(tex: string): void; onRun(): void }) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView>(null)
  const latest = useRef(props)
  latest.current = props

  useEffect(() => {
    const v = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: props.initial,
        extensions: [
          keymap.of([
            { key: 'Mod-Enter', run: () => (latest.current.onRun(), true) },
            { key: 'Mod-b', run: (x) => wrap(x, ...WRAPS.bold) },
            { key: 'Mod-i', run: (x) => wrap(x, ...WRAPS.italic) },
            indentWithTab
          ]),
          basicSetup,
          StreamLanguage.define(stex),
          syntaxHighlighting(colours),
          EditorView.lineWrapping,
          EditorView.contentAttributes.of({ 'aria-label': 'LaTeX code', spellcheck: 'true' }),
          EditorView.updateListener.of((u) => {
            if (u.docChanged) latest.current.onChange(u.state.doc.toString())
          })
        ]
      })
    })
    view.current = v
    return () => v.destroy()
    // The editor owns its text after mount.
  }, [])

  useEffect(() => {
    const v = view.current
    if (!v) return
    const { doc } = v.state
    const marks = props.issues.flatMap((i) => {
      if (!i.line || i.line > doc.lines) return []
      const l = doc.line(i.line)
      return [{ from: l.from, to: l.to, severity: i.severity, message: i.message }]
    })
    v.dispatch(setDiagnostics(v.state, marks))
  }, [props.issues])

  useImperativeHandle(props.ref, () => ({
    replace(next) {
      const v = view.current!
      const now = v.state.doc.toString()
      if (now === next) return
      let a = 0
      while (a < now.length && a < next.length && now[a] === next[a]) a++
      let b = 0
      while (b < now.length - a && b < next.length - a && now[now.length - 1 - b] === next[next.length - 1 - b]) b++
      // Its own undo step, even when it comes right after another edit.
      v.dispatch({ changes: { from: a, to: now.length - b, insert: next.slice(a, next.length - b) }, annotations: isolateHistory.of('full') })
    },
    goTo(line) {
      const v = view.current!
      const l = v.state.doc.line(Math.min(Math.max(1, line), v.state.doc.lines))
      v.dispatch({ selection: { anchor: l.from, head: l.to }, effects: EditorView.scrollIntoView(l.from, { y: 'center' }) })
      v.focus()
    },
    command(name) {
      const [before, after] = WRAPS[name]
      wrap(view.current!, before, after)
    }
  }))

  return <div className="code" ref={host} />
}
