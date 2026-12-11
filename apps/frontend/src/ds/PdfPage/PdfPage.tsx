// A page of a PDF drawn by pdf.js, as large as its box allows, sharp on
// high-density screens. Upstream candidate: with DocumentThumbnail and
// SlideViewer, the start of a file viewer twake-mui does not have.
import { styled } from '@linagora/twake-mui'
import { useEffect, useRef, useState, type ReactElement } from 'react'

import { openPdf, type PdfDocument } from '@/ds/PdfPage/pdf'

export type PdfState =
  | { status: 'loading' }
  | { status: 'ready'; document: PdfDocument }
  | { status: 'error' }

/** The PDF of a file, released when the file changes or the screen goes */
export function usePdfDocument(file: Blob | undefined): PdfState {
  const [state, setState] = useState<{ file: Blob; state: PdfState }>()
  useEffect(() => {
    if (!file) return
    let current = true
    let loaded: PdfDocument | undefined
    openPdf(file).then(
      document => {
        loaded = document
        if (current) setState({ file, state: { status: 'ready', document } })
        else void document.loadingTask.destroy()
      },
      () => {
        if (current) setState({ file, state: { status: 'error' } })
      }
    )
    return () => {
      current = false
      void loaded?.loadingTask.destroy()
    }
  }, [file])
  return state && state.file === file ? state.state : { status: 'loading' }
}

const Box = styled('div')({
  width: '100%',
  height: '100%',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  overflow: 'hidden'
})

const Canvas = styled('canvas')(({ theme }) => ({
  display: 'block',
  backgroundColor: theme.palette.common.white
}))

/** The size of an element, followed as it changes */
function useSize(element: HTMLElement | null): {
  width: number
  height: number
} {
  const [size, setSize] = useState({ width: 0, height: 0 })
  useEffect(() => {
    if (!element || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return
      const { width, height } = entry.contentRect
      setSize({ width: Math.floor(width), height: Math.floor(height) })
    })
    observer.observe(element)
    return () => {
      observer.disconnect()
    }
  }, [element])
  return size
}

export interface PdfPageProps {
  document: PdfDocument
  /** From 1 */
  page: number
  /** What the page shows, for those who cannot see it */
  label: string
  'data-testid'?: string
}

export function PdfPage({
  document,
  page,
  label,
  'data-testid': testId
}: PdfPageProps): ReactElement {
  const [box, setBox] = useState<HTMLDivElement | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const size = useSize(box)
  // pdf.js refuses a second drawing on a canvas until the first one ends,
  // even cancelled: each waits for the one before.
  const drawing = useRef<Promise<unknown>>(Promise.resolve())
  useEffect(() => {
    const target = canvas.current
    if (!target || size.width === 0 || size.height === 0) return
    let current = true
    let task: { cancel: () => void } | undefined
    const draw = async () => {
      const proxy = await document.getPage(page)
      if (!current) return
      const natural = proxy.getViewport({ scale: 1 })
      const fit = Math.min(
        size.width / natural.width,
        size.height / natural.height
      )
      const ratio = window.devicePixelRatio || 1
      const viewport = proxy.getViewport({ scale: fit * ratio })
      target.width = Math.floor(viewport.width)
      target.height = Math.floor(viewport.height)
      target.style.width = `${String(Math.floor(viewport.width / ratio))}px`
      target.style.height = `${String(Math.floor(viewport.height / ratio))}px`
      const rendering = proxy.render({ canvas: target, viewport })
      task = rendering
      await rendering.promise
    }
    drawing.current = drawing.current
      .then(() => (current ? draw() : undefined))
      // A cancelled drawing rejects: the next one starts anyway
      .catch(() => undefined)
    return () => {
      current = false
      task?.cancel()
    }
  }, [document, page, size.width, size.height])
  return (
    <Box ref={setBox}>
      <Canvas ref={canvas} role="img" aria-label={label} data-testid={testId} />
    </Box>
  )
}
