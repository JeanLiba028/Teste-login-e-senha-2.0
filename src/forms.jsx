import { createPortal } from 'react-dom'
import { thumbnail } from './Person'
import React, { useState } from 'react'
import { X, Trash2, Upload } from 'lucide-react'
import { types, periods, validate, parseImport } from './domain'
import { PlantaoFields } from './PlantaoFields'
import { check, client, message, save } from './backend'

const person = ['pessoa', 'Colaborador', 'person']
const date = ['data', 'Data', 'date']
const name = ['nome', 'Nome']
const period = ['periodo', 'Período']
const schemas = {
  colaboradores: [
    'colaborador',
    name,
    ['jornada', 'Dias e jornada'],
    ['fim_semana', 'Sáb. / Dom.'],
    ['regra', 'Preferência de folga', ['sexta', 'terça', 'sem plantão']],
  ],
  plantoes: ['plantão'],
  feriados: [
    'feriado',
    date,
    ['nome', 'Feriado'],
    ['pessoa', 'Plantonista', 'person', true],
  ],
  csc: ['plantão CSC', date, ['nome', 'Plantonista']],
  rodizios: [
    'rodízio',
    ['semana', 'Semana'],
    ['telegram1', 'Telegram 1', 'person'],
    ['portabilidade', 'Cargo / Portabilidade', 'person'],
    ['telegram2', 'Telegram 2', 'person'],
    ['redmine', 'Cargo / Redmine', 'person'],
  ],
  funcoes: ['função', ['nome', 'Função'], ['descricao', 'Descrição', 'area']],
  ferias: [
    'férias',
    person,
    period,
    ['inicio', 'Data de início', 'date'],
    ['fim', 'Data de fim', 'date'],
    ['vencimento', 'Vencimento das férias', 'date'],
    ['tarefa', 'Tarefa', 'text', true],
  ],
  folgas: [
    'folga',
    date,
    person,
    ['tipo', 'Tipo de folga', types],
    ['periodo', 'Período', periods],
    ['observacoes', 'Observações', 'area', true],
  ],
  perfis: [
    'colaborador',
    name,
    ['usuario', 'Nome de usuário'],
    ['senha', 'Senha temporária', 'password'],
    ['ativo', 'Conta ativa', 'checkbox'],
  ],
}
export function Modal({ title, children, close, busy }) {
  const dialog = React.useRef(null)
  React.useEffect(() => {
    const element = dialog.current
    element.showModal()
    return () => element.close()
  }, [])
  return createPortal(
    <dialog
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
      aria-label={title}
    >
      <article>
        <header>
          <h2>{title}</h2>
          <button
            type="button"
            disabled={busy}
            aria-label="Fechar"
            onClick={close}
          >
            <X size={20} />
          </button>
        </header>
        {children}
      </article>
    </dialog>,
    document.body,
  )
}
export function Form({ table, row = {}, db, admin, close, done }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [title, ...fields] = schemas[table]
  const [photo, setPhoto] = useState(row.foto || null)
  async function changePhoto(event) {
    const file = event.target.files[0]
    event.target.value = ''
    if (!file) return
    setBusy(true)
    setError('')
    try {
      setPhoto(await thumbnail(file))
    } catch (err) {
      setError(message(err))
    } finally {
      setBusy(false)
    }
  }
  const isUser = table === 'perfis'
  const [initialPassword] = useState(() => {
    if (!isUser || row.id) return ''
    const random = crypto.getRandomValues(new Uint8Array(16))
    return (
      'N2!' +
      Array.from(random, (n) => n.toString(16).padStart(2, '0')).join('')
    )
  })
  const [showPassword, setShowPassword] = useState(false)
  const visible = fields.filter(([k]) => {
    if (k === 'ativo') return row.id
    return !(isUser && row.id && ['usuario', 'senha'].includes(k))
  })
  async function submit(e, remove = false) {
    e.preventDefault()
    if (busy) return
    if (remove && !confirm('Excluir este registro definitivamente?')) return
    setBusy(true)
    try {
      const values = { id: row.id }
      if (!remove) {
        const data = new FormData(e.currentTarget)
        for (const [k, label, kind, optional] of visible) {
          const raw = data.get(k)
          const value = k === 'senha' ? raw : raw?.trim()
          if (!optional && kind !== 'checkbox' && !value)
            throw Error('Preencha ' + label + '.')
          values[k] = kind === 'checkbox' ? data.has(k) : value || null
        }
        if (table === 'plantoes') {
          values.data = data.get('data')
          values.p1 = data.get('p1') || null
          values.p2 = data.get('p2') || null
          values.folga_manual = data.get('folga_manual') || null
          if (data.get('modo_plantao') === 'automatico' && !values.p1)
            throw Error(
              'Não há sugestão para esta data. Escolha o plantonista manualmente.',
            )
        }
        if (table === 'colaboradores') values.foto = photo
        validate(table, values, db)
      }
      await save(table, values, db, remove, row.versao)
      done(
        remove
          ? 'Registro excluído.'
          : isUser && !row.id
            ? 'Colaborador cadastrado.'
            : 'Alterações salvas.',
      )
    } catch (err) {
      setError(message(err))
      setBusy(false)
    }
  }
  const create = isUser
    ? 'Cadastrar '
    : ['folgas', 'funcoes'].includes(table)
      ? 'Nova '
      : table === 'ferias'
        ? 'Cadastrar '
        : 'Novo '
  return (
    <Modal
      title={(row.id ? 'Editar ' : create) + title}
      close={close}
      busy={busy}
    >
      <form onSubmit={submit}>
        {table === 'colaboradores' && (
          <div className="photo">
            {photo && <img src={photo} alt="Prévia da foto" />}
            <label>
              Foto do colaborador
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={busy}
                onChange={changePhoto}
              />
            </label>
            {photo && (
              <button
                type="button"
                onClick={() => setPhoto(null)}
                disabled={busy}
              >
                Remover foto
              </button>
            )}
          </div>
        )}
        {visible.map(([key, label, kind = 'text', optional]) => {
          const options =
            kind === 'person' ? db.colaboradores.map((x) => x.nome) : kind
          const props = {
            name: key,
            required: !optional && kind !== 'checkbox',
            defaultValue: key === 'senha' ? initialPassword : (row[key] ?? ''),
          }
          return (
            <label key={key}>
              {label}
              {optional && ' (opcional)'}
              {Array.isArray(options) ? (
                <select {...props}>
                  <option value="">{optional ? 'Definir' : 'Selecione'}</option>
                  {options.map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              ) : kind === 'area' ? (
                <textarea {...props} rows={4} />
              ) : kind === 'checkbox' ? (
                <input type="checkbox" name={key} defaultChecked={row.ativo} />
              ) : (
                <input
                  {...props}
                  type={key === 'senha' && showPassword ? 'text' : kind}
                  autoComplete={key === 'senha' ? 'new-password' : undefined}
                  minLength={key === 'senha' ? 12 : undefined}
                />
              )}
            </label>
          )
        })}
        {isUser && !row.id && (
          <>
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
            >
              {showPassword ? 'Ocultar' : 'Mostrar'} senha temporária
            </button>
            <p>
              Guarde a senha antes de cadastrar e entregue-a em particular. A
              troca é obrigatória no primeiro acesso.
            </p>
          </>
        )}
        {table === 'plantoes' && <PlantaoFields db={db} row={row} />}
        {error && <p role="alert">{error}</p>}
        <footer>
          {admin && row.id && !isUser && (
            <button
              type="button"
              disabled={busy}
              className="danger"
              onClick={(e) => submit(e, true)}
            >
              <Trash2 size={16} />
              Excluir
            </button>
          )}
          <button type="button" disabled={busy} onClick={close}>
            Cancelar
          </button>
          <button className="primary" disabled={busy}>
            {busy
              ? 'Salvando…'
              : isUser && !row.id
                ? 'Cadastrar colaborador'
                : 'Salvar'}
          </button>
        </footer>
      </form>
    </Modal>
  )
}
export function Import({ done, close }) {
  const [rows, setRows] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function fileSelected(e) {
    setRows(null)
    setError('')
    const file = e.target.files[0]
    if (!file) return
    try {
      if (file.size > 5 * 1024 * 1024)
        throw Error('Escolha um arquivo de até 5 MB.')
      setRows(parseImport(await file.text()))
    } catch (err) {
      setError(message(err))
    }
  }
  async function run() {
    setBusy(true)
    try {
      const count = check(await client.rpc('importar_n2', { dados: rows }))
      done(count + ' registros importados.')
    } catch (err) {
      setError(message(err))
      setBusy(false)
    }
  }
  return (
    <Modal title="Importar planilha" close={close} busy={busy}>
      <p>
        Selecione o arquivo completo <b>importacao/planilha.json</b> ou o CSV da
        aba Escala 2026. Os registros existentes serão preservados.
      </p>
      <input
        type="file"
        disabled={busy}
        accept=".csv,.json"
        onChange={fileSelected}
      />
      {rows && (
        <ul>
          {Object.entries(rows).map(([key, list]) => (
            <li key={key}>
              {key} · {list.length}
            </li>
          ))}
        </ul>
      )}
      {error && <p role="alert">{error}</p>}
      <footer>
        <button className="primary" disabled={!rows || busy} onClick={run}>
          <Upload size={16} />
          {busy ? 'Importando…' : 'Confirmar importação'}
        </button>
      </footer>
    </Modal>
  )
}
