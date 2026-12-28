import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { nextMonth, monthLabel, monthlyRows, monthlyWorkbook } from '../src/monthly-report.js'
const seed = JSON.parse(readFileSync(new URL('../importacao/exemplo.json', import.meta.url), 'utf8'))

test('next month crosses year and never uses a fixed month', () => {
  assert.equal(nextMonth('2026-12-28'), '2027-01')
  assert.equal(nextMonth('2028-02-29'), '2028-03')
  assert.match(monthLabel('2027-01'), /janeiro.*2027/)
})
test('monthly report records assigned Sundays, compensation, holidays and unregistered weekends', () => {
  const rows = monthlyRows(seed, '2027-01')
  assert.ok(rows.every(r => r[0].startsWith('2027-01')))
  assert.ok(rows.some(r => r[0] === '2027-01-03' && r[3] === 'Ana' && r[5] === '2026-12-29'))
  assert.ok(rows.some(r => r[0] === '2027-01-02' && r[6] === 'Não cadastrado na escala'))
  assert.ok(rows.some(r => r[3] === 'Hugo' && r[4] === 'Não informada'))
  assert.ok(rows.every((r,i) => !i || r[0] >= rows[i-1][0]))
})
test('Saturday with two people, holidays and CSC, no fake assignments', () => {
  const db = structuredClone(seed)
  db.plantoes.push({ data:'2027-02-06',p1:'Ana',p2:'Felipe' })
  db.feriados.push({ data:'2027-02-05',nome:'Feriado de teste',pessoa:null })
  db.csc.push({ data:'2027-02-01',nome:'Hugo' })
  const rows = monthlyRows(db,'2027-02')
  assert.deepEqual(rows.filter(r=>r[0]==='2027-02-06').map(r=>r[3]),['Ana','Felipe'])
  assert.ok(rows.find(r=>r[2]==='Feriado: Feriado de teste' && r[6]==='A definir'))
  assert.ok(rows.find(r=>r[2]==='CSC' && r[3]==='Hugo'))
})
test('workbook is an OOXML archive with named worksheet, typed dates and no formulas', () => {
  const db = structuredClone(seed)
  db.csc.push({data:'2027-01-04',nome:'=teste<&'})
  const workbook = monthlyWorkbook(db,'2027-01')
  assert.deepEqual([...workbook.slice(0,4)], [80,75,3,4])
  const text = new TextDecoder().decode(workbook)
  assert.match(text,/xl\/worksheets\/sheet1.xml/)
  assert.match(text,/=teste&lt;&amp;/)
  assert.doesNotMatch(text,/<f>/)
  assert.match(text,/<c r="A4" s="3"><v>\d+<\/v><\/c>/)
  assert.match(text,/autoFilter ref="A3:G\d+"/)
})
