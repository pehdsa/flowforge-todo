# Sprint de Orquestração 01 — backlog

Projeto: **FlowForge Audit Todo** · base: `main` · estado atual: branch `feature/todo-app`, 1 commit,
68 testes verdes, prova em navegador real 31/31.

Fase 1 — **backlog e sprint apenas**. Nada implementado, nada enviado ao GitHub, nenhum remote.

---

## Roadmap

| Marco | O que entrega | Sprint |
| --- | --- | --- |
| **M1 — Base local** (concluído) | CRUD, filtros, pesquisa, persistência, 3 estados, a11y AA, prova em navegador | — |
| **M2 — Controle do próprio dado** | A pessoa tira e devolve suas tarefas do navegador, e não perde nada por engano | Orquestração 01 (A, B) |
| **M3 — Conforto de uso** | A pessoa escolhe o tema e opera sem o mouse | Orquestração 01 (C, D) |
| **M4 — Fora do escopo desta sprint** | sincronização entre abas, exportar CSV, ordenação manual, i18n | — |

M2 e M3 são independentes entre si: nenhuma das quatro issues bloqueia outra.

---

## Sprint de Orquestração 01

| # | Issue | Estimativa | Depende de | Pode rodar em paralelo com |
| --- | --- | --- | --- | --- |
| **A** | Exportar e importar tarefas em JSON local | 5 pts (~4 h) | — | B, C, D |
| **B** | Desfazer exclusão por 10 segundos | 3 pts (~2,5 h) | — | A, C, D |
| **C** | Alternância manual de tema claro/escuro | 3 pts (~2,5 h) | — | A, B, D |
| **D** | Atalhos de teclado acessíveis | 3 pts (~2,5 h) | — (ver análise) | A, B, C |

Total: **14 pontos**. Escala Fibonacci; 1 pt ≈ 45 min de trabalho de worker incluindo testes.

---

## Issue A — Exportar e importar tarefas em JSON local

**Problema.** Hoje a lista existe só no `localStorage` de um navegador. Limpar os dados do site
apaga tudo e não há backup; trocar de máquina ou de navegador significa recomeçar. O README já
declara isso como limitação — esta issue a remove sem introduzir backend.

**Escopo.**
- Botão **Exportar** que baixa um arquivo `flowforge-audit-todo-AAAA-MM-DD.json` com o envelope
  versionado (`{ version: 1, tasks: [...] }`), via `Blob` + `URL.createObjectURL`.
- Botão **Importar** que abre um seletor de arquivo (`<input type="file" accept="application/json">`).
- Ao importar: validar o arquivo **reaproveitando `parseTask` e o leitor de envelope já existentes**
  em `src/storage/taskStorage.ts` — não escrever uma segunda validação.
- Modo de importação: **substituir** a lista, atrás da confirmação modal já existente
  (`ConfirmDialog`), dizendo quantas tarefas entram e quantas serão perdidas.
- Arquivo inválido (não-JSON, envelope estranho, versão futura) → mensagem útil, **nada é alterado**.
- Arquivo parcialmente válido → importa o que dá, avisa quantos registros foram descartados.
- Fora de escopo: CSV, mesclagem por id, importar de URL, arrastar-e-soltar.

**Arquivos prováveis.**
- novo `src/domain/transfer.ts` — serializar o envelope e `parseImport(text): Result` (puro).
- `src/storage/taskStorage.ts` — extrair/expor o leitor de envelope para `transfer.ts` reusar.
- novo `src/components/TransferBar.tsx` — os dois botões e o input de arquivo.
- `src/App.tsx` — montar a barra, ligar a confirmação e o `replaceTasks`.
- `src/hooks/useTasks.ts` — nova ação `replace` no reducer.
- `src/styles.css` — estilo da barra.
- novos `tests/transfer.test.ts` e casos em `tests/app.test.tsx`.

**Critérios de aceite.**
1. Exportar com a lista cheia gera um arquivo cujo conteúdo, relido pelo importador, reproduz a
   lista **idêntica** (ida e volta sem perda: id, status, prioridade, prazo, datas).
2. Exportar com a lista vazia gera um arquivo válido com `tasks: []`.
3. Importar um arquivo válido substitui a lista e o resultado **persiste depois de recarregar**.
4. Importar exige confirmação; cancelar não altera nada.
5. Arquivo não-JSON → mensagem `O arquivo não é um JSON válido.`; lista intacta.
6. Arquivo JSON sem o formato esperado → mensagem nomeando o que faltou; lista intacta.
7. Arquivo com versão futura → recusa explícita, lista intacta.
8. Arquivo com 3 tarefas boas e 2 corrompidas → importa 3 e avisa `2 registro(s) ignorado(s)`.
9. Os dois botões têm rótulo acessível, são alcançáveis por `Tab` e têm alvo de 44 px.
10. `npm run verify:browser` continua 0 violações axe nos 4 viewports.

**Testes esperados.**
- `tests/transfer.test.ts` (unidade, ~8): ida e volta, lista vazia, JSON inválido, envelope
  estranho, versão futura, registros parcialmente corrompidos, campos extras ignorados.
- `tests/app.test.tsx` (fluxo, ~5): exportar dispara o download (mock de `URL.createObjectURL`);
  importar válido → confirmação → lista trocada → persiste no remount; importar inválido → mensagem
  e lista intacta; cancelar a confirmação.

**Riscos.**
- `URL.createObjectURL` e o clique no `<a download>` não existem no jsdom — exigem mock; o download
  de verdade só é provado no `verify:browser`. **Mitigação:** extrair a montagem do arquivo para uma
  função pura testada de verdade, e mockar só a entrega.
- Duplicar a validação do armazenamento criaria duas verdades divergentes. **Mitigação:** critério de
  aceite exige reuso de `parseTask`.
- Substituir a lista é destrutivo e não tem desfazer. **Mitigação:** confirmação obrigatória que diz
  quantas tarefas serão perdidas. (Se B entrar antes, considerar estender o desfazer — não é
  dependência, é oportunidade.)

**Dependências.** Nenhuma. Toca `App.tsx` e `useTasks.ts`, que B, C e D também tocam — contenção de
merge, não dependência.

---

## Issue B — Desfazer exclusão de tarefa por 10 segundos

**Problema.** A exclusão é definitiva assim que a confirmação é aceita. Um clique errado no diálogo
perde a tarefa sem recurso — o README registra "sem desfazer" como limitação.

**Escopo.**
- Depois de excluir, o aviso no topo passa a oferecer **Desfazer** por **10 segundos**.
- O contador é visível ("Desfazer (7s)") ou, no mínimo, o aviso não some antes do prazo.
- Desfazer devolve a tarefa **com o mesmo id, status, prazo e datas** — não cria uma nova.
- Passados os 10 s, o aviso some e a exclusão é definitiva.
- Excluir uma segunda tarefa dentro da janela: a primeira é confirmada e a janela reinicia na
  segunda (uma tarefa desfazível por vez — simples e previsível).
- O estado desfazível **não** é persistido: recarregar dentro da janela confirma a exclusão.
- Fora de escopo: pilha de desfazer, desfazer edição, desfazer conclusão.

**Arquivos prováveis.**
- `src/hooks/useTasks.ts` — guardar a tarefa removida e sua posição; ações `remove` e `undoRemove`.
- `src/components/Toast.tsx` — slot de ação no aviso e o contador.
- `src/App.tsx` — ligar a ação.
- `src/styles.css` — o botão dentro do aviso.
- `tests/app.test.tsx` e `tests/useTasks.test.ts` (novo, para o reducer isolado).

**Critérios de aceite.**
1. Excluída uma tarefa, o aviso mostra **Desfazer**.
2. Clicar em Desfazer devolve a tarefa à lista com o **mesmo id** e o mesmo status/prazo.
3. A tarefa devolvida **persiste** depois de recarregar.
4. Passados 10 s sem clicar, o aviso some e a tarefa não volta mais.
5. Recarregar a página dentro da janela confirma a exclusão (a tarefa não reaparece).
6. Excluir B com A ainda desfazível: A fica definitiva, B passa a ser a desfazível.
7. O botão Desfazer é alcançável por teclado e anunciado por leitor de tela.
8. O aviso de exclusão **não** desaparece sozinho antes dos 10 s.

**Testes esperados.**
- Tempo com **temporizadores falsos** (`vi.useFakeTimers`), nunca com espera real:
  avançar 9,9 s → ainda desfazível; avançar 10,1 s → já não.
- Fluxo: excluir → desfazer → tarefa de volta com o mesmo id; excluir → esperar → sumiu.
- Persistência: desfazer → remontar sobre o mesmo armazenamento → tarefa presente.
- Persistência negativa: excluir → remontar sem desfazer → tarefa ausente.
- Duas exclusões seguidas dentro da janela.

**Riscos.**
- **Temporizador falso brigando com `user-event`**, que usa seus próprios timers: é a armadilha
  clássica. **Mitigação:** `userEvent.setup({ advanceTimers: vi.advanceTimersByTime })`.
- Teste lento ou instável se alguém usar espera real. **Mitigação:** critério explícito de timers
  falsos; a suíte inteira roda hoje em ~5 s e deve continuar.
- Gravar o estado desfazível no `localStorage` por engano criaria uma tarefa "fantasma" ressuscitando
  em outra aba. **Mitigação:** critério 5.
- `Toast.tsx` hoje auto-dispensa avisos `info` em 4 s — colide com a janela de 10 s. **Mitigação:**
  o aviso de exclusão precisa de um tipo próprio; está no escopo.

**Dependências.** Nenhuma.

---

## Issue C — Alternância manual de tema claro/escuro

**Problema.** O tema hoje obedece **só** ao sistema (`@media (prefers-color-scheme: dark)`). Quem usa
o sistema no claro e prefere o app no escuro (ou o contrário) não tem escolha, e não há como testar o
tema escuro sem mudar a configuração do sistema operacional.

**Escopo.**
- Controle de três estados: **Sistema / Claro / Escuro**, no cabeçalho.
- A escolha persiste localmente e vale no próximo carregamento.
- `Sistema` volta a seguir `prefers-color-scheme`, inclusive reagindo a uma mudança ao vivo.
- Refatorar `styles.css`: os tokens do escuro saem de dentro do `@media` e passam a valer por
  `:root[data-theme='dark']`, com o `@media` aplicando-os **apenas** quando `data-theme='system'`.
- O atributo `data-theme` vai no `<html>`; sem piscar o tema errado no primeiro quadro.
- `<meta name="color-scheme">` acompanha, para que os controles nativos (o seletor de data) também
  mudem.
- Foco visível preservado em ambos os temas.
- Fora de escopo: temas além de claro/escuro, contraste alto, cor de destaque configurável.

**Arquivos prováveis.**
- novo `src/hooks/useTheme.ts` — estado, persistência e aplicação do atributo.
- novo `src/storage/preferences.ts` — leitura/escrita da preferência (chave separada da das tarefas).
- novo `src/components/ThemeToggle.tsx`.
- `src/styles.css` — a refatoração dos tokens (maior parte do trabalho).
- `src/App.tsx` e `index.html` (script curto anti-piscada, se necessário).
- novos `tests/theme.test.tsx`.

**Critérios de aceite.**
1. Escolher **Escuro** aplica os tokens escuros imediatamente, com o sistema no claro.
2. Escolher **Claro** aplica os tokens claros, com o sistema no escuro.
3. A escolha sobrevive ao recarregamento.
4. Em **Sistema**, mudar a preferência do sistema muda o tema sem recarregar.
5. O controle é um grupo de rádio acessível (ou botões com `aria-pressed`), navegável por teclado,
   com foco visível nos dois temas.
6. Armazenamento bloqueado/indisponível: o tema funciona na sessão e **não** derruba o app para o
   estado de erro (a preferência é secundária, não é o dado da pessoa).
7. `verify:browser` roda axe **nos dois temas** e mantém 0 violações, incluindo `color-contrast`.
8. Nenhuma piscada de tema errado no carregamento.

**Testes esperados.**
- `tests/theme.test.tsx` (~6): aplica escuro; aplica claro; persiste no remount; `Sistema` segue o
  `matchMedia` falso e reage ao evento `change`; armazenamento quebrado não derruba o app; o controle
  é operável por teclado.
- Extensão do `scripts/verify-browser.mjs` para rodar os 4 viewports **em cada tema** (8 passadas) —
  é aqui que o contraste do escuro é provado de verdade; jsdom não pinta.

**Riscos.**
- **O contraste do tema escuro nunca foi verificado em navegador.** Os tokens escuros existem em
  `styles.css` mas as 31 verificações atuais rodam só no claro. É bem possível que esta issue
  **revele violações de contraste reais** no escuro — e corrigi-las faz parte dela, não é desvio.
- Refatorar `styles.css` (515 linhas) pode regredir o tema claro. **Mitigação:** critério 7 compara
  os dois temas na mesma execução.
- Piscada de tema errado é o defeito clássico. **Mitigação:** critério 8.
- `matchMedia` não existe no jsdom por padrão. **Mitigação:** stub no `tests/setup.ts`.

**Dependências.** Nenhuma.

---

## Issue D — Atalhos de teclado acessíveis

### Análise da dependência pedida: D depende de C?

**Não. D é independente.** Verificado no código, não presumido:

- D precisa de: um ouvinte global de teclado (não existe hoje — `grep` por `keydown` acha apenas o
  `onKeyDown` **local** de `ConfirmDialog.tsx:67`), e `ref`s até o campo de título
  (`TaskForm.tsx`) e o campo de pesquisa (`FilterBar.tsx`).
- C precisa de: estado de tema, uma chave de preferência, o atributo `data-theme` e a refatoração dos
  tokens em `styles.css`.
- **Interseção de código: vazia.** Nenhum módulo, hook, tipo ou token é compartilhado. D não lê nem
  escreve preferência nenhuma; C não registra tecla nenhuma.
- O "foco visível" que D exercita já existe hoje (`:focus-visible` em `styles.css`), independente de C.

Haveria dependência real apenas se a lista de atalhos incluísse **alternar o tema** — não inclui
(criar tarefa, focar pesquisa, fechar diálogo). Fica registrado: se alguém acrescentar esse atalho ao
escopo de D, aí sim D passa a depender de C.

**Problema.** Quem opera por teclado precisa de `Tab` repetido para chegar ao campo de título ou à
pesquisa. Não há atalho para nada, e o `Esc` só fecha o diálogo de exclusão porque o foco está dentro
dele — não existe comportamento de `Esc` no resto do app (sair do modo de edição, por exemplo).

**Escopo.**
- `N` (ou `C`) → foca o campo **Título** do formulário.
- `/` → foca o campo **Pesquisar**.
- `Esc` → fecha o diálogo aberto; sem diálogo, **sai do modo de edição**; sem edição, limpa a
  pesquisa.
- Atalho **nunca dispara enquanto o foco está em um campo de texto** (digitar "n" numa descrição não
  pode roubar o foco) — exceto `Esc`.
- Uma lista dos atalhos visível na interface (rodapé discreto ou `?`), para que não sejam secretos.
- Não sequestrar atalhos do navegador (`Cmd/Ctrl+...`).
- Fora de escopo: atalhos configuráveis, navegação por setas entre tarefas, `Vim mode`.

**Arquivos prováveis.**
- novo `src/hooks/useHotkeys.ts` — ouvinte global, com a regra de "não dentro de campo de texto".
- `src/components/TaskForm.tsx` e `src/components/FilterBar.tsx` — aceitar uma `ref` encaminhada.
- `src/App.tsx` — criar as `ref`s, ligar os atalhos, tratar `Esc` em cascata.
- novo `src/components/ShortcutHint.tsx` + `src/styles.css`.
- novos `tests/hotkeys.test.tsx`.

**Critérios de aceite.**
1. Com o foco fora de campos, `N` põe o foco no campo Título.
2. Com o foco fora de campos, `/` põe o foco na Pesquisa e **não** digita `/` dentro dela.
3. `Esc` com o diálogo aberto fecha o diálogo e devolve o foco ao botão de origem
   (comportamento atual — **não pode regredir**).
4. `Esc` sem diálogo e em modo de edição sai da edição sem salvar.
5. `Esc` sem diálogo e sem edição limpa o campo de pesquisa.
6. Digitar `n` ou `/` **dentro** de um campo de texto escreve o caractere e não move o foco.
7. A lista de atalhos é visível e acessível por leitor de tela.
8. Os 6 testes de acessibilidade e os 31 de fluxo existentes continuam passando.

**Testes esperados.**
- `tests/hotkeys.test.tsx` (~8): cada atalho com o foco no `body`; a cascata do `Esc` nos três
  estados; os dois casos negativos de digitação dentro de campo; a lista de atalhos presente.
- Regressão explícita: o teste atual "move focus into the confirmation dialog and back out again"
  (`tests/a11y.test.tsx`) é o guarda do critério 3 e **não pode ser alterado** para passar.

**Riscos.**
- **Regredir o `Esc` do diálogo** ao introduzir um ouvinte global que o intercepta antes.
  **Mitigação:** o `ConfirmDialog` já faz `stopPropagation` no `Esc` (`ConfirmDialog.tsx:39`) — o
  teste de regressão existente é o guarda.
- Roubar foco enquanto a pessoa digita é o defeito mais provável e o mais irritante.
  **Mitigação:** critério 6, com teste.
- Conflito com tecnologia assistiva que usa teclas simples de navegação. **Mitigação:** só teclas sem
  modificador e fora de campos; `Esc` é universal.
- Contenção de merge em `App.tsx` com A, B e C.

**Dependências.** Nenhuma.

---

## Paralelismo e ordem sugerida

**Todas as quatro podem rodar em paralelo** — não há aresta `Depends-on` entre elas. O limite real é
a contenção de arquivos e o teto de workers (hoje **2 slots**, modo automático).

Contenção por arquivo:

| Arquivo | A | B | C | D |
| --- | :-: | :-: | :-: | :-: |
| `src/App.tsx` | ✎ | ✎ | ✎ | ✎ |
| `src/hooks/useTasks.ts` | ✎ | ✎ | | |
| `src/components/Toast.tsx` | | ✎ | | |
| `src/styles.css` | ✎ | ✎ | ✎✎ | ✎ |
| `src/storage/` | ✎ | | ✎ (arquivo novo) | |
| `tests/app.test.tsx` | ✎ | ✎ | | |

`App.tsx` é tocado pelas quatro, mas em regiões diferentes (A e C acrescentam ao cabeçalho/shell,
B liga uma ação ao aviso, D cria `ref`s e um hook). `styles.css` é o ponto quente: **C o reestrutura
inteiro**, enquanto A, B e D só acrescentam blocos no fim.

**Ordem sugerida (2 slots):**

1. **Onda 1 — C e B juntas.** C primeiro porque reestrutura `styles.css`: deixá-la para o fim
   obrigaria a rebase de todos. B anda ao lado dela sem encostar em CSS estrutural.
2. **Onda 2 — A e D juntas.** Ambas sobem depois do CSS já reestruturado, então só acrescentam.
   A e D não compartilham nenhum arquivo além de `App.tsx`.

Se houvesse 4 slots, as quatro poderiam partir juntas; o custo seria rebase de `styles.css` em A, B e
D depois que C mergeasse. Com 2 slots a ordem acima evita isso de graça.

**Ordem alternativa, por valor entregue:** B → A → C → D (B remove o risco de perda de dado imediato,
A dá o backup). A ordem por contenção acima é a recomendada para esta sprint, porque o objetivo
declarado é testar a orquestração, não maximizar valor por dia.

---

## Estado no sistema do FlowForge — bloqueado, e por quê

**Os quatro tickets estão escritos e já passaram no gate de criação do FlowForge**, mas **nenhum foi
criado**: este projeto não tem onde guardá-los.

### O que foi feito

Os corpos estão em `.flowforge-tickets/`, na forma fftemplate exigida, e cada um foi validado contra
o create gate (`flowforge ticket new`, dry-run — a validação do corpo acontece **antes** de qualquer
chamada ao provider, então isto não tocou o GitHub):

| Arquivo | Título | Veredito do gate |
| --- | --- | --- |
| `.flowforge-tickets/A-export-import.md` | Exportar e importar tarefas em JSON local | shape OK |
| `.flowforge-tickets/B-undo-delete.md` | Desfazer exclusão de tarefa por 10 segundos | shape OK |
| `.flowforge-tickets/C-theme-toggle.md` | Alternância manual de tema claro/escuro | shape OK |
| `.flowforge-tickets/D-keyboard-shortcuts.md` | Atalhos de teclado acessíveis | shape OK |

Cada corpo declara `kind=feature model=sonnet agent=fft-frontend integrates=none screen=none` e traz
as seções que o gate exige para `feature`: Summary, Context, Value, Scope, Acceptance Criteria,
**Real-state Proof** (Regra #39) e Trail, mais Approach, Risk & Impact e Relations & References.

### O que bloqueia

O workspace ativo é **Personal, com provider `github`** (`flowforge workspace list`). Todo o sistema
de backlog do FlowForge lê e escreve esse board — e sem um remote não há board:

| Porta | O que respondeu |
| --- | --- |
| `flowforge ticket new` | `could not infer owner/repo from the cwd remote — pass --project owner/repo` |
| `get_roadmap` | `no board to read: the cwd has no origin remote` |
| `list_tickets` | `gh issue list: gh: no git remotes found` |
| `create_worker` | exige `ticket_id` — "Provider-specific ticket ID (e.g. GitHub issue number)" |
| `waves_start` | exige a sprint como **número de milestone** |

Ou seja: a sprint é um *milestone* do provider, as dependências são o trailer `Depends-on:` no corpo
do ticket **no board**, as datas são derivadas desse DAG, e tanto os workers quanto as Waves partem
de ids do provider. Sem store, nada disso existe — e a Fase 2 (vários workers em paralelo), que é o
que esta sprint existe para testar, também não.

### As duas saídas — a escolha é do founder

1. **Trocar o provider deste workspace para FF-native** — a loja de tickets do próprio FlowForge.
   É uma troca que a pessoa faz no cockpit: `flowforge tui` → tecla **`Y`** → **Provider Settings** →
   aba **FF-native** (a aba diz que não precisa de configuração). Honra "sem repositório remoto e
   nada no GitHub". Ressalva honesta: o FF-native é uma loja **na nuvem**, não um arquivo local —
   tira o GitHub, não a rede; e os verbos de `flowforge release` ainda recusam nela.
2. **Manter `github`** — exige um repositório remoto, que foi vetado.

Enquanto a escolha não é feita, este documento é o backlog. Ele não é lido por nenhuma porta do
FlowForge: Waves, Gantt, Schedule e o War Room leem o board, não um arquivo.

### A sequência, no minuto em que houver store

Em ordem de dependência (não há arestas entre A, B, C e D, então nenhuma `--depends-on`):

1. `flowforge ticket new --title "<título>" --body-file .flowforge-tickets/<arquivo> --milestone "Sprint de Orquestração 01" --live` — uma vez por issue.
2. `flowforge backfill-dates --milestone "Sprint de Orquestração 01" --durations-only --duration <N>=1d --duration <C>=2d --apply` — a estimativa é o trailer `Duration:`; o FlowForge recusa horas.
3. `flowforge sprint-dates --milestone "Sprint de Orquestração 01" --begin <AAAA-MM-DD> --apply` e depois `--derive-due --apply` — a data de início é a única coisa que se digita; o resto é derivado.
4. Conferir: `flowforge depends-audit --milestone "Sprint de Orquestração 01"` e `flowforge sprint-audit`.
5. Mostrar: `list_tickets`, `flowforge schedule --week`, `flowforge roadmap`.

Plano do marco M1 concluído: `docs/plan-todo-app.md`.
