import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { validateRequest, validateApproval } from '../src/leave-requests.js'
const request = {
  dia: '2027-01-04',
  modalidade: 'Banco de Horas',
  turno: 'Manhã',
  justificativa: 'Teste',
}
const current = '2026-12-28',
  person = { id: 1, nome: 'Pessoa A' }
const db = { folgas: [], plantoes: [], feriados: [], csc: [], ferias: [] }
test('only own overlapping pending or approved request prevents creation', () => {
  validateRequest(request, [], 'a', current)
  const existing = {
    solicitante: 'a',
    data: request.dia,
    periodo: 'Dia Inteiro',
    status: 'pendente',
  }
  assert.throws(
    () => validateRequest(request, [existing], 'a', current),
    /Já existe/,
  )
  validateRequest(
    { ...request, turno: 'Tarde' },
    [{ ...existing, periodo: 'Manhã' }],
    'a',
    current,
  )
  validateRequest(request, [{ ...existing, status: 'recusada' }], 'a', current)
  validateRequest(request, [existing], 'b', current)
  assert.throws(
    () => validateRequest({ ...request, dia: '2026-12-27' }, [], 'a', current),
    /hoje/,
  )
})
test('approvals require explicit roster mapping, prevent conflicts and overlapping time off', () => {
  const row = { data: request.dia, periodo: 'Manhã' }
  validateApproval(row, person, db, current)
  assert.throws(() => validateApproval(row, null, db, current), /Selecione/)
  assert.throws(
    () =>
      validateApproval(
        row,
        person,
        {
          ...db,
          folgas: [
            { pessoa: 'Pessoa A', data: row.data, periodo: 'Dia Inteiro' },
          ],
        },
        current,
      ),
    /Já existe/,
  )
  validateApproval(
    row,
    person,
    {
      ...db,
      folgas: [{ pessoa: 'Pessoa A', data: row.data, periodo: 'Tarde' }],
    },
    current,
  )
  for (const conflict of [
    { plantoes: [{ data: row.data, p2: 'Pessoa A' }] },
    { feriados: [{ data: row.data, pessoa: 'Pessoa A' }] },
    { csc: [{ data: row.data, nome: 'Pessoa A' }] },
    {
      ferias: [{ inicio: '2027-01-01', fim: '2027-01-05', pessoa: 'Pessoa A' }],
    },
  ])
    assert.throws(
      () => validateApproval(row, person, { ...db, ...conflict }, current),
      /plantão ou férias/,
    )
})
test('migration restricts reads and writes to session owner and designated manager, records accepted leave atomically', () => {
  const sql = readFileSync(
    new URL('../supabase/solicitacoes-folga.sql', import.meta.url),
    'utf8',
  )
  assert.match(sql, /enable row level security/i)
  assert.match(
    sql,
    /grant select on public\.solicitacoes_folga to authenticated/i,
  )
  assert.doesNotMatch(sql, /grant (insert|update|delete).*solicitacoes_folga/i)
  assert.match(sql, /solicitante=\(select auth.uid\(\)\)/)
  assert.match(sql, /destinatario=\(select auth.uid\(\)\)/)
  assert.match(sql, /where id=pedido and destinatario=auth.uid\(\) for update/)
  assert.match(sql, /insert into public\.folgas/)
  assert.match(
    sql,
    /values\(s.data,pessoa_nome,s.tipo,s.periodo,'Solicitação aprovada'\)/,
  )
  assert.match(sql, /and status='pendente'/)
})
