import React, { useState } from 'react'
import { CalendarPlus, Check, X, Send, Clock3 } from 'lucide-react'
import { client, local, check, message } from './backend'
import { dateBR, types, periods, today } from './domain'
import { statuses, validateRequest, validateApproval } from './leave-requests'
import { Modal } from './forms'

function persistDemo(db, requests, folgas = db.folgas) {
  localStorage.setItem(
    'n2-preview',
    JSON.stringify({ ...db, solicitacoes_folga: requests, folgas }),
  )
}

export function LeaveRequests({ db, profile, refresh, notify }) {
  const [compose, setCompose] = useState(false)
  const [decision, setDecision] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const isJean = profile.papel === 'administrador' && profile.envia_avisos
  const requests = db.solicitacoes_folga
  const canRequest = profile.papel === 'visualizador' || local

  if (requests == null)
    return (
      <section className="panel leave-panel">
        <header>
          <CalendarPlus size={18} />
          <h2>Solicitações de folga</h2>
        </header>
        <p role="status" className="leave-help">
          Esta função aguarda a migração do banco de dados. O registro de folgas
          existente continua disponível.
        </p>
      </section>
    )

  const rows = [...requests].sort((a, b) =>
    b.criado_em.localeCompare(a.criado_em),
  )
  const pending = rows.filter((r) => r.status === 'pendente').length
  const close = () => {
    setCompose(false)
    setDecision(null)
    setError('')
  }
  async function action(fn, success) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await fn()
      close()
      await refresh()
      notify(success)
    } catch (err) {
      setError(message(err))
    } finally {
      setBusy(false)
    }
  }

  async function submit(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const values = {
      dia: form.get('dia'),
      modalidade: form.get('tipo'),
      turno: form.get('periodo'),
      justificativa: form.get('motivo').trim(),
    }
    await action(
      async () => {
        validateRequest(values, requests, profile.id)
        if (local) {
          persistDemo(db, [
            ...requests,
            {
              id: crypto.randomUUID(),
              solicitante: profile.id,
              nome_solicitante: 'Colaborador de demonstração',
              destinatario: profile.id,
              data: values.dia,
              tipo: values.modalidade,
              periodo: values.turno,
              motivo: values.justificativa,
              status: 'pendente',
              criado_em: new Date().toISOString(),
            },
          ])
        } else check(await client.rpc('solicitar_folga', values))
      },
      local
        ? 'Solicitação simulada.'
        : 'Solicitação enviada diretamente ao Jean.',
    )
  }

  async function decide(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const approve = decision.status === 'aprovada'
    const person = db.colaboradores.find(
      (p) => String(p.id) === form.get('colaborador'),
    )
    const response = form.get('resposta').trim()
    await action(
      async () => {
        if (!approve && !response) throw Error('Informe o motivo da recusa.')
        if (approve) validateApproval(decision.row, person, db)
        if (local) {
          const folga = approve
            ? {
                id: crypto.randomUUID(),
                data: decision.row.data,
                pessoa: person.nome,
                tipo: decision.row.tipo,
                periodo: decision.row.periodo,
                observacoes: 'Solicitação aprovada',
              }
            : null
          persistDemo(
            db,
            requests.map((r) =>
              r.id === decision.row.id
                ? {
                    ...r,
                    status: decision.status,
                    decidido_em: new Date().toISOString(),
                    resposta: response,
                    folga_id: folga?.id,
                  }
                : r,
            ),
            folga ? [...db.folgas, folga] : db.folgas,
          )
        } else
          check(
            await client.rpc('decidir_folga', {
              pedido: decision.row.id,
              decisao: decision.status,
              colaborador: approve ? person.id : null,
              comentario: response,
            }),
          )
      },
      approve
        ? 'Folga aprovada e registrada na escala.'
        : 'Solicitação recusada.',
    )
  }

  async function cancel(row) {
    if (!window.confirm('Cancelar esta solicitação de folga?')) return
    await action(async () => {
      if (local)
        persistDemo(
          db,
          requests.map((r) =>
            r.id === row.id && r.status === 'pendente'
              ? {
                  ...r,
                  status: 'cancelada',
                  decidido_em: new Date().toISOString(),
                }
              : r,
          ),
        )
      else
        check(
          await client.rpc('cancelar_solicitacao_folga', { pedido: row.id }),
        )
    }, 'Solicitação cancelada.')
  }

  function startDecision(row, status) {
    setError('')
    setDecision({ row, status })
  }
  return (
    <section className="panel leave-panel">
      <header>
        <CalendarPlus size={18} />
        <h2>
          {isJean ? 'Solicitações para Jean' : 'Minhas solicitações de folga'}
        </h2>
        {pending > 0 && (
          <span className="leave-status pendente">
            <Clock3 size={13} /> {pending} pendente{pending !== 1 ? 's' : ''}
          </span>
        )}
        {canRequest && (
          <button
            className="primary"
            onClick={() => {
              setError('')
              setCompose(true)
            }}
          >
            <CalendarPlus size={16} /> Solicitar folga
          </button>
        )}
      </header>
      <p className="leave-help">
        {local
          ? 'Modo de demonstração: nenhum pedido real será enviado.'
          : isJean
            ? 'Analise os pedidos recebidos. Somente a aprovação registra a folga.'
            : 'As solicitações são encaminhadas ao Jean. A justificativa e a resposta são privadas.'}
      </p>
      {!compose && !decision && error && (
        <p role="alert" className="leave-help">
          {error}
        </p>
      )}
      <div className="scroll">
        <table>
          <thead>
            <tr>
              {isJean && <th>Solicitante</th>}
              <th>Data</th>
              <th>Tipo</th>
              <th>Período</th>
              <th>Situação</th>
              <th>Detalhes</th>
              <th>Ações</th>
            </tr>
          </thead>
          <tbody>
            {!rows.length && (
              <tr>
                <td className="empty" colSpan={isJean ? 7 : 6}>
                  Nenhuma solicitação registrada.
                </td>
              </tr>
            )}
            {rows.map((r) => (
              <tr key={r.id}>
                {isJean && <td>{r.nome_solicitante}</td>}
                <td>{dateBR(r.data)}</td>
                <td>{r.tipo}</td>
                <td>{r.periodo}</td>
                <td>
                  <span className={'leave-status ' + r.status}>
                    {statuses[r.status]}
                  </span>
                </td>
                <td>
                  <details>
                    <summary>Ver</summary>
                    <p>
                      <b>Justificativa:</b> {r.motivo || 'Não informada'}
                    </p>
                    {r.resposta && (
                      <p>
                        <b>Resposta:</b> {r.resposta}
                      </p>
                    )}
                  </details>
                </td>
                <td>
                  <div className="leave-actions">
                    {r.status === 'pendente' && isJean && (
                      <>
                        <button
                          className="outline"
                          disabled={busy}
                          onClick={() => startDecision(r, 'aprovada')}
                        >
                          <Check size={14} /> Aprovar
                        </button>
                        <button
                          className="outline"
                          disabled={busy}
                          onClick={() => startDecision(r, 'recusada')}
                        >
                          <X size={14} /> Recusar
                        </button>
                      </>
                    )}
                    {r.status === 'pendente' &&
                      r.solicitante === profile.id && (
                        <button disabled={busy} onClick={() => cancel(r)}>
                          Cancelar
                        </button>
                      )}
                    {r.status !== 'pendente' && '—'}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {compose && (
        <Modal title="Solicitar folga ao Jean" busy={busy} close={close}>
          <form onSubmit={submit}>
            {error && <p role="alert">{error}</p>}
            <label>
              Data da folga
              <input type="date" name="dia" min={today()} required />
            </label>
            <label>
              Tipo
              <select name="tipo" required>
                {types.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <label>
              Período
              <select name="periodo" required>
                {periods.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <label>
              Justificativa (opcional)
              <textarea
                name="motivo"
                rows={3}
                maxLength={800}
                placeholder="Informe apenas o necessário para a análise."
              />
            </label>
            <p>O pedido só entra no registro de folgas após a aprovação.</p>
            <footer>
              <button type="button" disabled={busy} onClick={close}>
                Voltar
              </button>
              <button className="primary" disabled={busy}>
                <Send size={16} /> {busy ? 'Enviando…' : 'Enviar ao Jean'}
              </button>
            </footer>
          </form>
        </Modal>
      )}
      {decision && (
        <Modal
          title={
            decision.status === 'aprovada'
              ? 'Aprovar solicitação'
              : 'Recusar solicitação'
          }
          busy={busy}
          close={close}
        >
          <form onSubmit={decide}>
            {error && <p role="alert">{error}</p>}
            <p>
              <b>{decision.row.nome_solicitante}</b> ·{' '}
              {dateBR(decision.row.data)} · {decision.row.tipo} ·{' '}
              {decision.row.periodo}
            </p>
            <p>{decision.row.motivo || 'Sem justificativa.'}</p>
            {decision.status === 'aprovada' && (
              <label>
                Vincular ao colaborador da escala
                <select name="colaborador" required defaultValue="">
                  <option value="" disabled>
                    Selecione o solicitante na escala
                  </option>
                  {db.colaboradores.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nome}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              Resposta ao solicitante
              {decision.status === 'aprovada' ? ' (opcional)' : ''}
              <textarea
                name="resposta"
                rows={3}
                maxLength={800}
                required={decision.status === 'recusada'}
              />
            </label>
            <footer>
              <button type="button" disabled={busy} onClick={close}>
                Voltar
              </button>
              <button className="primary" disabled={busy}>
                {busy
                  ? 'Salvando…'
                  : 'Confirmar ' +
                    (decision.status === 'aprovada' ? 'aprovação' : 'recusa')}
              </button>
            </footer>
          </form>
        </Modal>
      )}
    </section>
  )
}
