import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { dozUyumlu, enIyiEslesme, eslesmeSkoru, pdfAdresi, satirCoz } from '../src/is/kubkt.js'

const parolKt = {
  ad: 'PAROL 500 MG TABLET',
  firma: 'ATABAY KİMYA SANAYİ VE TİC. A.Ş.',
  ktUrl: 'https://titck.gov.tr/storage/Archive/2020/kubKtAttachments/parol-kt.pdf',
  kubUrl: 'https://titck.gov.tr/storage/Archive/2020/kubKtAttachments/parol-kub.pdf',
  ktTarihi: '2020-02-11',
}
const parolSurup = {
  ad: 'PAROL 120 MG/5 ML ORAL SUSPANSIYON',
  firma: 'ATABAY KİMYA SANAYİ VE TİC. A.Ş.',
  ktUrl: 'https://titck.gov.tr/storage/Archive/2019/kubKtAttachments/parol-surup.pdf',
  kubUrl: null,
  ktTarihi: '2019-01-01',
}

describe('KÜB/KT eşleştirme', () => {
  test('kutu adedi SKRS adında olsa da aynı KT satırını seçer', () => {
    const ilac = { ad: 'PAROL 500 MG 20 TABLET', form: 'TABLET', uretici: 'ATABAY KİMYA SANAYİ VE TİC. A.Ş.' }
    assert.ok(eslesmeSkoru(ilac, parolKt) >= 0.75)
    assert.equal(eslesmeSkoru(ilac, parolSurup), 0)
    const sec = enIyiEslesme(ilac, [parolSurup, parolKt])
    assert.equal(sec.aday.ktUrl, parolKt.ktUrl)
  })

  test('kutu hacmi KÜB adında yoksa da eşleşir; ek etkin doz ayrı üründür', () => {
    assert.equal(dozUyumlu('PAROL 120 MG/5 ML 150 ML ORAL SUSPANSIYON', 'PAROL 120 MG/5 ML ORAL SÜSPANSİYON'), true)
    assert.equal(dozUyumlu('PAROL 500 MG 20 TABLET', 'PAROL-K 500 MG/10MG TABLET'), false)
    const ilac = { ad: 'PAROL 500 MG 20 TABLET', form: 'TABLET', uretici: 'ATABAY' }
    const parolK = { ad: 'PAROL-K 500 MG/10MG TABLET', firma: 'ATABAY', ktUrl: 'https://titck.gov.tr/storage/k.pdf', kubUrl: null }
    assert.equal(enIyiEslesme(ilac, [parolKt, parolK]).aday.ad, parolKt.ad)
  })

  test('dozu yazılmayan Plus satırı aynı adlı tablete bağlanır', () => {
    const plusTablet = { ad: 'PAROL PLUS 250 MG/ 150 MG/ 50 MG TABLET', firma: 'ATABAY', ktUrl: 'https://titck.gov.tr/storage/plus.pdf', kubUrl: null }
    const plusSurup = { ad: 'PAROL PLUS 250MG/5ML ORAL SÜSPANSIYON', firma: 'ATABAY', ktUrl: 'https://titck.gov.tr/storage/plus-s.pdf', kubUrl: null }
    const ilac = { ad: 'PAROL PLUS 30 TABLET', form: 'TABLET', uretici: 'ATABAY' }
    assert.equal(enIyiEslesme(ilac, [plusTablet, plusSurup, parolKt]).aday.ad, plusTablet.ad)
  })

  test('demo kısa ad doz ve firmayla eşleşir', () => {
    const ilac = { ad: 'Parol 500 mg', form: 'TABLET', uretici: 'Atabay' }
    assert.equal(enIyiEslesme(ilac, [parolKt, parolSurup]).aday.ad, parolKt.ad)
  })

  test('portal satırından yalnız TİTCK PDF adresini alır', () => {
    const html = '<a href="https://titck.gov.tr/storage/Archive/2020/kubKtAttachments/ornek.pdf">PDF</a>'
    assert.equal(pdfAdresi(html), 'https://titck.gov.tr/storage/Archive/2020/kubKtAttachments/ornek.pdf')
    assert.equal(pdfAdresi('<a href="https://ornek.com/x.pdf">PDF</a>'), null)
    const satir = satirCoz({
      name: 'PAROL 500 MG TABLET',
      element: 'PARASETAMOL',
      firmName: 'ATABAY',
      confirmationDateKub: '11/02/2020',
      confirmationDateKt: '11/02/2020',
      documentPathKt: html,
      documentPathKub: html,
    })
    assert.equal(satir.ktTarihi, '2020-02-11')
    assert.equal(satir.ktUrl, 'https://titck.gov.tr/storage/Archive/2020/kubKtAttachments/ornek.pdf')
  })
})
