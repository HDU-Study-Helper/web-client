import { useCallback, useEffect, useState, type FormEvent } from 'react'
import {
  Activity,
  ArrowLeft,
  ArrowUpRight,
  Bot,
  Database,
  Play,
  RefreshCw,
  Save,
  Search,
  Shield,
  Users,
} from 'lucide-react'
import { api } from '../api'
import { Notice } from './UI'

type AdminTab = 'agents' | 'tasks' | 'academic' | 'users'

type ProviderSettings = {
  name: string
  base_url: string
  api_protocol?: string
  default_model: string
  default_reasoning_effort?: string
  timeout_seconds: number
  max_concurrent: number
  retries: number
  has_api_key?: boolean
}

type AgentSettingsView = {
  version: number
  default_provider: string
  providers: ProviderSettings[]
  search?: { base_url?: string; has_api_key?: boolean }
}

type AgentInstanceItem = {
  id: string
  name: string
  agent_type: string
  status: string
  enabled_tools?: string[]
  model_config?: {
    provider?: string
    mode?: string
    model?: string
    parameters?: Record<string, unknown>
  }
  limits?: {
    max_concurrent?: number
    unlimited?: boolean
  }
}

type AgentRunRecord = {
  run_id: string
  status: string
  started_at?: string
  duration_ms?: number
  model_calls?: number
  tool_calls?: number
  output_corrections?: Array<{ code?: string; kind?: string }>
  usage?: { prompt_tokens?: number; completion_tokens?: number }
  error?: { code?: string; message?: string } | null
}

type AgentMemoryItem = {
  id: string
  title?: string
  summary?: string
  content?: string
  visibility?: string
  kind?: string
  updated_at?: string
}

type WorkflowSummary = {
  id: string
  name: string
  status: string
  version: number
  updated_at?: string
}

type ScheduledTask = {
  id: string
  name: string
  enabled: boolean
  running: boolean
  pending: boolean
  interval_seconds: number
  runs: number
  last_started?: string
  last_finished?: string
  last_error?: string
}

type ControlBatch = {
  id: string
  status: string
  source?: string
  created_at?: string
  updated_at?: string
}

type ControlOverview = {
  mode: string
  counts?: Record<string, number>
  batches?: ControlBatch[]
}

type AdminOffering = {
  id: string
  source: string
  course_ref: string
  name: string
  teacher?: string
}

type AdminAcademicItem = {
  id: string
  source: string
  course_name: string
  kind: string
  title: string
  deadline_at?: string
  status?: string
}

type CollectionPolicy = {
  version: number
  excluded?: Array<{ course_ref: string; source?: string; course_name?: string }>
}

type AdminUser = {
  id: string
  username: string
  display_name: string
  role: 'admin' | 'user'
  disabled: boolean
  created_at?: string
}

function fmtTime(iso?: string) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  })
}

function fmtDur(ms?: number) {
  if (!ms) return '0ms'
  if (ms < 1000) return `${ms}ms`
  return `${(ms / 1000).toFixed(1)}s`
}

const legacyLinks = [
  { href: '/admin', label: '用户页' },
  { href: '/admin/agents', label: 'Agent页' },
  { href: '/admin/tasks', label: '任务页' },
  { href: '/admin/academic', label: '归档页' },
  { href: '/admin/chat', label: '对话调试' },
]

export default function AdminConsole({
  currentUserId,
  headingRef,
  onBack,
}: {
  currentUserId: string
  headingRef: (el: HTMLHeadingElement | null) => void
  onBack: () => void
}) {
  const [tab, setTab] = useState<AdminTab>('agents')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ tone: 'info' | 'error'; text: string } | null>(null)

  // Agents & settings state
  const [settings, setSettings] = useState<AgentSettingsView | null>(null)
  const [agents, setAgents] = useState<AgentInstanceItem[]>([])
  const [workflows, setWorkflows] = useState<WorkflowSummary[]>([])
  const [selectedAgentId, setSelectedAgentId] = useState<string>('')
  const [runs, setRuns] = useState<AgentRunRecord[]>([])
  const [memories, setMemories] = useState<AgentMemoryItem[]>([])
  const [agentSubView, setAgentSubView] = useState<'runs' | 'memories'>('runs')

  // Tasks & control state
  const [tasks, setTasks] = useState<ScheduledTask[]>([])
  const [control, setControl] = useState<ControlOverview | null>(null)

  // Academic & policy state
  const [offerings, setOfferings] = useState<AdminOffering[]>([])
  const [items, setItems] = useState<AdminAcademicItem[]>([])
  const [itemQuery, setItemQuery] = useState('')
  const [itemSource, setItemSource] = useState('')
  const [policy, setPolicy] = useState<CollectionPolicy | null>(null)
  const [excludedRefs, setExcludedRefs] = useState<Set<string>>(new Set())

  // Users state
  const [users, setUsers] = useState<AdminUser[]>([])
  const [newUsername, setNewUsername] = useState('')
  const [newDisplay, setNewDisplay] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [newRole, setNewRole] = useState<'user' | 'admin'>('user')

  const loadAgentsTab = useCallback(async () => {
    setBusy(true)
    setNotice(null)
    try {
      const [s, inst, wf] = await Promise.all([
        api<AgentSettingsView>('/agents/settings'),
        api<{ items?: AgentInstanceItem[] }>('/agents/instances'),
        api<{ items?: WorkflowSummary[] }>('/agents/workflows'),
      ])
      setSettings(s)
      const list = inst.items ?? []
      setAgents(list)
      setWorkflows(wf.items ?? [])
      const targetId =
        selectedAgentId && list.some((a) => a.id === selectedAgentId)
          ? selectedAgentId
          : list.find((a) => a.agent_type === 'worker')?.id || list[0]?.id || ''
      setSelectedAgentId(targetId)
      if (targetId) {
        const [r, m] = await Promise.all([
          api<{ items?: AgentRunRecord[] }>(`/agents/instances/${targetId}/runs`),
          api<{ items?: AgentMemoryItem[] }>(`/agents/instances/${targetId}/memories`),
        ])
        setRuns(r.items ?? [])
        setMemories(m.items ?? [])
      }
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof Error ? err.message : '加载智能体配置失败' })
    } finally {
      setBusy(false)
    }
  }, [selectedAgentId])

  const loadAgentDetail = useCallback(async (agentId: string) => {
    setSelectedAgentId(agentId)
    try {
      const [r, m] = await Promise.all([
        api<{ items?: AgentRunRecord[] }>(`/agents/instances/${agentId}/runs`),
        api<{ items?: AgentMemoryItem[] }>(`/agents/instances/${agentId}/memories`),
      ])
      setRuns(r.items ?? [])
      setMemories(m.items ?? [])
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof Error ? err.message : '读取运行与记忆失败' })
    }
  }, [])

  const loadTasksTab = useCallback(async () => {
    setBusy(true)
    setNotice(null)
    try {
      const [t, c] = await Promise.all([
        api<{ items?: ScheduledTask[] }>('/tasks/'),
        api<ControlOverview>('/control/').catch(() => null),
      ])
      setTasks(t.items ?? [])
      setControl(c)
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof Error ? err.message : '加载任务状态失败' })
    } finally {
      setBusy(false)
    }
  }, [])

  const loadAcademicTab = useCallback(async (search = '', source = '') => {
    setBusy(true)
    setNotice(null)
    try {
      const qs = new URLSearchParams({ limit: '30' })
      if (search.trim()) qs.set('search', search.trim())
      if (source) qs.set('source', source)
      const [offs, its, pol] = await Promise.all([
        api<{ items?: AdminOffering[] }>('/academic/offerings?limit=60'),
        api<{ items?: AdminAcademicItem[] }>(`/academic/items?${qs.toString()}`),
        api<CollectionPolicy>('/academic/collection-policy').catch(() => null),
      ])
      setOfferings(offs.items ?? [])
      setItems(its.items ?? [])
      setPolicy(pol)
      setExcludedRefs(new Set((pol?.excluded ?? []).map((x) => x.course_ref)))
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof Error ? err.message : '加载学业归档失败' })
    } finally {
      setBusy(false)
    }
  }, [])

  const loadUsersTab = useCallback(async () => {
    setBusy(true)
    setNotice(null)
    try {
      const res = await api<{ items?: AdminUser[] }>('/users?limit=50')
      setUsers(res.items ?? [])
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof Error ? err.message : '加载用户列表失败' })
    } finally {
      setBusy(false)
    }
  }, [])

  useEffect(() => {
    if (tab === 'agents') void loadAgentsTab()
    else if (tab === 'tasks') void loadTasksTab()
    else if (tab === 'academic') void loadAcademicTab(itemQuery, itemSource)
    else if (tab === 'users') void loadUsersTab()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab])

  async function saveProviderSettings() {
    if (!settings) return
    setBusy(true)
    setNotice(null)
    try {
      const saved = await api<AgentSettingsView>('/agents/settings', {
        method: 'PUT',
        body: settings,
      })
      setSettings(saved)
      setNotice({ tone: 'info', text: `模型配置已保存（v${saved.version}），加密密钥保持不变。` })
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof Error ? err.message : '保存模型配置失败' })
    } finally {
      setBusy(false)
    }
  }

  async function toggleTask(t: ScheduledTask) {
    setNotice(null)
    try {
      const updated = await api<ScheduledTask>(`/tasks/${encodeURIComponent(t.id)}`, {
        method: 'PUT',
        body: { enabled: !t.enabled, interval_seconds: t.interval_seconds || 1800 },
      })
      setTasks((prev) => prev.map((x) => (x.id === t.id ? updated : x)))
      setNotice({ tone: 'info', text: `已${updated.enabled ? '启用' : '暂停'}「${updated.name}」。` })
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof Error ? err.message : '更新任务失败' })
    }
  }

  async function triggerTask(t: ScheduledTask) {
    setNotice(null)
    try {
      await api(`/tasks/${encodeURIComponent(t.id)}/trigger`, { method: 'POST' })
      setNotice({ tone: 'info', text: `已触发「${t.name}」立即执行。` })
      await loadTasksTab()
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof Error ? err.message : '触发任务失败' })
    }
  }

  async function saveCollectionPolicy() {
    if (!policy) return
    setBusy(true)
    setNotice(null)
    try {
      const saved = await api<CollectionPolicy>('/academic/collection-policy', {
        method: 'PUT',
        body: {
          version: policy.version,
          excluded_course_refs: Array.from(excludedRefs),
        },
      })
      setPolicy(saved)
      setExcludedRefs(new Set((saved.excluded ?? []).map((x) => x.course_ref)))
      setNotice({ tone: 'info', text: `采集黑名单已保存（v${saved.version}，共屏蔽 ${saved.excluded?.length ?? 0} 门课）。` })
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof Error ? err.message : '保存采集策略失败' })
    } finally {
      setBusy(false)
    }
  }

  async function toggleUserDisabled(u: AdminUser) {
    setNotice(null)
    try {
      const updated = await api<AdminUser>(`/users/${u.id}`, {
        method: 'PUT',
        body: {
          display_name: u.display_name,
          role: u.role,
          disabled: !u.disabled,
        },
      })
      setUsers((prev) => prev.map((x) => (x.id === u.id ? updated : x)))
      setNotice({ tone: 'info', text: `用户 ${updated.username} 已${updated.disabled ? '停用' : '启用'}。` })
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof Error ? err.message : '更新用户状态失败' })
    }
  }

  async function createUser(e: FormEvent) {
    e.preventDefault()
    if (!newUsername.trim() || !newPassword.trim()) return
    setBusy(true)
    setNotice(null)
    try {
      const created = await api<AdminUser>('/users', {
        method: 'POST',
        body: {
          username: newUsername.trim(),
          display_name: newDisplay.trim() || newUsername.trim(),
          password: newPassword,
          role: newRole,
        },
      })
      setUsers((prev) => [created, ...prev])
      setNewUsername('')
      setNewDisplay('')
      setNewPassword('')
      setNotice({ tone: 'info', text: `已创建用户 ${created.username}（${created.role}）。` })
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof Error ? err.message : '创建用户失败' })
    } finally {
      setBusy(false)
    }
  }

  function refreshCurrent() {
    if (tab === 'agents') void loadAgentsTab()
    else if (tab === 'tasks') void loadTasksTab()
    else if (tab === 'academic') void loadAcademicTab(itemQuery, itemSource)
    else void loadUsersTab()
  }

  return (
    <section className="standalone-page admin-console-page">
      <header className="standalone-title admin-header">
        <div>
          <h1 ref={headingRef} className="pixel-type" tabIndex={-1}>
            管理控制台
          </h1>
          <span className="local-page-badge">统一运维 · 模型 / 调度 / 归档 / 用户</span>
        </div>
        <div className="admin-header-actions">
          <button type="button" className="button button-secondary" onClick={refreshCurrent} disabled={busy}>
            <RefreshCw size={14} className={busy ? 'spin' : ''} />
            刷新
          </button>
          <button type="button" className="button button-secondary" onClick={onBack}>
            <ArrowLeft size={14} />
            返回工作台
          </button>
        </div>
      </header>

      <div className="admin-tab-bar" role="tablist" aria-label="管理控制台分区">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'agents'}
          className={`admin-tab ${tab === 'agents' ? 'active' : ''}`}
          onClick={() => setTab('agents')}
        >
          <Bot size={15} />
          模型与智能体
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'tasks'}
          className={`admin-tab ${tab === 'tasks' ? 'active' : ''}`}
          onClick={() => setTab('tasks')}
        >
          <Activity size={15} />
          调度与批次
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'academic'}
          className={`admin-tab ${tab === 'academic' ? 'active' : ''}`}
          onClick={() => setTab('academic')}
        >
          <Database size={15} />
          学业归档与策略
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'users'}
          className={`admin-tab ${tab === 'users' ? 'active' : ''}`}
          onClick={() => setTab('users')}
        >
          <Users size={15} />
          用户管理
        </button>
      </div>

      {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}

      {tab === 'agents' && (
        <div className="admin-grid">
          <section className="study-module admin-card">
            <header className="module-heading">
              <h2><span className="module-subtitle">模型提供商配置</span></h2>
              <button type="button" className="button button-primary" onClick={saveProviderSettings} disabled={busy || !settings}>
                <Save size={14} />
                保存配置
              </button>
            </header>
            {settings ? (
              <div className="admin-provider-list">
                <div className="admin-inline-row">
                  <label>
                    默认提供商
                    <select
                      value={settings.default_provider}
                      onChange={(e) => setSettings({ ...settings, default_provider: e.target.value })}
                    >
                      {settings.providers.map((p) => (
                        <option key={p.name} value={p.name}>
                          {p.name}（{p.default_model}）
                        </option>
                      ))}
                    </select>
                  </label>
                  <span className="admin-meta-pill">配置版本 v{settings.version}</span>
                </div>
                <div className="admin-table-wrap">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>名称</th>
                        <th>默认模型</th>
                        <th>最大并发</th>
                        <th>默认思考档位</th>
                        <th>密钥</th>
                      </tr>
                    </thead>
                    <tbody>
                      {settings.providers.map((p, idx) => (
                        <tr key={p.name}>
                          <td>
                            <strong>{p.name}</strong>
                            {p.name === settings.default_provider && <span className="admin-badge ok">默认</span>}
                          </td>
                          <td><code>{p.default_model}</code></td>
                          <td>
                            <input
                              type="number"
                              min={1}
                              max={64}
                              className="admin-num-input"
                              value={p.max_concurrent}
                              onChange={(e) => {
                                const v = Math.max(1, Math.min(64, Number(e.target.value) || 1))
                                const next = settings.providers.map((item, i) =>
                                  i === idx ? { ...item, max_concurrent: v } : item,
                                )
                                setSettings({ ...settings, providers: next })
                              }}
                            />
                          </td>
                          <td>
                            <select
                              value={p.default_reasoning_effort || ''}
                              onChange={(e) => {
                                const next = settings.providers.map((item, i) =>
                                  i === idx ? { ...item, default_reasoning_effort: e.target.value } : item,
                                )
                                setSettings({ ...settings, providers: next })
                              }}
                            >
                              <option value="">默认（default）</option>
                              <option value="low">低（low）</option>
                              <option value="none">关闭（none）</option>
                              <option value="off">禁用（null）</option>
                            </select>
                          </td>
                          <td>{p.has_api_key ? <span className="admin-badge ok">已加密</span> : '未配置'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <p className="admin-empty">正在读取提供商配置…</p>
            )}
          </section>

          <section className="study-module admin-card">
            <header className="module-heading">
              <h2><span className="module-subtitle">五角色智能体实例与运行遥测</span></h2>
              <div className="admin-pill-switch">
                <button
                  type="button"
                  className={agentSubView === 'runs' ? 'active' : ''}
                  onClick={() => setAgentSubView('runs')}
                >
                  运行日志（{runs.length}）
                </button>
                <button
                  type="button"
                  className={agentSubView === 'memories' ? 'active' : ''}
                  onClick={() => setAgentSubView('memories')}
                >
                  记忆（{memories.length}）
                </button>
              </div>
            </header>
            <div className="admin-agent-chips">
              {agents.map((a) => (
                <button
                  type="button"
                  key={a.id}
                  className={`admin-agent-chip ${selectedAgentId === a.id ? 'active' : ''}`}
                  onClick={() => void loadAgentDetail(a.id)}
                >
                  <strong>{a.agent_type}</strong>
                  <span>{a.name}</span>
                  <small>
                    并发 {a.limits?.max_concurrent ?? '—'} · 工具 {a.enabled_tools?.length ?? 0}
                  </small>
                </button>
              ))}
            </div>

            {agentSubView === 'runs' ? (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>时间</th>
                      <th>Run ID</th>
                      <th>状态</th>
                      <th>耗时</th>
                      <th>轮次 / 工具</th>
                      <th>Token（入/出）</th>
                      <th>校正</th>
                    </tr>
                  </thead>
                  <tbody>
                    {runs.slice(0, 15).map((r) => (
                      <tr key={r.run_id}>
                        <td>{fmtTime(r.started_at)}</td>
                        <td><code>{r.run_id.slice(0, 10)}</code></td>
                        <td>
                          <span className={`admin-badge ${r.status === 'succeeded' ? 'ok' : r.status === 'failed' ? 'err' : ''}`}>
                            {r.status}
                          </span>
                        </td>
                        <td><strong>{fmtDur(r.duration_ms)}</strong></td>
                        <td>{r.model_calls ?? 0} / {r.tool_calls ?? 0}</td>
                        <td>{r.usage?.prompt_tokens ?? 0} / {r.usage?.completion_tokens ?? 0}</td>
                        <td>{r.output_corrections?.length ?? 0}</td>
                      </tr>
                    ))}
                    {runs.length === 0 && (
                      <tr>
                        <td colSpan={7} className="admin-empty">暂无运行记录</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="admin-memory-list">
                {memories.slice(0, 20).map((m) => (
                  <article key={m.id} className="admin-memory-item">
                    <div>
                      <strong>{m.title || m.id.slice(0, 10)}</strong>
                      <span className="admin-meta-pill">{m.visibility || 'PRI'} · {m.kind || 'BASE'}</span>
                    </div>
                    <p>{m.summary || m.content || '—'}</p>
                  </article>
                ))}
                {memories.length === 0 && <p className="admin-empty">该智能体暂无记忆条目</p>}
              </div>
            )}
          </section>

          <section className="study-module admin-card">
            <header className="module-heading">
              <h2><span className="module-subtitle">已建档课程 Workflow（{workflows.length}）</span></h2>
            </header>
            <div className="admin-workflow-grid">
              {workflows.map((w) => (
                <div key={w.id} className="admin-workflow-chip">
                  <strong>{w.name}</strong>
                  <span>v{w.version} · {w.status} · {fmtTime(w.updated_at)}</span>
                </div>
              ))}
              {workflows.length === 0 && <p className="admin-empty">暂无课程 Workflow</p>}
            </div>
          </section>
        </div>
      )}

      {tab === 'tasks' && (
        <div className="admin-grid">
          <section className="study-module admin-card">
            <header className="module-heading">
              <h2><span className="module-subtitle">后台定时采集任务</span></h2>
            </header>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>任务</th>
                    <th>状态</th>
                    <th>间隔（秒）</th>
                    <th>累计运行</th>
                    <th>上次完成</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {tasks.map((t) => (
                    <tr key={t.id}>
                      <td>
                        <strong>{t.name}</strong>
                        {t.last_error && <div className="admin-err-inline">{t.last_error}</div>}
                      </td>
                      <td>
                        <span className={`admin-badge ${t.running ? 'ok' : t.enabled ? 'ok' : ''}`}>
                          {t.running ? '运行中' : t.enabled ? '已启用' : '已暂停'}
                        </span>
                      </td>
                      <td>{t.interval_seconds}s</td>
                      <td>{t.runs}</td>
                      <td>{fmtTime(t.last_finished)}</td>
                      <td className="admin-actions-cell">
                        <button type="button" className="text-button" onClick={() => void toggleTask(t)}>
                          {t.enabled ? '暂停' : '启用'}
                        </button>
                        <button type="button" className="text-button" onClick={() => void triggerTask(t)} disabled={t.running}>
                          <Play size={13} />
                          触发
                        </button>
                      </td>
                    </tr>
                  ))}
                  {tasks.length === 0 && (
                    <tr>
                      <td colSpan={6} className="admin-empty">暂无定时任务</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className="study-module admin-card">
            <header className="module-heading">
              <h2><span className="module-subtitle">受控批处理（RunControl）</span></h2>
              {control && <span className="admin-meta-pill">模式：{control.mode}</span>}
            </header>
            {control ? (
              <>
                {control.counts && (
                  <div className="admin-counts-row">
                    {Object.entries(control.counts).map(([k, v]) => (
                      <span key={k} className="admin-meta-pill">{k}: {v}</span>
                    ))}
                  </div>
                )}
                <div className="admin-table-wrap">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>批次 ID</th>
                        <th>状态</th>
                        <th>来源</th>
                        <th>更新时间</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(control.batches ?? []).slice(0, 12).map((b) => (
                        <tr key={b.id}>
                          <td><code>{b.id.slice(0, 12)}</code></td>
                          <td><span className={`admin-badge ${b.status === 'succeeded' ? 'ok' : ''}`}>{b.status}</span></td>
                          <td>{b.source || '—'}</td>
                          <td>{fmtTime(b.updated_at || b.created_at)}</td>
                        </tr>
                      ))}
                      {(!control.batches || control.batches.length === 0) && (
                        <tr>
                          <td colSpan={4} className="admin-empty">暂无受控批次记录</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              <p className="admin-empty">受控批处理服务未启用（API_ONLY 模式）</p>
            )}
          </section>
        </div>
      )}

      {tab === 'academic' && (
        <div className="admin-grid">
          <section className="study-module admin-card">
            <header className="module-heading">
              <h2><span className="module-subtitle">学业归档检索</span></h2>
              <a className="text-button" href="/api/v1/academic/tree?format=text" target="_blank" rel="noopener noreferrer">
                导出目录树
                <ArrowUpRight size={14} />
              </a>
            </header>
            <form
              className="admin-search-row"
              onSubmit={(e) => {
                e.preventDefault()
                void loadAcademicTab(itemQuery, itemSource)
              }}
            >
              <select value={itemSource} onChange={(e) => setItemSource(e.target.value)}>
                <option value="">全部来源</option>
                <option value="chaoxing">学习通</option>
                <option value="mooc">中国大学 MOOC</option>
              </select>
              <input
                type="text"
                placeholder="按标题或关键词搜索学业事项…"
                value={itemQuery}
                onChange={(e) => setItemQuery(e.target.value)}
              />
              <button type="submit" className="button button-primary" disabled={busy}>
                <Search size={14} />
                检索
              </button>
            </form>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>来源</th>
                    <th>课程</th>
                    <th>类型</th>
                    <th>标题</th>
                    <th>截止时间</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((it) => (
                    <tr key={it.id}>
                      <td><span className="admin-meta-pill">{it.source}</span></td>
                      <td>{it.course_name}</td>
                      <td>{it.kind}</td>
                      <td>{it.title}</td>
                      <td>{fmtTime(it.deadline_at)}</td>
                    </tr>
                  ))}
                  {items.length === 0 && (
                    <tr>
                      <td colSpan={5} className="admin-empty">没有匹配的学业归档条目</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className="study-module admin-card">
            <header className="module-heading">
              <h2><span className="module-subtitle">课程采集黑名单（已屏蔽 {excludedRefs.size} 门）</span></h2>
              <button type="button" className="button button-primary" onClick={saveCollectionPolicy} disabled={busy || !policy}>
                <Save size={14} />
                保存策略
              </button>
            </header>
            <div className="admin-policy-grid">
              {offerings.map((o) => {
                const blocked = excludedRefs.has(o.course_ref)
                return (
                  <label key={o.id} className={`admin-policy-item ${blocked ? 'blocked' : ''}`}>
                    <input
                      type="checkbox"
                      checked={blocked}
                      onChange={() => {
                        setExcludedRefs((prev) => {
                          const next = new Set(prev)
                          if (next.has(o.course_ref)) next.delete(o.course_ref)
                          else next.add(o.course_ref)
                          return next
                        })
                      }}
                    />
                    <div>
                      <strong>{o.name}</strong>
                      <small>{o.source} · {o.teacher || '未知教师'}</small>
                    </div>
                  </label>
                )
              })}
            </div>
          </section>
        </div>
      )}

      {tab === 'users' && (
        <div className="admin-grid">
          <section className="study-module admin-card">
            <header className="module-heading">
              <h2><span className="module-subtitle">新建账号</span></h2>
            </header>
            <form className="admin-user-form" onSubmit={createUser}>
              <input
                type="text"
                placeholder="用户名"
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                required
              />
              <input
                type="text"
                placeholder="显示名称"
                value={newDisplay}
                onChange={(e) => setNewDisplay(e.target.value)}
              />
              <input
                type="password"
                placeholder="初始密码（至少 8 位）"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
              />
              <select value={newRole} onChange={(e) => setNewRole(e.target.value as 'user' | 'admin')}>
                <option value="user">普通学生</option>
                <option value="admin">管理员</option>
              </select>
              <button type="submit" className="button button-primary" disabled={busy}>
                创建用户
              </button>
            </form>
          </section>

          <section className="study-module admin-card">
            <header className="module-heading">
              <h2><span className="module-subtitle">系统用户列表（{users.length}）</span></h2>
            </header>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>用户名</th>
                    <th>显示名</th>
                    <th>角色</th>
                    <th>状态</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td><strong>{u.username}</strong></td>
                      <td>{u.display_name}</td>
                      <td><span className="admin-meta-pill">{u.role}</span></td>
                      <td>
                        <span className={`admin-badge ${u.disabled ? 'err' : 'ok'}`}>
                          {u.disabled ? '已停用' : '正常'}
                        </span>
                      </td>
                      <td>
                        {u.id === currentUserId ? (
                          <span className="admin-empty">当前账号</span>
                        ) : (
                          <button type="button" className="text-button" onClick={() => void toggleUserDisabled(u)}>
                            {u.disabled ? '启用' : '停用'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      <footer className="admin-legacy-footer">
        <span>
          <Shield size={13} /> 保留独立旧版页入口：
        </span>
        {legacyLinks.map((l) => (
          <a key={l.href} href={l.href} target="_blank" rel="noopener noreferrer">
            {l.label}
          </a>
        ))}
      </footer>
    </section>
  )
}
