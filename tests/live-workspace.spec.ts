import { test, expect } from '@playwright/test'

test('signed-in workspace reads real endpoints and keeps ChA and ChB replies separate', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'haa:setup:v1:real-user',
      JSON.stringify({ version: 1, completed: true, academicYear: 2026, term: 1 }),
    )
  })
  const calls: Array<{ path: string; method: string; body: any }> = []
  const turns: Array<Record<string, unknown>> = []
  let asked = false
  let silentPending = true
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const path = url.pathname.replace('/api/v1', '')
    const method = req.method()
    const body = req.postDataJSON()
    calls.push({ path, method, body })
    const json = (data: unknown, status = 200) => route.fulfill({ status, json: data })
    if (path === '/auth/me')
      return json({ id: 'real-user', username: 'student', display_name: '联调同学', role: 'user' })
    if (path === '/schedules')
      return json({
        items: [
          {
            id: 'real-slot',
            title: '真实课表条目',
            details: '现场课堂',
            source: 'TIMETABLE',
            start_time: url.searchParams.get('from')!.replace('00:00:00', '09:00:00'),
            end_time: url.searchParams.get('from')!.replace('00:00:00', '10:00:00'),
          },
        ],
        next_offset: 1,
      })
    if (path === '/academic/collection-policy')
      return json({ version: 1, excluded: [{ offering_id: 'excluded-course', name: '真实课程' }] })
    if (path === '/academic/offerings')
      return json({
        items: [
          {
            offering_id: 'real-course',
            name: '真实课程',
            source: 'chaoxing',
            teacher: '教师甲',
            observed_at: '2026-11-22T02:00:00+08:00',
          },
          {
            offering_id: 'excluded-course',
            name: '真实课程',
            source: 'chaoxing',
            teacher: '停采班的教师',
            observed_at: '2026-11-22T02:00:00+08:00',
          },
        ],
      })
    if (path === '/academic/items')
      return json({
        items: [
          {
            item_id: 'real-item',
            title: '真实课程资料',
            kind: 'material',
            text: '资料正文',
            status: 'unknown',
          },
        ],
      })
    if (path === '/chat/todos')
      return json({
        items: [
          { id: 'real-todo', status: 'open', input: { title: '真实待办', body: '待办正文' } },
        ],
      })
    if (path === '/chat/notices')
      return json({
        items: [
          {
            id: 'real-notice',
            kind: 'notice',
            status: 'recorded',
            updated_at: '2026-11-22T02:00:00+08:00',
            input: { title: '真实通知', body: '通知正文', mode: 'silent', evidence: [] },
          },
        ],
        next_offset: 1,
      })
    if (path === '/chat/silent-questions')
      return json({
        items: silentPending
          ? [
              {
                question_id: 'silent-q',
                source_key: 'source-q',
                question: '后台确认问题',
                type: 'CHOICE',
                options: [{ id: 'yes', label: '认识这条通知' }],
              },
            ]
          : [],
      })
    if (path === '/chat/silent-questions/silent-q/answers') {
      silentPending = false
      return json({
        run_id: 'resume-silent',
        result: { status: 'COMPLETED', summary: '已处理后台问题' },
      })
    }
    if (path === '/chat/threads' && method === 'GET')
      return json({
        items: turns.length
          ? [{ thread_id: 'live-thread', created_at: '2026-11-30T10:00:00Z', updated_at: '2026-11-30T10:01:00Z', title: '查一下课程', turn_count: turns.length }]
          : [],
      })
    if (path === '/chat/threads' && method === 'POST')
      return json({ thread_id: 'live-thread' }, 201)
    if (path === '/chat/threads/live-thread')
      return json({
        turns,
        pending_questions: asked
          ? [
              {
                question_id: 'chat-q',
                question: '对话里的追问',
                type: 'CHOICE',
                options: [{ id: 'friday', label: '选周五' }],
              },
            ]
          : [],
      })
    if (path.endsWith('/messages')) {
      asked = true
      const t = {
        turn_id: 't1',
        kind: 'message',
        message: body.message,
        state: 'completed',
        output: { text: '已收到你的消息。', cards: [], interaction: null },
      }
      turns.push(t)
      return json(t)
    }
    if (path.endsWith('/answers')) {
      asked = false
      const t = {
        turn_id: 't2',
        kind: 'answer',
        message: body.message,
        question_id: body.question_id,
        state: 'completed',
        output: { text: '已接续原任务。', cards: [], interaction: null },
      }
      turns.push(t)
      return json(t)
    }
    throw new Error(`Unexpected API ${method} ${path}`)
  })
  await page.goto('/')
  await expect(page.getByRole('button', { name: '真实课表条目' })).toBeVisible()
  await expect(page.getByRole('button', { name: /真实待办/ })).toBeVisible()
  await expect(page.getByText('本地示例快照', { exact: false })).toHaveCount(0)
  await expect(page.getByText('平台课程归档')).toHaveCount(0)
  await expect(page.locator('.dashboard-docked')).toBeVisible()
  await expect(page.locator('.assistant-launcher')).toHaveCount(0)
  await expect(page.getByRole('complementary', { name: '历史对话列表' })).toBeVisible()
  await page.getByLabel('向学习助手提问').fill('查一下课程')
  await page.getByRole('button', { name: '发送消息' }).click()
  await expect(page.getByText('对话里的追问')).toBeVisible()
  await page.reload()
  await page.getByRole('button', { name: '选周五' }).click()
  await expect(page.getByText('已接续原任务。')).toBeVisible()
  expect(
    calls.find((call) => call.path === '/chat/threads/live-thread/answers')?.body,
  ).toMatchObject({ question_id: 'chat-q', message: '选周五' })
  expect(calls.filter((call) => call.path.endsWith('/messages'))).toHaveLength(1)
  await page.getByRole('button', { name: '信息', exact: true }).click()
  await page.getByRole('button', { name: /真实通知/ }).click()
  await expect(page.getByText('通知正文')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByRole('button', { name: /后台确认问题/ }).click()
  await page.getByRole('button', { name: '认识这条通知' }).click()
  await expect
    .poll(() => calls.find((call) => call.path === '/chat/silent-questions/silent-q/answers')?.body)
    .toMatchObject({ source_key: 'source-q', answer: 'yes' })
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByRole('tab', { name: /平台课程/ }).click()
  await expect(page.getByRole('button', { name: '查看真实课程详情' })).toHaveCount(1)
  await expect(page.getByText('停采班的教师')).toHaveCount(0)
  await page.getByRole('button', { name: '查看真实课程详情' }).click()
  await expect(page.getByRole('button', { name: /真实课程资料/ })).toBeVisible()
})

test('demo view remains separate and never requests live workspace data', async ({ page }) => {
  const calls: string[] = []
  await page.route('**/api/v1/**', (route) => {
    calls.push(route.request().url())
    return route.fulfill({ status: 500, json: {} })
  })
  await page.goto('/?demo=1')
  await expect(page.getByText('本地示例快照', { exact: false })).toBeVisible()
  expect(calls).toEqual([])
})

test('live workspace supports execution trace, chat cards, todo completion, and schedule CRUD', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'haa:setup:v1:live-u2',
      JSON.stringify({ version: 1, completed: true, academicYear: 2026, term: 1 }),
    )
  })
  let todoStatus: 'open' | 'complete' = 'open'
  let oldThreadDeleted = false
  let schedules = [
    {
      id: 'slot-1',
      title: '高数课',
      details: '教一 101',
      source: 'TIMETABLE',
      event_status: 'INCOMPLETE',
      academic_year: 2026,
      term: 1,
      teaching_week: 11,
      start_time: '2026-11-29T09:00:00+08:00',
      end_time: '2026-11-29T10:30:00+08:00',
    },
  ]
  const turns: Array<Record<string, unknown>> = []
  const sampleTrace = {
    turn_id: 't-trace-1',
    active: false,
    started_at: '2026-11-29T13:00:00Z',
    elapsed_ms: 4200,
    steps: [
      {
        run_id: 'r1',
        role: 'chat',
        stage: 'model',
        label: '学习助手：分析与推理（第 1 轮）',
        model_calls: 1,
        tool_calls: 0,
        elapsed_ms: 1100,
        at: '2026-11-29T13:00:01Z',
      },
      {
        run_id: 'r2',
        role: 'worker',
        workflow: '工科数分',
        stage: 'tool data_query',
        tool: 'data_query',
        label: '课程执行助手 · 工科数分：查询课程归档记录',
        model_calls: 1,
        tool_calls: 1,
        elapsed_ms: 3400,
        at: '2026-11-29T13:00:03Z',
      },
    ],
  }

  await page.route('**/api/v1/**', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const path = url.pathname.replace('/api/v1', '')
    const method = req.method()
    const body = req.postDataJSON()
    const json = (data: unknown, status = 200) => route.fulfill({ status, json: data })
    if (path === '/auth/me')
      return json({ id: 'live-u2', username: 'stu2', display_name: '测试同学', role: 'user' })
    if (path === '/schedules' && method === 'GET') {
      const from = url.searchParams.get('from') || '2026-11-29T00:00:00+08:00'
      const day = from.slice(0, 10)
      return json({
        items: schedules.map((s) => ({
          ...s,
          start_time: s.start_time.replace(/^\d{4}-\d{2}-\d{2}/, day),
          end_time: s.end_time.replace(/^\d{4}-\d{2}-\d{2}/, day),
        })),
        next_offset: schedules.length,
      })
    }
    if (path === '/schedules' && method === 'POST') {
      const created = {
        id: 'slot-new',
        source: 'USER',
        event_status: 'INCOMPLETE',
        ...body,
      }
      schedules = [...schedules, created]
      return json(created, 201)
    }
    if (path === '/academic/collection-policy') return json({ version: 1, excluded: [] })
    if (path === '/academic/offerings') return json({ items: [] })
    if (path === '/chat/todos' && method === 'GET')
      return json({
        items: [
          { id: 'todo-1', status: todoStatus, input: { title: '第三章作业', body: '网上提交' } },
        ],
      })
    if (path === '/chat/todos/todo-1/complete' && method === 'POST') {
      todoStatus = 'complete'
      return json({ id: 'todo-1', status: 'complete', input: { title: '第三章作业', body: '网上提交' } })
    }
    if (path === '/chat/notices') return json({ items: [], next_offset: 0 })
    if (path === '/chat/silent-questions') return json({ items: [] })
    if (path === '/chat/threads' && method === 'GET')
      return json({
        items: oldThreadDeleted
          ? []
          : [{ thread_id: 'th-old', created_at: '2026-11-28T09:00:00Z', updated_at: '2026-11-28T09:05:00Z', title: '上周复习计划', turn_count: 2 }],
      })
    if (path === '/chat/threads/th-old' && method === 'DELETE') {
      oldThreadDeleted = true
      return route.fulfill({ status: 204, body: '' })
    }
    if (path === '/chat/threads/th-old' && method === 'GET')
      return json({ turns: [], pending_questions: [] })
    if (path === '/chat/threads' && method === 'POST')
      return json({ thread_id: 'th-trace' }, 201)
    if (path === '/chat/threads/th-trace' && method === 'GET')
      return json({ turns, pending_questions: [], turn_traces: { 't-trace-1': sampleTrace } })
    if (path === '/chat/threads/th-trace/messages' && method === 'POST') {
      const t = {
        turn_id: 't-trace-1',
        kind: 'message',
        message: body.message,
        state: 'completed',
        output: {
          text: '已查到 **第三章作业** 将在今晚截止。',
          cards: [{ type: 'TASK', title: '第三章第一次作业', due_at: '2026-11-29 23:59', summary: '请在学习通提交' }],
          interaction: null,
        },
        trace: sampleTrace,
      }
      turns.push(t)
      return json(t)
    }
    throw new Error(`Unexpected API ${method} ${path}`)
  })

  await page.goto('/')
  // 1. Mark todo complete
  await page.getByRole('button', { name: /第三章作业/ }).click()
  await page.getByRole('button', { name: '标记为已完成' }).click()
  await expect(page.getByText('暂无未完成的公开待办。')).toBeVisible()

  // 2. Create a schedule on the Info page & inspect completed todo column
  await page.getByRole('button', { name: '信息', exact: true }).click()
  await page.getByRole('button', { name: '新增日程' }).click()
  await page.getByLabel('日程标题').fill('晚间复习高数')
  await page.getByRole('button', { name: '保存日程' }).click()
  await expect(page.getByRole('button', { name: '晚间复习高数' })).toBeVisible()
  await page.getByRole('button', { name: /已完成/ }).click()
  await expect(page.getByRole('button', { name: /第三章作业/ })).toBeVisible()

  // 3. Return to Home docked chat and verify thread history, delete thread, bold text, structured card, and trace
  await page.getByRole('button', { name: '主页', exact: true }).click()
  await expect(page.getByText('上周复习计划')).toBeVisible()
  await page.getByRole('button', { name: '删除对话 上周复习计划' }).click()
  await page.getByRole('button', { name: '确认删除' }).click()
  await expect(page.getByText('上周复习计划')).toHaveCount(0)
  await page.getByRole('button', { name: '新对话' }).click()
  await page.getByLabel('向学习助手提问').fill('查一下数分作业')
  await page.getByRole('button', { name: '发送消息' }).click()
  await expect(page.locator('.message-body strong', { hasText: '第三章作业' })).toBeVisible()
  await expect(page.getByText('第三章第一次作业')).toBeVisible()
  await expect(page.getByText(/执行轨迹 · 2 步/)).toBeVisible()
  await page.getByText(/执行轨迹 · 2 步/).click()
  await expect(page.getByText('课程执行助手 · 工科数分：查询课程归档记录')).toBeVisible()
})

test('admin workspace keeps frontend student-only and links to standalone /admin console', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'haa:setup:v1:live-admin',
      JSON.stringify({ version: 1, completed: true, academicYear: 2026, term: 1 }),
    )
  })

  await page.route('**/api/v1/**', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const path = url.pathname.replace('/api/v1', '')
    const json = (data: unknown, status = 200) => route.fulfill({ status, json: data })

    if (path === '/auth/me')
      return json({ id: 'live-admin', username: 'admin', display_name: '系统管理员', role: 'admin' })
    if (path === '/schedules') return json({ items: [], next_offset: 0 })
    if (path === '/academic/collection-policy') return json({ version: 1, excluded: [] })
    if (path === '/academic/offerings') return json({ items: [] })
    if (path === '/chat/todos') return json({ items: [] })
    if (path === '/chat/notices') return json({ items: [], next_offset: 0 })
    if (path === '/chat/silent-questions') return json({ items: [] })
    if (path === '/chat/threads' && req.method() === 'GET') return json({ items: [] })
    throw new Error(`Unexpected API ${req.method()} ${path}`)
  })

  await page.goto('/')
  await expect(page.getByRole('button', { name: '管理', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: '我的', exact: true }).click()
  const adminLink = page.getByRole('link', { name: /进入 \/admin/ })
  await expect(adminLink).toBeVisible()
  await expect(adminLink).toHaveAttribute('href', '/admin')
})
