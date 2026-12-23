import type { PDFDocumentProxy } from 'pdfjs-dist'
import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react'
import type { ResumeMeta } from '../../shared/types'
import { loadPdf } from './pdf'
import { PdfPreview } from './PdfPreview'
import { errorText, titleOf, when } from './util'

export function NameDialog(props: { heading: string; button: string; company?: string; role?: string; onClose(): void; onDone(company: string, role: string): void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => ref.current!.showModal(), [])
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    props.onDone(String(data.get('company')), String(data.get('role')))
  }
  return (
    <dialog ref={ref} onClose={props.onClose}>
      <form onSubmit={submit}>
        <h2>{props.heading}</h2>
        <label>Company<input name="company" defaultValue={props.company} autoFocus required maxLength={80} /></label>
        <label>Role<input name="role" defaultValue={props.role} maxLength={80} /></label>
        <p className="quiet">Used for the history list and the PDF’s file name.</p>
        <div className="row end">
          <button type="button" onClick={() => ref.current!.close()}>Cancel</button>
          <button className="primary">{props.button}</button>
        </div>
      </form>
    </dialog>
  )
}

export function Home(props: { onOpen(id: string): void; error: string; onError(e: string): void }) {
  const [list, setList] = useState<ResumeMeta[] | null>(null)
  const [find, setFind] = useState('')
  const [creating, setCreating] = useState(false)
  const [renaming, setRenaming] = useState<ResumeMeta | null>(null)
  const [base, setBase] = useState<PDFDocumentProxy | null>(null)

  const refresh = useCallback(async () => setList(await window.api.list()), [])
  const run = async (work: () => Promise<unknown>) => {
    try {
      await work()
      props.onError('')
      await refresh()
    } catch (e) {
      props.onError(errorText(e))
    }
  }
  useEffect(() => {
    void run(async () => {})
    let live = true
    void (async () => {
      const r = await window.api.compile('main', await window.api.baseTex())
      if (live && r.pdf) setBase(await loadPdf(r.pdf))
    })().catch(() => {})
    return () => { live = false }
  }, [])

  const words = find.toLowerCase().split(/\s+/).filter(Boolean)
  const shown = list?.filter((m) => words.every((w) => `${m.company} ${m.role}`.toLowerCase().includes(w)))

  return (
    <div className="home">
      <header className="bar drag"><strong className="brand">ResuMy</strong></header>
      <main>
        <aside>
          <button className="thumb" onClick={() => props.onOpen('base')} aria-label="Edit base resume"><PdfPreview doc={base} zoom="fit" /></button>
          <h2>Base resume</h2>
          <p className="quiet">Every new resume starts as a copy of this one.</p>
          <button onClick={() => props.onOpen('base')}>Edit base</button>
        </aside>
        <section>
          <div className="row spread">
            <h1>Your resumes</h1>
            <button className="primary big" onClick={() => setCreating(true)}>New resume</button>
          </div>
          {props.error && <p className="notice bad" role="alert">{props.error}</p>}
          {list && list.length > 0 && (
            <input type="search" placeholder="Search by company or role" aria-label="Search resumes" value={find} onChange={(e) => setFind(e.target.value)} />
          )}
          {list?.length === 0 && <p className="empty">No tailored resumes yet. Choose <b>New resume</b>, name the company and role, and edit your copy.</p>}
          {list && list.length > 0 && shown?.length === 0 && <p className="empty">No resume matches “{find}”.</p>}
          <ul className="history">
            {shown?.map((m) => (
              <li key={m.id}>
                <button className="open" onClick={() => props.onOpen(m.id)}>
                  <b>{titleOf(m)}</b>
                  <span>{m.company ? m.role : ''}</span>
                  <time>{when(m.updatedAt)}</time>
                </button>
                <button className="plain" onClick={() => setRenaming(m)}>Rename</button>
                <button className="plain" onClick={() => run(() => window.api.duplicate(m.id))}>Duplicate</button>
                <button className="plain danger" onClick={() => run(() => window.api.trash(m.id))}>Delete</button>
              </li>
            ))}
          </ul>
        </section>
      </main>
      {creating && (
        <NameDialog heading="New resume" button="Create" onClose={() => setCreating(false)}
          onDone={(c, r) => run(async () => props.onOpen((await window.api.create(c, r)).id))} />
      )}
      {renaming && (
        <NameDialog heading="Rename resume" button="Save" company={renaming.company} role={renaming.role} onClose={() => setRenaming(null)}
          onDone={(c, r) => run(async () => { await window.api.rename(renaming.id, c, r); setRenaming(null) })} />
      )}
    </div>
  )
}
