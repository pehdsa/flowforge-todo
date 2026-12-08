# FlowForge Audit Todo

Lista de tarefas que roda inteira no navegador. Sem backend, sem conta, sem serviço externo:
as tarefas ficam no `localStorage` da própria máquina.

![A tela em 1280 px, tema claro](docs/screenshots/light-1280-laptop.png)
![A tela em 1280 px, tema escuro](docs/screenshots/dark-1280-laptop.png)

## Como executar

Requer **Node.js 20+** (desenvolvido e verificado no Node 24.16.0).

```bash
npm install
npm run dev          # servidor de desenvolvimento (Vite) — abre em http://localhost:5173
```

| Script | O que faz |
| --- | --- |
| `npm run dev` | sobe o app em modo de desenvolvimento |
| `npm run build` | checa os tipos (`tsc --noEmit`) e gera o build de produção em `dist/` |
| `npm run preview` | serve o `dist/` já construído |
| `npm test` | roda a suíte completa (Vitest) uma vez |
| `npm run test:watch` | roda a suíte em modo contínuo |
| `npm run typecheck` | só a checagem de tipos |
| `npm run verify:browser` | roda o `dist/` em um Chromium real: 4 viewports, axe-core, varreduras e o passeio completo |

O `verify:browser` precisa do build primeiro (`npm run build`) e de um Chromium do Playwright.
Se a máquina ainda não tiver um, ou `npx playwright install chromium`, ou aponte um que já exista:

```bash
CHROME_PATH="/caminho/para/o/chrome" npm run verify:browser
```

## O que o app faz

- **Criar** — título obrigatório, descrição opcional, prioridade (baixa/média/alta) e prazo opcional.
- **Listar** — cada tarefa mostra status, prioridade e prazo; a ordem é abertas antes de concluídas,
  depois prioridade, depois o prazo mais próximo.
- **Concluir e reabrir** — pelo checkbox ou pelo botão da linha.
- **Editar** — a tarefa abre no mesmo formulário; o status e a identidade da tarefa são preservados.
- **Excluir** — sempre atrás de uma confirmação modal (`Esc` cancela).
- **Filtrar** — por status (todas / abertas / concluídas / **atrasadas**) e por prioridade, combináveis.
- **Pesquisar** — texto livre em título e descrição, sem distinguir maiúsculas nem acentos
  (`acao` encontra "Ação").
- **Persistir** — tudo volta igual depois de recarregar a página.
- **Estados** — vazio, carregando e erro são telas distintas; o vazio "não há nada" é diferente do
  vazio "nenhum resultado para esses filtros".
- **Tema** — Sistema / Claro / Escuro, no cabeçalho; `Sistema` segue o sistema operacional e reage a
  uma mudança ao vivo, sem recarregar. A escolha fica em sua própria chave de `localStorage`,
  separada das tarefas.

### Validação e mensagens

| Situação | O que acontece |
| --- | --- |
| Título em branco (ou só espaços) | `Informe um título para a tarefa.` — nada é criado |
| Título acima de 120 caracteres | mensagem dizendo o limite e quanto foi digitado |
| Descrição acima de 1000 caracteres | idem, com contador vivo abaixo do campo |
| Data impossível (`2027-02-30`) | `Use uma data válida no formato AAAA-MM-DD.` |
| Data a mais de 10 anos | `A data é longe demais: use até <ano>.` |
| Data no passado | **aceita**, com aviso antes de salvar; a tarefa aparece marcada como atrasada |

O erro de um campo some assim que o campo é corrigido, e cada erro é ligado ao seu input por
`aria-describedby` — um leitor de tela anuncia a mensagem certa.

### Feedback visual

Confirmações ("Tarefa X criada/concluída/reaberta/atualizada/excluída") aparecem como um aviso no
topo, que some sozinho. Avisos de problema (registros ilegíveis, falha ao gravar) ficam até serem
fechados. Prioridade, status e prazo são crachás com cor **e** texto — a cor nunca é a única pista.

## Decisões

**Vite 8 + React 19 + TypeScript estrito.** O domínio inteiro é modelado em tipos (`Priority`,
`Status`, `IsoDay`), então erros de validação e de enum aparecem na compilação, não no navegador.

**Estado em um `useReducer` dentro de `useTasks`.** O app é uma lista e um conjunto de filtros;
uma biblioteca de estado seria peso sem retorno. O reducer é exportado e testável sozinho.

**`localStorage` atrás de uma porta.** Todo acesso passa por `src/storage/taskStorage.ts`, que grava
um envelope versionado `{ version: 2, tasks: [...] }`. Trocar por IndexedDB ou por uma API é
substituir esse arquivo. O carregamento é defensivo:

- chave ausente → lista vazia (estado vazio);
- JSON inválido ou payload estranho → **estado de erro** com botão de tentar novamente;
- versão futura desconhecida → estado de erro, em vez de ler errado;
- array solto (formato antigo) → ainda é lido, ninguém perde a lista em uma atualização;
- envelope v1 (sem `order`) → `migrateV1toV2` numera a lista na ordem automática que a pessoa já via
  e o app regrava o envelope como v2; nada muda de lugar. Não regrava se houver registro ilegível:
  só ler nunca apaga dados;
- registro individual corrompido → descartado e **contado**, com aviso na tela; o resto da lista abre.

**Ordem manual.** O seletor "Ordenar" alterna entre automática (status, prioridade, prazo) e
manual, preferência gravada em chave própria. No modo manual cada tarefa ganha "Mover para cima" e
"Mover para baixo", com o nome da tarefa no `aria-label`, botões das pontas desabilitados, foco que
fica na tarefa movida e a nova posição anunciada numa região `aria-live`. Com filtro ativo, os
botões movem dentro da lista visível. Tarefas novas entram no fim da ordem manual.

**Prazo é dia de calendário, não instante.** Guardado como `YYYY-MM-DD` e comparado como string.
Não existe conversão de fuso horário em lugar nenhum, então uma tarefa não "vira ontem" às 21h.

**O "hoje" é injetável.** `App` recebe `today` e `useTasks` recebe o `Storage`. Os testes nunca leem
o relógio da máquina nem o armazenamento real por acidente — e o que roda no navegador usa os padrões.

**CSS puro com variáveis.** Um único arquivo, tema claro e escuro por `data-theme` no `<html>`
(escolha da pessoa: Sistema/Claro/Escuro; `Sistema` segue `prefers-color-scheme`, inclusive ao vivo),
tipografia do sistema (nenhuma fonte web, logo nenhum FOIT/FOUT). Um breakpoint em 900 px: coluna
única no celular, formulário fixo ao lado da lista no desktop.

**Acessibilidade tratada como piso.** Rótulos reais em todo campo, foco visível, diálogo de exclusão
conforme ARIA-APG (foco entra, `Tab` circula, `Esc` cancela, foco volta ao botão de origem), alvos de
toque de 44 px (24 px nos checkboxes, mínimo do WCAG 2.5.8) e contraste verificado em navegador real.

**Ordenação fixa, sem controle de ordem.** Abertas primeiro, depois prioridade, depois prazo mais
próximo. Ordenar à mão não estava no pedido e seria mais superfície para pouco ganho.

## Testes

```
npm test
```

**154 testes em 10 arquivos**, todos verdes:

| Arquivo | Cobre |
| --- | --- |
| `tests/domain.test.ts` (21) | criação, conclusão/reabertura, edição, ordenação, regras de data, validação, filtros, contagens |
| `tests/storage.test.ts` (10) | ida e volta no armazenamento, formato antigo, registros corrompidos, JSON inválido, versão futura, armazenamento bloqueado |
| `tests/app.test.tsx` (31) | os fluxos pela interface: **criação, conclusão, edição, exclusão com confirmação, filtros, pesquisa e persistência** |
| `tests/a11y.test.tsx` (6) | axe-core (WCAG 2 A/AA) em três telas e os caminhos só-teclado |
| `tests/theme.test.tsx` (7) | Sistema/Claro/Escuro, persistência entre remounts, reação ao vivo ao `matchMedia`, armazenamento bloqueado (no método e na própria propriedade), navegação por teclado |
| `tests/hotkeys.test.tsx` (14) | atalhos de teclado (`N` foca o título, `/` foca a pesquisa, `Esc` em cascata), inertes dentro de um campo de texto ou com qualquer diálogo `aria-modal` aberto, dica visível dos atalhos |
| `tests/transfer.test.tsx` (18) | exportar/importar tarefas em JSON: ida e volta, nome do arquivo por dia, validação (formato antigo, versão futura, registros corrompidos contados), confirmação na interface antes de substituir a lista |
| `tests/csv.test.tsx` (21) | exportar CSV: BOM UTF-8 e cabeçalho, escape RFC 4180 (conferido em um parser CSV real), proteção contra injeção de fórmula, rótulos em português, `deliverFile` sem revogar a URL de forma síncrona, botão desabilitado com a lista vazia |
| `tests/undo.test.tsx` (11) | desfazer exclusão por 10 s: contagem regressiva visível, restauração com id/status/prioridade/prazo/posição, persistência correta dentro e fora da janela, cascata de duas exclusões, anúncio por `role="status"` |
| `tests/multitab.test.tsx` (15) | duas abas no mesmo armazenamento: a tarefa criada em uma aparece na outra, a outra aba não apaga o que chegou, nenhuma lista recebida é regravada (espião no `setItem`), uma mudança local no mesmo render que a lista recebida ainda é gravada, valor ilegível não é sobrescrito, modo de edição e exclusão pendente saem quando a tarefa some |

As asserções são por papel e rótulo (`getByRole`, `getByLabelText`), nunca por classe CSS ou
estrutura de DOM. O teste de persistência não verifica "o `setItem` foi chamado": ele **desmonta o
app e monta de novo sobre o mesmo armazenamento**, que é o que um F5 faz — e há ainda um teste que
grava no `localStorage` de verdade e lê a chave resultante.

### Prova em navegador real

`npm run verify:browser` roda o build de produção em um Chromium de verdade e checa **81 itens**:

- os quatro viewports canônicos (375 / 768 / 1280 / 1920), em **cada tema** (claro e escuro), cada
  escolha explícita forçada contra o esquema de cor **oposto** do sistema operacional — a prova é
  que a escolha da pessoa vence o sistema, não que ela concorda com ele por acaso;
- **axe-core WCAG 2 A/AA: 0 violações em cada tema**, com a regra `color-contrast` ativa (60 nós por
  viewport) — essa regra não roda em jsdom, só em um navegador que realmente pinta;
- uma passada extra para `Sistema`: carrega com o SO no claro e muda para escuro ao vivo
  (`page.emulateMedia`, sem recarregar), lendo o token **computado** (`--surface`) antes e depois —
  não só o `data-theme`/`color-scheme` que o JS escreve — e roda o axe de novo no estado escuro, para
  provar a própria regra `@media` em `styles.css`, não apenas a reação em JS;
- nenhum texto de placeholder e nenhum link sem destino no DOM renderizado;
- nenhum erro no console;
- altura de toque dos controles em 375 px (inclui os três rádios do controle de tema e os botões de
  exportar/importar, todos ≥ 24 px);
- o passeio inteiro: criar → recarregar (persistiu) → concluir → reabrir → editar → excluir com
  confirmação → recarregar (a exclusão persistiu);
- o segundo passeio: exportar (download real) → limpar os dados do site → importar o mesmo arquivo
  → recarregar (lista idêntica) → um arquivo inválido é recusado sem derrubar a lista;
- a passada de **duas páginas da mesma origem**: criar na A → aparece na B em até 1 s → editar na B →
  recarregar as duas (nada se perdeu) → valor ilegível gravado por uma aba mostra o aviso na outra,
  sem sobrescrever.

As capturas ficam em `docs/screenshots/`, uma por tema e viewport (`light-*.png` / `dark-*.png`), e
são regeradas a cada execução. Último resultado: **81/81**.

Dois defeitos reais saíram dessa execução e já estão corrigidos: checkbox de 22 px (abaixo do mínimo
de 24 px do WCAG 2.5.8) e um 404 de favicon no console.

## Limitações

- **Um navegador, um dispositivo.** Os dados vivem no `localStorage` daquele navegador. Não há
  sincronização entre aparelhos, entre perfis, nem entre Safari e Chrome na mesma máquina. Limpar os
  dados do site apaga a lista. O backup é manual: **Exportar tarefas** baixa um arquivo JSON (e **Exportar CSV**, uma planilha em UTF-8 com BOM, só para leitura) e
  **Importar tarefas** o lê de volta, substituindo a lista (com confirmação).
- **Sem conta e sem servidor** — foi o pedido. Qualquer pessoa com acesso ao navegador vê a lista.
- **Navegação privada pode recusar o armazenamento.** O app detecta e mostra o estado de erro; as
  alterações continuam valendo na aba aberta, mas não sobrevivem ao fechamento.
- **Sem exportar/importar.** Desfazer existe só para a última exclusão, por 10 segundos; depois disso, ou ao recarregar a página, a exclusão é definitiva.
- **Sem anexos, sem subtarefas, sem recorrência, sem lembretes** e sem ordenação manual.
- **Sem notificação de prazo**: uma tarefa atrasada é marcada na lista e contada, mas nada avisa
  fora do app.
- **Abas sincronizam, mas sem resolver conflito campo a campo.** Uma mudança numa aba aparece nas
  outras pelo evento `storage` e nenhuma aba apaga o que a outra gravou. Se duas abas editam a *mesma*
  tarefa ao mesmo tempo, vale a última lista recebida; não há mesclagem de campos nem sincronização
  entre aparelhos.
- **Interface só em português (BR).** Não há troca de idioma.
- **A prova em navegador roda em Chromium.** Firefox e Safari não foram verificados automaticamente.
- **Sem medição de Lighthouse / Core Web Vitals.** O app é uma página estática de ~74 kB comprimidos
  sem imagem nem fonte externa, então o risco é baixo, mas o número não foi levantado.

## Estrutura

```
src/
  domain/        task.ts · validation.ts · filtering.ts   (puro, sem React)
  storage/       taskStorage.ts                            (a porta do localStorage)
  hooks/         useTasks.ts                               (reducer + ciclo de vida + persistência)
  components/    TaskForm · TaskList · TaskItem · FilterBar · ConfirmDialog · Toast
  App.tsx · main.tsx · styles.css
tests/           domain · storage · app (fluxos) · a11y
scripts/         verify-browser.mjs                        (prova em navegador real)
docs/            plan-todo-app.md · screenshots/
```

O plano que originou o projeto — arquitetura, stack, plano incremental e riscos — está em
[`docs/plan-todo-app.md`](docs/plan-todo-app.md).
