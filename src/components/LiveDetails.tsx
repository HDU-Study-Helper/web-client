import { useState, type FormEvent } from 'react'
import { CheckCheck, MessageSquare, Plus, Trash2 } from 'lucide-react'
import { api, errorMessage } from '../api'
import {
  localDateTime,
  platformLabel,
  useOfferingItems,
  type Offering,
  type PublicTodo,
  type Resource,
  type ScheduleEntry,
} from '../useWorkspaceData'
import { Modal, Notice } from './UI'

export function ResourceState({
  resource,
  empty,
}: {
  resource: Resource<unknown[]>
  empty: string
}) {
  if (resource.error)
    return (
      <div>
        <Notice tone="error">{resource.error}</Notice>
        <button type="button" className="text-button" onClick={resource.reload}>
          重试
        </button>
      </div>
    )
  if (resource.loading && !resource.data) return <p role="status">正在加载…</p>
  if (resource.data?.length === 0) return <p className="companion-note">{empty}</p>
  return null
}

export function LiveOfferingDetail({
  offering,
  onClose,
  onAsk,
}: {
  offering: Offering
  onClose: () => void
  onAsk?: (prompt: string) => void
}) {
  const [offset, setOffset] = useState(0)
  const [selected, setSelected] = useState('')
  const items = useOfferingItems(offering, offset)
  return (
    <Modal title={offering.name} onClose={onClose}>
      <p>
        {platformLabel(offering.source)}
        {offering.teacher ? ` · ${offering.teacher}` : ''}
      </p>
      {offering.description && <p className="live-body">{offering.description}</p>}
      <p className="detail-note">
        课程归档于 {localDateTime(offering.observed_at)} · 平台未提供统一课程进度
      </p>
      {onAsk && (
        <div className="modal-actions inline-start">
          <button
            type="button"
            className="button button-primary"
            onClick={() => onAsk(`请帮我总结「${offering.name}」目前的课程进度和近期作业要求。`)}
          >
            <MessageSquare size={15} />
            让助手总结课程
          </button>
        </div>
      )}
      <h3>课程归档</h3>
      <ResourceState
        resource={items}
        empty={offset ? '没有更多归档事项。' : '此课程当前没有已关联的归档事项。'}
      />
      <div className="live-detail-list">
        {items.data?.map((item) => {
          const deadline = item.deadline?.value
            ? localDateTime(item.deadline.value)
            : item.deadline?.date || item.deadline?.raw
          return (
            <div key={item.item_id}>
              <button
                type="button"
                className="companion-task"
                aria-expanded={selected === item.item_id}
                onClick={() => setSelected((id) => (id === item.item_id ? '' : item.item_id))}
              >
                <span>
                  <strong>{item.title}</strong>
                  <small>
                    {(
                      {
                        assignment: '作业',
                        exam: '考试',
                        notice: '通知',
                        material: '资料',
                        discussion: '讨论',
                        chapter: '章节',
                        lesson: '课时',
                        progress: '进度',
                      } as Record<string, string>
                    )[item.kind] || item.kind}
                  </small>
                </span>
              </button>
              {selected === item.item_id && (
                <div className="live-body live-item-expanded">
                  {deadline && <p>来源截止时间：{deadline}</p>}
                  {item.status && item.status !== 'unknown' && <p>归档状态：{item.status}</p>}
                  <p>{item.text || '没有可展示的归档正文。'}</p>
                  {onAsk && (
                    <button
                      type="button"
                      className="text-button"
                      onClick={() =>
                        onAsk(`请核实「${offering.name}」的「${item.title}」要求、截止时间及需要注意的变化。`)
                      }
                    >
                      <MessageSquare size={13} /> 请助手核查此项
                    </button>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>
      <div className="modal-actions">
        <button
          type="button"
          className="button button-secondary"
          disabled={!offset || items.loading}
          onClick={() => {
            setSelected('')
            setOffset((value) => value - 12)
          }}
        >
          上一页
        </button>
        <button
          type="button"
          className="button button-secondary"
          disabled={items.data?.length !== 12 || items.loading}
          onClick={() => {
            setSelected('')
            setOffset((value) => value + 12)
          }}
        >
          下一页
        </button>
      </div>
    </Modal>
  )
}

export function TodoDetail({
  todo,
  onClose,
  onChanged,
  onAsk,
}: {
  todo: PublicTodo
  onClose: () => void
  onChanged?: () => void
  onAsk?: (prompt: string) => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function markComplete() {
    setBusy(true)
    setError('')
    try {
      await api(`/chat/todos/${encodeURIComponent(todo.id)}/complete`, { method: 'POST' })
      onChanged?.()
      onClose()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal title={todo.input.title} onClose={onClose}>
      <p>
        {todo.status === 'complete' ? '已完成' : '未完成'} ·{' '}
        {todo.input.due_at ? `截止 ${localDateTime(todo.input.due_at)}` : '未记录截止时间'}
      </p>
      <p className="live-body">{todo.input.body || '暂无待办补充说明。'}</p>
      {error && <Notice tone="error">{error}</Notice>}
      <div className="modal-actions">
        {todo.status !== 'complete' && (
          <button
            type="button"
            className="button button-primary"
            disabled={busy}
            onClick={() => void markComplete()}
          >
            <CheckCheck size={15} />
            {busy ? '正在标记…' : '标记为已完成'}
          </button>
        )}
        {onAsk && (
          <button
            type="button"
            className="button button-secondary"
            disabled={busy}
            onClick={() => onAsk(`请帮我核查待办「${todo.input.title}」的具体要求，并建议完成安排。`)}
          >
            <MessageSquare size={15} />
            请助手协助
          </button>
        )}
      </div>
    </Modal>
  )
}

export function ScheduleDetail({
  item,
  onClose,
  onChanged,
  onAsk,
}: {
  item: ScheduleEntry
  onClose: () => void
  onChanged?: () => void
  onAsk?: (prompt: string) => void
}) {
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [error, setError] = useState('')
  const source =
    item.source === 'TIMETABLE' ? '教务课表' : item.source === 'AGENT' ? '助手创建' : '用户日程'
  const completed = item.event_status === 'COMPLETED'

  async function toggleComplete() {
    setBusy(true)
    setError('')
    try {
      await api(`/schedules/${encodeURIComponent(item.id)}`, {
        method: 'PATCH',
        body: { mode: 'TEMPORARY', event_status: completed ? 'INCOMPLETE' : 'COMPLETED' },
      })
      onChanged?.()
      onClose()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  async function removeSchedule() {
    setBusy(true)
    setError('')
    try {
      await api(`/schedules/${encodeURIComponent(item.id)}`, { method: 'DELETE' })
      onChanged?.()
      onClose()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title={item.title} onClose={onClose}>
      <p>
        {localDateTime(item.start_time)} 至 {localDateTime(item.end_time)} · {source}
        {item.event_status ? ` · ${completed ? '已完成' : '未完成'}` : ''}
      </p>
      {item.academic_year > 0 && (
        <p className="detail-note">
          {item.academic_year} 学年 · 第 {item.term} 学期 · 第 {item.teaching_week} 教学周
        </p>
      )}
      <p className="live-body">{item.details || '暂无补充说明。'}</p>
      {error && <Notice tone="error">{error}</Notice>}
      <div className="modal-actions">
        <button
          type="button"
          className="button button-primary"
          disabled={busy}
          onClick={() => void toggleComplete()}
        >
          <CheckCheck size={15} />
          {completed ? '标为未完成' : '标记已完成'}
        </button>
        {onAsk && (
          <button
            type="button"
            className="button button-secondary"
            disabled={busy}
            onClick={() => onAsk(`围绕日程「${item.title}」，帮我看看有没有相关的课前准备或作业。`)}
          >
            <MessageSquare size={15} />
            问问助手
          </button>
        )}
        {!confirmDelete ? (
          <button
            type="button"
            className="button button-secondary"
            disabled={busy}
            onClick={() => setConfirmDelete(true)}
          >
            <Trash2 size={15} />
            删除
          </button>
        ) : (
          <button
            type="button"
            className="button button-danger"
            disabled={busy}
            onClick={() => void removeSchedule()}
          >
            确认删除此日程
          </button>
        )}
      </div>
    </Modal>
  )
}

export function CreateScheduleModal({
  defaultDate,
  defaultYear,
  defaultTerm,
  defaultWeek,
  onClose,
  onCreated,
}: {
  defaultDate: string
  defaultYear: number
  defaultTerm: number
  defaultWeek: number
  onClose: () => void
  onCreated: () => void
}) {
  const [title, setTitle] = useState('')
  const [date, setDate] = useState(defaultDate)
  const [start, setStart] = useState('19:00')
  const [end, setEnd] = useState('20:30')
  const [year, setYear] = useState(String(defaultYear))
  const [term, setTerm] = useState(String(defaultTerm))
  const [week, setWeek] = useState(String(defaultWeek))
  const [details, setDetails] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!title.trim()) return setError('请填写日程标题。')
    const startTime = `${date}T${start}:00+08:00`
    const endTime = `${date}T${end}:00+08:00`
    if (Date.parse(endTime) <= Date.parse(startTime)) {
      return setError('结束时间必须晚于开始时间。')
    }
    setBusy(true)
    setError('')
    try {
      await api('/schedules', {
        method: 'POST',
        body: {
          academic_year: Number(year),
          term: Number(term),
          teaching_week: Number(week),
          start_time: startTime,
          end_time: endTime,
          title: title.trim(),
          details: details.trim(),
        },
      })
      onCreated()
      onClose()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title="新增个人日程" onClose={onClose}>
      <form className="schedule-create-form" onSubmit={(e) => void submit(e)}>
        <label>
          日程标题
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={200}
            required
            placeholder="例如：工科数分第三章习题复习"
          />
        </label>
        <div className="schedule-form-row">
          <label>
            日期
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </label>
          <label>
            开始时间
            <input type="time" value={start} onChange={(e) => setStart(e.target.value)} required />
          </label>
          <label>
            结束时间
            <input type="time" value={end} onChange={(e) => setEnd(e.target.value)} required />
          </label>
        </div>
        <div className="schedule-form-row">
          <label>
            学年
            <input
              type="number"
              min={2000}
              max={2100}
              value={year}
              onChange={(e) => setYear(e.target.value)}
              required
            />
          </label>
          <label>
            学期
            <select value={term} onChange={(e) => setTerm(e.target.value)}>
              <option value="1">第 1 学期</option>
              <option value="2">第 2 学期</option>
            </select>
          </label>
          <label>
            教学周
            <input
              type="number"
              min={1}
              max={60}
              value={week}
              onChange={(e) => setWeek(e.target.value)}
              required
            />
          </label>
        </div>
        <label>
          备注说明（可选）
          <textarea
            rows={3}
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            maxLength={2000}
            placeholder="地点、准备材料或复习目标…"
          />
        </label>
        {error && <Notice tone="error">{error}</Notice>}
        <div className="modal-actions">
          <button type="button" className="button button-secondary" onClick={onClose} disabled={busy}>
            取消
          </button>
          <button type="submit" className="button button-primary" disabled={busy}>
            <Plus size={15} />
            {busy ? '正在保存…' : '保存日程'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
