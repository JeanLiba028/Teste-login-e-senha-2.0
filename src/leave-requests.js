import { today, types, periods } from './domain.js'

export const statuses = {
  pendente: 'Pendente',
  aprovada: 'Aprovada',
  recusada: 'Recusada',
  cancelada: 'Cancelada',
}
export const overlaps = (a, b) =>
  a === b || a === 'Dia Inteiro' || b === 'Dia Inteiro'
export function validateRequest(values, requests, requester, now = today()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(values.dia) || values.dia < now)
    throw Error('Escolha uma data de hoje em diante.')
  if (!types.includes(values.modalidade) || !periods.includes(values.turno))
    throw Error('Confira o tipo e o período da folga.')
  if (values.justificativa.length > 800)
    throw Error('A justificativa deve ter até 800 caracteres.')
  if (
    requests.some(
      (r) =>
        r.solicitante === requester &&
        r.data === values.dia &&
        ['pendente', 'aprovada'].includes(r.status) &&
        overlaps(r.periodo, values.turno),
    )
  )
    throw Error('Já existe uma solicitação pendente ou aprovada nesse período.')
}
export function validateApproval(row, person, db, now = today()) {
  if (!person) throw Error('Selecione o colaborador correspondente na escala.')
  if (row.data < now) throw Error('A data da solicitação já passou.')
  if (
    db.folgas.some(
      (f) =>
        f.pessoa === person.nome &&
        f.data === row.data &&
        overlaps(f.periodo, row.periodo),
    )
  )
    throw Error('Já existe uma folga nesse período.')
  if (
    db.plantoes.some(
      (p) => p.data === row.data && [p.p1, p.p2].includes(person.nome),
    ) ||
    db.feriados.some((f) => f.data === row.data && f.pessoa === person.nome) ||
    db.csc.some((c) => c.data === row.data && c.nome === person.nome) ||
    db.ferias.some(
      (f) =>
        f.pessoa === person.nome && f.inicio <= row.data && row.data <= f.fim,
    )
  )
    throw Error(
      'Há um plantão ou férias nesse dia. Revise a escala antes de aprovar.',
    )
}
