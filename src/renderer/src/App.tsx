import { useCallback, useEffect, useState } from 'react'
import type { OpenedResume } from '../../shared/types'
import { Editor } from './Editor'
import { Home } from './Home'
import { errorText } from './util'

export function App() {
  const [opened, setOpened] = useState<OpenedResume | null>(null)
  const [latex, setLatex] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    void window.api.latexReady().then(setLatex)
    window.api.onFlush(async () => {})
  }, [])

  const open = useCallback(async (id: string) => {
    try {
      setOpened(await window.api.open(id))
      setError('')
    } catch (e) {
      setError(errorText(e))
    }
  }, [])

  return (
    <>
      {!latex && (
        <div className="notice bad" role="alert">
          LaTeX isn’t installed, so previews and PDFs won’t work. Open Terminal in the ResuMy project folder and run <code>./scripts/setup-latex.sh</code>, then reopen the app.
        </div>
      )}
      {opened ? (
        <Editor key={opened.meta.id} opened={opened} onBack={() => setOpened(null)} />
      ) : (
        <Home onOpen={open} error={error} onError={setError} />
      )}
    </>
  )
}
