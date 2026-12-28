import { add, day, schedule } from './domain.js'

const weekdays = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado']
export function nextMonth(reference) {
  const [year, month] = reference.slice(0, 7).split('-').map(Number)
  return new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 7)
}
export function monthLabel(month) {
  return new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(month + '-01T12:00:00Z'))
}

export const reportHeaders = ['Data', 'Dia', 'Categoria', 'Plantonista', 'Jornada de fim de semana cadastrada', 'Folga compensatória', 'Situação']
export function monthlyRows(db, month) {
  const assigned = new Map(schedule(db).map(s => [s.data, s]))
  const people = new Map(db.colaboradores.map(p => [p.nome, p]))
  const rows = []
  function addRow(date, category, name, off, status) {
    const hours = people.get(name)?.fim_semana?.trim()
    rows.push([date, weekdays[day(date)], category, name || 'A definir', name ? (!hours || hours.toLowerCase() === 'x' ? 'Não informada' : hours.replaceAll(' as ', ' às ')) : '', off || '', status])
  }
  for (let date = month + '-01'; date.startsWith(month); date = add(date, 1)) {
    const weekday = day(date)
    if ([0, 6].includes(weekday)) {
      const s = assigned.get(date)
      const category = weekday === 6 ? 'Sábado' : 'Domingo'
      if (!s) addRow(date, category, null, null, 'Não cadastrado na escala')
      else {
        addRow(date, category, s.p1, s.off, !s.p1 ? 'A definir' : s.conflict ? 'Revisar conflito' : s.note || 'Cadastrado')
        if (weekday === 6 && s.p2) addRow(date, category, s.p2, null, s.conflict ? 'Revisar conflito' : 'Cadastrado')
        else if (weekday === 6) addRow(date, category, null, null, 'Segunda vaga não definida')
      }
    }
    for (const h of db.feriados.filter(x => x.data === date)) addRow(date, 'Feriado: ' + h.nome, h.pessoa, null, h.pessoa ? 'Cadastrado' : 'A definir')
    for (const c of db.csc.filter(x => x.data === date)) addRow(date, 'CSC', c.nome, null, c.nome ? 'Cadastrado' : 'A definir')
  }
  return rows
}

// A small, dependency-free, stored ZIP writer for a single-sheet OOXML workbook.
// Cell text is always inlineString, never a formula (including names starting with "=").
const enc = new TextEncoder()
const xml = value => String(value ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1
  return n >>> 0
})
function crc32(bytes) {
  let c = 0xffffffff
  for (const b of bytes) c = crcTable[(c ^ b) & 255] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function concat(parts) {
  const result = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0))
  let offset = 0
  for (const part of parts) { result.set(part, offset); offset += part.length }
  return result
}
function zip(files) {
  const chunks = [], directory = []
  let offset = 0
  for (const [name, content] of Object.entries(files)) {
    const key = enc.encode(name), bytes = enc.encode(content), crc = crc32(bytes)
    const header = new Uint8Array(30), h = new DataView(header.buffer)
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true)
    h.setUint16(12, 33, true); h.setUint32(14, crc, true)
    h.setUint32(18, bytes.length, true); h.setUint32(22, bytes.length, true); h.setUint16(26, key.length, true)
    chunks.push(header, key, bytes)
    const central = new Uint8Array(46), c = new DataView(central.buffer)
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true)
    c.setUint16(14, 33, true); c.setUint32(16, crc, true)
    c.setUint32(20, bytes.length, true); c.setUint32(24, bytes.length, true); c.setUint16(28, key.length, true)
    c.setUint32(42, offset, true); directory.push(central, key)
    offset += header.length + key.length + bytes.length
  }
  const central = concat(directory), end = new Uint8Array(22), e = new DataView(end.buffer)
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, directory.length / 2, true); e.setUint16(10, directory.length / 2, true)
  e.setUint32(12, central.length, true); e.setUint32(16, offset, true)
  return concat([...chunks, central, end])
}
const excelDate = date => (Date.parse(date + 'T00:00:00Z') - Date.UTC(1899, 11, 30)) / 86400000
const ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const relns = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
export function monthlyWorkbook(db, month) {
  const rows = monthlyRows(db, month)
  const values = [
    ['Plantões • ' + monthLabel(month)],
    ['Dados da escala cadastrada. Horários não informados e vagas pendentes não foram presumidos.'],
    reportHeaders, ...rows,
  ]
  const cells = values.map((row, i) => {
    const n = i + 1
    const content = row.map((value, j) => {
      const ref = String.fromCharCode(65 + j) + n
      if (i >= 3 && [0, 5].includes(j) && value) return '<c r="' + ref + '" s="3"><v>' + excelDate(value) + '</v></c>'
      const style = i === 0 ? 1 : i === 2 ? 2 : i >= 3 && j === 6 && value !== 'Cadastrado' ? 4 : 0
      return '<c r="' + ref + '" s="' + style + '" t="inlineStr"><is><t xml:space="preserve">' + xml(value) + '</t></is></c>'
    }).join('')
    return '<row r="' + n + '"' + (i === 0 ? ' ht="28" customHeight="1"' : i === 2 ? ' ht="30" customHeight="1"' : i >= 3 ? ' ht="30" customHeight="1"' : '') + '>' + content + '</row>'
  }).join('')
  const cols = [13, 21, 30, 22, 42, 21, 30].map((w, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>').join('')
  return zip({
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
    '_rels/.rels': '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="' + relns + '/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml': '<workbook xmlns="' + ns + '" xmlns:r="' + relns + '"><sheets><sheet name="Plantões" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="' + relns + '/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="' + relns + '/styles" Target="styles.xml"/></Relationships>',
    'xl/styles.xml': '<styleSheet xmlns="' + ns + '"><numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="16"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF173D66"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFEBC2"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="0" fontId="2" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="0" fillId="3" borderId="0" xfId="0" applyFill="1" applyAlignment="1"><alignment wrapText="1" vertical="center"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
    'xl/worksheets/sheet1.xml': '<worksheet xmlns="' + ns + '"><sheetViews><sheetView workbookViewId="0"><pane ySplit="3" topLeftCell="A4" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>' + cols + '</cols><sheetData>' + cells + '</sheetData><autoFilter ref="A3:G' + values.length + '"/><mergeCells count="2"><mergeCell ref="A1:G1"/><mergeCell ref="A2:G2"/></mergeCells></worksheet>',
  })
}
export function downloadMonthlyReport(db, reference) {
  const month = nextMonth(reference)
  const url = URL.createObjectURL(new Blob([monthlyWorkbook(db, month)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'plantoes-' + month + '.xlsx'
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
