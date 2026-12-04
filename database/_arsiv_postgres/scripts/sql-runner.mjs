import fs from 'node:fs'

export function splitSql(sql) {
  const out = []
  let buf = ''
  let i = 0
  let dollar = null
  while (i < sql.length) {
    if (!dollar && sql.startsWith('--', i)) {
      const n = sql.indexOf('\n', i)
      i = n === -1 ? sql.length : n + 1
      continue
    }
    if (sql[i] === "'") {
      buf += sql[i]
      i += 1
      while (i < sql.length) {
        buf += sql[i]
        if (sql[i] === "'" && sql[i + 1] === "'") {
          buf += sql[i + 1]
          i += 2
          continue
        }
        if (sql[i] === "'") {
          i += 1
          break
        }
        i += 1
      }
      continue
    }
    if (sql[i] === '$') {
      const m = sql.slice(i).match(/^\$[A-Za-z0-9_]*\$/)
      if (m) {
        if (!dollar) dollar = m[0]
        else if (dollar === m[0]) dollar = null
        buf += m[0]
        i += m[0].length
        continue
      }
    }
    if (!dollar && sql[i] === ';') {
      if (buf.trim()) out.push(buf.trim())
      buf = ''
      i += 1
      continue
    }
    buf += sql[i]
    i += 1
  }
  if (buf.trim()) out.push(buf.trim())
  return out
}

export async function runSqlFile(client, file) {
  const sql = fs.readFileSync(file, 'utf8')
  const statements = splitSql(sql)
  for (const statement of statements) {
    await client.query(statement)
  }
}
