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
  await expect(page.getByRole('button', { name: '查看真实课程详情' })).toHaveCount(1)
  await expect(page.getByText('停采班的教师')).toHaveCount(0)
  await page.getByRole('button', { name: '查看真实课程详情' }).click()
  await expect(page.getByRole('button', { name: /真实课程资料/ })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '打开学习助手' }).click()
  await page.getByLabel('向学习助手提问').fill('查一下课程')
  await page.getByRole('button', { name: '发送消息' }).click()
  await expect(page.getByText('对话里的追问')).toBeVisible()
  await page.reload()
  await page.getByRole('button', { name: '打开学习助手' }).click()
  await page.getByRole('button', { name: '选周五' }).click()
  await expect(page.getByText('已接续原任务。')).toBeVisible()
  expect(
    calls.find((call) => call.path === '/chat/threads/live-thread/answers')?.body,
  ).toMatchObject({ question_id: 'chat-q', message: '选周五' })
  expect(calls.filter((call) => call.path.endsWith('/messages'))).toHaveLength(1)
  await page.getByRole('button', { name: '关闭学习助手' }).click()
  await page.getByRole('button', { name: '我的', exact: true }).click()
  await page.getByRole('button', { name: /真实通知/ }).click()
  await expect(page.getByText('通知正文')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: /后台确认问题/ }).click()
  await page.getByRole('button', { name: '认识这条通知' }).click()
  await expect
    .poll(() => calls.find((call) => call.path === '/chat/silent-questions/silent-q/answers')?.body)
    .toMatchObject({ source_key: 'source-q', answer: 'yes' })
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

  // 2. Create a schedule on the Schedule page
  await page.getByRole('button', { name: '日程', exact: true }).click()
  await page.getByRole('button', { name: '新增日程' }).click()
  await page.getByLabel('日程标题').fill('晚间复习高数')
  await page.getByRole('button', { name: '保存日程' }).click()
  await expect(page.getByRole('button', { name: '晚间复习高数' })).toBeVisible()

  // 3. Chat displays bold text, structured card, and collapsible execution trace
  await page.getByRole('button', { name: '打开学习助手' }).click()
  await page.getByLabel('向学习助手提问').fill('查一下数分作业')
  await page.getByRole('button', { name: '发送消息' }).click()
  await expect(page.locator('.message-body strong', { hasText: '第三章作业' })).toBeVisible()
  await expect(page.getByText('第三章第一次作业')).toBeVisible()
  await expect(page.getByText(/执行轨迹 · 2 步/)).toBeVisible()
  await page.getByText(/执行轨迹 · 2 步/).click()
  await expect(page.getByText('课程执行助手 · 工科数分：查询课程归档记录')).toBeVisible()
})

test('admin sees unified Admin Console with agents, tasks, academic policy, and users tabs', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'haa:setup:v1:live-admin',
      JSON.stringify({ version: 1, completed: true, academicYear: 2026, term: 1 }),
    )
  })

  let providerVersion = 25
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const path = url.pathname.replace('/api/v1', '')
    const method = req.method()
    const body = req.postDataJSON()
    const json = (data: unknown, status = 200) => route.fulfill({ status, json: data })

    if (path === '/auth/me')
      return json({ id: 'live-admin', username: 'admin', display_name: '系统管理员', role: 'admin' })
    if (path === '/schedules') return json({ items: [], next_offset: 0 })
    if (path === '/academic/collection-policy' && method === 'GET')
      return json({ version: 2, excluded: [{ course_ref: 'cx:blocked', source: 'chaoxing', course_name: '屏蔽测试课' }] })
    if (path === '/academic/collection-policy' && method === 'PUT')
      return json({ version: 3, excluded: (body.excluded_course_refs || []).map((r: string) => ({ course_ref: r })) })
    if (path === '/academic/offerings')
      return json({ items: [{ id: 'o1', source: 'mooc', course_ref: 'mooc:ai', name: '人工智能与数字科技', teacher: '林菲' }] })
    if (path === '/academic/items')
      return json({ items: [{ id: 'i1', source: 'mooc', course_name: '人工智能与数字科技', kind: 'assignment', title: '第1章单元测试', deadline_at: '2026-12-25T15:30:00Z' }] })
    if (path === '/chat/todos') return json({ items: [] })
    if (path === '/chat/notices') return json({ items: [], next_offset: 0 })
    if (path === '/chat/silent-questions') return json({ items: [] })
    if (path === '/agents/settings' && method === 'GET')
      return json({
        version: providerVersion,
        default_provider: 'qwen-maas',
        providers: [{ name: 'qwen-maas', base_url: 'https://example.invalid', default_model: 'qwen3.7-flash', timeout_seconds: 240, max_concurrent: 16, retries: 2, has_api_key: true }],
      })
    if (path === '/agents/settings' && method === 'PUT') {
      providerVersion += 1
      return json({ ...body, version: providerVersion })
    }
    if (path === '/agents/instances')
      return json({ items: [{ id: 'ag-worker', name: 'Worker', agent_type: 'worker', status: 'enabled', enabled_tools: ['data_query'], limits: { max_concurrent: 16 } }] })
    if (path === '/agents/workflows')
      return json({ items: [{ id: 'wf-1', name: '人工智能与数字科技课程跟踪', status: 'active', version: 2 }] })
    if (path === '/agents/instances/ag-worker/runs')
      return json({ items: [{ run_id: 'run-abcdef1234', status: 'succeeded', duration_ms: 9840, model_calls: 2, tool_calls: 0, usage: { prompt_tokens: 39017, completion_tokens: 1191 }, output_corrections: [] }] })
    if (path === '/agents/instances/ag-worker/memories')
      return json({ items: [{ id: 'm1', title: '课程考核说明', summary: '11 项单元测试 12 月 25 日截止', visibility: 'PRI', kind: 'BASE' }] })
    if (path === '/tasks/')
      return json({ items: [{ id: 'sync-all', name: '全平台学业同步', enabled: true, running: false, pending: false, interval_seconds: 1800, runs: 12 }] })
    if (path === '/control/')
      return json({ mode: 'controlled', counts: { succeeded: 5 }, batches: [{ id: 'batch-1234567890', status: 'succeeded', source: 'chaoxing' }] })
    if (path === '/users' && method === 'GET')
      return json({ items: [{ id: 'live-admin', username: 'admin', display_name: '系统管理员', role: 'admin', disabled: false }, { id: 'stu-1', username: 'test', display_name: '测试学生', role: 'user', disabled: false }] })
    throw new Error(`Unexpected API ${method} ${path}`)
  })

  await page.goto('/')
  await page.getByRole('button', { name: '管理', exact: true }).click()
  await expect(page.getByRole('heading', { name: '管理控制台' })).toBeVisible()
  await expect(page.getByText('qwen3.7-flash', { exact: true })).toBeVisible()
  await expect(page.getByText('9.8s')).toBeVisible()
  await expect(page.getByText('人工智能与数字科技课程跟踪')).toBeVisible()

  await page.getByRole('tab', { name: '调度与批次' }).click()
  await expect(page.getByText('全平台学业同步')).toBeVisible()

  await page.getByRole('tab', { name: '学业归档与策略' }).click()
  await expect(page.getByText('第1章单元测试')).toBeVisible()

  await page.getByRole('tab', { name: '用户管理' }).click()
  await expect(page.getByText('测试学生')).toBeVisible()
})
