// Takvim tutarlılığı: src/is/takvim2026.js, database/13 (MERGE listesi) ve database/08 (örnek veri) aynı olmalı.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { dozListesi } from '../src/is/takvim2026.js'

const db = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'database')
const js = dozListesi().map((d) => `${d.kod}|${d.sira}|${d.ay}|${d.etiket}`).sort()

test('16_yakin_asi_ilac_tanima.sql takvimi ile aynı', () => {
  const metin = fs.readFileSync(path.join(db, '16_yakin_asi_ilac_tanima.sql'), 'utf8')
  const satirlar = [...metin.matchAll(/\('([A-Z-]+)',\s*N'[^']*(?:''[^']*)*',\s*(\d+),\s*(\d+),\s*N'([^']+)',/g)]
  const sqlListe = satirlar.map((m) => `${m[1]}|${m[2]}|${m[3]}|${m[4]}`).sort()
  assert.deepEqual(sqlListe, js)
})

test('08_ornek_veri.sql AsiTanim listesi ile aynı (kod, sıra, ay)', () => {
  const metin = fs.readFileSync(path.join(db, '08_ornek_veri.sql'), 'utf8')
  const blok = metin.slice(metin.indexOf('INSERT INTO dbo.AsiTanim'), metin.indexOf('DECLARE @n INT;\nEXEC dbo.sp_AsiTakvimiOlustur'))
  const satirlar = [...blok.matchAll(/\('([A-Z-]+)',\s*N'[^']*(?:''[^']*)*',\s*(\d+),\s*(\d+)\)/g)]
  assert.deepEqual(satirlar.map((m) => `${m[1]}|${m[2]}|${m[3]}`).sort(), js.map((x) => x.split('|').slice(0, 3).join('|')).sort())
})
