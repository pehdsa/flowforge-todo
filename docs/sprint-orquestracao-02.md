# Sprint de Orquestração 02 — backlog

Written by ACE on 2026-12-07, under the founder's operational authority for this test project
("siga executando os proximos fluxos/sprints", "inicie a proxima issue ou sprint"). The founder
then asked for this plan to go through ratification ("prepare a solicitacao de ratificacao do plano
da Sprint 02 em Needs you"), so no ticket is created until the founder presses Ratify.

## Where it comes from

Words: docs/palavras-do-founder-sprint-02.md@1ca27bc719982a0b60a8e0dcb5ce45271da7f75d


Sprint 01 delivered M2 (#1 export/import, #2 undo) and M3 (#3 theme, #4 keyboard shortcuts). The
roadmap's **M4** listed: sync between tabs, CSV export, manual ordering, i18n.

| M4 item | Decision | Why |
| --- | --- | --- |
| Sync between tabs | **Issue E** | It is not only comfort: today two open tabs **lose data silently** (`useTasks` loads once and then overwrites the whole list on each save). It is the most valuable item. |
| CSV export | **Issue F** | Small, isolated, and builds on #1's `TransferBar`/`deliverFile`. It also folds in the deferred finding from PR #7's pre-check (synchronous `revokeObjectURL`). |
| Manual ordering | **Issue G** | It changes the stored format (envelope v1→v2), so it carries a real data migration. It depends on E. |
| i18n | **Deferred** | It touches every string in every component. Running it in parallel would conflict with E, F and G on every file. It belongs in its own sprint, once the UI is stable. |

## Sprint

| id | title | kind | Duration | Depends on | model | effort | agent | integrates | screen |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| E | Sincronizar abas sem perda silenciosa de dados | feature | 0.5d | — | sonnet | medium | fft-frontend | none | none |
| F | Exportar tarefas em CSV | feature | 0.25d | — | sonnet | medium | fft-frontend | none | none |
| G | Ordenação manual acessível por teclado, com migração v1→v2 | feature | 1d | E | sonnet | high | fft-frontend | none | none |

Estimates: E 3 pts, F 2 pts, G 5 pts (1 pt ≈ 45 min, the same scale as Sprint 01). The ticket bodies
are `.flowforge-tickets/E-multi-tab-sync.md`, `F-export-csv.md` and `G-manual-ordering.md`.

Host cap is 2 workers. Wave 1 = E + F. Wave 2 = G, once E has merged.

## Conflict matrix (files)

| | E | F | G |
| --- | --- | --- | --- |
| `src/hooks/useTasks.ts` | ✔ | | ✔ |
| `src/storage/taskStorage.ts` | ✔ (read) | | ✔ (version bump) |
| `src/components/TransferBar.tsx` / `platform/deliverFile.ts` | | ✔ | |
| `src/domain/transfer.ts` | | (read) | ✔ |
| `src/styles.css`, `README.md`, `scripts/verify-browser.mjs` | ✔ | ✔ | ✔ |

E and F only collide on the shared docs, CSS and proof script, which are textual and easy to rebase.
G collides with E on the storage hook, so G waits for E.

## Lessons from Sprint 01 applied here

- After each merge, the next PR on the lane is rebased by its own worker and re-reviewed. A GOLDEN
  never carries across a rebase. (#7 → #6 conflict → superseded by #9. #10 caught an interaction
  with #7's dialog.)
- The issue bodies name the cross-issue interactions up front (E↔G storage, F↔#7 deliverFile).
- Ticket specs live in `.flowforge-tickets/E-multi-tab-sync.md`, `F-export-csv.md` and
  `G-manual-ordering.md`.

## Enforcement (colado)

Delivered by: E, F, G

Every unit's acceptance criteria require `npm test` and
`npm run verify:browser` (real Chromium, axe WCAG AA) to pass, and each PR passes the FlowForge
pre-check and the independent fft-code-reviewer GOLDEN before `flowforge merge` will run. E adds a
regression test for the silent multi-tab overwrite. G adds a test that fails if a v1 envelope stops
loading in the same order.

## ACE package

Not applicable: this sprint is product work inside a test todo app, not a FlowForge capability. There
is no skill, managed-block line or trigger phrase for ACE to learn.

## Migration of existing data

Delivered by: G

`migrateV1toV2` moves every task already stored in the person's `localStorage`
(envelope v1) into envelope v2 with an `order` that keeps today's visual order, and import still
accepts v1 files exported by #1. E and F change no stored shape (not applicable to them: E reads the
same key and format, and F only reads).

## Real-state proof

Delivered by: E, F, G

Each runs against the browser's real `localStorage` on the production build,
never a clean fixture only:
- E: two real pages of the same origin. Create in one, edit in the other, reload both, and confirm
  both tasks survive.
- F: a real downloaded `.csv` is read back and compared with storage.
- G: a real v1 envelope is written into the browser, the new build loads it, and the walk confirms
  the same order and a v2 envelope.

## Site and manual

Not applicable: this is a local test todo app with no marketing site and no manual. The only
person-facing words that change are the app's own labels, and each unit's acceptance criteria and
README update cover them.

## What you asked for

Plan scope:
- "siga executando os proximos fluxos/sprints" (the roadmap's M4 items): Delivered by: E, F, G
- "inicie a proxima issue ou sprint": Delivered by: E, F, G
- "resolva conflitos da forma tecnicamente adequada" (E before G; each PR rebased by its own worker and re-reviewed): Delivered by: E, F, G
- "Nao altere nada fora deste repositorio" (each unit changes only this repository): Delivered by: E, F, G
- "Nao pause por duvidas de negocio neste projeto de teste" (scope choices are made in this plan, with no business question left open): Delivered by: E, F, G
- M4 "sincronização entre abas": Delivered by: E
- M4 "exportar CSV": Delivered by: F
- M4 "ordenação manual": Delivered by: G
- M4 "i18n": Not in this plan: it touches every string in every component and would conflict with E, F and G on every file; it gets its own sprint once the UI is stable.

Operational asks about the running session, not about this plan's units:
- "faca o merge do PR #10 se o veredito GOLDEN estiver confirmado": Not in this plan: done by ACE in the session; PR #10 merged at d82a5bf on 2026-12-07T21:06:49Z.
- "quando a revisao terminar, faca o merge do PR #10 se estiver GOLDEN": Not in this plan: the same act; PR #10 merged at d82a5bf.
- "continue a revisao do PR #9": Not in this plan: Sprint 01 work (ticket #3), carried by worker #3 and ACE in the session.
- "deixe o PR #9 resolver, revisar e integrar": Not in this plan: Sprint 01 work (ticket #3), merged by ACE when it reaches GOLDEN.
- "Registre cada decisao, falha, tempo, workers, handoff e limpeza de contexto para o parecer final": Not in this plan: kept by ACE for the whole session in docs/parecer-registro-decisoes.md, docs/parecer-latencia-sprint-01.md, docs/parecer-selecao-modelo.md and docs/parecer-permissoes-bloqueadas.md.
- "Continue sem me consultar entre as etapas": Not in this plan: it governs how ACE runs the session; this plan's own ratification was then asked for explicitly.
- "prepare a solicitacao de ratificacao do plano da Sprint 02 em Needs you": Not in this plan: it is the act of proposing this document (flowforge doc propose, PR #11).
- "Pare quando a linha Ratify/Approve estiver pronta para minha confirmacao": Not in this plan: ACE stops at the Ratify band; nothing is created before the press.
- "Nao crie regra Allow ampla": Not in this plan: no unit adds or changes a Claude Code permission rule.
- "nao edite settings.json": Not in this plan: no unit touches any settings.json.
- "nao altere permissoes": Not in this plan: no unit changes a permission.

## Added beyond your words (and why)

- F also fixes `deliverFile.ts`, which revokes the download URL synchronously. The PR #7 pre-check
  found it, and CSV export reuses that exact function, so a CSV download would inherit the bug.
- G is keyboard-accessible because every screen of this app is held to WCAG 2.1 AA (milestone M1);
  a mouse-only reorder would fail it.
- G carries the v1→v2 migration because ordering adds a stored field: the tasks the person already
  has must keep working (FlowForge Rule #39: moving existing data is part of the feature).
