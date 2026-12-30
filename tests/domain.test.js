import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  schedule,
  scores,
  events,
  validate,
  parseImport,
  suggestShift,
} from '../src/domain.js'

const seed = parseImport(
  readFileSync(new URL('../importacao/exemplo.json', import.meta.url), 'utf8'),
)
test('placar do arquivo, datas sem escala e feriados', () => {
  assert.deepEqual(
    scores(seed).map((x) => [x.nome, x.sun, x.sat, x.hol, x.total]),
    [
      ['Pessoa C', 4, 0, 1, 5],
      ['Pessoa E', 4, 0, 0, 4],
      ['Pessoa A', 4, 0, 1, 5],
      ['Pessoa B', 3, 0, 0, 3],
    ],
  )
  assert.equal(schedule(seed).length, 54)
  assert.equal(schedule(seed).filter((x) => x.off).length, 15)
  assert.equal(seed.feriados.filter((x) => !x.pessoa).length, 9)
})
test('folgas de terça, sexta e quinta, feriados consecutivos e Pessoa D', () => {
  const db = structuredClone(seed)
  const forDate = (d) => schedule(db).find((x) => x.data === d)
  assert.equal(forDate('2026-12-27').off, '2026-12-24')
  assert.equal(forDate('2027-01-03').off, '2026-12-29')
  db.feriados.push({ data: '2026-12-24' })
  assert.equal(forDate('2026-12-27').off, '2026-12-22')
  db.feriados.push({ data: '2026-12-22' })
  assert.equal(forDate('2026-12-27').note, 'Revisar')
  db.plantoes[1].p1 = 'Pessoa D'
  assert.equal(forDate('2026-12-27').note, 'Sem plantão')
})
test('sábado, conflito e calendário com folga avulsa', () => {
  const db = structuredClone(seed)
  db.plantoes.push({ data: '2027-02-06', p1: 'Pessoa A', p2: 'Pessoa C' })
  db.ferias.push({
    pessoa: 'Pessoa C',
    inicio: '2027-02-01',
    fim: '2027-02-06',
  })
  db.folgas.push({ pessoa: 'Pessoa A', tipo: 'Abono', data: '2027-02-08' })
  assert.equal(schedule(db).filter((x) => x.conflict).length, 2)
  assert.deepEqual(
    scores(db).map((x) => x.sat),
    [1, 0, 1, 0],
  )
  assert.ok(
    events(db).some(
      ([d, t, s]) => d === '2027-02-08' && t === 1 && s.includes('Abono'),
    ),
  )
})
test('regras de férias', () => {
  const db = { ferias: [{ id: 1, inicio: '2027-01-04', fim: '2027-01-06' }] }
  const row = {
    inicio: '2027-01-06',
    fim: '2027-01-14',
    vencimento: '2027-01-11',
  }
  assert.throws(() => validate('ferias', row, db), /Já há/)
  assert.throws(
    () => validate('ferias', { ...row, inicio: '2027-01-08' }, db),
    /segunda/,
  )
  assert.throws(
    () => validate('ferias', { ...row, inicio: '2027-01-12' }, db),
    /vencimento/,
  )
  validate('ferias', { ...row, id: 1 }, db)
})

test('folga manual substitui o cálculo e aparece no calendário', () => {
  const db = structuredClone(seed)
  const row = db.plantoes.find(({ data }) => data === '2026-12-27')
  assert.equal(
    schedule(db).find(({ data }) => data === row.data).off,
    '2026-12-24',
  )
  row.folga_manual = '2026-12-28'
  validate(
    'plantoes',
    { ...row, id: 1 },
    { ...db, plantoes: [{ ...row, id: 1 }] },
  )
  assert.equal(
    schedule(db).find(({ data }) => data === row.data).off,
    '2026-12-28',
  )
  assert.ok(
    events(db).some(
      ([date, kind, text]) =>
        date === '2026-12-28' && kind === 1 && text === 'Folga: Pessoa E',
    ),
  )
  delete row.folga_manual
  assert.equal(
    schedule(db).find(({ data }) => data === row.data).off,
    '2026-12-24',
  )
})

test('folga manual exige responsável de domingo e data distinta', () => {
  const db = { plantoes: [] }
  const row = { data: '2027-01-03', p1: 'Pessoa A', folga_manual: '2026-12-30' }
  assert.throws(
    () => validate('plantoes', { ...row, p1: null }, db),
    /plantonista/,
  )
  assert.throws(
    () => validate('plantoes', { ...row, data: '2027-01-02' }, db),
    /domingo/,
  )
  assert.throws(
    () => validate('plantoes', { ...row, folga_manual: row.data }, db),
    /diferente/,
  )
  validate('plantoes', row, db)
})

test('sugestão considera distribuição e evita férias e feriado no dia', () => {
  const db = structuredClone(seed)
  const target = { data: '2027-04-04' }
  const original = db.plantoes.find(({ data }) => data === target.data)
  original.p1 = 'Pessoa B'
  assert.deepEqual(suggestShift(db, target), ['Pessoa B'])
  db.ferias.push({
    pessoa: 'Pessoa B',
    inicio: '2027-03-30',
    fim: '2027-04-02',
  })
  db.feriados.push({ pessoa: 'Pessoa E', data: target.data })
  assert.deepEqual(suggestShift(db, target), ['Pessoa A'])
  assert.deepEqual(
    suggestShift(db, { ...target, folga_manual: '2027-04-05' }),
    ['Pessoa B'],
  )
  assert.deepEqual(suggestShift(seed, { data: '2027-04-10' }), [
    'Pessoa B',
    'Pessoa E',
  ])
})
