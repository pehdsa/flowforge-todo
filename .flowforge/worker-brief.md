# Standing worker rules — FlowForge Audit Todo

Read this before your first command. These are facts about THIS machine and THIS
project that are not discoverable from the code.

## The toolchain is not on PATH

`node` and `npm` are not on PATH in this shell — nvm is not loaded. Every command
that needs them must be prefixed:

```
export PATH="/Users/pedrohenriqueduartedossantos/.nvm/versions/node/v24.16.0/bin:$PATH"
```

## What "done" means here

Before you open a PR, all three must be green, and you must paste the real output
in the PR body — never a claim without the run:

1. `npm test` — the whole suite, not just your new file.
2. `npm run build` — it typechecks (`tsc --noEmit`) and builds.
3. `npm run verify:browser` — the real-browser proof. It needs the build first and
   a Chromium. This machine's cached one is NOT the revision the npm package wants,
   so point at it:

```
export CHROME_PATH="$HOME/Library/Caches/ms-playwright/chromium-1223/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing"
npm run verify:browser
```

The baseline you must not regress: **68 tests passing** and **31/31 browser checks**,
including **0 axe violations** across the 4 viewports.

## Rule #39 — prove it on the real state

Your ticket has a `## Real-state Proof` section. It is not decoration. A fixture
does not close your ticket: the PR body names what you ran against the real
`localStorage` of a real browser and what it showed. If you could not read
something, say so and say why — "it passed on a fixture" is never that reason.

## Test discipline

- Query by role and label (`getByRole`, `getByLabelText`). Never by CSS class or
  DOM structure.
- Row action buttons carry the task title in their accessible name — use the
  `rowButton` helper in `tests/helpers.tsx`, not a bare `/^editar$/i`.
- Never weaken or rewrite an existing test to make your change pass. If an
  existing test genuinely encodes the wrong behaviour, say so in the PR and stop;
  do not edit it unilaterally.
- Anything time-based uses `vi.useFakeTimers()` with
  `userEvent.setup({ advanceTimers: vi.advanceTimersByTime })`. Never a real wait.

## You are one of several workers on one sprint

Four tickets run on this sprint and they share files. Stay inside your ticket:

- `src/App.tsx` is touched by all four, in different regions. Make the smallest
  edit that works; do not reformat or reorganise it.
- `src/styles.css` is restructured wholesale by the theme ticket (#3). If you are
  NOT #3, append your block at the end and change nothing structural.
- `src/hooks/useTasks.ts` is touched by #1 and #2.
- Never touch another ticket's new files.

## Branch and merge discipline

- Rule #18: work on your own branch, never commit to the base.
- The sprint's base lane is `feature/todo-app`. Your PR targets it.
- Rule #33: no AI attribution in commit messages.
- **Auto-merge is OFF and the founder reviews every PR before merge.** Do not
  merge your own PR, and do not ask to. Open it, report, stop.

## When you are blocked

Say so plainly and stop. Do not invent a workaround, do not widen your scope, and
do not implement another ticket's work because it would be convenient. A question
for the founder is a Needs-you row, not a line buried in your output.
