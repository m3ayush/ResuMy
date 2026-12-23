import type { PDFDocumentProxy } from 'pdfjs-dist'
import { useEffect, useRef, useState } from 'react'

/** Draws every page. New pages are drawn off screen first, so the preview never flashes blank. */
export function PdfPreview(props: { doc: PDFDocumentProxy | null; zoom: number | 'fit'; onScale?(scale: number): void; onPick?(page: number, x: number, y: number): void }) {
  const host = useRef<HTMLDivElement>(null)
  const latest = useRef(props)
  latest.current = props
  const [width, setWidth] = useState(0)

  useEffect(() => {
    const el = host.current!
    const watch = new ResizeObserver(() => setWidth(el.clientWidth))
    watch.observe(el)
    return () => watch.disconnect()
  }, [])

  useEffect(() => {
    const { doc } = props
    if (!doc || width === 0) return
    let live = true
    const draw = async () => {
      const sheets: HTMLElement[] = []
      for (let n = 1; n <= doc.numPages; n++) {
        const page = await doc.getPage(n)
        const natural = page.getViewport({ scale: 1 })
        const scale = props.zoom === 'fit' ? Math.max(0.1, (width - 48) / natural.width) : props.zoom
        if (n === 1) latest.current.onScale?.(scale)
        const viewport = page.getViewport({ scale: scale * window.devicePixelRatio })
        const canvas = document.createElement('canvas')
        canvas.width = Math.floor(viewport.width)
        canvas.height = Math.floor(viewport.height)
        canvas.style.width = `${natural.width * scale}px`
        canvas.setAttribute('role', 'img')
        canvas.setAttribute('aria-label', `Resume page ${n}`)
        await page.render({ canvas, viewport }).promise
        if (!live) return
        canvas.ondblclick = (e) => latest.current.onPick?.(n, e.offsetX / scale, e.offsetY / scale)
        sheets.push(canvas)
      }
      const el = host.current
      if (!live || !el) return
      const { scrollTop, scrollLeft } = el
      el.replaceChildren(...sheets)
      el.scrollTo(scrollLeft, scrollTop)
    }
    draw().catch((e: unknown) => { if (live) console.error(e) })
    return () => { live = false }
  }, [props.doc, props.zoom, width])

  return <div className="sheets" ref={host} />
}
