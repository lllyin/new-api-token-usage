const fs = require('fs')
const assert = require('node:assert/strict')
const path = require('node:path')
const { chromium } = require('playwright')
const artifactDir = path.resolve(__dirname, '..', 'artifacts')
fs.mkdirSync(artifactDir, { recursive: true })
const html = fs.readFileSync(path.resolve(__dirname, '..', 'token_usage.html'), 'utf8')
const fixed = Date.parse('2026-10-13T17:00:00+08:00')
const stamp = text => Date.parse(text) / 1000
const modelIds = ['gpt-6.1-sol', 'deepseek-v4-flash', 'glm-5.3-flash']
const globalData = Array.from({ length: 7 }, (_, i) => ({ model_name: modelIds[i % 3], created_at: stamp(`2026-10-${String(i + 6).padStart(2, '0')}T18:00:00+08:00`), token_used: 100_000_000, count: 700 }))
globalData.push({ model_name: modelIds[0], created_at: stamp('2026-10-13T12:00:00+08:00'), token_used: 50_000_000, count: 332 })
globalData.push(
  { model_name: modelIds[0], created_at: stamp('2026-09-01T00:00:00+08:00'), token_used: 10_000_000, count: 10 },
  { model_name: modelIds[1], created_at: stamp('2026-09-30T23:00:00+08:00'), token_used: 20_000_000, count: 20 },
  { model_name: modelIds[0], created_at: stamp('2026-08-01T00:00:00+08:00'), token_used: 5_000_000, count: 5 },
  { model_name: modelIds[1], created_at: stamp('2026-08-31T23:00:00+08:00'), token_used: 7_000_000, count: 7 },
)
const specialModel = 'model<id>&"'
const selfData = [{ model_name: modelIds[0], created_at: stamp('2026-10-07T18:00:00+08:00'), token_used: 3439, count: 10 }, { model_name: specialModel, created_at: stamp('2026-10-13T12:00:00+08:00'), token_used: 51, count: 1 }]
const key = 'token_usage.preferences.v2'
const specialUsername = 'alice+测试&dev'
let users = Array.from({ length: 102 }, (_, i) => ({ id: i + 1, username: i === 0 ? 'test' : i === 1 ? specialUsername : `user${i + 1}`, display_name: i === 1 ? 'Alice' : '' }))
const aliceData = [{ model_name: modelIds[0], created_at: stamp('2026-10-13T12:00:00+08:00'), token_used: 24_999_999, count: 19 }, { model_name: 'tiny-model', created_at: stamp('2026-10-13T12:00:00+08:00'), token_used: 1, count: 1 }]

;(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {}) })
  const context = await browser.newContext({ viewport: { width: 1500, height: 1100 }, timezoneId: 'America/New_York' })
  const page = await context.newPage()
  const errors = []
  const requests = []
  const userPages = []
  let role = 100, refreshes = 0, failures401 = 0, failData = null, delay7 = false
  page.on('pageerror', error => errors.push(error.message))
  await page.addInitScript(({ fixed, key }) => {
    const OriginalDate = Date
    window.Date = class extends OriginalDate {
      constructor(...args) { super(...(args.length ? args : [fixed])) }
      static now() { return fixed }
    }
    if (location.search.includes('corrupt')) localStorage.setItem(key, '{invalid')
  }, { fixed, key })
  await page.route('**/*', async route => {
    const url = new URL(route.request().url())
    const json = async (data, status = 200) => {
      try { await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) }) } catch {}
    }
    if (url.pathname === '/api/user/auth/refresh') {
      refreshes++
      return json({ success: true, data: { access_token: `mock-${refreshes}`, access_expires_at: fixed / 1000 + 600, user: { id: 1, username: 'test', role } } })
    }
    if (url.pathname === '/api/user/') {
      const p = Number(url.searchParams.get('p'))
      const size = Math.min(Number(url.searchParams.get('page_size')), 100)
      userPages.push(p)
      return json({ success: true, data: { page: p, page_size: size, total: users.length, items: users.slice((p - 1) * size, p * size) } })
    }
    if (url.pathname.startsWith('/api/data')) {
      requests.push({ path: url.pathname, username: url.searchParams.get('username'), start: +url.searchParams.get('start_timestamp'), end: +url.searchParams.get('end_timestamp') })
      assert.equal(route.request().headers()['authorization'], `Bearer mock-${refreshes}`)
      if (failures401 > 0) { failures401--; return json({ success: false, message: 'expired' }, 401) }
      if (failData) return json({ success: false, message: failData })
      const range = requests.at(-1)
      if (delay7 && range.end - range.start === 7 * 86400) await new Promise(resolve => setTimeout(resolve, 150))
      const data = url.pathname === '/api/data/self' || range.username === 'test'
        ? selfData : range.username === users[1].username ? aliceData : range.username ? [] : globalData
      return json({ success: true, data: data.filter(row => row.created_at >= range.start && row.created_at <= range.end) })
    }
    return route.fulfill({ contentType: 'text/html', body: html })
  })
  const ready = async () => {
    await page.waitForFunction(() => document.getElementById('refresh').getAttribute('aria-busy') === 'false')
  }
  await page.goto('https://usage.test/token_usage.html')
  await ready()
  assert.deepEqual(errors, [])
  assert.equal(await page.locator('#scope').inputValue(), 'all')
  assert.deepEqual(userPages, [1, 2])
  assert.equal(await page.locator('#scope option').count(), 103)
  assert.equal(await page.locator('#scope option[value="self"]').count(), 0)
  assert.equal(await page.locator('#scope option[value="user:1"]').innerText(), 'test')
  assert.equal(await page.locator('#scope option[value="user:102"]').count(), 1)
  assert.equal(await page.locator('#week').innerText(), '7.50 亿')
  assert.equal(await page.locator('#today').getAttribute('title'), '50,000,000 Token')
  assert.equal(await page.locator('#requests-total').innerText(), '5,232 次请求')
  assert.equal(await page.locator('#rows tr').count(), 8)
  assert.equal(await page.locator('#rows tr').last().locator('td').first().innerText(), '2026-10-06')
  assert.equal(await page.locator('#rows tr').first().locator('td').nth(1).innerText(), '5000.00 万')
  assert.equal(await page.locator('#rows tr').first().locator('td').nth(1).getAttribute('title'), '50,000,000 Token')
  assert.equal(requests.at(-1).end - requests.at(-1).start, 7 * 86400)
  assert.equal(await page.locator('#model-count').innerText(), '3 个模型')
  assert.deepEqual(await page.locator('.model-name').allTextContents(), [modelIds[0], modelIds[1], modelIds[2]])
  assert.deepEqual(await page.locator('.model-tokens').allTextContents(), ['3.50 亿', '2.00 亿', '2.00 亿'])
  assert.deepEqual(await page.locator('.model-tokens').evaluateAll(cells => cells.map(cell => cell.title)), ['350,000,000 Token', '200,000,000 Token', '200,000,000 Token'])
  assert.equal(await page.locator('#model-toggle').isVisible(), false)
  assert.deepEqual(await page.locator('.model-percent').allTextContents(), ['46.67%', '26.67%', '26.67%'])
  await page.screenshot({ path: path.join(artifactDir, 'token-usage-desktop.png'), fullPage: true })

  // 自然月与最近时间共存；30/31 天月份分段查询，边界没有重复或遗漏。
  await page.locator('#time-mode').selectOption('month'); await ready()
  assert.equal(await page.locator('#range-filter').isVisible(), false)
  assert.equal(await page.locator('#period-filter').isVisible(), false)
  assert.equal(await page.locator('#month-filter').isVisible(), true)
  assert.equal(await page.locator('#month').inputValue(), '2026-10')
  assert.equal(await page.locator('#period-label').innerText(), '2026 年 10 月 Token')
  assert.equal(await page.locator('#today-label').innerText(), '最高单日 Token')
  assert.equal(await page.locator('#rows tr').count(), 13)
  assert.equal(requests.at(-1).start, stamp('2026-10-01T00:00:00+08:00'))
  assert.equal(requests.at(-1).end, fixed / 1000)
  let monthRequestsStart = requests.length
  await page.locator('#month').fill('2026-09'); await ready()
  let monthRequests = requests.slice(monthRequestsStart)
  assert.equal(monthRequests.length, 2)
  assert.equal(monthRequests[0].start, stamp('2026-09-01T00:00:00+08:00'))
  assert.equal(monthRequests.at(-1).end, stamp('2026-10-01T00:00:00+08:00') - 1)
  assert.equal(monthRequests[0].end + 1, monthRequests[1].start)
  assert.ok(monthRequests.every(request => request.end - request.start <= 29 * 86400))
  assert.equal(await page.locator('#week').getAttribute('title'), '30,000,000 Token')
  assert.equal(await page.locator('#today').getAttribute('title'), '20,000,000 Token')
  assert.equal(await page.locator('#today-detail').innerText(), '高峰日期 2026-09-30')
  assert.equal(await page.locator('#average').getAttribute('title'), '1,000,000 Token')
  assert.equal(await page.locator('#rows tr').count(), 30)
  await page.screenshot({ path: path.join(artifactDir, 'token-usage-month.png'), fullPage: true })
  await page.setViewportSize({ width: 390, height: 844 })
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  await page.screenshot({ path: path.join(artifactDir, 'token-usage-month-mobile.png'), fullPage: true })
  await page.setViewportSize({ width: 1500, height: 1100 })
  await page.locator('#month').fill('2024-02'); await ready()
  assert.equal(requests.at(-1).start, stamp('2024-02-01T00:00:00+08:00'))
  assert.equal(requests.at(-1).end, stamp('2024-03-01T00:00:00+08:00') - 1)
  assert.equal(await page.locator('#rows tr').count(), 29)
  monthRequestsStart = requests.length
  await page.locator('#month').fill('2026-08'); await ready()
  monthRequests = requests.slice(monthRequestsStart)
  assert.equal(monthRequests.length, 2)
  assert.equal(monthRequests[0].start, stamp('2026-08-01T00:00:00+08:00'))
  assert.equal(monthRequests.at(-1).end, stamp('2026-09-01T00:00:00+08:00') - 1)
  assert.equal(monthRequests[0].end + 1, monthRequests[1].start)
  assert.equal(await page.locator('#week').getAttribute('title'), '12,000,000 Token')
  assert.equal(await page.locator('#rows tr').count(), 31)
  await page.reload(); await ready()
  assert.equal(await page.locator('#time-mode').inputValue(), 'month')
  assert.equal(await page.locator('#month').inputValue(), '2026-08')
  await page.locator('#time-mode').selectOption('recent'); await ready()
  assert.equal(await page.locator('#range-filter').isVisible(), true)
  assert.equal(await page.locator('#period-filter').isVisible(), true)
  assert.equal(await page.locator('#month-filter').isVisible(), false)
  assert.equal(await page.locator('#range').inputValue(), '7')
  assert.equal(await page.locator('#period').inputValue(), 'rolling')
  assert.equal(await page.locator('#today-label').innerText(), '今日 Token')

  // 手动刷新、偏好恢复和自然日边界（浏览器时区与上海不同）。
  const beforeRefresh = requests.length
  await page.locator('#refresh').click(); await ready()
  assert.equal(requests.length, beforeRefresh + 1)
  await page.locator('#period').selectOption('calendar'); await ready()
  assert.equal(await page.locator('#week').innerText(), '6.50 亿')
  assert.equal(await page.locator('#rows tr').count(), 7)
  assert.equal(requests.at(-1).start, stamp('2026-10-07T00:00:00+08:00'))
  assert.equal(await page.locator('.model-tokens').first().innerText(), '2.50 亿')
  assert.equal(await page.locator('.model-percent').first().innerText(), '38.46%')
  for (const days of [1, 14, 29]) {
    await page.locator('#range').selectOption(String(days)); await ready()
    assert.equal(await page.locator('#rows tr').count(), days)
    assert.ok(requests.at(-1).end - requests.at(-1).start <= 30 * 86400)
  }
  await page.locator('#scope').selectOption('user:1'); await ready()
  assert.equal(requests.at(-1).path, '/api/data/')
  assert.equal(requests.at(-1).username, 'test')
  assert.equal(await page.locator('#week').innerText(), '3,490')
  assert.equal(await page.locator('#today').innerText(), '51')
  assert.deepEqual(await page.locator('.model-tokens').allTextContents(), ['3,439', '51'])
  assert.deepEqual(await page.locator('.model-percent').allTextContents(), ['98.54%', '1.46%'])
  assert.equal(await page.locator('.model-name').last().innerText(), specialModel)
  assert.equal(await page.locator('.model-name *').count(), 0)
  await page.reload(); await ready()
  assert.equal(await page.locator('#range').inputValue(), '29')
  assert.equal(await page.locator('#period').inputValue(), 'calendar')
  assert.equal(await page.locator('#scope').inputValue(), 'user:1')

  // 特殊字符用户名、第二页的零用量账号，以及按 ID 恢复重命名账号。
  await page.locator('#scope').selectOption('user:2'); await ready()
  assert.equal(requests.at(-1).username, specialUsername)
  assert.equal(await page.locator('#week').getAttribute('title'), '25,000,000 Token')
  assert.deepEqual(await page.locator('.model-tokens').allTextContents(), ['2500.00 万', '1'])
  assert.deepEqual(await page.locator('.model-tokens').evaluateAll(cells => cells.map(cell => cell.title)), ['24,999,999 Token', '1 Token'])
  assert.equal(await page.locator('#model-rows tr').first().isVisible(), true)
  assert.equal(await page.locator('#model-rows tr').last().isVisible(), false)
  assert.equal(await page.locator('#model-toggle').innerText(), '展开更多（其余 1 个模型）')
  await page.locator('#model-toggle').click()
  assert.equal(await page.locator('#model-rows tr').last().isVisible(), true)
  assert.equal(await page.locator('#model-toggle').getAttribute('aria-expanded'), 'true')
  await page.locator('#model-toggle').click()
  assert.equal(await page.locator('#model-rows tr').last().isVisible(), false)
  assert.equal(await page.locator('#model-toggle').getAttribute('aria-expanded'), 'false')
  assert.deepEqual(await page.locator('.model-percent').allTextContents(), ['100.00%', '<0.01%'])
  assert.match(await page.locator('#status').innerText(), /Alice（alice\+测试&dev）/)
  users[1] = { ...users[1], username: 'renamed+测试&dev' }
  await page.reload(); await ready()
  assert.equal(await page.locator('#scope').inputValue(), 'user:2')
  assert.equal(requests.at(-1).username, 'renamed+测试&dev')
  await page.locator('#scope').selectOption('user:102'); await ready()
  assert.equal(await page.locator('#week').innerText(), '0')
  assert.match(await page.locator('#status').innerText(), /暂无 Token/)
  assert.equal(await page.locator('#model-count').innerText(), '0 个模型')
  assert.equal(await page.locator('#model-rows').innerText(), '此区间暂无模型用量')
  assert.equal(await page.locator('#model-toggle').isVisible(), false)
  await page.locator('#scope').selectOption('user:1'); await ready()
  users.push({ id: 103, username: 'new_account' })
  await page.locator('#refresh').click(); await ready()
  assert.equal(await page.locator('#scope option[value="user:103"]').count(), 1)
  assert.equal(await page.locator('#scope').inputValue(), 'user:1')

  // 401 自动刷新一次，业务错误显示后可以手动重试。
  const refreshCount = refreshes
  failures401 = 1
  await page.locator('#refresh').click(); await ready()
  assert.equal(refreshes, refreshCount + 1)
  assert.equal(await page.locator('#error').innerText(), '')
  failData = 'The time range cannot exceed 1 month'
  await page.locator('#refresh').click(); await ready()
  assert.match(await page.locator('#error').innerText(), /The time range cannot exceed 1 month/)
  assert.equal(await page.locator('#week').innerText(), '—')
  assert.equal(await page.locator('.model-tokens').count(), 0)
  assert.equal(await page.locator('#model-rows').innerText(), '模型用量未加载成功')
  assert.equal(await page.locator('#model-toggle').isVisible(), false)
  failData = null
  await page.locator('#refresh').click(); await ready()
  assert.equal(await page.locator('#error').innerText(), '')

  // 较早请求不会覆盖最新筛选结果。
  await page.locator('#period').selectOption('rolling'); await ready()
  delay7 = true
  await page.locator('#range').selectOption('7')
  await page.locator('#range').selectOption('1')
  await ready()
  await page.waitForTimeout(250)
  assert.equal(await page.locator('#period-label').innerText(), '最近 1 天 Token')
  assert.equal(await page.locator('#rows tr').count(), 2)
  assert.deepEqual(await page.locator('.model-name').allTextContents(), [specialModel])
  assert.deepEqual(await page.locator('.model-percent').allTextContents(), ['100.00%'])
  assert.deepEqual(errors, [])

  // 普通用户不能选择全站；损坏的偏好恢复默认。
  role = 1
  await page.goto('https://usage.test/token_usage.html?corrupt'); await ready()
  const userPageCount = userPages.length
  assert.equal(await page.locator('#scope').inputValue(), 'user:1')
  assert.equal(await page.locator('#scope option[value="all"]').count(), 0)
  assert.equal(await page.locator('#scope option').count(), 1)
  assert.equal(requests.at(-1).path, '/api/data/self')
  assert.equal(await page.locator('#range').inputValue(), '7')
  assert.equal(await page.locator('#period').inputValue(), 'rolling')
  assert.equal(await page.locator('#time-mode').inputValue(), 'recent')
  await page.setViewportSize({ width: 390, height: 844 })
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  await page.screenshot({ path: path.join(artifactDir, 'token-usage-mobile.png'), fullPage: true })
  await page.locator('#refresh').click(); await ready()
  assert.equal(userPages.length, userPageCount)
  assert.deepEqual(errors, [])
  await browser.close()
  console.log('PASS: recent and natural-month filters, 30/31-day query boundaries, token totals and shares, account filtering, empty and error states, pagination, persistence, refresh, 401 retry, request race and mobile overflow')
})().catch(error => { console.error(error); process.exit(1) })
