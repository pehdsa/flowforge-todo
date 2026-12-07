import { useId } from 'react'
import type { ThemeChoice } from '../storage/preferences'

const OPTIONS: { value: ThemeChoice; label: string }[] = [
  { value: 'system', label: 'Sistema' },
  { value: 'light', label: 'Claro' },
  { value: 'dark', label: 'Escuro' },
]

interface ThemeToggleProps {
  value: ThemeChoice
  onChange: (choice: ThemeChoice) => void
}

export const ThemeToggle = ({ value, onChange }: ThemeToggleProps) => {
  const name = useId()
  return (
    <div className="theme-toggle" role="radiogroup" aria-label="Tema">
      {OPTIONS.map((option) => (
        <label key={option.value} className="theme-option">
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={value === option.value}
            onChange={() => onChange(option.value)}
          />
          {option.label}
        </label>
      ))}
    </div>
  )
}
