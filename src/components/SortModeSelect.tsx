import { useId } from 'react'
import type { SortMode } from '../domain/task'

interface SortModeSelectProps {
  value: SortMode
  onChange: (mode: SortMode) => void
}

export const SortModeSelect = ({ value, onChange }: SortModeSelectProps) => {
  const id = useId()
  return (
    <div className="field sort-mode">
      <label htmlFor={id}>Ordenar</label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value === 'manual' ? 'manual' : 'auto')}
      >
        <option value="auto">Automática</option>
        <option value="manual">Manual</option>
      </select>
    </div>
  )
}
