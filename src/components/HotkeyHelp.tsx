import { useId } from 'react'

/** The shortcuts are listed on screen, so nobody has to know a secret to use them. */
export const HotkeyHelp = () => {
  const headingId = useId()
  return (
    <section className="card hotkey-help" aria-labelledby={headingId}>
      <h2 id={headingId}>Atalhos de teclado</h2>
      <ul>
        <li>
          <kbd>N</kbd> foca o campo Título
        </li>
        <li>
          <kbd>/</kbd> foca a Pesquisa
        </li>
        <li>
          <kbd>Esc</kbd> fecha o diálogo, sai da edição ou limpa a pesquisa
        </li>
      </ul>
      <p className="field-hint">N e / não agem enquanto você digita em um campo.</p>
    </section>
  )
}
