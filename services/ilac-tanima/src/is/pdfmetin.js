// TİTCK KT/KÜB PDF'sinden düz metin çıkarır. Taranmış (metinsiz) PDF boş döner.
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'

export async function pdfMetin(bayt) {
  const data = Uint8Array.from(bayt)
  const doc = await getDocument({ data, disableWorker: true, isEvalSupported: false, useSystemFonts: true }).promise
  const parcalar = []
  try {
    for (let i = 1; i <= doc.numPages; i++) {
      const sayfa = await doc.getPage(i)
      const icerik = await sayfa.getTextContent()
      parcalar.push(icerik.items.map((oge) => oge.str).join(' '))
    }
  } finally {
    await doc.cleanup?.()
  }
  return parcalar
    .join('\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}
