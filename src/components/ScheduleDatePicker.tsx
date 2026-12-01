import { useEffect, useMemo, useRef, useState } from 'react'
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { addDay, dateLabel } from '../useWorkspaceData'

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日']

const QUICK_OFFSETS: Array<{ offset: number; tag: string }> = [
  { offset: -1, tag: '昨天' },
  { offset: 0, tag: '今天' },
  { offset: 1, tag: '明天' },
  { offset: 2, tag: '后天' },
  { offset: 3, tag: '大后天' },
]

function parseDay(day: string): { year: number; month: number; date: number } {
  const [y, m, d] = day.split('-').map(Number)
  return { year: y || 2026, month: m || 1, date: d || 1 }
}

function formatYMD(year: number, month: number, date: number): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(date).padStart(2, '0')}`
}

function shortMDW(day: string): string {
  const d = new Date(day + 'T00:00:00+08:00')
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  const wd = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()]
  return `${mm}/${dd} ${wd}`
}

function buildMonthGrid(year: number, month: number): Array<{ day: string; num: number; inMonth: boolean }> {
  const first = new Date(Date.UTC(year, month - 1, 1))
  // Convert Sunday=0..Saturday=6 to Monday=0..Sunday=6
  const lead = (first.getUTCDay() + 6) % 7
  const firstKey = formatYMD(year, month, 1)
  const startDay = addDay(firstKey, -lead)
  return Array.from({ length: 42 }, (_, idx) => {
    const day = addDay(startDay, idx)
    const parsed = parseDay(day)
    return {
      day,
      num: parsed.date,
      inMonth: parsed.year === year && parsed.month === month,
    }
  })
}

export function monthWindow(year: number, month: number): { from: string; to: string } {
  const grid = buildMonthGrid(year, month)
  return {
    from: grid[0].day,
    to: addDay(grid[grid.length - 1].day, 1),
  }
}

export default function ScheduleDatePicker({
  today,
  selectedDate,
  onSelectDate,
  countOn,
  onViewMonthChange,
}: {
  today: string
  selectedDate: string
  onSelectDate: (day: string) => void
  countOn: (day: string) => number
  onViewMonthChange?: (year: number, month: number) => void
}) {
  const [open, setOpen] = useState(false)
  const initial = parseDay(selectedDate)
  const [viewYear, setViewYear] = useState(initial.year)
  const [viewMonth, setViewMonth] = useState(initial.month)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const p = parseDay(selectedDate)
    setViewYear(p.year)
    setViewMonth(p.month)
  }, [selectedDate])

  useEffect(() => {
    onViewMonthChange?.(viewYear, viewMonth)
  }, [viewYear, viewMonth, onViewMonthChange])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const quickDays = useMemo(
    () =>
      QUICK_OFFSETS.map(({ offset, tag }) => {
        const day = addDay(today, offset)
        return { day, tag, count: countOn(day) }
      }),
    [today, countOn],
  )

  const grid = useMemo(() => buildMonthGrid(viewYear, viewMonth), [viewYear, viewMonth])

  const selectedQuick = quickDays.find((q) => q.day === selectedDate)
  const selectedCount = countOn(selectedDate)

  function shiftMonth(delta: number) {
    const d = new Date(Date.UTC(viewYear, viewMonth - 1 + delta, 1))
    setViewYear(d.getUTCFullYear())
    setViewMonth(d.getUTCMonth() + 1)
  }

  function pick(day: string) {
    onSelectDate(day)
    setOpen(false)
  }

  return (
    <div className="sdp-root" ref={rootRef}>
      <div className="sdp-bar">
        <button
          type="button"
          className="sdp-nav-btn"
          aria-label="前一天"
          title="前一天"
          onClick={() => onSelectDate(addDay(selectedDate, -1))}
        >
          <ChevronLeft size={15} />
        </button>

        <button
          type="button"
          className={`sdp-trigger ${open ? 'is-open' : ''}`}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-label="选择日期"
          onClick={() => setOpen((v) => !v)}
        >
          <CalendarDays size={15} className="sdp-trigger-icon" aria-hidden="true" />
          <span className="sdp-trigger-label">{dateLabel(selectedDate)}</span>
          {selectedQuick && <span className="sdp-trigger-tag">{selectedQuick.tag}</span>}
          <span className="sdp-trigger-count">{selectedCount} 项</span>
          <ChevronDown size={14} className="sdp-trigger-chevron" aria-hidden="true" />
        </button>

        <button
          type="button"
          className="sdp-nav-btn"
          aria-label="后一天"
          title="后一天"
          onClick={() => onSelectDate(addDay(selectedDate, 1))}
        >
          <ChevronRight size={15} />
        </button>

        {selectedDate !== today && (
          <button
            type="button"
            className="sdp-today-btn"
            onClick={() => onSelectDate(today)}
            title="回到今天"
          >
            今天
          </button>
        )}
      </div>

      {open && (
        <div className="sdp-popover" role="dialog" aria-label="日期选择器">
          <div className="sdp-quick">
            <div className="sdp-pane-title">近五日快捷</div>
            <div className="sdp-quick-list">
              {quickDays.map((item) => {
                const isSelected = item.day === selectedDate
                return (
                  <button
                    key={item.day}
                    type="button"
                    className={`sdp-quick-item ${isSelected ? 'is-selected' : ''} ${item.day === today ? 'is-today' : ''}`}
                    onClick={() => pick(item.day)}
                  >
                    <span className="sdp-quick-main">
                      <strong>{item.tag}</strong>
                      <small>{shortMDW(item.day)}</small>
                    </span>
                    <span className={`sdp-quick-count ${item.count > 0 ? 'has-items' : ''}`}>
                      {item.count > 0 ? `${item.count} 项` : '无'}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          <div className="sdp-cal">
            <div className="sdp-cal-head">
              <button
                type="button"
                className="sdp-cal-arrow"
                aria-label="上个月"
                onClick={() => shiftMonth(-1)}
              >
                <ChevronLeft size={14} />
              </button>
              <span className="sdp-cal-month">
                {viewYear} 年 {viewMonth} 月
              </span>
              <button
                type="button"
                className="sdp-cal-arrow"
                aria-label="下个月"
                onClick={() => shiftMonth(1)}
              >
                <ChevronRight size={14} />
              </button>
            </div>

            <div className="sdp-cal-weekdays" aria-hidden="true">
              {WEEKDAYS.map((w) => (
                <span key={w}>{w}</span>
              ))}
            </div>

            <div className="sdp-cal-grid" role="grid" aria-label={`${viewYear}年${viewMonth}月日历`}>
              {grid.map((cell) => {
                const count = countOn(cell.day)
                const isSelected = cell.day === selectedDate
                const isToday = cell.day === today
                return (
                  <button
                    key={cell.day}
                    type="button"
                    className={`sdp-cal-cell ${cell.inMonth ? '' : 'is-outside'} ${isToday ? 'is-today' : ''} ${isSelected ? 'is-selected' : ''}`}
                    aria-label={`${cell.day}${count > 0 ? `，${count} 项安排` : ''}`}
                    aria-pressed={isSelected}
                    onClick={() => pick(cell.day)}
                  >
                    <span>{cell.num}</span>
                    {count > 0 && <i className="sdp-cal-dot" aria-hidden="true" />}
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
