import { Fragment, useEffect, useState } from 'react'
import { Activity, CheckCircle2, ChevronDown, Clock3, Cpu, Sparkles, Wrench } from 'lucide-react'
import type { ChatCard, TraceStep, TurnTrace } from '../useLiveChat'

function formatSeconds(ms: number) {
  return `${(Math.max(0, ms) / 1000).toFixed(1)}s`
}

/** Renders plain text with safe inline **bold** emphasis (zero raw HTML). */
export function FormattedMessageText({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*\n]+\*\*)/g)
  return (
    <>
      {parts.map((part, i) =>
        part.startsWith('**') && part.endsWith('**') && part.length > 4 ? (
          <strong key={i}>{part.slice(2, -2)}</strong>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </>
  )
}

function StepIcon({ step, active }: { step: TraceStep; active: boolean }) {
  if (active) return <Activity size={13} className="trace-spin" aria-hidden="true" />
  if (step.stage === 'succeeded') return <CheckCircle2 size={13} aria-hidden="true" />
  if (step.tool || step.stage === 'tools' || step.stage === 'dispatch') {
    return <Wrench size={13} aria-hidden="true" />
  }
  return <Cpu size={13} aria-hidden="true" />
}

export function LiveTracePanel({ trace }: { trace?: TurnTrace }) {
  const [elapsed, setElapsed] = useState(0)
  useEffect(() => {
    const base = trace?.started_at ? Date.parse(trace.started_at) : Date.now()
    const tick = () => setElapsed(Math.max(0, Date.now() - base))
    tick()
    const timer = setInterval(tick, 300)
    return () => clearInterval(timer)
  }, [trace?.started_at])

  const steps = trace?.steps ?? []
  const displayMS = trace?.elapsed_ms ? Math.max(trace.elapsed_ms, elapsed) : elapsed

  return (
    <div className="live-trace-panel" role="status" aria-live="polite">
      <header className="live-trace-head">
        <span className="live-trace-title">
          <Sparkles size={14} aria-hidden="true" />
          <strong>{steps.length ? '正在执行学业调查' : '正在整理思路…'}</strong>
        </span>
        <span className="live-trace-clock">
          <Clock3 size={12} aria-hidden="true" />
          {formatSeconds(displayMS)}
        </span>
      </header>
      {steps.length > 0 ? (
        <ol className="live-trace-steps">
          {steps.slice(-6).map((step, idx, arr) => {
            const isLatest = idx === arr.length - 1
            return (
              <li
                key={`${step.run_id}-${step.stage}-${idx}`}
                className={isLatest ? 'is-active' : 'is-done'}
              >
                <StepIcon step={step} active={isLatest} />
                <span className="live-trace-label">{step.label}</span>
                <time>{formatSeconds(step.elapsed_ms)}</time>
              </li>
            )
          })}
        </ol>
      ) : (
        <div className="typing-indicator compact-typing">
          <span />
          <span />
          <span />
          <small>等待模型调度工具与课程上下文…</small>
        </div>
      )}
    </div>
  )
}

export function MessageTraceToggle({ trace }: { trace: TurnTrace }) {
  if (!trace.steps.length) return null
  const roles = Array.from(
    new Set(
      trace.steps.map((s) =>
        s.workflow ? `${s.role === 'worker' ? 'Worker' : s.role}·${s.workflow}` : s.role,
      ),
    ),
  )
  const toolCount = trace.steps.filter(
    (s) => Boolean(s.tool) || s.stage === 'tools' || s.stage === 'dispatch',
  ).length
  return (
    <details className="chat-trace-details">
      <summary>
        <Activity size={12} aria-hidden="true" />
        <span>
          执行轨迹 · {trace.steps.length} 步
          {toolCount > 0 ? ` · ${toolCount} 次工具调度` : ''}
          {roles.length > 1 ? ` · ${roles.join(' → ')}` : ''} · {formatSeconds(trace.elapsed_ms)}
        </span>
        <ChevronDown size={12} className="trace-chevron" aria-hidden="true" />
      </summary>
      <ol className="live-trace-steps settled">
        {trace.steps.map((step, idx) => (
          <li key={`${step.run_id}-${step.stage}-${idx}`} className="is-done">
            <StepIcon step={step} active={false} />
            <span className="live-trace-label">{step.label}</span>
            <time>{formatSeconds(step.elapsed_ms)}</time>
          </li>
        ))}
      </ol>
    </details>
  )
}

function readString(card: ChatCard, keys: string[]): string {
  for (const key of keys) {
    const val = card[key]
    if (typeof val === 'string' && val.trim()) return val.trim()
  }
  return ''
}

export function ChatCardList({ cards }: { cards: ChatCard[] }) {
  return (
    <div className="chat-cards-list">
      {cards.map((card, i) => {
        const title = readString(card, ['title', 'name', 'heading']) || '学业卡片'
        const badge = readString(card, ['type', 'kind', 'category', 'status'])
        const due = readString(card, ['due_at', 'deadline', 'time', 'start_time'])
        const body = readString(card, ['summary', 'description', 'body', 'text', 'requirement', 'recommendation'])
        return (
          <div key={i} className="chat-struct-card">
            <header>
              <strong>{title}</strong>
              {badge && <span className="chat-card-badge">{badge}</span>}
            </header>
            {due && <p className="chat-card-meta">时间：{due}</p>}
            {body && <p className="chat-card-body">{body}</p>}
          </div>
        )
      })}
    </div>
  )
}
