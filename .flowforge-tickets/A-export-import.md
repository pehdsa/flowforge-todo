<!-- fftemplate v=1 kind=feature model=sonnet effort=medium agent=fft-frontend integrates=none screen=none -->

## Summary

Exportar a lista de tarefas para um arquivo JSON local e importá-la de volta, com validação do
arquivo e confirmação antes de substituir a lista.

## Context

Hoje as tarefas existem só no `localStorage` de um navegador. `README.md` § Limitações já declara:
"Limpar os dados do site apaga a lista — e não existe backup". O leitor defensivo de envelope já
existe em `src/storage/taskStorage.ts` (`loadTasks`, `parseTask`, `STORAGE_VERSION`) e é ele que esta
issue reaproveita — a validação do arquivo importado NÃO pode ser escrita uma segunda vez.
Backlog: `docs/sprint-orquestracao-01.md` § Issue A.

## Value

A pessoa deixa de estar a um "limpar dados do site" de perder tudo, e passa a poder levar sua lista
para outro navegador ou outra máquina — sem que o app ganhe backend, conta ou serviço externo.

## Scope

Dentro: botão Exportar (baixa `flowforge-audit-todo-AAAA-MM-DD.json` com o envelope versionado via
`Blob` + `URL.createObjectURL`); botão Importar (`<input type="file" accept="application/json">`);
validação reusando `parseTask` e o leitor de envelope de `src/storage/taskStorage.ts:62`; importação
em modo SUBSTITUIR, atrás do `ConfirmDialog` existente, dizendo quantas tarefas entram e quantas
saem; mensagem útil para arquivo inválido sem alterar nada; importação parcial avisando quantos
registros foram descartados.

Fora: CSV, mesclagem por id, importar de URL, arrastar-e-soltar, exportação automática.

## Approach

Novo `src/domain/transfer.ts` puro (`serialize(tasks)` e `parseImport(text)` devolvendo um resultado
discriminado), expondo o leitor de envelope de `taskStorage.ts` para reuso. Nova ação `replace` no
reducer de `src/hooks/useTasks.ts`. Novo `src/components/TransferBar.tsx`. A entrega do arquivo
(`createObjectURL` + clique) fica isolada numa função fina, porque jsdom não a implementa.

## Acceptance Criteria

- [ ] Exportar com a lista cheia e reimportar reproduz a lista idêntica: id, título, descrição,
      prioridade, prazo, status, `createdAt`, `updatedAt`, `completedAt`.
- [ ] Exportar com a lista vazia gera um arquivo válido com `tasks: []`.
- [ ] Importar um arquivo válido substitui a lista e o resultado persiste depois de recarregar.
- [ ] Importar exige confirmação; cancelar não altera nada.
- [ ] Arquivo não-JSON: mensagem `O arquivo não é um JSON válido.` e lista intacta.
- [ ] Arquivo JSON fora do formato: mensagem nomeando o que faltou e lista intacta.
- [ ] Arquivo com versão futura: recusa explícita e lista intacta.
- [ ] Arquivo com 3 tarefas boas e 2 corrompidas: importa 3 e avisa `2 registro(s) ignorado(s)`.
- [ ] Os dois botões têm rótulo acessível, são alcançáveis por Tab e têm alvo de 44 px.
- [ ] `npm test` verde e `npm run verify:browser` mantém 0 violações axe nos 4 viewports.

## Real-state Proof

Leitura real: a lista que já estiver no `localStorage` do navegador da pessoa (chave
`flowforge-audit-todo/tasks`), com as tarefas que ela criou de verdade — exportar essa lista e
reimportá-la tem de devolver exatamente as mesmas tarefas, não um fixture. Dados existentes: o
envelope `version: 1` já gravado é o mesmo formato do arquivo exportado, então nada precisa migrar;
um envelope legado em array solto, que `loadTasks` já aceita, também tem de exportar. Passeio na
máquina da pessoa: abrir o app, exportar, limpar os dados do site, importar o arquivo e ver a lista
voltar — antes de qualquer afirmação de que está pronto.

## Risk & Impact

`URL.createObjectURL` e o clique em `<a download>` não existem no jsdom: a montagem do arquivo tem de
ser pura e testada de verdade, e só a entrega é mockada; a prova real sai no `verify:browser`.
Duplicar a validação do armazenamento criaria duas verdades divergentes — daí o critério de reuso.
Substituir a lista é destrutivo e não tem desfazer: a confirmação obrigatória diz quantas tarefas
serão perdidas.

## Relations & References

`src/storage/taskStorage.ts` · `src/hooks/useTasks.ts` · `src/components/ConfirmDialog.tsx` ·
`README.md` § Limitações · `docs/sprint-orquestracao-01.md` § Issue A.

## Trail

docs/sprint-orquestracao-01.md
