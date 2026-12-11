// pdf.js, loaded with its worker the first time a PDF is shown, so the app
// does not carry it until then.
import type * as PdfJs from 'pdfjs-dist'
import type { PDFDocumentProxy } from 'pdfjs-dist'

export type PdfDocument = PDFDocumentProxy

let library: Promise<typeof PdfJs> | undefined

function pdfjs(): Promise<typeof PdfJs> {
  library ??= import('pdfjs-dist').then(module => {
    module.GlobalWorkerOptions.workerPort = new Worker(
      new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url),
      { type: 'module' }
    )
    return module
  })
  return library
}

/** The document in a file */
export async function openPdf(file: Blob): Promise<PdfDocument> {
  const { getDocument } = await pdfjs()
  const data = new Uint8Array(await file.arrayBuffer())
  return getDocument({ data }).promise
}
