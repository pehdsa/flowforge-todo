# Plan — FlowForge Audit Todo (local-only task list web app)

Status: proposed 2026-12-07 · branch `feature/todo-app` · author: ACE (controller)

## 1. Scope (from the founder's own words)

A small web app, task list, named **FlowForge Audit Todo**. Simple current stack, **no backend, no external services**.

Functional asks:
- create a task: **required title**, optional description, priority **low/medium/high**, optional due date
- list tasks showing status, priority, due date
- complete and reopen
- edit
- delete **with confirmation**
- filter by status and by priority
- free-text search
- persist locally across reload
- handle **empty, loading and error** states
- work on desktop and mobile

Acceptance asks:
- validate fields and dates with useful messages
- visual feedback
- automated tests for create, complete, edit, delete, filters, persistence
- README with how to run, decisions and limitations

Explicitly out: no remote repository, nothing pushed to GitHub.

## 2. Stack decision

| Choice | What | Why |
| --- | --- | --- |
| Build | **Vite 7** | Current, zero-config dev server + build, fastest feedback loop for a no-backend SPA |
| UI | **React 19 + TypeScript (strict)** | Typed domain model (priority/status unions) catches the validation bugs this ticket is graded on |
| State | React `useReducer` in one custom hook (`useTasks`) | The whole app is one list + one filter set; a store library would be weight without payoff |
| Persistence | **`localStorage`** behind a `storage` port | The only "no backend" persistence a browser gives for free; the port keeps IndexedDB/a real API a drop-in later |
| Styling | **Plain CSS** with custom properties + a single responsive breakpoint | No design system asked for; CSS variables give theming and keep the bundle honest |
| Tests | **Vitest + @testing-library/react + user-event + jsdom** | Vitest shares Vite's config/transform; RTL tests the behaviour the founder listed, not implementation details |

Rejected on purpose: Next.js (needs a server story this ask refuses), Redux/Zustand (over-weight here), Tailwind (build-chain cost for one screen), Jest (second transform pipeline next to Vite).

## 3. Architecture

```
src/
  domain/
    task.ts          Task type, Priority/Status unions, factory, pure helpers
    validation.ts    validateTaskDraft() -> field-keyed error map (pure, unit-testable)
    filtering.ts     applyFilters(tasks, {status, priority, query}) (pure)
  storage/
    taskStorage.ts   load/save against localStorage; versioned envelope; defensive parse
  hooks/
    useTasks.ts      reducer + load/error/ready lifecycle + persistence effect
  components/
    TaskForm.tsx     create/edit, inline field errors
    TaskList.tsx     list + empty/loading/error states
    TaskItem.tsx     row: status, priority badge, due date, actions
    FilterBar.tsx    status + priority filters, search box
    ConfirmDialog.tsx delete confirmation
    Toast.tsx        visual feedback
  App.tsx, main.tsx, styles.css
tests/                Vitest specs (unit for pure modules, RTL for flows)
```

Data shape: `{ id, title, description, priority, dueDate, status, createdAt, updatedAt, completedAt }`.
Storage envelope: `{ version: 1, tasks: [...] }` — an unknown/corrupt payload surfaces the **error state** instead of throwing, and unknown task records are dropped rather than crashing the list.

Loading state is real, not theatre: the first paint shows loading while the storage read resolves (async wrapper over the sync read), so the three states are each reachable.

## 4. Incremental plan

1. **Scaffold** — Vite + React + TS, Vitest wired, strict tsconfig, scripts (`dev`, `build`, `test`, `lint`).
2. **Domain + validation + filtering** — pure modules, unit tests first (red → green).
3. **Storage port** — versioned load/save, corrupt-payload path, unit tests.
4. **`useTasks` hook** — reducer actions (create/update/toggle/delete), loading/error lifecycle, persistence.
5. **UI** — form with inline errors, list with three states, filter bar, confirm dialog, toasts.
6. **Responsive CSS** — single-column mobile, two-column desktop, 44px touch targets.
7. **Flow tests** — create, complete/reopen, edit, delete-with-confirm, filters, search, persistence across remount.
8. **README** — run, decisions, limitations. Run the full suite + production build.

## 5. Risks

| Risk | Mitigation |
| --- | --- |
| `localStorage` unavailable (private mode, quota, disabled) | Every access wrapped; failure sets the error state with a plain message, app stays usable in-memory for the session |
| Corrupt or foreign payload under our key | Versioned envelope + per-record validation on read; bad records dropped, bad envelope → error state |
| Date handling drifts by timezone | Due dates stored as `YYYY-MM-DD` strings, compared as strings/local dates — never `new Date(iso)` arithmetic |
| "Overdue" needs today's date | One injectable `today()` so tests are deterministic, not dependent on the clock |
| Tests coupled to markup | Queries by role/label/text only |
| Persistence test passes falsely | Test asserts a remount reads back from the same storage, not that `setItem` was called |
| No backend means no multi-device sync | Stated as a limitation in the README, not papered over |

## 6. FlowForge discipline notes

- Rule #18 respected: work on `feature/todo-app`, `main` untouched (repo had no commits; the branch was created unborn so nothing lands on `main`).
- Rule #5: this repo has **no git remote** and the founder refused a remote, so no GitHub ticket could be opened. This plan file is the work's written reference; a ticket can be attached if a provider is connected later.
- Rule #39 (prove it on the real state): the real state here is the browser's own `localStorage` in this app — proven by a production build plus persistence tests against the real `localStorage` implementation under jsdom. A screen walk on the founder's machine stays theirs to press (`npm run dev`); no launch claim is made ahead of it.
