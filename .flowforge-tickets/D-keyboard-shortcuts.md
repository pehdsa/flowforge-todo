<!-- fftemplate v=1 kind=feature model=sonnet effort=medium agent=fft-frontend integrates=none screen=none -->

## Summary

Atalhos de teclado acessíveis para criar tarefa, focar a pesquisa e fechar o diálogo, sem roubar o
foco de quem está digitando.

## Context

Não existe nenhum ouvinte global de teclado no app: um `grep` por `keydown` acha apenas o `onKeyDown`
LOCAL do diálogo em `src/components/ConfirmDialog.tsx:67`, que funciona porque o foco está dentro
dele. Fora do diálogo, `Esc` não faz nada — nem sai do modo de edição — e chegar ao campo Título
(`src/components/TaskForm.tsx`) ou à Pesquisa (`src/components/FilterBar.tsx`) exige `Tab` repetido.
Backlog: `docs/sprint-orquestracao-01.md` § Issue D, que registra também por que esta issue é
INDEPENDENTE da issue C.

## Value

Quem opera por teclado — por preferência ou por necessidade — passa a alcançar as três ações mais
usadas em uma tecla, em vez de atravessar o formulário inteiro com Tab.

## Scope

Dentro: `N` foca o campo Título; `/` foca a Pesquisa sem digitar a barra dentro dela; `Esc` em
cascata (fecha o diálogo aberto; sem diálogo, sai do modo de edição; sem edição, limpa a pesquisa);
nenhum atalho dispara com o foco dentro de um campo de texto, exceto `Esc`; uma lista visível dos
atalhos na interface, para que não sejam secretos.

Fora: atalhos configuráveis, navegação por setas entre as tarefas, modo Vim, atalhos com
`Cmd`/`Ctrl` (não sequestrar o navegador), atalho para alternar tema.

## Approach

Novo `src/hooks/useHotkeys.ts` com o ouvinte global e a regra de "não dentro de campo de texto"
(`input`, `textarea`, `select`, `isContentEditable`). `TaskForm` e `FilterBar` passam a aceitar uma
`ref` encaminhada; `src/App.tsx` cria as refs e trata a cascata do `Esc`. O `ConfirmDialog` já faz
`stopPropagation` no `Esc` em `ConfirmDialog.tsx:39`, então o ouvinte global não pode interceptá-lo
antes — e o teste existente é o guarda disso.

## Acceptance Criteria

- [ ] Com o foco fora de campos, `N` põe o foco no campo Título.
- [ ] Com o foco fora de campos, `/` põe o foco na Pesquisa e NÃO digita `/` dentro dela.
- [ ] `Esc` com o diálogo aberto fecha o diálogo e devolve o foco ao botão de origem — comportamento
      atual, não pode regredir.
- [ ] `Esc` sem diálogo e em modo de edição sai da edição sem salvar.
- [ ] `Esc` sem diálogo e sem edição limpa o campo de pesquisa.
- [ ] Digitar `n` ou `/` DENTRO de um campo de texto escreve o caractere e não move o foco.
- [ ] A lista de atalhos é visível e acessível por leitor de tela.
- [ ] O teste `moves focus into the confirmation dialog and back out again` em `tests/a11y.test.tsx`
      continua passando SEM ser alterado.
- [ ] `npm test` verde e `npm run verify:browser` mantém 0 violações axe.

## Real-state Proof

Leitura real: o app carregado com as tarefas que já estão no `localStorage` da pessoa — os atalhos
são exercitados sobre a lista real, porque `Esc` em cascata só tem os três estados quando existe uma
tarefa para editar e uma para excluir. Dados existentes: nada a migrar; a feature não lê nem grava
estado persistido algum, e nenhuma tarefa já gravada muda de forma. Passeio na máquina da pessoa:
sem tocar o mouse, apertar `N`, escrever um título, salvar, apertar `/`, pesquisar, abrir uma
exclusão e cancelar com `Esc`.

## Risk & Impact

O defeito mais provável e mais irritante é roubar o foco enquanto a pessoa digita — daí o critério
negativo explícito. O segundo é regredir o `Esc` do diálogo ao introduzir um ouvinte global que o
intercepte antes; o teste de acessibilidade existente é o guarda, e o critério proíbe alterá-lo para
passar. Terceiro: teclas simples podem conflitar com tecnologia assistiva que usa navegação por
letra — mitigado por só agir fora de campos e por `Esc` ser universal. Contenção de merge em
`src/App.tsx` com as issues A, B e C.

## Relations & References

`src/components/ConfirmDialog.tsx:39` · `src/components/TaskForm.tsx` ·
`src/components/FilterBar.tsx` · `tests/a11y.test.tsx` ·
`docs/sprint-orquestracao-01.md` § Issue D.

## Trail

docs/sprint-orquestracao-01.md
