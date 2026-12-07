# Sprint de Orquestração 02 — backlog

Written by ACE on 2026-12-07 for this test project ("siga executando os proximos
fluxos/sprints", "inicie a proxima issue ou sprint"). No ticket is created until this plan is
ratified.

## Where it comes from

The founder asked for the next sprint and delegated the scope choice ("Nao pause por duvidas de
negocio neste projeto de teste"). **ACE chose the scope** from milestone M4 of the Sprint 01
roadmap (`docs/sprint-orquestracao-01.md`), which ACE wrote. The founder's words name no specific
feature, so E, F and G are ACE's choice, and the founder ratifies or refuses that choice here.

Words: docs/palavras-do-founder-sprint-02.md@0e080ceeb4982b63242e59f835046690677c35ed


Sprint 01 delivered M2 (#1 export/import, #2 undo) and most of M3 (#4 keyboard shortcuts merged; #3 theme is in its final review as PR #9). The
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

- "siga executando os proximos fluxos/sprints": Delivered by: E, F, G
- "inicie a proxima issue ou sprint": Delivered by: E, F, G
- "resolva conflitos da forma tecnicamente adequada" (E before G; each PR rebased by its own worker and re-reviewed): Delivered by: E, F, G
- "Nao altere nada fora deste repositorio." (each unit changes only this repository): Delivered by: E, F, G
- "Nao pause por duvidas de negocio neste projeto de teste." (the scope is chosen here, with no business question left open): Delivered by: E, F, G

## Added beyond your words (and why)

- **E, F and G themselves.** The words ask for "the next sprint" and name no feature. ACE took them
  from the Sprint 01 roadmap's M4 list ("sincronização entre abas, exportar CSV, ordenação manual,
  i18n"). i18n is deferred: it touches every string in every component and would conflict with E,
  F and G on every file.
- E's and G's regression tests (§ Enforcement) make the two data-loss risks impossible to skip.

- F also fixes `deliverFile.ts`, which revokes the download URL synchronously. The PR #7 pre-check
  found it, and CSV export reuses that exact function, so a CSV download would inherit the bug.
- G is keyboard-accessible because every screen of this app is held to WCAG 2.1 AA (milestone M1);
  a mouse-only reorder would fail it.
- G carries the v1→v2 migration because ordering adds a stored field: the tasks the person already
  has must keep working (FlowForge Rule #39: moving existing data is part of the feature).
