import React, { useState } from 'react'
import { automaticDayOff, dateBR, day, suggestShift } from './domain'

function PeopleSelect({ name, label, team, value, onChange, automatic }) {
  if (automatic) {
    return (
      <div className="shift-suggestion">
        <span>{label}</span>
        <output>{value || 'Sem sugestão'}</output>
        <input type="hidden" name={name} value={value} />
      </div>
    )
  }
  return (
    <label>
      {label}
      <select
        name={name}
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">Definir depois</option>
        {team.map(({ id, nome }) => (
          <option key={id ?? nome}>{nome}</option>
        ))}
      </select>
    </label>
  )
}

export function PlantaoFields({ db, row }) {
  const [date, setDate] = useState(row.data || '')
  const [mode, setMode] = useState('manual')
  const [first, setFirst] = useState(row.p1 || '')
  const [second, setSecond] = useState(row.p2 || '')
  const [offMode, setOffMode] = useState(
    row.folga_manual ? 'manual' : 'automatico',
  )
  const [manualOff, setManualOff] = useState(row.folga_manual || '')
  const weekday = day(date)
  const automatic = mode === 'automatico'
  const [suggestedFirst, suggestedSecond] = automatic
    ? suggestShift(db, {
        data: date,
        id: row.id,
        folga_manual: offMode === 'manual' ? manualOff : null,
      })
    : []
  const person = automatic ? suggestedFirst || '' : first
  const rule = db.colaboradores.find(({ nome }) => nome === person)?.regra
  const autoOff =
    person &&
    automaticDayOff(date, rule, new Set(db.feriados.map(({ data }) => data)))
  const canSetOff = weekday === 0 && (Boolean(person) || automatic)

  return (
    <>
      <label>
        Data do plantão
        <input
          type="date"
          name="data"
          value={date}
          required
          onChange={(e) => setDate(e.target.value)}
        />
      </label>
      <label>
        Definir plantonista
        <select
          name="modo_plantao"
          aria-label="Definir plantonista"
          value={mode}
          onChange={(e) => setMode(e.target.value)}
        >
          <option value="manual">Manual</option>
          <option value="automatico">Sugestão automática</option>
        </select>
      </label>
      {automatic && (
        <p className="shift-help">
          A sugestão prioriza quem tem menos plantões no placar e evita
          conflitos com férias e plantão de feriado na mesma data.
        </p>
      )}
      <PeopleSelect
        name="p1"
        label="Plantonista"
        team={db.colaboradores}
        automatic={automatic}
        value={person}
        onChange={setFirst}
      />
      {weekday === 6 && (
        <PeopleSelect
          name="p2"
          label="Segundo plantonista"
          team={db.colaboradores}
          automatic={automatic}
          value={automatic ? suggestedSecond || '' : second}
          onChange={setSecond}
        />
      )}
      {canSetOff && (
        <>
          <label>
            Folga do plantão
            <select
              value={offMode}
              aria-label="Folga do plantão"
              onChange={(event) => setOffMode(event.target.value)}
            >
              <option value="automatico">Calcular automaticamente</option>
              <option value="manual">Definir manualmente</option>
            </select>
          </label>
          {offMode === 'manual' ? (
            <label>
              Data da folga
              <input
                type="date"
                name="folga_manual"
                required
                value={manualOff}
                onChange={(e) => setManualOff(e.target.value)}
              />
            </label>
          ) : (
            <p className="shift-help">
              Folga calculada{' '}
              <strong>{autoOff ? dateBR(autoOff) : 'Sem data'}</strong>
            </p>
          )}
        </>
      )}
      {weekday !== 0 && weekday !== 6 && (
        <p className="shift-help">Selecione um sábado ou domingo.</p>
      )}
    </>
  )
}
