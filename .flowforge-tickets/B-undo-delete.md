<!-- fftemplate v=1 kind=feature model=sonnet effort=medium agent=fft-frontend integrates=none screen=none -->

## Summary

Oferecer Desfazer por 10 segundos depois de excluir uma tarefa, com aviso visível e contagem, antes
de a exclusão virar definitiva.

## Context

A exclusão é definitiva assim que a confirmação é aceita: `src/App.tsx:52` chama `removeTask` e a
tarefa sai do reducer sem guardar nada. `README.md` § Limitações registra "sem desfazer. A exclusão é
definitiva depois da confirmação". O aviso de topo já existe (`src/components/Toast.tsx`), mas hoje
auto-dispensa avisos `info` em 4 s (`Toast.tsx:17`) — colide com uma janela de 10 s e faz parte do
escopo. Backlog: `docs/sprint-orquestracao-01.md` § Issue B.

## Value

Um clique errado no diálogo deixa de custar a tarefa. A pessoa recupera o que acabou de apagar sem
precisar lembrar o que estava escrito ali.

## Scope

Dentro: guardar a tarefa removida e sua posição no reducer; botão Desfazer dentro do aviso, com
contagem visível; devolver a tarefa com o MESMO id, status, prazo e datas; expirar em 10 s; excluir
uma segunda tarefa dentro da janela confirma a primeira e reinicia a janela na segunda; o estado
desfazível não é persistido, então recarregar dentro da janela confirma a exclusão; um tipo de aviso
próprio que não auto-dispensa antes do prazo.

Fora: pilha de desfazer, desfazer edição, desfazer conclusão, desfazer importação, lixeira.

## Approach

Ação `undoRemove` no reducer de `src/hooks/useTasks.ts`, guardando `{ task, index }` em um campo
efêmero do estado — nunca no envelope gravado. Slot de ação em `src/components/Toast.tsx`. O
temporizador vive no componente, não no reducer, para manter o reducer puro e testável sozinho.

## Acceptance Criteria

- [ ] Excluída uma tarefa, o aviso mostra Desfazer.
- [ ] Clicar em Desfazer devolve a tarefa com o mesmo id, status, prioridade e prazo.
- [ ] A tarefa devolvida persiste depois de recarregar.
- [ ] Passados 10 s sem clicar, o aviso some e a tarefa não volta mais.
- [ ] Recarregar dentro da janela confirma a exclusão: a tarefa não reaparece.
- [ ] Excluir B com A ainda desfazível torna A definitiva e B a desfazível.
- [ ] O botão Desfazer é alcançável por teclado e anunciado por leitor de tela.
- [ ] O aviso de exclusão não desaparece sozinho antes dos 10 s.
- [ ] Os testes de tempo usam `vi.useFakeTimers` com
      `userEvent.setup({ advanceTimers: vi.advanceTimersByTime })` — nenhuma espera real.
- [ ] `npm test` verde e a suíte continua rodando em menos de 15 s.

## Real-state Proof

Leitura real: as tarefas que já estão no `localStorage` do navegador da pessoa — excluir uma delas e
desfazer tem de devolver aquela tarefa com o id que ela já tinha gravado, verificado lendo a chave
`flowforge-audit-todo/tasks` depois do desfazer. Dados existentes: nenhuma migração — o campo
desfazível é efêmero e deliberadamente fora do envelope gravado, e um envelope já gravado continua
legível sem alteração. Passeio na máquina da pessoa: excluir uma tarefa real, clicar em Desfazer,
recarregar e vê-la de volta; depois excluir outra, esperar passar e confirmar que não volta.

## Risk & Impact

O risco principal é de teste: temporizadores falsos brigam com `user-event`, que usa os próprios
timers — sem `advanceTimers` a suíte trava ou fica instável. O segundo risco é gravar o estado
desfazível no `localStorage` por engano, criando uma tarefa fantasma que ressuscita em outra aba; o
critério de recarga dentro da janela é o guarda disso. Terceiro: o auto-dispensa de 4 s do Toast
atual encurtaria a janela silenciosamente.

## Relations & References

`src/hooks/useTasks.ts` · `src/components/Toast.tsx` · `src/App.tsx:52` ·
`README.md` § Limitações · `docs/sprint-orquestracao-01.md` § Issue B.

## Trail

docs/sprint-orquestracao-01.md
