// SSMS ER diyagramını database/er/ER_Diyagrami.bin dosyasından EIlacDB'ye geri yükler.
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const kok = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const binYol = path.join(kok, 'database', 'er', 'ER_Diyagrami.bin')

function envOku() {
  const dosya = path.join(kok, '.env')
  const env = {}
  if (fs.existsSync(dosya)) {
    for (const satir of fs.readFileSync(dosya, 'utf8').split(/\r?\n/)) {
      const m = satir.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
      if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '')
    }
  }
  return { ...env, ...process.env }
}

export function erGeriYukle({ sunucu, kimlik }) {
  if (!fs.existsSync(binYol)) {
    console.log('ER diyagram yedeği yok, atlandı.')
    return
  }
  const hex = fs.readFileSync(binYol).toString('hex')
  const sql = `
SET NOCOUNT ON;
IF OBJECT_ID(N'dbo.sysdiagrams', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.sysdiagrams (
    name SYSNAME NOT NULL,
    principal_id INT NOT NULL,
    diagram_id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_sysdiagrams PRIMARY KEY,
    version INT NULL,
    definition VARBINARY(MAX) NULL,
    CONSTRAINT UK_principal_name UNIQUE (principal_id, name)
  );
END
IF EXISTS (SELECT 1 FROM dbo.sysdiagrams WHERE name = N'ER_Diyagrami')
  UPDATE dbo.sysdiagrams SET definition = 0x${hex}, version = 1 WHERE name = N'ER_Diyagrami';
ELSE
  INSERT INTO dbo.sysdiagrams (name, principal_id, version, definition)
  VALUES (N'ER_Diyagrami', 1, 1, 0x${hex});
SELECT name, DATALENGTH(definition) AS Bayt FROM dbo.sysdiagrams WHERE name = N'ER_Diyagrami';
`
  const tmp = path.join(kok, 'database', 'er', '_geri_yukle.sql')
  fs.writeFileSync(tmp, sql, 'utf8')
  const sonuc = spawnSync('sqlcmd', ['-S', sunucu, ...kimlik, '-C', '-I', '-b', '-d', 'EIlacDB', '-i', tmp], { stdio: 'inherit' })
  fs.unlinkSync(tmp)
  if (sonuc.status !== 0) {
    console.error('ER diyagramı geri yüklenemedi.')
    process.exit(sonuc.status ?? 1)
  }
}

if (process.argv[1] && path.normalize(process.argv[1]) === path.normalize(fileURLToPath(import.meta.url))) {
  const env = envOku()
  const sunucu = env.MSSQL_SERVER || 'localhost'
  const kimlik = env.MSSQL_USER ? ['-U', env.MSSQL_USER, '-P', env.MSSQL_PASSWORD || ''] : ['-E']
  erGeriYukle({ sunucu, kimlik })
}
