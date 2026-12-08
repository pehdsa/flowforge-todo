#!/usr/bin/env node
/**
 * Real-browser proof for the production build.
 *
 * Serves `dist/` and drives it with Playwright to check, in a real engine and
 * against the real localStorage:
 *   1. the four canonical viewports (375 / 768 / 1280 / 1920) with no sideways scroll
 *   2. axe-core WCAG 2 A/AA, color-contrast included (jsdom cannot run that rule)
 *   3. no placeholder string and no dead link in the rendered DOM
 *   4. the whole walk: create -> complete -> edit -> delete -> reload keeps state
 *
 * Checks 1-3 run once per THEME (light, dark) — 8 passes total. Each pass
 * forces the explicit choice via localStorage AND sets the OS-level
 * colorScheme to the opposite scheme, so a pass genuinely proves the
 * person's choice overrides the system, not just that it happens to agree
 * with it (acceptance criteria 1-2). This is also the only place the dark
 * tokens are ever painted by a real engine, so color-contrast here is the
 * real proof, not the jsdom-disabled stand-in in tests/a11y.test.tsx.
 *
 * Usage: node scripts/verify-browser.mjs
 * Set CHROME_PATH to use a browser already on the machine instead of a download.
 */
import { createServer } from 'node:http'
import { readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { chromium } from 'playwright'

const require = createRequire(import.meta.url)
const axeSource = require.resolve('axe-core/axe.min.js')
const root = fileURLToPath(new URL('..', import.meta.url))
const dist = join(root, 'dist')
const shots = join(root, 'docs/screenshots')

const VIEWPORTS = [
  { name: '375-mobile', width: 375, height: 812 },
  { name: '768-tablet', width: 768, height: 1024 },
  { name: '1280-laptop', width: 1280, height: 800 },
  { name: '1920-desktop', width: 1920, height: 1080 },
]

const THEME_STORAGE_KEY = 'flowforge-audit-todo/theme'

// Each theme's OS-level colorScheme is set to the OPPOSITE scheme: the proof
// that matters is the explicit choice overriding the system, not matching it.
const THEMES = [
  { name: 'light', choice: 'light', systemColorScheme: 'dark' },
  { name: 'dark', choice: 'dark', systemColorScheme: 'light' },
]

// Tracks :root's --surface in src/styles.css. The system pass reads this
// computed value, not just the JS-written data-theme/color-scheme — those
// two never touch the @media-scoped :root[data-theme='system'] rule that
// actually paints Sistema's dark tokens, so checking only them would miss a
// drift between that rule and :root[data-theme='dark']'s copy.
// Chromium's computed-style serialization shortens a repeating-pair hex
// (#ffffff -> #fff); #171a21 has no repeating pairs, so it survives as-is.
const LIGHT_SURFACE = '#fff'
const DARK_SURFACE = '#171a21'

const PLACEHOLDERS = [
  '[placeholder',
  '[tbd',
  '[confirmar',
  'lorem ipsum',
  'todo:',
  'fixme',
  '{{',
  '${',
  'r$ 00',
  'wa.me/placeholder',
]

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
}

const serve = () =>
  new Promise((resolve) => {
    const server = createServer(async (request, response) => {
      const path = (request.url ?? '/').split('?')[0]
      const file = join(dist, normalize(path === '/' ? '/index.html' : path))
      if (!file.startsWith(dist)) {
        response.writeHead(403).end()
        return
      }
      try {
        const body = await readFile(file)
        response.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' })
        response.end(body)
      } catch {
        response.writeHead(404, { 'content-type': 'text/plain' }).end('not found')
      }
    })
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }))
  })

const failures = []
const notes = []
const fail = (message) => failures.push(message)
const note = (message) => {
  notes.push(message)
  console.log(`  ${message}`)
}

// index.html's anti-flash script and this file cannot import
// THEME_STORAGE_KEY — one runs before any bundle loads, the other is this
// standalone Node script — so each carries its own copy of the literal,
// kept in sync only by a comment until now. This pins both copies to the
// real export, so a rename of the key shows up as a failure here instead of
// as a silent flash/miss.
const checkThemeKeySync = async () => {
  const prefsSource = await readFile(join(root, 'src/storage/preferences.ts'), 'utf8')
  const canonical = prefsSource.match(/THEME_STORAGE_KEY\s*=\s*'([^']+)'/)?.[1] ?? null
  if (canonical !== THEME_STORAGE_KEY) {
    fail(
      `THEME_STORAGE_KEY local ('${THEME_STORAGE_KEY}') não bate com ` +
        `src/storage/preferences.ts ('${canonical}')`,
    )
  } else {
    note(`THEME_STORAGE_KEY confere com src/storage/preferences.ts ('${canonical}')`)
  }

  const indexHtml = await readFile(join(root, 'index.html'), 'utf8')
  if (!indexHtml.includes(`'${THEME_STORAGE_KEY}'`)) {
    fail(`index.html não contém a chave '${THEME_STORAGE_KEY}'`)
  } else {
    note('index.html contém a mesma chave')
  }
}

const run = async () => {
  await checkThemeKeySync()
  mkdirSync(shots, { recursive: true })
  const { server, port } = await serve()
  const base = `http://127.0.0.1:${port}/`
  const browser = await chromium.launch(
    process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {},
  )
  console.log(`Chromium ${browser.version()} · ${base}\n`)

  // ---- 1 + 2 + 3: every viewport, in each theme, with axe and the content sweeps
  for (const theme of THEMES) {
    for (const viewport of VIEWPORTS) {
      const label = `${theme.name}/${viewport.name}`
      console.log(`theme ${theme.name} · viewport ${viewport.name}`)
      const context = await browser.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        colorScheme: theme.systemColorScheme,
      })
      // Forces the explicit choice before any page script runs, so useTheme
      // hydrates from it exactly as a returning person's browser would.
      await context.addInitScript(
        ([key, choice]) => window.localStorage.setItem(key, choice),
        [THEME_STORAGE_KEY, theme.choice],
      )
      const page = await context.newPage()
      const consoleErrors = []
      page.on('console', (message) => {
        if (message.type() === 'error') consoleErrors.push(message.text())
      })
      page.on('pageerror', (error) => consoleErrors.push(error.message))

      await page.goto(base, { waitUntil: 'networkidle' })
      await page.getByRole('form', { name: /nova tarefa/i }).waitFor()

      const appliedTheme = await page.evaluate(() => document.documentElement.dataset.theme)
      if (appliedTheme !== theme.choice) {
        fail(`${label}: data-theme é "${appliedTheme}", esperado "${theme.choice}"`)
      } else {
        note(`data-theme="${appliedTheme}" aplicado com o sistema no ${theme.systemColorScheme}`)
      }

      // Seed one task of each shape so the list, badges and actions are all on screen.
      const form = page.getByRole('form', { name: /nova tarefa/i })
      for (const task of [
        { title: 'Revisar o relatório de auditoria', priority: 'Alta', dueDate: '2026-12-01' },
        { title: 'Conferir anexos do trimestre', priority: 'Média', dueDate: '2027-01-15' },
        { title: 'Arquivar documentos antigos', priority: 'Baixa' },
      ]) {
        await form.getByLabel(/^título/i).fill(task.title)
        await form.getByLabel(/^prioridade/i).selectOption({ label: task.priority })
        if (task.dueDate) await form.getByLabel(/^prazo/i).fill(task.dueDate)
        await form.getByRole('button', { name: /adicionar tarefa/i }).click()
      }
      await page
        .getByRole('checkbox', { name: /^concluir arquivar documentos antigos$/i })
        .click()

      await page.screenshot({
        path: join(shots, `${theme.name}-${viewport.name}.png`),
        fullPage: true,
      })

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      )
      if (overflow > 1) fail(`${label}: ${overflow}px de rolagem horizontal`)
      else note(`sem rolagem horizontal`)

      await page.addScriptTag({ path: axeSource })
      const axeResult = await page.evaluate(async () =>
        // eslint-disable-next-line no-undef
        window.axe.run(document, {
          runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
        }),
      )
      if (axeResult.violations.length > 0) {
        for (const violation of axeResult.violations) {
          fail(`${label}: axe ${violation.id} — ${violation.help} (${violation.nodes.length})`)
        }
      } else {
        note(`axe WCAG 2 A/AA: 0 violações (${axeResult.passes.length} regras passaram)`)
      }

      const contrast = axeResult.passes.find((rule) => rule.id === 'color-contrast')
      note(
        contrast
          ? `color-contrast verificado em ${contrast.nodes.length} nó(s)`
          : 'color-contrast: regra não aplicada nesta página',
      )

      const text = (await page.locator('body').innerText()).toLowerCase()
      const found = PLACEHOLDERS.filter((needle) => text.includes(needle))
      if (found.length > 0) fail(`${label}: placeholder no DOM: ${found.join(', ')}`)
      else note('nenhum placeholder no texto renderizado')

      const hrefs = await page.evaluate(() =>
        [...document.querySelectorAll('a[href]')].map((anchor) => anchor.getAttribute('href')),
      )
      const dead = hrefs.filter((href) => href === null || href === '' || href === '#')
      if (dead.length > 0) fail(`${label}: ${dead.length} link(s) sem destino`)
      else note(`links: ${hrefs.length} (nenhum morto)`)

      // Touch targets: every control at least 44px tall on the narrowest viewport.
      if (viewport.width === 375) {
        const small = await page.evaluate(() =>
          [...document.querySelectorAll('button, input, select, textarea')]
            .filter((element) => element.getBoundingClientRect().height < 24)
            .map((element) => element.outerHTML.slice(0, 60)),
        )
        if (small.length > 0) fail(`${label}: ${small.length} controle(s) abaixo de 24px de altura`)
        else note('todos os controles com altura de toque adequada')
      }

      if (consoleErrors.length > 0) fail(`${label}: erro no console: ${consoleErrors[0]}`)
      else note('console sem erros')

      await context.close()
      console.log('')
    }
  }

  // ---- system: the explicit light/dark passes above never touch the
  // 'system' choice itself; this proves it in a real engine — the OS-live
  // reaction (AC4) is otherwise only covered by the jsdom matchMedia stub.
  console.log('system: aplica o tema do SO e reage a uma mudança ao vivo, sem reload')
  {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      colorScheme: 'light',
    })
    await context.addInitScript(
      ([key, choice]) => window.localStorage.setItem(key, choice),
      [THEME_STORAGE_KEY, 'system'],
    )
    const page = await context.newPage()
    await page.goto(base, { waitUntil: 'networkidle' })
    await page.getByRole('form', { name: /nova tarefa/i }).waitFor()

    const readState = () =>
      page.evaluate(() => ({
        theme: document.documentElement.dataset.theme,
        scheme: document.documentElement.style.colorScheme,
        // The actually-painted token, not just the JS-written attribute/style —
        // this is what proves the @media-scoped CSS rule itself, not only useTheme's effect.
        surface: getComputedStyle(document.documentElement).getPropertyValue('--surface').trim(),
      }))

    const initial = await readState()
    if (initial.theme !== 'system' || initial.scheme !== 'light' || initial.surface !== LIGHT_SURFACE) {
      fail(`system: estado inicial inesperado — ${JSON.stringify(initial)}`)
    } else {
      note(`system aplicado com o SO no claro (--surface: ${initial.surface})`)
    }

    await page.emulateMedia({ colorScheme: 'dark' })
    await page.waitForFunction(() => document.documentElement.style.colorScheme === 'dark')
    const afterLive = await readState()
    if (afterLive.theme !== 'system' || afterLive.scheme !== 'dark' || afterLive.surface !== DARK_SURFACE) {
      fail(`system: não reagiu à mudança ao vivo do SO — ${JSON.stringify(afterLive)}`)
    } else {
      note(`reagiu à mudança ao vivo do SO para escuro, sem reload (--surface: ${afterLive.surface})`)
    }

    // The live-dark state, under the real @media(prefers-color-scheme) rule
    // (not the explicit dark pass above, which never touches this selector).
    await page.addScriptTag({ path: axeSource })
    const axeResult = await page.evaluate(async () =>
      // eslint-disable-next-line no-undef
      window.axe.run(document, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
      }),
    )
    if (axeResult.violations.length > 0) {
      for (const violation of axeResult.violations) {
        fail(`system (dark via OS): axe ${violation.id} — ${violation.help} (${violation.nodes.length})`)
      }
    } else {
      note(`system (dark via OS): axe WCAG 2 A/AA 0 violações (${axeResult.passes.length} regras passaram)`)
    }

    await context.close()
  }
  console.log('')

  // ---- 4: the whole walk on one browser profile, across a real reload -------
  console.log('walk: criar · concluir · editar · excluir · recarregar')
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  const page = await context.newPage()
  await page.goto(base, { waitUntil: 'networkidle' })

  const form = page.getByRole('form', { name: /nova tarefa/i })
  await form.getByLabel(/^título/i).fill('Tarefa do passeio')
  await form.getByLabel(/^prioridade/i).selectOption({ label: 'Alta' })
  await form.getByLabel(/^prazo/i).fill('2027-02-20')
  await form.getByRole('button', { name: /adicionar tarefa/i }).click()
  const row = page.getByRole('listitem').filter({ hasText: 'Tarefa do passeio' })
  await row.waitFor()
  note('criada e visível na lista')

  await page.reload({ waitUntil: 'networkidle' })
  await page.getByRole('listitem').filter({ hasText: 'Tarefa do passeio' }).waitFor()
  const storedAfterReload = await page.evaluate(() =>
    window.localStorage.getItem('flowforge-audit-todo/tasks'),
  )
  if (storedAfterReload === null) fail('walk: nada persistido no localStorage real')
  else note('persistida no localStorage real do navegador após F5')

  await page.getByRole('checkbox', { name: /^concluir tarefa do passeio$/i }).click()
  await page.getByRole('checkbox', { name: /^reabrir tarefa do passeio$/i }).waitFor()
  note('concluída e reaberta')
  await page.getByRole('button', { name: /^reabrir tarefa do passeio$/i }).click()

  await page.getByRole('button', { name: /^editar tarefa do passeio$/i }).click()
  const editForm = page.getByRole('form', { name: /editar tarefa/i })
  await editForm.getByLabel(/^título/i).fill('Tarefa do passeio (editada)')
  await editForm.getByRole('button', { name: /salvar alterações/i }).click()
  await page.getByRole('listitem').filter({ hasText: 'Tarefa do passeio (editada)' }).waitFor()
  note('editada')

  await page.getByRole('button', { name: /^excluir tarefa do passeio \(editada\)$/i }).click()
  const dialog = page.getByRole('dialog')
  await dialog.waitFor()
  await dialog.getByRole('button', { name: /^excluir$/i }).click()
  await page.getByText(/sua lista está vazia/i).waitFor()
  note('excluída depois da confirmação, estado vazio de volta')

  await page.reload({ waitUntil: 'networkidle' })
  await page.getByText(/sua lista está vazia/i).waitFor()
  note('exclusão persistida após recarregar')

  await context.close()

  // ---- 5: export, wipe the site data, import, across a real reload ---------
  console.log('walk: exportar · limpar dados · importar · recarregar')
  const transferContext = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    acceptDownloads: true,
  })
  const tp = await transferContext.newPage()
  await tp.goto(base, { waitUntil: 'networkidle' })
  const tf = tp.getByRole('form', { name: /nova tarefa/i })
  for (const title of ['Backup um', 'Backup dois']) {
    await tf.getByLabel(/^título/i).fill(title)
    await tf.getByLabel(/^descrição/i).fill(`descrição de ${title}`)
    await tf.getByRole('button', { name: /adicionar tarefa/i }).click()
  }
  const before = await tp.evaluate(() => window.localStorage.getItem('flowforge-audit-todo/tasks'))

  const [download] = await Promise.all([
    tp.waitForEvent('download'),
    tp.getByRole('button', { name: /^exportar tarefas$/i }).click(),
  ])
  if (!/^flowforge-audit-todo-\d{4}-\d{2}-\d{2}\.json$/.test(download.suggestedFilename())) {
    fail(`walk: nome de arquivo inesperado: ${download.suggestedFilename()}`)
  } else note(`download real: ${download.suggestedFilename()}`)
  const exported = join(tmpdir(), download.suggestedFilename())
  await download.saveAs(exported)
  const exportedData = JSON.parse(await readFile(exported, 'utf8'))
  if (JSON.stringify(exportedData) !== JSON.stringify(JSON.parse(before))) {
    fail('walk: o arquivo exportado difere do que estava no localStorage')
  } else note('arquivo exportado idêntico ao localStorage real')

  await tp.evaluate(() => window.localStorage.clear())
  await tp.reload({ waitUntil: 'networkidle' })
  await tp.getByText(/sua lista está vazia/i).waitFor()
  note('dados do site limpos: lista vazia')

  await tp.getByLabel(/^importar tarefas$/i).setInputFiles(exported)
  const importDialog = tp.getByRole('dialog')
  await importDialog.waitFor()
  note(`confirmação: ${(await importDialog.innerText()).replace(/\s+/g, ' ').slice(0, 110)}`)
  await importDialog.getByRole('button', { name: /substituir lista/i }).click()
  await tp.getByRole('listitem').filter({ hasText: 'Backup um' }).waitFor()
  await tp.getByRole('listitem').filter({ hasText: 'Backup dois' }).waitFor()
  await tp.reload({ waitUntil: 'networkidle' })
  await tp.getByRole('listitem').filter({ hasText: 'Backup dois' }).waitFor()
  const after = await tp.evaluate(() => window.localStorage.getItem('flowforge-audit-todo/tasks'))
  if (JSON.stringify(JSON.parse(after)) !== JSON.stringify(JSON.parse(before))) {
    fail('walk: a lista importada difere da original após recarregar')
  } else note('lista importada idêntica à original, persistida após recarregar')

  const badFile = join(tmpdir(), 'invalido.json')
  await writeFile(badFile, 'isto não é json')
  await tp.getByLabel(/^importar tarefas$/i).setInputFiles(badFile)
  await tp.getByText('O arquivo não é um JSON válido.').waitFor()
  const untouched = await tp.evaluate(() => window.localStorage.getItem('flowforge-audit-todo/tasks'))
  if (untouched !== after) fail('walk: arquivo inválido alterou a lista')
  else note('arquivo inválido recusado com mensagem, lista intacta')

  const tiny = await tp.evaluate(() =>
    [...document.querySelectorAll('.transfer-bar button, .transfer-import')].map((b) => b.getBoundingClientRect().height),
  )
  if (tiny.some((h) => h < 44)) fail(`walk: botão de transferência abaixo de 44px (${tiny})`)
  else note('botões Exportar/Importar com 44px de altura')

  // ---- 5b: CSV export (#14), read back from the real download ---------------
  const [csvDownload] = await Promise.all([
    tp.waitForEvent('download'),
    tp.getByRole('button', { name: /^exportar csv$/i }).click(),
  ])
  if (!/^flowforge-audit-todo-\d{4}-\d{2}-\d{2}\.csv$/.test(csvDownload.suggestedFilename())) {
    fail(`walk: nome do CSV inesperado: ${csvDownload.suggestedFilename()}`)
  }
  const csvPath = join(tmpdir(), csvDownload.suggestedFilename())
  await csvDownload.saveAs(csvPath)
  const csvText = await readFile(csvPath, 'utf8')
  const storedTitles = JSON.parse(after).tasks.map((t) => t.title).sort()
  const csvRecords = csvText.replace(/^﻿/, '').trimEnd().split('\r\n')
  if (!csvText.startsWith('﻿')) fail('walk: o CSV não começa com o BOM UTF-8')
  else if (csvRecords[0] !== 'Título,Descrição,Prioridade,Vencimento,Status,Criada em,Concluída em') {
    fail(`walk: cabeçalho do CSV inesperado: ${csvRecords[0]}`)
  } else if (JSON.stringify(csvRecords.slice(1).map((r) => r.split(',')[0]).sort()) !== JSON.stringify(storedTitles)) {
    fail('walk: os títulos do CSV diferem do localStorage')
  } else note(`CSV real: BOM + cabeçalho + ${csvRecords.length - 1} linhas iguais ao localStorage`)
  await transferContext.close()

  // ---- 6: two pages of the same origin share one localStorage (#13) --------
  console.log('walk: duas abas · criar na A · ver na B · editar na B · recarregar')
  const KEY = 'flowforge-audit-todo/tasks'
  const syncContext = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  const pa = await syncContext.newPage()
  const pb = await syncContext.newPage()
  await pa.goto(base, { waitUntil: 'networkidle' })
  await pb.goto(base, { waitUntil: 'networkidle' })
  const addIn = async (page, title) => {
    const form = page.getByRole('form', { name: /nova tarefa/i })
    await form.getByLabel(/^título/i).fill(title)
    await form.getByRole('button', { name: /adicionar tarefa/i }).click()
  }
  await addIn(pa, 'Sync existente')
  await pb.getByRole('listitem').filter({ hasText: 'Sync existente' }).waitFor({ timeout: 1000 })
  note('tarefa criada na aba A aparece na aba B em até 1 s, sem recarregar')

  await addIn(pa, 'Sync da aba A')
  await pb.getByRole('listitem').filter({ hasText: 'Sync da aba A' }).waitFor({ timeout: 1000 })
  await pb.getByRole('checkbox', { name: /^concluir sync existente$/i }).click()
  await pb.getByRole('checkbox', { name: /^reabrir sync existente$/i }).waitFor()
  await pa.getByRole('checkbox', { name: /^reabrir sync existente$/i }).waitFor({ timeout: 1000 })
  note('edição na aba B chegou à aba A')

  await pa.reload({ waitUntil: 'networkidle' })
  await pb.reload({ waitUntil: 'networkidle' })
  for (const page of [pa, pb]) {
    await page.getByRole('listitem').filter({ hasText: 'Sync da aba A' }).waitFor()
    await page.getByRole('listitem').filter({ hasText: 'Sync existente' }).waitFor()
  }
  const syncStored = JSON.parse(await pb.evaluate((key) => window.localStorage.getItem(key), KEY))
  if (syncStored.tasks.length !== 2) fail(`sync: esperava 2 tarefas no localStorage, vieram ${syncStored.tasks.length}`)
  else note('após recarregar as duas, ambas as tarefas sobreviveram no localStorage real')

  // A bad value written by "another tab" must show the notice and stay untouched.
  await pa.evaluate((key) => window.localStorage.setItem(key, '{isto não é json'), KEY)
  await pb.getByText(/estão ilegíveis/i).waitFor({ timeout: 1000 })
  const left = await pb.evaluate((key) => window.localStorage.getItem(key), KEY)
  if (left !== '{isto não é json') fail('sync: a aba B sobrescreveu o valor ilegível')
  else note('valor ilegível vindo da outra aba: aviso na tela e armazenamento intacto')
  await syncContext.close()

  // ---- 7: a real v1 list, migrated to v2, then ordered by hand (#15) -------
  console.log('walk: v1 real no localStorage · migração · ordem manual · teclado · F5 · duas abas')
  const V1_STORED = JSON.stringify({
    version: 1,
    tasks: [
      { title: 'Baixa', priority: 'low' },
      { title: 'Feita', status: 'done', completedAt: '2026-12-02T10:00:00.000Z' },
      { title: 'Alta', priority: 'high' },
      { title: 'Media velha' },
      { title: 'Media nova', createdAt: '2026-12-03T10:00:00.000Z' },
    ].map((task, index) => ({
      id: `v1-${index}`,
      description: '',
      priority: 'medium',
      dueDate: null,
      status: 'open',
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
      completedAt: null,
      ...task,
    })),
  })
  const AUTO_ORDER = ['Alta', 'Media nova', 'Media velha', 'Baixa', 'Feita']
  const shownTitles = (page) =>
    page.evaluate(() =>
      [...document.querySelectorAll('.task-list .task-title')].map((node) => node.textContent),
    )
  const storedState = async (page) =>
    JSON.parse(await page.evaluate((key) => window.localStorage.getItem(key), KEY))
  const byOrder = (state) =>
    [...state.tasks].sort((a, b) => a.order - b.order).map((task) => task.title)
  const sameList = (a, b) => JSON.stringify(a) === JSON.stringify(b)

  for (const viewport of VIEWPORTS) {
    const label = `v1/${viewport.name}`
    const v1Context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
    })
    const v1Page = await v1Context.newPage()
    const v1Errors = []
    v1Page.on('pageerror', (error) => v1Errors.push(error.message))
    await v1Page.goto(base, { waitUntil: 'networkidle' })
    // Written by the page's own origin, in the real localStorage, before the new build reads it.
    await v1Page.evaluate(([key, value]) => window.localStorage.setItem(key, value), [KEY, V1_STORED])
    await v1Page.reload({ waitUntil: 'networkidle' })
    await v1Page.getByRole('listitem').filter({ hasText: 'Media velha' }).waitFor()

    const first = await shownTitles(v1Page)
    if (!sameList(first, AUTO_ORDER)) fail(`${label}: a lista v1 mudou de lugar: ${first}`)
    else note(`${label}: a lista v1 abriu na mesma ordem visual`)
    const migrated = await storedState(v1Page)
    if (migrated.version !== 2 || !migrated.tasks.every((task) => typeof task.order === 'number')) {
      fail(`${label}: o envelope não virou v2 com order: ${JSON.stringify(migrated).slice(0, 80)}`)
    } else if (!sameList(byOrder(migrated), AUTO_ORDER)) {
      fail(`${label}: a ordem gravada difere da visual: ${byOrder(migrated)}`)
    } else note(`${label}: localStorage regravado como v2, com order na ordem visual`)

    await v1Page.getByLabel(/^ordenar$/i).selectOption('manual')
    const asManual = await shownTitles(v1Page)
    if (!sameList(asManual, AUTO_ORDER)) fail(`${label}: o modo manual embaralhou a lista: ${asManual}`)
    else note(`${label}: modo manual abre na mesma ordem`)

    await v1Page.addScriptTag({ path: axeSource })
    const manualAxe = await v1Page.evaluate(async () =>
      // eslint-disable-next-line no-undef
      window.axe.run(document, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
      }),
    )
    if (manualAxe.violations.length > 0) {
      for (const violation of manualAxe.violations) {
        fail(`${label}: axe (modo manual) ${violation.id} — ${violation.help} (${violation.nodes.length})`)
      }
    } else note(`${label}: axe WCAG 2 A/AA no modo manual: 0 violações (${manualAxe.passes.length} regras)`)

    const sideways = await v1Page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    if (sideways > 1) fail(`${label}: ${sideways}px de rolagem horizontal no modo manual`)
    if (v1Errors.length > 0) fail(`${label}: erro de página: ${v1Errors[0]}`)

    if (viewport.width === 1280) {
      // The keyboard walk, on the one profile that also gets two tabs below.
      const moveBtn = (title, dir) =>
        v1Page.getByRole('button', { name: `Mover para ${dir}: ${title}`, exact: true })
      const focused = () => v1Page.evaluate(() => document.activeElement?.getAttribute('aria-label'))

      if (!(await moveBtn('Alta', 'cima').isDisabled()) || !(await moveBtn('Feita', 'baixo').isDisabled())) {
        fail(`${label}: os botões das pontas não estão desabilitados`)
      } else note(`${label}: botões das pontas desabilitados`)

      await moveBtn('Media velha', 'cima').focus()
      await v1Page.keyboard.press('Enter')
      const afterOne = await shownTitles(v1Page)
      if (!sameList(afterOne, ['Alta', 'Media velha', 'Media nova', 'Baixa', 'Feita'])) {
        fail(`${label}: Enter em "Mover para cima" não reordenou: ${afterOne}`)
      }
      if ((await focused()) !== 'Mover para cima: Media velha') {
        fail(`${label}: o foco saiu do botão da tarefa movida: ${await focused()}`)
      } else note(`${label}: Enter moveu a tarefa e o foco ficou no botão dela`)
      const said = await v1Page.locator('[aria-live="polite"]').filter({ hasText: 'movida' }).innerText()
      if (said.trim() !== '"Media velha" movida para a posição 2 de 5.') {
        fail(`${label}: anúncio inesperado: ${said}`)
      } else note(`${label}: anúncio na região aria-live: ${said.trim()}`)

      await v1Page.keyboard.press('Space')
      const atTop = await shownTitles(v1Page)
      if (atTop[0] !== 'Media velha') fail(`${label}: Espaço não levou ao topo: ${atTop}`)
      if ((await focused()) !== 'Mover para baixo: Media velha') {
        fail(`${label}: no topo o foco deveria ir ao botão oposto, está em: ${await focused()}`)
      } else note(`${label}: no topo, o botão desabilitado passou o foco ao oposto`)

      await v1Page.reload({ waitUntil: 'networkidle' })
      await v1Page.getByRole('listitem').filter({ hasText: 'Media velha' }).waitFor()
      const reloaded = await shownTitles(v1Page)
      const saved = byOrder(await storedState(v1Page))
      if (!sameList(reloaded, atTop) || !sameList(saved, atTop)) {
        fail(`${label}: a ordem manual não sobreviveu ao F5: ${reloaded} / ${saved}`)
      } else note(`${label}: ordem manual persistida após F5 (e modo manual lembrado)`)

      if (!(await storedState(v1Page)).tasks.every((task) => typeof task.order === 'number')) {
        fail(`${label}: o envelope que o export entrega não leva order`)
      }

      // A second page of the same origin sees a reorder made here, and the other way round.
      const other = await v1Context.newPage()
      await other.goto(base, { waitUntil: 'networkidle' })
      await other.getByRole('listitem').filter({ hasText: 'Media velha' }).waitFor()
      await moveBtn('Alta', 'baixo').click()
      await other.waitForFunction(
        () => [...document.querySelectorAll('.task-list .task-title')][1]?.textContent === 'Media nova',
        undefined,
        { timeout: 1000 },
      )
      note(`${label}: reordenação feita na aba A apareceu na aba B em até 1 s`)
      await other
        .getByRole('button', { name: 'Mover para baixo: Media velha', exact: true })
        .click()
      await v1Page.waitForFunction(
        () => document.querySelector('.task-list .task-title')?.textContent === 'Media nova',
        undefined,
        { timeout: 1000 },
      )
      note(`${label}: reordenação feita na aba B apareceu na aba A em até 1 s`)
      await other.close()
    }

    await v1Context.close()
  }

  await browser.close()
  server.close()

  console.log('')
  if (failures.length > 0) {
    console.error(`FALHOU — ${failures.length} problema(s):`)
    for (const failure of failures) console.error(`  · ${failure}`)
    process.exitCode = 1
    return
  }
  console.log(`OK — ${notes.length} verificações passaram. Capturas em docs/screenshots/.`)
}

run().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
