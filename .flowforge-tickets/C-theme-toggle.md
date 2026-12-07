<!-- fftemplate v=1 kind=feature model=sonnet effort=high agent=fft-frontend integrates=none screen=none -->

## Summary

Dar à pessoa a escolha do tema — Sistema, Claro ou Escuro — persistida localmente, com foco visível
em ambos os temas.

## Context

Hoje o tema obedece só ao sistema operacional: os tokens escuros vivem dentro de
`@media (prefers-color-scheme: dark)` em `src/styles.css:32`, sem nenhuma forma de sobrepor. Quem usa
o sistema no claro e prefere o app no escuro não tem escolha, e o tema escuro NUNCA foi verificado em
navegador — as 31 verificações de `scripts/verify-browser.mjs` rodam só no claro, então a regra
`color-contrast` do axe jamais olhou os tokens escuros. Backlog:
`docs/sprint-orquestracao-01.md` § Issue C.

## Value

A pessoa escolhe como o app se parece, independentemente do sistema — e o tema escuro passa a ser
verificável, deixando de ser código que ninguém nunca olhou com ferramenta.

## Scope

Dentro: controle de três estados (Sistema / Claro / Escuro) no cabeçalho; persistência local em
chave própria, separada da das tarefas; `Sistema` volta a seguir `prefers-color-scheme` e reage a uma
mudança ao vivo; refatorar `src/styles.css` para que os tokens escuros valham por
`:root[data-theme='dark']`, com o `@media` aplicando-os apenas quando `data-theme='system'`;
`data-theme` no `<html>` sem piscar o tema errado no primeiro quadro; `<meta name="color-scheme">`
acompanhando para os controles nativos; estender `scripts/verify-browser.mjs` para rodar os 4
viewports em cada tema.

Fora: temas além de claro/escuro, modo de alto contraste, cor de destaque configurável, sincronizar
o tema entre abas.

## Approach

Novo `src/hooks/useTheme.ts` (estado, persistência, aplicação do atributo) e novo
`src/storage/preferences.ts` com chave própria. Novo `src/components/ThemeToggle.tsx` como grupo de
rádio acessível. O grosso do trabalho é a refatoração de `src/styles.css` (515 linhas) — os tokens já
existem em `styles.css:32-52`, o que muda é o seletor que os aplica.

## Acceptance Criteria

- [ ] Escolher Escuro aplica os tokens escuros com o sistema no claro.
- [ ] Escolher Claro aplica os tokens claros com o sistema no escuro.
- [ ] A escolha sobrevive ao recarregamento.
- [ ] Em Sistema, mudar a preferência do sistema muda o tema sem recarregar.
- [ ] O controle é um grupo de rádio acessível, navegável por teclado, com foco visível nos dois
      temas.
- [ ] Armazenamento bloqueado: o tema funciona na sessão e NÃO derruba o app para o estado de erro —
      a preferência é secundária, o dado da pessoa não é.
- [ ] `verify:browser` roda os 4 viewports nos DOIS temas e mantém 0 violações axe, incluindo
      `color-contrast`.
- [ ] Nenhuma piscada de tema errado no carregamento.
- [ ] `npm test` verde, incluindo os 6 testes de acessibilidade já existentes.

## Real-state Proof

Leitura real: o navegador da pessoa com as tarefas que ela já tem e a preferência de tema do sistema
dela — o tema escuro é avaliado pelo axe sobre a lista real renderizada, não sobre uma tela vazia de
fixture, porque são os crachás de prioridade e prazo que carregam as cores de risco. Dados
existentes: a chave `flowforge-audit-todo/tasks` não é tocada; a preferência de tema nasce ausente e
tem de ser lida como `system`, sem exigir migração de quem já usa o app. Passeio na máquina da
pessoa: trocar entre os três estados, recarregar, e mudar o tema do macOS com o controle em Sistema.

## Risk & Impact

O risco maior é de descoberta, não de regressão: é provável que esta issue REVELE violações reais de
contraste no tema escuro, que nunca passou por ferramenta — corrigi-las faz parte desta issue, não é
desvio de escopo. Refatorar 515 linhas de CSS pode regredir o tema claro, por isso o critério compara
os dois temas na mesma execução. A piscada de tema errado é o defeito clássico desta feature.
`matchMedia` não existe no jsdom e precisa de stub em `tests/setup.ts`. Esta issue reestrutura
`styles.css` inteiro — é a maior contenção de merge da sprint.

## Relations & References

`src/styles.css:32` · `scripts/verify-browser.mjs` · `tests/setup.ts` · `index.html` ·
`docs/sprint-orquestracao-01.md` § Issue C.

## Trail

docs/sprint-orquestracao-01.md
