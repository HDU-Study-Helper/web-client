import { useCallback, useEffect, useRef, useState } from 'react'
import { api, ApiError, errorMessage } from './api'

export type TraceStep = {
  run_id: string
  role: string
  workflow?: string
  stage: string
  tool?: string
  label: string
  model_calls: number
  tool_calls: number
  elapsed_ms: number
  at: string
}

export type TurnTrace = {
  turn_id: string
  active: boolean
  started_at: string
  elapsed_ms: number
  steps: TraceStep[]
}

export type ChatCard = Record<string, unknown>

export type LiveChatMessage = {
  id: string
  role: 'user' | 'assistant'
  text: string
  cards?: ChatCard[]
  trace?: TurnTrace
}

export type ThreadSummary = {
  thread_id: string
  created_at: string
  updated_at: string
  title: string
  turn_count: number
}

export type Question = {
  id: string
  type: 'CHOICE' | 'TEXT_INPUT' | 'CONFIRM'
  text: string
  options: { id: string; label: string }[]
}

type Turn = {
  turn_id: string
  kind: 'message' | 'answer'
  message: string
  question_id?: string
  state: 'running' | 'completed' | 'failed' | 'interrupted'
  output?: { text?: string; cards?: ChatCard[] }
  error_code?: string
  trace?: TurnTrace
}

type History = {
  turns: Turn[]
  pending_questions:
    | {
        question_id: string
        type: Question['type']
        question?: string
        text?: string
        options?: Question['options'] | null
      }[]
    | null
  active_trace?: TurnTrace | null
  turn_traces?: Record<string, TurnTrace>
}

type Submission = {
  id: string
  text: string
  questionID?: string
  before: Set<string>
  turn?: Turn
  error?: string
  uncertain?: boolean
  misses: number
}

type View = {
  messages: LiveChatMessage[]
  questions: Question[]
  threads: ThreadSummary[]
  activeThreadId?: string
  activeTrace?: TurnTrace
  busy: boolean
  error: string
  poll: boolean
  tracePoll: boolean
}

type Session = {
  key: string
  controller: AbortController
  thread?: string
  threads: ThreadSummary[]
  turns: Turn[]
  questions: Question[]
  activeTrace?: TurnTrace
  traces: Record<string, TurnTrace>
  pending?: Submission
  hydrated: boolean
  writing: boolean
  loading?: Promise<void>
  revision: number
  error: string
  publish: (view: View) => void
  notify: () => void
}

const emptyView: View = {
  messages: [],
  questions: [],
  threads: [],
  activeThreadId: undefined,
  activeTrace: undefined,
  busy: false,
  error: '',
  poll: false,
  tracePoll: false,
}
const readTimeout = 15_000
const pollDelay = 2_000
const tracePollDelay = 900
const submissionTimeout = 600_000
const reconcileAttempts = 3
const uncertainError = '未能确认消息是否已提交。请刷新会话并检查结果，不要直接重发。'
const chatPath = (id: string) => `/chat/threads/${encodeURIComponent(id)}`
const active = (session: Session) => !session.controller.signal.aborted
const running = (session: Session) => session.turns.some((turn) => turn.state === 'running')
const reconciling = (pending?: Submission) => Boolean(pending && pending.misses < reconcileAttempts)
const busy = (session: Session) =>
  session.writing ||
  reconciling(session.pending) ||
  Boolean(session.loading) ||
  running(session) ||
  Boolean(session.thread && !session.hydrated && !session.error)

function validTurn(turn: Turn): boolean {
  return (
    typeof turn?.turn_id === 'string' &&
    Boolean(turn.turn_id) &&
    typeof turn.message === 'string' &&
    (turn.kind === 'message' || turn.kind === 'answer') &&
    ['running', 'completed', 'failed', 'interrupted'].includes(turn.state)
  )
}

function storedThread(key: string): string | undefined {
  try {
    return localStorage.getItem(key) || undefined
  } catch {
    return undefined
  }
}

function storeThread(key: string, thread: string | undefined) {
  try {
    if (thread) localStorage.setItem(key, thread)
    else localStorage.removeItem(key)
  } catch {
    /* The conversation remains available for this mount. */
  }
}

function publish(session: Session) {
  if (!active(session)) return
  const messages: LiveChatMessage[] = []
  for (const turn of session.turns) {
    messages.push({ id: `${turn.turn_id}:user`, role: 'user', text: turn.message })
    if (turn.state === 'completed' && typeof turn.output?.text === 'string') {
      const cards = Array.isArray(turn.output.cards)
        ? turn.output.cards.filter((c): c is ChatCard => Boolean(c) && typeof c === 'object')
        : undefined
      messages.push({
        id: `${turn.turn_id}:assistant`,
        role: 'assistant',
        text: turn.output.text,
        cards: cards?.length ? cards : undefined,
        trace: turn.trace ?? session.traces[turn.turn_id],
      })
    }
  }
  const pending = session.pending
  if (pending && !matchingTurn(session.turns, pending)) {
    messages.push({ id: `${pending.id}:local`, role: 'user', text: pending.text })
  }
  const mergedThreads = [...session.threads]
  if (session.thread) {
    const firstUserText =
      session.turns.find((t) => t.kind === 'message')?.message || pending?.text || ''
    const idx = mergedThreads.findIndex((t) => t.thread_id === session.thread)
    const nowIso = new Date().toISOString()
    if (idx >= 0) {
      mergedThreads[idx] = {
        ...mergedThreads[idx],
        title: mergedThreads[idx].title || firstUserText,
        turn_count: Math.max(mergedThreads[idx].turn_count, session.turns.length),
      }
    } else {
      mergedThreads.unshift({
        thread_id: session.thread,
        created_at: nowIso,
        updated_at: nowIso,
        title: firstUserText,
        turn_count: session.turns.length,
      })
    }
  }
  session.publish({
    messages,
    questions: session.questions,
    threads: mergedThreads,
    activeThreadId: session.thread,
    activeTrace: session.activeTrace,
    busy: busy(session),
    error: session.error,
    poll: !session.writing && !session.loading && (reconciling(pending) || running(session)),
    tracePoll: Boolean(session.writing && session.thread),
  })
}

function matchingTurn(turns: Turn[], pending: Submission) {
  if (pending.turn) return turns.find((turn) => turn.turn_id === pending.turn?.turn_id)
  const matches = turns.filter(
    (turn) =>
      !pending.before.has(turn.turn_id) &&
      turn.message === pending.text &&
      (pending.questionID
        ? turn.kind === 'answer' && turn.question_id === pending.questionID
        : turn.kind === 'message'),
  )
  return matches.length === 1 ? matches[0] : undefined
}

function turnError(turn: Turn | undefined): string {
  if (turn?.state === 'interrupted') return '处理已中断。已提交的操作不会回滚，请先检查结果。'
  if (turn?.state !== 'failed') return ''
  if (turn.error_code === 'MODEL_SERVICE_SELECTION_REQUIRED')
    return '有多个可用模型服务，请在框架配置中选择默认模型服务。'
  if (turn.error_code === 'PROVIDER_ERROR') return '模型服务不可用，请检查服务配置。'
  if (turn.error_code === 'RATE_LIMITED') return '模型服务或智能体暂时达到请求限制，请稍后再试。'
  return '处理未完成。已提交的操作不会回滚，请先检查结果。'
}

function setThread(session: Session, thread?: string) {
  session.thread = thread
  session.turns = []
  session.questions = []
  session.activeTrace = undefined
  session.traces = {}
  session.hydrated = true
  storeThread(session.key, thread)
}

async function refreshThreadList(session: Session): Promise<void> {
  if (!active(session)) return
  try {
    const res = await api<{ items?: ThreadSummary[] }>('/chat/threads', {
      signal: session.controller.signal,
      timeoutMs: readTimeout,
    })
    if (!active(session)) return
    if (Array.isArray(res?.items)) {
      session.threads = res.items
      if (!session.thread && res.items.length > 0 && !session.writing && !session.pending) {
        session.thread = res.items[0].thread_id
        session.hydrated = false
        storeThread(session.key, session.thread)
        publish(session)
        void refreshHistory(session)
        return
      }
      publish(session)
    }
  } catch {
    /* Non-fatal: thread list failure must never block active chat. */
  }
}

async function createThread(session: Session) {
  const value = await api<{ thread_id: string }>('/chat/threads', {
    method: 'POST',
    signal: session.controller.signal,
    timeoutMs: readTimeout,
  })
  if (!value?.thread_id || typeof value.thread_id !== 'string')
    throw new Error('服务未返回有效的会话。')
  if (active(session)) {
    setThread(session, value.thread_id)
    const nowIso = new Date().toISOString()
    session.threads = [
      { thread_id: value.thread_id, created_at: nowIso, updated_at: nowIso, title: '', turn_count: 0 },
      ...session.threads.filter((t) => t.thread_id !== value.thread_id),
    ]
  }
  return value.thread_id
}

async function pollActiveTrace(session: Session) {
  const thread = session.thread
  if (!thread || !active(session) || !session.writing) return
  const revision = session.revision
  try {
    const history = await api<History>(chatPath(thread), {
      signal: session.controller.signal,
      timeoutMs: 5_000,
    })
    if (!active(session) || session.revision !== revision || !session.writing) return
    if (history?.active_trace) {
      session.activeTrace = history.active_trace
    }
    if (history?.turn_traces) {
      session.traces = { ...session.traces, ...history.turn_traces }
    }
    publish(session)
  } catch {
    /* Non-fatal: live trace polling never fails or retries the in-flight message. */
  }
}

function refreshHistory(session: Session): Promise<void> {
  const thread = session.thread
  if (!thread || !active(session) || session.writing) return Promise.resolve()
  if (session.loading) return session.loading
  const revision = session.revision
  const current = () => active(session) && session.revision === revision

  session.loading = (async () => {
    let settled = false
    try {
      const history = await api<History>(chatPath(thread), {
        signal: session.controller.signal,
        timeoutMs: readTimeout,
      })
      if (!current()) return
      if (
        !Array.isArray(history?.turns) ||
        !history.turns.every(validTurn) ||
        !(history.pending_questions === null || Array.isArray(history.pending_questions))
      ) {
        throw new Error('服务未返回有效的会话记录。')
      }
      const questions = (history.pending_questions ?? []).map((q) => ({
        id: q.question_id,
        type: q.type,
        text: q.question || q.text || '',
        options: q.options ?? [],
      }))
      const wasRunning = running(session)
      const pending = session.pending
      session.turns = history.turns
      session.questions = questions
      session.activeTrace = history.active_trace ?? undefined
      if (history.turn_traces) {
        session.traces = { ...session.traces, ...history.turn_traces }
      }
      session.hydrated = true
      const stillRunning = running(session)
      session.error = turnError(session.turns.at(-1))
      if (pending) {
        const turn = matchingTurn(session.turns, pending) ?? pending.turn
        if (turn?.state === 'running') {
          pending.turn = turn
          pending.misses = 0
          session.error = ''
        } else if (turn || !pending.uncertain) {
          session.pending = undefined
          session.error = turn?.state === 'completed' ? '' : turnError(turn) || pending.error || ''
          settled = !stillRunning
        } else if (!stillRunning) {
          pending.misses = Math.min(pending.misses + 1, reconcileAttempts)
          session.error = pending.error || uncertainError
        }
      } else if (wasRunning && !stillRunning) {
        settled = true
      }
    } catch (error) {
      if (!current()) return
      const pending = session.pending
      const wasRunning = running(session)
      if (error instanceof ApiError && error.status === 404 && error.code === 'not_found') {
        if (storedThread(session.key) === thread) storeThread(session.key, undefined)
        session.thread = undefined
        session.turns = []
        session.questions = []
        session.activeTrace = undefined
        session.traces = {}
        session.hydrated = true
        session.pending = undefined
        session.error = '此会话已不可用，可以开始新会话。'
        settled = Boolean(pending) || wasRunning
      } else {
        session.questions = []
        session.error =
          pending?.error ||
          (wasRunning
            ? '暂时无法更新处理状态，将在会话打开时继续检查。'
            : `无法刷新会话记录：${errorMessage(error)}`)
        if (pending && !wasRunning) {
          if (pending.turn || !pending.uncertain) {
            session.pending = undefined
            settled = true
          } else {
            pending.misses = Math.min(pending.misses + 1, reconcileAttempts)
          }
        }
      }
    } finally {
      if (current()) {
        session.loading = undefined
        publish(session)
        if (settled) session.notify()
      }
    }
  })()
  publish(session)
  return session.loading
}

async function submit(session: Session, pending: Submission) {
  try {
    const thread = session.thread ?? (await createThread(session))
    if (!active(session)) return
    publish(session)
    try {
      const response = await api<Turn>(
        `${chatPath(thread)}/${pending.questionID ? 'answers' : 'messages'}`,
        {
          method: 'POST',
          body: {
            request_id: pending.id,
            message: pending.text,
            ...(pending.questionID ? { question_id: pending.questionID } : {}),
          },
          signal: session.controller.signal,
          timeoutMs: submissionTimeout,
        },
      )
      if (!validTurn(response)) {
        throw new Error(uncertainError)
      }
      if (active(session)) {
        pending.turn = response
        if (response.trace) {
          session.traces[response.turn_id] = response.trace
        }
        session.activeTrace = undefined
        session.turns = [
          ...session.turns.filter((turn) => turn.turn_id !== response.turn_id),
          response,
        ]
      }
    } catch (error) {
      pending.uncertain =
        !(error instanceof ApiError) || error.status >= 500 || error.code === 'http_error'
      pending.error = pending.uncertain ? uncertainError : errorMessage(error)
    }
  } catch (error) {
    if (!active(session)) return
    session.pending = undefined
    session.error = `无法开始会话：${errorMessage(error)}`
  } finally {
    if (active(session)) {
      session.writing = false
      session.activeTrace = undefined
      publish(session)
      if (session.pending) await refreshHistory(session)
      void refreshThreadList(session)
    }
  }
}

/** Owner-scoped App Chat. Post each user intent once; recover by reading history. */
export function useLiveChat(
  userID: string,
  enabled: boolean,
  open: boolean,
  onSettled?: () => void | Promise<void>,
) {
  const key = `haa:chat-thread:v1:${userID}`
  const sessionRef = useRef<Session>(undefined)
  const callback = useRef(onSettled)
  const [snapshot, setSnapshot] = useState<{ key: string; view: View }>()
  useEffect(() => {
    callback.current = onSettled
  }, [onSettled])

  useEffect(() => {
    if (!enabled) return
    const thread = storedThread(key)
    const session: Session = {
      key,
      controller: new AbortController(),
      thread,
      threads: [],
      turns: [],
      questions: [],
      traces: {},
      hydrated: !thread,
      writing: false,
      revision: 0,
      error: '',
      publish: (view) => setSnapshot({ key, view }),
      notify: () => {
        void Promise.resolve()
          .then(() => {
            if (active(session)) return callback.current?.()
          })
          .catch(() => {
            /* A side-panel refresh must not fail Chat. */
          })
      },
    }
    sessionRef.current = session
    publish(session)
    return () => {
      session.controller.abort()
      sessionRef.current = undefined
    }
  }, [enabled, key])

  const refresh = useCallback(() => {
    const session = sessionRef.current
    return enabled && session?.key === key ? refreshHistory(session) : Promise.resolve()
  }, [enabled, key])

  useEffect(() => {
    if (!open) return
    void refresh()
    const session = sessionRef.current
    if (enabled && session?.key === key) void refreshThreadList(session)
  }, [open, refresh, enabled, key])
  const view = enabled && snapshot?.key === key ? snapshot.view : emptyView

  useEffect(() => {
    if (!open || !view.poll) return
    const timer = setTimeout(() => void refresh(), pollDelay)
    return () => clearTimeout(timer)
  }, [open, refresh, view])

  useEffect(() => {
    if (!open || !view.tracePoll) return
    const timer = setInterval(() => {
      const session = sessionRef.current
      if (session && session.key === key) void pollActiveTrace(session)
    }, tracePollDelay)
    return () => clearInterval(timer)
  }, [open, view.tracePoll, key])

  const send = useCallback(
    (text: string, questionID?: string): boolean => {
      const session = sessionRef.current
      text = text.trim()
      if (!enabled || !session || session.key !== key || !text || busy(session)) return false
      if (!session.hydrated) {
        void refreshHistory(session)
        return false
      }
      if (questionID && !session.questions.some((question) => question.id === questionID))
        return false
      if (session.pending?.text === text && session.pending.questionID === questionID) {
        void refreshHistory(session)
        return false
      }
      const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
        byte.toString(16).padStart(2, '0'),
      ).join('')
      const pending: Submission = {
        id,
        text,
        questionID,
        before: new Set(session.turns.map((turn) => turn.turn_id)),
        misses: 0,
      }
      session.pending = pending
      session.writing = true
      session.activeTrace = undefined
      session.error = ''
      publish(session)
      void submit(session, pending)
      return true
    },
    [enabled, key],
  )

  const newThread = useCallback(async (): Promise<boolean> => {
    const session = sessionRef.current
    if (!enabled || !session || session.key !== key || session.writing) return false
    session.revision++
    session.loading = undefined
    session.writing = true
    session.activeTrace = undefined
    session.error = ''
    publish(session)
    try {
      await createThread(session)
      if (!active(session)) return false
      session.pending = undefined
      return true
    } catch (error) {
      session.error = `无法开始新会话：${errorMessage(error)}`
      return false
    } finally {
      session.writing = false
      publish(session)
    }
  }, [enabled, key])

  const selectThread = useCallback(
    (threadId: string) => {
      const session = sessionRef.current
      if (!enabled || !session || session.key !== key || session.writing || !threadId) return
      if (session.thread === threadId && session.hydrated) return
      session.revision++
      session.loading = undefined
      session.pending = undefined
      session.error = ''
      setThread(session, threadId)
      session.hydrated = false
      publish(session)
      void refreshHistory(session)
    },
    [enabled, key],
  )

  const deleteThread = useCallback(
    async (threadId: string): Promise<boolean> => {
      const session = sessionRef.current
      if (!enabled || !session || session.key !== key || session.writing || !threadId) return false
      session.error = ''
      try {
        await api(chatPath(threadId), {
          method: 'DELETE',
          signal: session.controller.signal,
          timeoutMs: readTimeout,
        })
        if (!active(session)) return false
        session.threads = session.threads.filter((t) => t.thread_id !== threadId)
        if (session.thread === threadId) {
          session.revision++
          session.loading = undefined
          session.pending = undefined
          const next = session.threads[0]?.thread_id
          if (next) {
            setThread(session, next)
            session.hydrated = false
            publish(session)
            void refreshHistory(session)
          } else {
            setThread(session, undefined)
            publish(session)
          }
        } else {
          publish(session)
        }
        return true
      } catch (error) {
        if (!active(session)) return false
        session.error = `无法删除会话：${errorMessage(error)}`
        publish(session)
        return false
      }
    },
    [enabled, key],
  )

  const { messages, questions, threads, activeThreadId, activeTrace, busy: isBusy, error } = view
  return {
    messages,
    questions,
    threads,
    activeThreadId,
    activeTrace,
    busy: isBusy,
    error,
    send,
    newThread,
    selectThread,
    deleteThread,
    refresh,
  }
}
