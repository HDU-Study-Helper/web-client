import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  Bell,
  BookOpen,
  CalendarDays,
  CheckCheck,
  CircleAlert,
  ClipboardCheck,
  Clock3,
  CornerDownLeft,
  Eraser,
  House,
  Inbox,
  Layers3,
  LayoutGrid,
  LogOut,
  MessageSquare,
  MessageSquarePlus,
  PanelLeft,
  Plus,
  RefreshCw,
  Send,
  Settings2,
  Shield,
  Target,
  Trash2,
  TrendingUp,
  UserRound,
} from 'lucide-react'
import type { User } from '../types'
import {
  academicSnapshot,
  brief,
  chatCopy,
  courses,
  mockReply,
  schedule,
  suggestedQuestions,
  type MockCourse,
} from '../data/mock'
import PixelComputer from './PixelComputer'
import NotificationPreview from './NotificationPreview'
import LiveNotifications from './LiveNotifications'
import ScheduleDatePicker, { monthWindow } from './ScheduleDatePicker'
import { CreateScheduleModal, LiveOfferingDetail, ResourceState, ScheduleDetail, TodoDetail } from './LiveDetails'
import {
  ChatCardList,
  FormattedMessageText,
  LiveTracePanel,
  MessageTraceToggle,
} from './LiveChatWidgets'
import { LiveCourses, LiveScheduleList, LiveToday, LiveTodos } from './LiveWorkspacePanels'
import {
  dateKey,
  dateLabel,
  schedulesOn,
  useScheduleRange,
  useWorkspaceData,
  type Offering,
  type PublicTodo,
  type ScheduleEntry,
} from '../useWorkspaceData'
import { useLiveChat, type ChatCard, type TurnTrace } from '../useLiveChat'
import { loadDraft } from '../setup'
import { Brand, Modal, Notice, type ModalHandle } from './UI'

type Page = 'home' | 'schedule' | 'profile'
type Message = {
  id: number | string
  role: 'user' | 'assistant'
  text: string
  sources?: string[]
  cards?: ChatCard[]
  trace?: TurnTrace
}
type DemoThread = {
  id: string
  title: string
  updatedAt: string
  messages: Message[]
}
function formatThreadTime(iso?: string): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  const hh = String(d.getHours()).padStart(2, '0')
  const mi = String(d.getMinutes()).padStart(2, '0')
  return `${mm}-${dd} ${hh}:${mi}`
}
const questionIcons = { calendar: CalendarDays, book: BookOpen, trend: TrendingUp, target: Target }
const liveQuestions = [
  { id: 'todos', icon: 'calendar', text: '有哪些未完成待办？', prompt: '请查看我的公开待办，只列出已记录的未完成事项。' },
  { id: 'schedule', icon: 'trend', text: '今明两天有什么安排？', prompt: '请查看我今天和明天的日程安排，告诉我需要注意的时间点。' },
  { id: 'homework', icon: 'target', text: '核查近期课程作业', prompt: '请结合我已记录的课程与待办，梳理近期即将截止的作业与任务。' },
  { id: 'explain', icon: 'book', text: '解释一个概念', prompt: '请用日常生活中的例子解释定积分，不要改动我的数据。' },
]
const navigation = [
  { id: 'home', label: '主页', icon: House },
  { id: 'schedule', label: '信息', icon: Inbox },
  { id: 'profile', label: '我的', icon: UserRound },
] as const

function Module({
  title,
  children,
  className = '',
  action,
}: {
  title: string
  children: ReactNode
  className?: string
  action?: ReactNode
}) {
  return (
    <section className={`study-module ${className}`}>
      <header className="module-heading">
        <h2>
          <span className="module-subtitle">{title}</span>
        </h2>
        {action}
      </header>
      {children}
    </section>
  )
}

function ScheduleList({ detailed = false }: { detailed?: boolean }) {
  return (
    <ol className={`schedule-list ${detailed ? 'detailed' : ''}`}>
      {schedule.map((item, i) => (
        <li key={item.id} className={i === 0 ? 'next-class' : ''}>
          <span className="timeline-dot" />
          <time dateTime={`${academicSnapshot.date}T${item.start}:00+08:00`}>
            {item.start}
            <span> — </span>
            {item.end}
          </time>
          <div>
            <strong>{item.name}</strong>
            {detailed && <p>{item.location}</p>}
          </div>
          {detailed && <span className="schedule-type">{item.type}</span>}
        </li>
      ))}
    </ol>
  )
}

export default function Workspace({
  user,
  preview = false,
  onLogout,
  onSettings,
}: {
  user: User
  preview?: boolean
  onLogout: () => Promise<void>
  onSettings: () => void
}) {
  const timelineFull = new URLSearchParams(window.location.search).get('show') === 'tlfull'
  const [page, setPage] = useState<Page>(() => timelineFull ? 'schedule' : 'home')
  const [pageAnnouncement, setPageAnnouncement] = useState('')
  const pageHeadingRefs = useRef<Partial<Record<Page, HTMLHeadingElement | null>>>({})
  const previousPage = useRef<Page>('home')
  const navigationVersion = useRef(0)
  const [clock, setClock] = useState(() => new Date())
  const [course, setCourse] = useState<MockCourse>()
  const [demoThreads, setDemoThreads] = useState<DemoThread[]>(() => [
    { id: 'demo-1', title: '当前对话', updatedAt: new Date().toISOString(), messages: [] },
  ])
  const [activeDemoId, setActiveDemoId] = useState('demo-1')
  const [historyOpen, setHistoryOpen] = useState(() => !window.matchMedia('(max-width: 1180px)').matches)
  const [input, setInput] = useState('')
  const [demoReplying, setReplying] = useState(false)
  const [revision, setRevision] = useState(0)
  const [offering, setOffering] = useState<Offering>()
  const [infoRightTab, setInfoRightTab] = useState<'inbox' | 'courses'>('inbox')
  const [todoFilter, setTodoFilter] = useState<'open' | 'complete' | 'all'>('open')
  const [selectedTodo, setSelectedTodo] = useState<PublicTodo>()
  const [selectedSchedule, setSelectedSchedule] = useState<ScheduleEntry>()
  const [creatingSchedule, setCreatingSchedule] = useState(false)
  const [queuedPrompt, setQueuedPrompt] = useState('')
  const [choiceText, setChoiceText] = useState<Record<string, string>>({})
  const refreshWorkspace = useCallback(() => setRevision(n => n + 1), [])
  const today = dateKey(clock)
  const effectiveToday = preview ? academicSnapshot.date : today
  const [selectedDate, setSelectedDate] = useState(() => (preview ? academicSnapshot.date : dateKey(new Date())))
  const [calMonth, setCalMonth] = useState(() => {
    const [y, m] = (preview ? academicSnapshot.date : dateKey(new Date())).split('-').map(Number)
    return { year: y || 2026, month: m || 1 }
  })
  const handleCalMonthChange = useCallback((year: number, month: number) => {
    setCalMonth((prev) => (prev.year === year && prev.month === month ? prev : { year, month }))
  }, [])
  const live = useWorkspaceData(!preview, today, revision)
  const calWin = monthWindow(calMonth.year, calMonth.month)
  const monthSchedules = useScheduleRange(
    !preview && page === 'schedule',
    calWin.from,
    calWin.to,
    revision,
  )
  const mergedSchedules: ScheduleEntry[] | undefined =
    live.schedules.data || monthSchedules.data
      ? Array.from(
          new Map(
            [...(monthSchedules.data ?? []), ...(live.schedules.data ?? [])].map((s) => [s.id, s]),
          ).values(),
        )
      : undefined
  const scheduleResource = {
    data: mergedSchedules,
    loading: live.schedules.loading && monthSchedules.loading,
    error: live.schedules.error || monthSchedules.error,
    reload: () => {
      live.schedules.reload()
      monthSchedules.reload()
    },
  }
  const countSchedulesOn = useCallback(
    (day: string) => {
      if (preview) return day === academicSnapshot.date ? schedule.length : 0
      return schedulesOn(mergedSchedules, day).length
    },
    [preview, mergedSchedules],
  )
  const selectedDayItems = preview ? [] : schedulesOn(mergedSchedules, selectedDate)
  const chat = useLiveChat(user.id, !preview, page === 'home', refreshWorkspace)
  const activeDemoThread = demoThreads.find((t) => t.id === activeDemoId) ?? demoThreads[0]
  const messages: Message[] = preview ? (activeDemoThread?.messages ?? []) : chat.messages
  const replying = preview ? demoReplying : chat.busy
  const draft = loadDraft(user.id)
  const term = preview ? academicSnapshot.semester : draft.monday ? `${draft.academicYear} 学年 · 第 ${draft.term} 学期` : '学期未在本机设置'
  const metric = (value: number | undefined) => value === undefined ? '—' : String(value).padStart(2, '0')
  const [notice, setNotice] = useState('')
  const [reminders, setReminders] = useState(true)
  const [confirmClear, setConfirmClear] = useState(false)
  const [deletingThread, setDeletingThread] = useState<{ id: string; title: string } | null>(null)
  const courseDescriptionId = useId()
  const clearDescriptionId = useId()
  const deleteThreadDescriptionId = useId()
  const courseModalRef = useRef<ModalHandle>(null)
  const clearModalRef = useRef<ModalHandle>(null)
  const deleteThreadModalRef = useRef<ModalHandle>(null)
  const courseActionRef = useRef<HTMLButtonElement>(null)
  const keepChatRef = useRef<HTMLButtonElement>(null)
  const cancelDeleteThreadRef = useRef<HTMLButtonElement>(null)
  const focusNewChat = useRef(false)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    if (!confirmClear && focusNewChat.current) {
      focusNewChat.current = false
      inputRef.current?.focus()
    }
  }, [confirmClear])
  const conversationRef = useRef<HTMLDivElement>(null)
  const replyTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const pendingReply = useRef(false)
  const nextId = useRef(0)
  const name = user.display_name || user.username
  const hours = Number(
    new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      timeZone: 'Asia/Shanghai',
      hourCycle: 'h23',
    }).format(clock),
  )
  const greeting = hours < 12 ? '早上好' : hours < 18 ? '下午好' : '晚上好'
  const date = new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'long',
    timeZone: 'Asia/Shanghai',
  }).format(clock)
  const time = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Shanghai',
  }).format(clock)
  useEffect(() => {
    const timer = setInterval(() => setClock(new Date()), 30_000)
    return () => {
      clearInterval(timer)
      clearTimeout(replyTimer.current)
    }
  }, [])
  useEffect(() => {
    if (previousPage.current === page) return
    previousPage.current = page
    window.scrollTo({ top: 0, behavior: 'instant' })
    if (page === 'home') document.getElementById('dashboard')?.scrollTo({ top: 0, behavior: 'instant' })
    pageHeadingRefs.current[page]?.focus({ preventScroll: true })
    const label = navigation.find((item) => item.id === page)?.label
    setPageAnnouncement(`已切换到${label}`)
  }, [page])
  useEffect(() => {
    const el = conversationRef.current
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
  }, [messages, replying, chat.activeTrace, page])
  useEffect(() => {
    if (!queuedPrompt || page !== 'home' || replying) return
    const prompt = queuedPrompt
    setQueuedPrompt('')
    send(prompt)
  }, [queuedPrompt, page, replying])

  function navigate(next: Page) {
    if (next === page) return
    navigationVersion.current++
    setPage(next)
  }
  function openChat() {
    if (page !== 'home') {
      navigationVersion.current++
      setPage('home')
    }
    requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }))
  }
  function send(text: string) {
    const value = text.trim()
    if (!preview) {
      if (chat.send(value)) setInput('')
      return
    }
    if (!value || pendingReply.current) return
    pendingReply.current = true
    const targetId = activeDemoThread?.id ?? 'demo-1'
    const nowIso = new Date().toISOString()
    setDemoThreads((list) =>
      list.map((t) =>
        t.id === targetId
          ? {
              ...t,
              title: t.messages.length === 0 ? value.slice(0, 24) : t.title,
              updatedAt: nowIso,
              messages: [...t.messages, { id: nextId.current++, role: 'user', text: value }],
            }
          : t,
      ),
    )
    setInput('')
    setReplying(true)
    replyTimer.current = setTimeout(() => {
      const reply = mockReply(value)
      setDemoThreads((list) =>
        list.map((t) =>
          t.id === targetId
            ? {
                ...t,
                updatedAt: new Date().toISOString(),
                messages: [...t.messages, { id: nextId.current++, role: 'assistant', ...reply }],
              }
            : t,
        ),
      )
      pendingReply.current = false
      setReplying(false)
    }, chatCopy.delay)
  }
  function submit(event: FormEvent) {
    event.preventDefault()
    send(input)
  }
  function clearChat() {
    if (!preview) {
      setConfirmClear(false)
      void chat.newThread().then(created => {
        if (created) {
          setInput('')
          setChoiceText({})
          focusNewChat.current = true
        }
      })
      return
    }
    clearTimeout(replyTimer.current)
    pendingReply.current = false
    setReplying(false)
    const id = `demo-${Date.now()}`
    setDemoThreads((list) => [{ id, title: '新对话', updatedAt: new Date().toISOString(), messages: [] }, ...list])
    setActiveDemoId(id)
    setInput('')
    focusNewChat.current = true
    setConfirmClear(false)
  }
  function requestNewChat() {
    if (!preview) {
      if (messages.length || replying) setConfirmClear(true)
      else void chat.newThread().then((created) => { if (created) inputRef.current?.focus() })
      return
    }
    if (messages.length || pendingReply.current) setConfirmClear(true)
    else inputRef.current?.focus()
  }
  function confirmDeleteThread() {
    if (!deletingThread) return
    const targetId = deletingThread.id
    setDeletingThread(null)
    if (!preview) {
      void chat.deleteThread(targetId).then((ok) => {
        if (ok && targetId === chat.activeThreadId) {
          setInput('')
          setChoiceText({})
        }
      })
      return
    }
    setDemoThreads((list) => {
      const remaining = list.filter((t) => t.id !== targetId)
      if (remaining.length === 0) {
        const fresh = { id: `demo-${Date.now()}`, title: '新对话', updatedAt: new Date().toISOString(), messages: [] }
        setActiveDemoId(fresh.id)
        return [fresh]
      }
      if (activeDemoId === targetId) setActiveDemoId(remaining[0].id)
      return remaining
    })
  }
  function askAssistant(prompt: string) {
    setOffering(undefined)
    setSelectedTodo(undefined)
    setSelectedSchedule(undefined)
    openChat()
    setQueuedPrompt(prompt)
  }
  const sampleSchedule = live.schedules.data?.[0]
  const defaultYear = sampleSchedule?.academic_year || draft.academicYear || Number(today.slice(0, 4))
  const defaultTerm = sampleSchedule?.term || draft.term || 1
  const defaultWeek = sampleSchedule?.teaching_week || 1

  const threadItems = preview
    ? demoThreads.map((t) => ({
        id: t.id,
        title: t.title || '新对话',
        updatedAt: t.updatedAt,
        count: Math.ceil(t.messages.length / 2),
      }))
    : chat.threads.map((t) => ({
        id: t.thread_id,
        title: t.title?.trim() || '新会话',
        updatedAt: t.updated_at || t.created_at,
        count: t.turn_count,
      }))
  const currentThreadId = preview ? activeDemoThread?.id : chat.activeThreadId

  const openTodoCount = preview
    ? courses.filter((c) => c.due).length
    : (live.todos.data?.filter((t) => t.status === 'open').length ?? 0)
  const doneTodoCount = preview
    ? 0
    : (live.todos.data?.filter((t) => t.status === 'complete').length ?? 0)
  const offeringCount = preview ? courses.length : (live.offerings.data?.length ?? 0)

  return (
    <div className={`study-os ${page === 'home' ? 'is-home' : ''} ${page === 'schedule' ? 'is-info' : ''} ${timelineFull ? 'show-tlfull' : ''}`}>
      <a className="skip-link" href="#workspace-content" onClick={(event) => {
        event.preventDefault()
        const content = document.getElementById('workspace-content')
        if (content) content.dataset.skipFocus = event.detail === 0 ? 'true' : 'false'
        content?.focus({ preventScroll: true })
        document.getElementById('workspace-content')?.scrollIntoView({ block: 'start' })
      }}>
        跳到主要内容
      </a>
      <header className="os-header">
        <button
          className="os-brand"
          onClick={() => navigate('home')}
          aria-label="Academic Assistant 主页"
        >
          <Brand small />
        </button>
        <nav className="os-navigation" aria-label="主导航">
          {navigation.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => navigate(id)}
              className={page === id ? 'active' : ''}
              aria-current={page === id ? 'page' : undefined}
            >
              <Icon size={19} strokeWidth={1.8} />
              <span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="os-system">
          <span className="system-state">
            <i />
            系统就绪
          </span>
        </div>
      </header>

      <div className="workspace-meta">
        <strong>
          {preview ? <>本地示例快照 · <time dateTime={academicSnapshot.date}>{academicSnapshot.date}</time></> : '当前账号 · 学业工作台'}
        </strong>
        <span>
          {term}{preview && <> <span className="meta-divider">/</span> {academicSnapshot.week}</>}
        </span>
      </div>
      <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {pageAnnouncement}
      </p>
      <main
        id="workspace-content"
        tabIndex={-1}
        onPointerDown={() => { delete document.getElementById('workspace-content')?.dataset.skipFocus }}
        onBlur={(event) => { if (event.target === event.currentTarget) delete event.currentTarget.dataset.skipFocus }}
        className={`workspace-main ${page === 'home' ? 'home-split' : page === 'schedule' ? 'info-split' : 'single-view'}`}
      >
        <section
          className="dashboard-docked"
          aria-label="学业看板区域"
          hidden={page !== 'home'}
        >
          <header className="console-heading dashboard-docked-heading">
            <span className="dashboard-heading-icon" aria-hidden="true">
              <LayoutGrid size={15} />
            </span>
            <h2 className="pixel-type">
              Study Overview <span>学业看板</span>
            </h2>
            <div className="console-heading-actions">
              {!preview && (
                <button
                  type="button"
                  className="console-head-btn"
                  onClick={refreshWorkspace}
                  aria-label="刷新工作台数据"
                  title="刷新工作台数据"
                >
                  <RefreshCw size={13} />
                  <span>刷新</span>
                </button>
              )}
              <button
                type="button"
                className="console-head-btn"
                onClick={() => navigate('schedule')}
                title="前往信息中心"
              >
                <Inbox size={13} />
                <span>信息中心</span>
              </button>
            </div>
          </header>
          <div className="dashboard-scroll dashboard-docked-body" id="dashboard" tabIndex={-1}>
            <section className="welcome-panel">
              <PixelComputer />
              <div className="welcome-copy">
                <h1
                  ref={(heading) => {
                    pageHeadingRefs.current.home = heading
                  }}
                  className="pixel-type"
                  tabIndex={-1}
                >
                  {greeting}，{name}！<span className="cursor-block" />
                </h1>
                <div className="welcome-datetime">
                  <span>当前日期 {date}</span>
                  <span className="welcome-time-divider">·</span>
                  <time dateTime={clock.toISOString()}>{time}</time>
                  <span className="welcome-time-zone">北京时间</span>
                </div>
                <p>{preview ? `示例学业概览 · ${academicSnapshot.date} 快照，与当前时钟分开` : '数据来自当前账号已保存的日程、学业归档和公开待办。'}</p>
              </div>
              <svg className="mountain-art" viewBox="0 0 300 130" aria-hidden="true">
                <defs>
                  <pattern id="halftone" width="3" height="3" patternUnits="userSpaceOnUse">
                    <circle cx="1" cy="1" r=".6" fill="#596f9a" />
                  </pattern>
                </defs>
                <path
                  d="m0 130 50-36 29 9 39-44 21 9 52-60 18 4 71 90 20-17v45Z"
                  fill="url(#halftone)"
                />
                <path d="m65 130 39-23 28 6 49-45 21 4 47-34 51 46v46Z" fill="#c5c8cc" opacity=".3" />
              </svg>
            </section>

            <Module title="学业总览" className="overview-module">
              <div className="overview-grid">
                {[
                  {
                    icon: ClipboardCheck,
                    value: preview ? academicSnapshot.pendingTasks : live.todos.data?.filter(t => t.status === 'open').length,
                    label: preview ? '示例待完成任务' : '未完成待办',
                    color: 'blue',
                  },
                  {
                    icon: CalendarDays,
                    value: preview ? academicSnapshot.scheduledClasses : live.schedules.data && schedulesOn(live.schedules.data, today).filter(t => t.source === 'TIMETABLE').length,
                    label: preview ? '示例日课程' : '今日课程',
                    color: 'sand',
                  },
                  { icon: Layers3, value: preview ? courses.length : live.offerings.data?.length, label: preview ? '示例进行中课程' : '平台开课实例', color: 'green' },
                ].map(({ icon: Icon, value, label, color }) => (
                  <div className={`stat stat-${color}`} key={label}>
                    <span className="stat-icon">
                      <Icon size={29} strokeWidth={1.5} />
                    </span>
                    <div>
                      <strong>{metric(value)}</strong>
                      <span>{label}</span>
                    </div>
                  </div>
                ))}
              </div>
            </Module>

            <div className="dashboard-middle">
              <Module
                title={preview ? "示例安排" : "今日安排"}
                className="today-module"
                action={
                  <button
                    className="module-action"
                    onClick={() => navigate('schedule')}
                    aria-label="查看完整日程"
                  >
                    <ArrowUpRight size={16} />
                  </button>
                }
              >
                {preview ? <><ScheduleList />
                <footer className="module-footnote">
                  <Clock3 size={12} /> 示例日程 · {academicSnapshot.dateLabel}
                </footer></> : <LiveToday schedules={live.schedules} today={today} onSelect={setSelectedSchedule} />}
              </Module>
              <Module
                title={preview ? "示例学业简报" : "公开待办"}
                className="brief-module"
              >
                {preview ? <><div className="brief-card">
                  <h3>
                    <CircleAlert size={17} />
                    {reminders ? brief.title : '学业提醒已暂停'}
                  </h3>
                  <p>
                    {reminders
                      ? brief.description
                      : '你可以在「我的」中重新开启提醒。'}
                  </p>
                </div>
                <button className="brief-link" onClick={() => setCourse(courses[1])}>
                  查看待办详情 <ArrowRight size={15} />
                </button>
                {reminders && <p className="brief-hint">{brief.suggestion}</p>}</> : <LiveTodos resource={live.todos} onSelect={setSelectedTodo} brief reminders={reminders} />}
              </Module>
            </div>
          </div>
        </section>

        <section
          id="assistant-chat-window"
          className={`assistant-console assistant-docked ${historyOpen ? 'history-open' : 'history-collapsed'}`}
          aria-label="Academic Assistant 对话区域"
          hidden={page !== 'home'}
        >
          <aside className="chat-history-rail" aria-label="历史对话列表" hidden={!historyOpen}>
            <div className="chat-history-header">
              <div className="chat-history-title">
                <MessageSquare size={14} />
                <span>历史对话</span>
                {threadItems.length > 0 && <em className="chat-history-badge">{threadItems.length}</em>}
              </div>
              <button
                type="button"
                className="chat-new-btn"
                onClick={requestNewChat}
                disabled={replying}
                title="开启新对话"
              >
                <MessageSquarePlus size={14} />
                <span>新对话</span>
              </button>
            </div>
            <div className="chat-history-list" role="list">
              {threadItems.length === 0 ? (
                <div className="chat-history-empty">
                  <p>暂无历史对话</p>
                  <span>发送第一条消息后自动记录</span>
                </div>
              ) : (
                threadItems.map((t) => {
                  const isCurrent = t.id === currentThreadId
                  return (
                    <div
                      key={t.id}
                      role="listitem"
                      className={`chat-thread-row ${isCurrent ? 'is-active' : ''}`}
                    >
                      <button
                        type="button"
                        className="chat-thread-item"
                        aria-current={isCurrent ? 'true' : undefined}
                        disabled={replying && !isCurrent}
                        onClick={() => {
                          if (preview) setActiveDemoId(t.id)
                          else chat.selectThread(t.id)
                        }}
                      >
                        <span className="chat-thread-title">{t.title}</span>
                        <span className="chat-thread-meta">
                          <span>{t.count > 0 ? `${t.count} 轮` : '新会话'}</span>
                          {t.updatedAt && <time>{formatThreadTime(t.updatedAt)}</time>}
                        </span>
                      </button>
                      <button
                        type="button"
                        className="chat-thread-delete"
                        aria-label={`删除对话 ${t.title}`}
                        title="删除这条对话"
                        disabled={replying && isCurrent}
                        onClick={(e) => {
                          e.stopPropagation()
                          setDeletingThread({ id: t.id, title: t.title })
                        }}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  )
                })
              )}
            </div>
          </aside>

          <div className="chat-stage">
            <header className="console-heading">
              <button
                type="button"
                className="chat-history-toggle"
                aria-label={historyOpen ? '收起历史对话栏' : '展开历史对话栏'}
                aria-expanded={historyOpen}
                onClick={() => setHistoryOpen((v) => !v)}
                title={historyOpen ? '收起历史对话栏' : '展开历史对话栏'}
              >
                <PanelLeft size={16} />
              </button>
              <h2 className="pixel-type">
                Academic Assistant <span>学习助手</span>
              </h2>
              <div className="console-heading-actions">
                {!preview && (
                  <button
                    type="button"
                    className="console-head-btn"
                    onClick={() => void chat.refresh()}
                    title="刷新当前会话"
                  >
                    <RefreshCw size={13} />
                    <span>刷新</span>
                  </button>
                )}
                <button
                  type="button"
                  className="console-head-btn"
                  disabled={(preview && !messages.length) || replying}
                  onClick={requestNewChat}
                  title="新建对话"
                >
                  <Eraser size={13} />
                  <span>{preview ? '清空并新建' : '新会话'}</span>
                </button>
              </div>
            </header>
            <div className="conversation-scroll" ref={conversationRef}>
              <div className={`assistant-onboarding ${messages.length ? 'compact' : ''}`}>
                <div className="assistant-greeting">
                  <PixelComputer happy />
                  <div className="greeting-bubble">
                    <h3 className="pixel-type">{chatCopy.welcome}</h3>
                    <p>{preview ? academicSnapshot.assistantIntro : '可以查公开待办、课程作业与近期日程，或直接让助手帮你整理学习安排。'}</p>
                  </div>
                </div>
                <div className="suggested-area">
                  <div className="suggested-heading">
                    <span className="question-mark">?</span>
                    <h3>不妨，从这里开始</h3>
                  </div>
                  <div className="suggested-grid">
                    {(preview ? suggestedQuestions : liveQuestions).map((q) => {
                      const Icon = questionIcons[q.icon as keyof typeof questionIcons]
                      return (
                        <button key={q.id} onClick={() => send(q.prompt)} disabled={replying}>
                          <Icon size={21} strokeWidth={1.7} />
                          <span>{q.text}</span>
                          <ArrowUpRight size={13} className="question-arrow" />
                        </button>
                      )
                    })}
                  </div>
                </div>
              </div>
              {messages.length > 0 && (
                <div
                  className="message-list"
                  role="log"
                  aria-label="对话消息"
                  aria-live="polite"
                  aria-relevant="additions text"
                >
                  {messages.map((m) => (
                    <article key={m.id} className={`chat-message message-${m.role}`}>
                      <div className="message-author">
                        {m.role === 'assistant' ? (
                          <>
                            <strong>Academic Assistant</strong>
                            <span className="local-label">{preview ? '本地演示' : '当前账号'}</span>
                          </>
                        ) : (
                          <>
                            <span className="user-message-avatar">
                              <UserRound size={13} />
                            </span>
                            <strong>{name}</strong>
                          </>
                        )}
                      </div>
                      <div className="message-body">
                        {m.role === 'assistant' ? <FormattedMessageText text={m.text} /> : m.text}
                      </div>
                      {!!m.cards?.length && <ChatCardList cards={m.cards} />}
                      {m.role === 'assistant' && m.trace && <MessageTraceToggle trace={m.trace} />}
                      {!!m.sources?.length && (
                        <div className="message-sources">
                          {m.sources.map((source) => (
                            <span key={source}>
                              <BookOpen size={11} />
                              {source}
                            </span>
                          ))}
                        </div>
                      )}
                    </article>
                  ))}
                  {replying && (
                    preview ? (
                      <div className="typing-indicator" role="status">
                        <span />
                        <span />
                        <span />
                        <small>正在整理思路…</small>
                      </div>
                    ) : (
                      <LiveTracePanel trace={chat.activeTrace} />
                    )
                  )}
                </div>
              )}
              {!preview && chat.error && <Notice tone="error">{chat.error}</Notice>}
              {!preview && chat.questions.map(q => <fieldset key={q.id} className="live-question">
                <legend>待回答</legend><p className="live-body">{q.text}</p>
                {q.options.length ? <div className="modal-actions">{q.options.map(op => <button key={op.id} type="button" className="button button-secondary" disabled={replying} onClick={() => chat.send(op.label, q.id)}>{op.label}</button>)}</div> : <form onSubmit={event => {event.preventDefault();if(chat.send(choiceText[q.id] || '', q.id))setChoiceText(old=>({...old,[q.id]:''}))}}>
                  <label>回答此问题<input value={choiceText[q.id] || ''} onChange={event => setChoiceText(old => ({...old,[q.id]:event.target.value}))} maxLength={2000} /></label>
                  <button type="submit" className="button button-primary" disabled={replying || !choiceText[q.id]?.trim()}>提交回答</button>
                </form>}
              </fieldset>)}
            </div>
            <div className="console-bottom">
              <div className="console-tools">
                <span>
                  <span className="status-square" /> 学习模式{' '}
                  <span className="tool-divider">/</span> {preview ? '本地演示' : '真实会话'}
                </span>
                {!preview && <button type="button" onClick={() => void chat.refresh()}>刷新记录</button>}
                <button disabled={(preview && !messages.length) || replying} onClick={requestNewChat}>
                  <Eraser size={13} />
                  {preview ? '清空并新建' : '新会话'}
                </button>
              </div>
              <form className="chat-composer" onSubmit={submit}>
                <label htmlFor="assistant-input" className="sr-only">
                  向学习助手提问
                </label>
                <textarea
                  ref={inputRef}
                  id="assistant-input"
                  rows={2}
                  maxLength={2000}
                  placeholder={preview ? chatCopy.placeholder : '想查什么，或需要课程助手帮你做什么？'}
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  onKeyDown={(event) => {
                    const mobile = window.matchMedia('(max-width: 760px)').matches
                    if (
                      !mobile &&
                      event.key === 'Enter' &&
                      !event.shiftKey &&
                      !event.nativeEvent.isComposing
                    ) {
                      event.preventDefault()
                      send(input)
                    }
                  }}
                />
                <button
                  type="submit"
                  className="send-button"
                  disabled={!input.trim() || replying}
                  aria-label="发送消息"
                >
                  <Send size={20} strokeWidth={1.7} />
                </button>
              </form>
              <div className="composer-hint composer-hint-desktop">
                <span>{preview ? chatCopy.note : chat.questions.length ? '新消息会放弃本会话当前待答问题。' : '当前账号 · 助手可查询你的课程、日程与待办'}</span>
                <span>
                  <CornerDownLeft size={11} /> Enter 发送 <span className="tool-divider">·</span>{' '}
                  Shift + Enter 换行
                </span>
              </div>
              <div className="composer-hint composer-hint-mobile">
                <span>{preview ? chatCopy.note : chat.questions.length ? '新消息会放弃本会话当前待答问题。' : '当前账号 · 助手可查询你的课程、日程与待办'}</span>
                <span>点击发送按钮发送 · 回车换行</span>
              </div>
            </div>
          </div>
        </section>

        {page === 'schedule' && (
          <>
            <h1
              ref={(heading) => { pageHeadingRefs.current.schedule = heading }}
              className="sr-only"
              tabIndex={-1}
            >信息</h1>

            {/* Column 1: Schedule Timeline */}
            <section className="info-window info-col-schedule" aria-label="日程安排">
              <header className="console-heading info-window-heading">
                <span className="dashboard-heading-icon" aria-hidden="true">
                  <CalendarDays size={15} />
                </span>
                <h2 className="pixel-type">
                  Schedule <span>日程安排</span>
                </h2>
                <div className="console-heading-actions">
                  {!preview && (
                    <button
                      type="button"
                      className="console-head-btn console-head-btn-primary"
                      onClick={() => setCreatingSchedule(true)}
                    >
                      <Plus size={13} />
                      <span>新增日程</span>
                    </button>
                  )}
                </div>
              </header>

              <div className="info-subbar info-subbar-datepicker">
                <ScheduleDatePicker
                  today={effectiveToday}
                  selectedDate={selectedDate}
                  onSelectDate={setSelectedDate}
                  countOn={countSchedulesOn}
                  onViewMonthChange={handleCalMonthChange}
                />
              </div>

              <div className="info-window-body">
                {preview ? (
                  <div className="info-timeline-wrap">
                    <Module title={`时间线 · ${dateLabel(selectedDate)}`}>
                      {selectedDate === academicSnapshot.date ? (
                        <ScheduleList detailed />
                      ) : (
                        <div className="schedule-empty">
                          <CalendarDays size={34} strokeWidth={1} />
                          <h2>这一天，还留有空白。</h2>
                          <p>当前示例没有安排，给自己留一点自由时间。</p>
                        </div>
                      )}
                    </Module>
                  </div>
                ) : (
                  <div className="info-timeline-wrap">
                    <section className="study-module">
                      <header className="module-heading">
                        <h2 className="module-subtitle">时间线 · {dateLabel(selectedDate)}</h2>
                      </header>
                      <ResourceState resource={scheduleResource} empty="所查日期范围暂无日程。" />
                      {!!selectedDayItems.length && (
                        <LiveScheduleList items={selectedDayItems} onSelect={setSelectedSchedule} />
                      )}
                      {!!mergedSchedules?.length && !selectedDayItems.length && (
                        <div className="schedule-empty">
                          <CalendarDays size={30} />
                          <p>这一天暂无日程。</p>
                        </div>
                      )}
                    </section>
                  </div>
                )}
              </div>
            </section>

            {/* Column 2: Todos */}
            <section className="info-window info-col-todos" aria-label="待办清单">
              <header className="console-heading info-window-heading">
                <span className="dashboard-heading-icon" aria-hidden="true">
                  <ClipboardCheck size={15} />
                </span>
                <h2 className="pixel-type">
                  Tasks <span>待办清单</span>
                </h2>
                <div className="console-heading-actions">
                  {!preview && (
                    <button
                      type="button"
                      className="console-head-btn"
                      onClick={refreshWorkspace}
                      title="刷新待办"
                    >
                      <RefreshCw size={13} />
                      <span>刷新</span>
                    </button>
                  )}
                </div>
              </header>

              {!preview && (
                <div className="info-subbar info-subbar-filters" role="group" aria-label="待办状态筛选">
                  {(
                    [
                      ['open', `未完成 (${openTodoCount})`],
                      ['complete', `已完成 (${doneTodoCount})`],
                      ['all', '全部'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      className={`info-tab ${todoFilter === key ? 'is-active' : ''}`}
                      aria-pressed={todoFilter === key}
                      onClick={() => setTodoFilter(key)}
                    >
                      <span>{label}</span>
                    </button>
                  ))}
                </div>
              )}

              <div className="info-window-body">
                <div className="info-todos-wrap">
                  <Module title={preview ? '示例近期截止' : '公开待办'}>
                    {preview ? (
                      <>
                        <p className="companion-note">按 {academicSnapshot.date} 示例快照排序</p>
                        {courses
                          .filter((item) => item.due)
                          .sort((a, b) => a.due.localeCompare(b.due))
                          .map((item) => (
                            <button className="companion-task" key={item.id} onClick={() => setCourse(item)}>
                              <time dateTime={item.due}>{item.due.slice(5).replace('-', '/')}</time>
                              <span>
                                <strong>{item.task}</strong>
                                <small>{item.name}</small>
                              </span>
                              <ArrowUpRight size={15} aria-hidden="true" />
                            </button>
                          ))}
                      </>
                    ) : (
                      <LiveTodos resource={live.todos} onSelect={setSelectedTodo} filter={todoFilter} />
                    )}
                  </Module>
                </div>
              </div>
            </section>

            {/* Column 3: Inbox & Courses */}
            <section className="info-window info-col-inbox" aria-label="消息与课程">
              <header className="console-heading info-window-heading">
                <span className="dashboard-heading-icon" aria-hidden="true">
                  <Bell size={15} />
                </span>
                <h2 className="pixel-type">
                  Inbox <span>消息与课程</span>
                </h2>
                <div className="console-heading-actions">
                  {!preview && (
                    <button
                      type="button"
                      className="console-head-btn"
                      onClick={refreshWorkspace}
                      title="刷新消息与课程"
                    >
                      <RefreshCw size={13} />
                      <span>刷新</span>
                    </button>
                  )}
                </div>
              </header>

              <div className="info-subbar" role="tablist" aria-label="消息与课程切换">
                <button
                  type="button"
                  role="tab"
                  aria-selected={infoRightTab === 'inbox'}
                  className={`info-tab ${infoRightTab === 'inbox' ? 'is-active' : ''}`}
                  onClick={() => setInfoRightTab('inbox')}
                >
                  <Bell size={14} />
                  <span>通知与提问</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={infoRightTab === 'courses'}
                  className={`info-tab ${infoRightTab === 'courses' ? 'is-active' : ''}`}
                  onClick={() => setInfoRightTab('courses')}
                >
                  <BookOpen size={14} />
                  <span>平台课程</span>
                  {offeringCount > 0 && <em className="info-tab-badge">{offeringCount}</em>}
                </button>
              </div>

              <div className="info-window-body">
                {infoRightTab === 'inbox' ? (
                  <div className="info-inbox-wrap">
                    {preview ? (
                      <NotificationPreview />
                    ) : (
                      <LiveNotifications revision={revision} onSettled={refreshWorkspace} />
                    )}
                  </div>
                ) : (
                  <div className="info-courses-wrap">
                    <Module title={preview ? '示例课程' : '已归档平台课程'}>
                      {preview ? (
                        <div className="course-table" role="group" aria-label="课程学习进度">
                          <div className="course-table-head">
                            <span>课程</span>
                            <span>学习进度</span>
                            <span>近期任务</span>
                          </div>
                          {courses.map((c) => (
                            <button
                              className="course-row"
                              key={c.id}
                              onClick={() => setCourse(c)}
                              aria-label={`查看${c.name}详情`}
                            >
                              <span className="course-name">
                                <span className={`course-code code-${c.color}`}>{c.code}</span>
                                <strong>{c.name}</strong>
                              </span>
                              <span className="progress-cell">
                                <b>{c.progress}%</b>
                              </span>
                              <span className="course-task">{c.due ? c.task : '暂无待交'}</span>
                            </button>
                          ))}
                        </div>
                      ) : (
                        <LiveCourses
                          resource={live.offerings}
                          expanded
                          onExpand={() => {}}
                          onSelect={setOffering}
                        />
                      )}
                    </Module>
                  </div>
                )}
              </div>
            </section>
          </>
        )}
        {page === 'profile' && (
          <section className="standalone-page profile-page">
            <header className="standalone-title">
              <h1
                ref={(heading) => { pageHeadingRefs.current.profile = heading }}
                className="pixel-type"
                tabIndex={-1}
              >我的</h1>
              <span className="local-page-badge">{preview ? `示例快照 · ${academicSnapshot.date}` : '当前账号'}</span>
            </header>
            <div className="profile-composition">
            <div className="profile-identity-column">
            <div className="profile-card">
              <span className="profile-avatar">{name.slice(0, 1).toUpperCase()}</span>
              <div>
                <h2>{name}</h2>
                <p>
                  {preview ? '工作台体验访客' : user.username} <span>·</span>{' '}
                  {term}
                </p>
              </div>
              <span className="profile-status">
                <CheckCheck size={14} />
                学习者
              </span>
            </div>
            <p className="profile-context">学期与作息保存在当前浏览器。平台连接请在设置中核对。</p>
            <div className="profile-assistant-note"><PixelComputer happy /><strong>学期有变化？</strong><p>调整课程与作息后，回到设置核对学期信息。</p><button className="text-button" onClick={onSettings}>查看学期设置 <ArrowUpRight size={14} /></button></div>
            </div>
            <div className="profile-settings-column">
            <Module title="偏好与设置">
              <div className="preference-row">
                <div>
                  <strong>学业提醒</strong>
                  <p>{preview ? "本次浏览时显示任务提醒，不会发送系统通知。" : "只控制首页待办提示，不影响通知或定时任务。"}</p>
                </div>
                <button
                  className={`toggle ${reminders ? 'on' : ''}`}
                  role="switch"
                  aria-label="学业提醒"
                  aria-checked={reminders}
                  onClick={() => setReminders(!reminders)}
                >
                  <span />
                </button>
              </div>
              <div className="preference-row">
                <div>
                  <strong>学期与平台设置</strong>
                  <p>
                    {preview
                      ? '登录后可连接你的学习平台并设置学期。'
                      : '查看或调整已保存在当前浏览器的学期设置。'}
                  </p>
                </div>
                <button className="text-button" onClick={onSettings}>
                  <Settings2 size={16} />
                  {preview ? '前往登录' : '查看设置'}
                  <ArrowUpRight size={14} />
                </button>
              </div>
              {!preview && user.role === 'admin' && (
                <div className="preference-row">
                  <div>
                    <strong>后台管理与开发者面板</strong>
                    <p>前往独立的 /admin 控制台管理平台连接、智能体模型、调度运行与学业归档。</p>
                  </div>
                  <a href="/admin" className="text-button">
                    <Shield size={16} />
                    进入 /admin
                    <ArrowUpRight size={14} />
                  </a>
                </div>
              )}
            </Module>
            {notice && <Notice tone="error">{notice}</Notice>}
            <button
              className="button button-secondary"
              onClick={() => {
                setNotice('')
                void onLogout().catch(() => setNotice('暂时无法退出，请重试。'))
              }}
            >
              <LogOut size={15} />
              {preview ? '退出本地预览' : '退出登录'}
            </button>
            </div>
            </div>
          </section>
        )}
      </main>
      {confirmClear && (
        <Modal title={preview ? "清空并新建对话？" : "开启新会话？"} closeHandleRef={clearModalRef} onClose={() => setConfirmClear(false)} descriptionId={clearDescriptionId} initialFocusRef={keepChatRef}>
          <p id={clearDescriptionId} className="modal-description">{preview ? "当前消息将被清空，正在生成的回复也会停止。保留对话可继续查看现有消息。" : "会切到一段新会话，不删除原有聊天；原任务已提交的操作不会撤销。"}</p>
          <div className="modal-actions">
            <button ref={keepChatRef} type="button" className="button button-secondary" onClick={() => clearModalRef.current?.close()}>保留对话</button>
            <button type="button" className="button button-primary" onClick={() => clearModalRef.current?.close(clearChat)}>{preview ? "确认清空并新建" : "确认新会话"}</button>
          </div>
        </Modal>
      )}
      {deletingThread && (
        <Modal
          title="删除历史对话？"
          closeHandleRef={deleteThreadModalRef}
          onClose={() => setDeletingThread(null)}
          descriptionId={deleteThreadDescriptionId}
          initialFocusRef={cancelDeleteThreadRef}
        >
          <p id={deleteThreadDescriptionId} className="modal-description">
            将永久删除「{deletingThread.title}」及其全部聊天记录；已创建的日程与待办不受影响。
          </p>
          <div className="modal-actions">
            <button
              ref={cancelDeleteThreadRef}
              type="button"
              className="button button-secondary"
              onClick={() => deleteThreadModalRef.current?.close()}
            >
              取消
            </button>
            <button
              type="button"
              className="button button-danger"
              onClick={() => deleteThreadModalRef.current?.close(confirmDeleteThread)}
            >
              确认删除
            </button>
          </div>
        </Modal>
      )}
      {offering && (
        <LiveOfferingDetail
          offering={offering}
          onClose={() => setOffering(undefined)}
          onAsk={askAssistant}
        />
      )}
      {selectedTodo && (
        <TodoDetail
          todo={selectedTodo}
          onClose={() => setSelectedTodo(undefined)}
          onChanged={refreshWorkspace}
          onAsk={askAssistant}
        />
      )}
      {selectedSchedule && (
        <ScheduleDetail
          item={selectedSchedule}
          onClose={() => setSelectedSchedule(undefined)}
          onChanged={refreshWorkspace}
          onAsk={askAssistant}
        />
      )}
      {creatingSchedule && (
        <CreateScheduleModal
          defaultDate={selectedDate}
          defaultYear={defaultYear}
          defaultTerm={defaultTerm}
          defaultWeek={defaultWeek}
          onClose={() => setCreatingSchedule(false)}
          onCreated={refreshWorkspace}
        />
      )}
      {course && (
        <Modal title={`${course.name} / ${course.task}`} closeHandleRef={courseModalRef} onClose={() => setCourse(undefined)} descriptionId={courseDescriptionId} initialFocusRef={courseActionRef}>
          <div className="course-detail">
            <span className={`course-code code-${course.color}`}>{course.code}</span>
            <span>{course.subtitle}</span>
            <h3>{course.task}</h3>
            <p id={courseDescriptionId}>{course.detail}</p>
            <dl>
              <div>
                <dt>课程教师</dt>
                <dd>{course.teacher}</dd>
              </div>
              <div>
                <dt>学习进度</dt>
                <dd>{course.progress}%</dd>
              </div>
              <div>
                <dt>当前状态</dt>
                <dd>{course.status}</dd>
              </div>
              {course.due && (
                <div>
                  <dt>示例截止日期</dt>
                  <dd>
                    <time dateTime={course.due}>{course.due}</time>
                  </dd>
                </div>
              )}
            </dl>
            <p className="detail-note">{academicSnapshot.date} 示例快照 · 未连接真实课程</p>
            <button
              ref={courseActionRef}
              className="button button-primary"
              onClick={() => courseModalRef.current?.close(() => {
                setCourse(undefined)
                openChat()
                send(`帮我安排${course.name}的${course.task}任务。`)
              })}
            >
              和助手一起安排
              <ArrowRight size={15} />
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}
