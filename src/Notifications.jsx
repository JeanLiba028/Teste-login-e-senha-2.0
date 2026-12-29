import React, { useRef, useState } from 'react'
import { Bell, CheckCheck, ChevronDown, Send } from 'lucide-react'
import { client, check, message } from './backend'
import { Modal } from './forms'

const timestamp = (value) =>
  new Date(value).toLocaleString('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  })

export function Notifications({ db, profile, refresh, notify }) {
  const [mode, setMode] = useState('')
  const [opened, setOpened] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const submission = useRef(null)
  const sender = profile.papel === 'administrador' && profile.envia_avisos
  const people = (db.perfis || []).filter(
    (x) => x.ativo && x.papel === 'visualizador',
  )
  const items = db.avisos || []
  const unread = items.filter(
    (x) => x.destinatario === profile.id && !x.lido_em,
  ).length
  const groups = new Map()
  for (const item of items) {
    if (!groups.has(item.envio)) groups.set(item.envio, [])
    groups.get(item.envio).push(item)
  }
  function switchMode(value) {
    setOpened(null)
    setError('')
    submission.current = null
    setMode(value)
  }
  async function open(item) {
    setError('')
    if (opened === item.envio) return setOpened(null)
    setOpened(item.envio)
    if (item.destinatario !== profile.id || item.lido_em) return
    setBusy(true)
    try {
      check(await client.rpc('ler_aviso', { aviso_id: item.id }))
      await refresh()
    } catch (err) {
      setError('Leitura não confirmada. Reabra o aviso. ' + message(err))
    } finally {
      setBusy(false)
    }
  }
  async function send(event) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      const assunto = data.get('titulo').trim(),
        corpo = data.get('mensagem').trim()
      if (!assunto || !corpo) throw Error('Preencha o título e a mensagem.')
      const telegram = data.has('notificar_telegram')
      const pessoas = data.getAll('pessoas')
      const draft = JSON.stringify([assunto, corpo, telegram, pessoas])
      if (submission.current?.draft !== draft) {
        submission.current = { draft, lote: crypto.randomUUID() }
      }
      const payload = { lote: submission.current.lote, assunto, corpo }
      const count = check(
        telegram
          ? await client.rpc('enviar_aviso_com_telegram', payload)
          : await client.rpc('enviar_aviso', { ...payload, pessoas }),
      )
      await refresh()
      switchMode('history')
      notify(
        'Aviso enviado para ' +
          count +
          (count === 1 ? ' pessoa.' : ' pessoas.') +
          (telegram ? ' Notificação do Telegram agendada.' : ''),
      )
    } catch (err) {
      setError(message(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <button
        className="bell"
        title="Notificações"
        aria-label={'Notificações, ' + unread + ' não lidas'}
        onClick={() => switchMode('history')}
      >
        <Bell size={17} />
        {unread > 0 && <b>{unread}</b>}
      </button>
      {mode && (
        <Modal
          title={mode === 'new' ? 'Novo aviso' : 'Notificações'}
          busy={busy}
          close={() => switchMode('')}
        >
          {error && <p role="alert">{error}</p>}
          {mode === 'new' && sender ? (
            <Compose
              {...{ people, send, busy }}
              cancel={() => switchMode('history')}
            />
          ) : (
            <div className="inbox">
              {sender && (
                <button className="primary" onClick={() => switchMode('new')}>
                  <Send size={16} />
                  Novo aviso
                </button>
              )}
              {!groups.size && (
                <p>
                  {sender
                    ? 'Nenhum aviso enviado.'
                    : 'Você ainda não recebeu avisos.'}
                </p>
              )}
              {[...groups].map(([key, rows]) => {
                const item = rows[0]
                const expanded = opened === key
                const mine = item.autor === profile.id
                return (
                  <section key={key}>
                    <button
                      aria-expanded={expanded}
                      disabled={busy}
                      onClick={() => open(item)}
                    >
                      <span>
                        <strong>
                          {!mine && !item.lido_em && <em>Novo</em>}
                          {item.titulo}
                        </strong>
                        <small>
                          {timestamp(item.criado_em)}
                          {mine &&
                            ' · Leituras ' +
                              rows.filter((x) => x.lido_em).length +
                              '/' +
                              rows.length}
                        </small>
                      </span>
                      <ChevronDown size={17} />
                    </button>
                    {expanded && (
                      <div>
                        <p>{item.mensagem}</p>
                        {mine &&
                          rows.map((x) => {
                            const person = db.perfis?.find(
                              (p) => p.id === x.destinatario,
                            )
                            return (
                              <div className="receipt" key={x.id}>
                                {person?.nome ||
                                  person?.usuario ||
                                  person?.email ||
                                  'Colaborador'}
                                <small>
                                  {x.lido_em ? (
                                    <>
                                      <CheckCheck size={15} />{' '}
                                      {timestamp(x.lido_em)}
                                    </>
                                  ) : (
                                    'Pendente'
                                  )}
                                </small>
                              </div>
                            )
                          })}
                      </div>
                    )}
                  </section>
                )
              })}
            </div>
          )}
        </Modal>
      )}
    </>
  )
}
function Compose({ people, busy, cancel, send }) {
  const [selected, setSelected] = useState([])
  const all = people.length > 0 && people.every((x) => selected.includes(x.id))
  return (
    <form onSubmit={send}>
      <fieldset disabled={busy}>
        <legend>Destinatários</legend>
        {!people.length ? (
          <p>Cadastre um colaborador ativo em Usuários para enviar avisos.</p>
        ) : (
          <label>
            <input
              type="checkbox"
              checked={all}
              onChange={() => setSelected(all ? [] : people.map((x) => x.id))}
            />
            Todos
          </label>
        )}
        {people.map((x) => (
          <label key={x.id}>
            <input
              type="checkbox"
              name="pessoas"
              value={x.id}
              checked={selected.includes(x.id)}
              onChange={(e) =>
                setSelected(
                  e.target.checked
                    ? [...selected, x.id]
                    : selected.filter((id) => id !== x.id),
                )
              }
            />
            {x.nome} · {x.usuario || x.email}
          </label>
        ))}
      </fieldset>
      <label>
        Título
        <input name="titulo" maxLength={120} required />
      </label>
      <label>
        Mensagem
        <textarea name="mensagem" rows={5} maxLength={3000} required />
      </label>
      {all && (
        <>
          <label>
            <input type="checkbox" name="notificar_telegram" disabled={busy} />
            Notificar a equipe no Telegram
          </label>
          <small>O grupo recebe um lembrete com o link para o painel.</small>
        </>
      )}
      <footer>
        <button type="button" disabled={busy} onClick={cancel}>
          Voltar
        </button>
        <button
          className="primary"
          disabled={busy || !people.some((x) => selected.includes(x.id))}
        >
          <Send size={16} />
          Enviar aviso
        </button>
      </footer>
    </form>
  )
}
