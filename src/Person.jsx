import React, { createContext, useContext } from 'react'

export const Team = createContext([])
export const normalize = (value) =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()

export function Person({ name, compact = false }) {
  const team = useContext(Team)
  const person = team.find((x) => normalize(x.nome) === normalize(name))
  const label = person?.nome || name || 'Definir'
  const initial = label
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s[0])
    .join('')
    .toUpperCase()
  return (
    <span className={compact ? 'person badge' : 'person'} data-person={label}>
      {name &&
        (person?.foto ? (
          <img className="avatar" alt="" src={person.foto} />
        ) : (
          <span aria-hidden className="avatar">
            {initial}
          </span>
        ))}
      <span>{label}</span>
    </span>
  )
}

export async function thumbnail(file) {
  if (
    !['image/png', 'image/webp', 'image/jpeg'].includes(file.type) ||
    file.size > 10 * 1024 * 1024
  )
    throw Error('Escolha uma foto JPG, PNG ou WebP de até 10 MB.')
  const bitmap = await createImageBitmap(file).catch(() => {
    throw Error('Não foi possível abrir a imagem.')
  })
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const size = Math.min(bitmap.width, bitmap.height)
  const ctx = canvas.getContext('2d')
  ctx.drawImage(
    bitmap,
    (bitmap.width - size) / 2,
    (bitmap.height - size) / 2,
    size,
    size,
    0,
    0,
    128,
    128,
  )
  bitmap.close()
  return canvas.toDataURL('image/jpeg', 0.82)
}
