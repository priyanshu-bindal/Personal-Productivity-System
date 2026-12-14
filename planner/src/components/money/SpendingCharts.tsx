'use client'

import { useCallback, useId, useMemo, useRef, useState } from 'react'
import { format } from 'date-fns'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { rupees } from '@/lib/expense-insights/engine'
import { MoneyEmptyState } from './MoneyEmptyState'
import { cn } from '@/lib/utils'

export type ChartPeriod = 'day' | 'week' | 'month'

type DailyDatum = { date: string; amount: number; count?: number }
type MonthlyDatum = { month: string; label: string; amount: number; count: number }
type CategoryDatum = { category: string; amount: number; percentage: number }

type Point = {
  key: string
  label: string
  tooltipLabel: string
  amount: number
  count: number
  isCurrent?: boolean
}

const MONOCHROME_SHADES = [
  '#FAFAFA',
  '#D4D4D8',
  '#A1A1AA',
  '#71717A',
  '#52525B',
  '#3F3F46',
  '#27272A',
]

function formatCompactRupees(value: number) {
  if (value >= 100000) return `₹${(value / 100000).toFixed(1).replace(/\.0$/, '')}L`
  if (value >= 1000) return `₹${(value / 1000).toFixed(1).replace(/\.0$/, '')}k`
  return `₹${Math.round(value)}`
}

function niceCeiling(maxVal: number) {
  if (maxVal <= 0) return 100
  const magnitude = Math.pow(10, Math.floor(Math.log10(maxVal)))
  const residual = maxVal / magnitude
  const nice = residual <= 1.2 ? 1.2 : residual <= 1.5 ? 1.5 : residual <= 2 ? 2 : residual <= 3 ? 3 : residual <= 5 ? 5 : residual <= 8 ? 8 : 10
  return Math.ceil(nice * magnitude)
}

/**
 * Generates a smooth monotone cubic spline SVG path (Fritsch-Carlson) so the line
 * never overshoots below zero between flat days and sharp spikes.
 */
function buildMonotoneSplinePath(coords: { x: number; y: number }[]) {
  if (coords.length === 0) return ''
  if (coords.length === 1) return `M ${coords[0].x} ${coords[0].y}`
  if (coords.length === 2) return `M ${coords[0].x} ${coords[0].y} L ${coords[1].x} ${coords[1].y}`

  const n = coords.length
  const dx: number[] = []
  const dy: number[] = []
  const slopes: number[] = []

  for (let i = 0; i < n - 1; i++) {
    dx.push(coords[i + 1].x - coords[i].x)
    dy.push(coords[i + 1].y - coords[i].y)
    slopes.push(dx[i] === 0 ? 0 : dy[i] / dx[i])
  }

  const tangents: number[] = [slopes[0]]
  for (let i = 1; i < n - 1; i++) {
    if (slopes[i - 1] * slopes[i] <= 0) {
      tangents.push(0)
    } else {
      const common = dx[i - 1] + dx[i]
      tangents.push((3 * common) / ((common + dx[i]) / slopes[i - 1] + (common + dx[i - 1]) / slopes[i]))
    }
  }
  tangents.push(slopes[n - 2])

  let path = `M ${coords[0].x.toFixed(2)} ${coords[0].y.toFixed(2)}`
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3
    const cp1x = coords[i].x + h
    const cp1y = coords[i].y + tangents[i] * h
    const cp2x = coords[i + 1].x - h
    const cp2y = coords[i + 1].y - tangents[i + 1] * h
    path += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${coords[i + 1].x.toFixed(2)} ${coords[i + 1].y.toFixed(2)}`
  }
  return path
}

export function SpendingTrendChart({
  selectedMonth,
  daysInMonth,
  daysElapsed,
  isCurrentMonth,
  dailyData,
  monthlyHistory,
  period,
}: {
  selectedMonth: string
  daysInMonth: number
  daysElapsed: number
  isCurrentMonth: boolean
  dailyData: DailyDatum[]
  monthlyHistory: MonthlyDatum[]
  period: ChartPeriod
}) {
  const reduceMotion = useReducedMotion()
  const gradientId = useId()
  const svgRef = useRef<SVGSVGElement>(null)
  const [activeIndex, setActiveIndex] = useState<number | null>(null)

  const monthLabelShort = useMemo(() => {
    const [y, m] = selectedMonth.split('-').map(Number)
    return format(new Date(y, m - 1, 1), 'MMM')
  }, [selectedMonth])

  const points: Point[] = useMemo(() => {
    if (period === 'day') {
      const dayMap = new Map<string, { amount: number; count: number }>()
      let maxDayWithData = 1
      for (const item of dailyData) {
        dayMap.set(item.date, { amount: item.amount, count: item.count ?? 1 })
        const dayNum = Number(item.date.slice(8, 10))
        if (dayNum > maxDayWithData) maxDayWithData = dayNum
      }
      if (dayMap.size === 0) return []
      const lastDay = isCurrentMonth
        ? Math.min(daysInMonth, Math.max(daysElapsed, maxDayWithData, 1))
        : daysInMonth

      const out: Point[] = []
      for (let d = 1; d <= lastDay; d++) {
        const key = `${selectedMonth}-${String(d).padStart(2, '0')}`
        const val = dayMap.get(key)
        out.push({
          key,
          label: String(d),
          tooltipLabel: `${monthLabelShort} ${d}`,
          amount: val ? val.amount : 0,
          count: val ? val.count : 0,
        })
      }
      return out
    }

    if (period === 'week') {
      if (dailyData.length === 0) return []
      const weekRanges = [
        { start: 1, end: 7, name: 'W1' },
        { start: 8, end: 14, name: 'W2' },
        { start: 15, end: 21, name: 'W3' },
        { start: 22, end: 28, name: 'W4' },
        ...(daysInMonth > 28 ? [{ start: 29, end: daysInMonth, name: 'W5' }] : []),
      ]
      return weekRanges.map((w) => {
        let amount = 0
        let count = 0
        for (const item of dailyData) {
          const day = Number(item.date.slice(8, 10))
          if (day >= w.start && day <= w.end) {
            amount += item.amount
            count += item.count ?? 1
          }
        }
        return {
          key: `${selectedMonth}-${w.name}`,
          label: w.name,
          tooltipLabel: `${monthLabelShort} ${w.start}–${w.end}`,
          amount: Math.round(amount * 100) / 100,
          count,
        }
      })
    }

    // month view
    const hasAny = monthlyHistory.some((m) => m.amount > 0)
    if (!hasAny) return []
    return monthlyHistory.map((m) => ({
      key: m.month,
      label: m.label,
      tooltipLabel: format(new Date(`${m.month}-01T12:00:00`), 'MMM yyyy'),
      amount: m.amount,
      count: m.count,
      isCurrent: m.month === selectedMonth,
    }))
  }, [period, dailyData, monthlyHistory, selectedMonth, daysInMonth, daysElapsed, isCurrentMonth, monthLabelShort])

  // Geometry in normalized viewBox coordinates
  const W = 640
  const H = 220
  const pad = { top: 18, right: 16, bottom: 28, left: 46 }
  const plotW = W - pad.left - pad.right
  const plotH = H - pad.top - pad.bottom

  const maxAmount = useMemo(() => Math.max(0, ...points.map((p) => p.amount)), [points])
  const yMax = useMemo(() => niceCeiling(maxAmount * 1.12), [maxAmount])
  const yTicks = useMemo(() => [0, yMax * 0.5, yMax], [yMax])

  const coords = useMemo(() => {
    if (points.length === 0) return []
    if (period === 'day') {
      const denom = Math.max(1, points.length - 1)
      return points.map((p, i) => ({
        x: pad.left + (points.length === 1 ? plotW / 2 : (i / denom) * plotW),
        y: pad.top + plotH - (p.amount / yMax) * plotH,
      }))
    }
    const step = plotW / points.length
    return points.map((p, i) => ({
      x: pad.left + step * i + step / 2,
      y: pad.top + plotH - (p.amount / yMax) * plotH,
    }))
  }, [points, period, pad.left, pad.top, plotW, plotH, yMax])

  const linePath = useMemo(() => {
    if (period !== 'day' || coords.length === 0) return ''
    return buildMonotoneSplinePath(coords)
  }, [period, coords])

  const areaPath = useMemo(() => {
    if (period !== 'day' || coords.length === 0 || !linePath) return ''
    const baseY = pad.top + plotH
    if (coords.length === 1) {
      return `M ${coords[0].x - 10} ${baseY} L ${coords[0].x} ${coords[0].y} L ${coords[0].x + 10} ${baseY} Z`
    }
    return `${linePath} L ${coords[coords.length - 1].x.toFixed(2)} ${baseY.toFixed(2)} L ${coords[0].x.toFixed(2)} ${baseY.toFixed(2)} Z`
  }, [period, coords, linePath, pad.top, plotH])

  const handlePointer = useCallback(
    (clientX: number) => {
      if (!svgRef.current || coords.length === 0) return
      const rect = svgRef.current.getBoundingClientRect()
      if (rect.width === 0) return
      const relX = ((clientX - rect.left) / rect.width) * W
      let nearest = 0
      let minDist = Infinity
      for (let i = 0; i < coords.length; i++) {
        const dist = Math.abs(coords[i].x - relX)
        if (dist < minDist) {
          minDist = dist
          nearest = i
        }
      }
      setActiveIndex(nearest)
    },
    [coords]
  )

  if (points.length === 0) {
    return (
      <MoneyEmptyState
        iconName="BarChart3"
        title="No spending activity yet"
        description={
          period === 'month'
            ? 'Your 6-month trend will appear once you log an expense.'
            : `Log an expense in ${monthLabelShort} to visualize your ${period}ly spending curve.`
        }
        minHeight="min-h-[210px] sm:min-h-[235px]"
      />
    )
  }

  const activePoint = activeIndex !== null ? points[activeIndex] : null
  const activeCoord = activeIndex !== null ? coords[activeIndex] : null
  const peakIndex = points.reduce(
    (best, p, i) => (p.amount > points[best].amount ? i : best),
    0
  )

  const xLabelIndices = (() => {
    if (points.length <= 7) return points.map((_, i) => i)
    const step = Math.ceil((points.length - 1) / 5)
    const indices = new Set<number>([0])
    for (let i = step; i < points.length - 1; i += step) indices.add(i)
    indices.add(points.length - 1)
    return Array.from(indices)
  })()

  const barWidth =
    period === 'week'
      ? Math.min(44, (plotW / points.length) * 0.46)
      : Math.min(40, (plotW / points.length) * 0.48)

  return (
    <div className="relative w-full select-none">
      {/* Floating Tooltip */}
      <AnimatePresence>
        {activePoint && activeCoord && (
          <motion.div
            key="chart-tooltip"
            initial={reduceMotion ? false : { opacity: 0, y: 4, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduceMotion ? undefined : { opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.14 }}
            style={{
              left: `${Math.min(84, Math.max(16, (activeCoord.x / W) * 100))}%`,
              top: `${Math.max(4, ((activeCoord.y - 12) / H) * 100)}%`,
            }}
            className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-full rounded-xl border border-white/15 bg-zinc-950/95 px-3 py-2 shadow-xl"
          >
            <div className="font-money-mono text-[10px] uppercase tracking-wider text-zinc-400 whitespace-nowrap">
              {activePoint.tooltipLabel}
            </div>
            <div className="font-money-display text-sm font-semibold text-white whitespace-nowrap tabular-nums mt-0.5">
              {rupees(activePoint.amount)}
            </div>
            <div className="font-money-mono text-[10px] text-zinc-500 whitespace-nowrap">
              {activePoint.count} {activePoint.count === 1 ? 'expense' : 'expenses'}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-[210px] sm:h-[235px] overflow-visible touch-pan-y"
        role="img"
        aria-label={`Spending chart by ${period}`}
        onPointerMove={(e) => handlePointer(e.clientX)}
        onPointerDown={(e) => handlePointer(e.clientX)}
        onPointerLeave={() => setActiveIndex(null)}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.18" />
            <stop offset="75%" stopColor="#FFFFFF" stopOpacity="0.03" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Minimal horizontal gridlines + Y labels */}
        {yTicks.map((tick, idx) => {
          const y = pad.top + plotH - (tick / yMax) * plotH
          return (
            <g key={idx}>
              <line
                x1={pad.left}
                x2={W - pad.right}
                y1={y}
                y2={y}
                stroke="rgba(255,255,255,0.06)"
                strokeDasharray={idx === 0 ? undefined : '3 4'}
                strokeWidth="1"
              />
              <text
                x={pad.left - 8}
                y={y + 3.5}
                textAnchor="end"
                className="fill-zinc-500 font-money-mono text-[10px]"
              >
                {formatCompactRupees(tick)}
              </text>
            </g>
          )
        })}

        {/* Active Crosshair */}
        {activeCoord && (
          <line
            x1={activeCoord.x}
            x2={activeCoord.x}
            y1={pad.top}
            y2={pad.top + plotH}
            stroke="rgba(255,255,255,0.22)"
            strokeWidth="1"
            strokeDasharray="3 3"
          />
        )}

        {/* Day Area Chart */}
        {period === 'day' && (
          <g key={`day-${selectedMonth}`}>
            <motion.path
              d={areaPath}
              fill={`url(#${gradientId})`}
              initial={reduceMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: reduceMotion ? 0 : 0.28 }}
            />
            <motion.path
              d={linePath}
              fill="none"
              stroke="#FAFAFA"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
              initial={reduceMotion ? false : { pathLength: 0, opacity: 0.4 }}
              animate={{ pathLength: 1, opacity: 1 }}
              transition={{ duration: reduceMotion ? 0 : 0.34, ease: [0.22, 1, 0.36, 1] }}
            />

            {/* Subtle dot for non-zero peak when idle */}
            {activeIndex === null && points[peakIndex]?.amount > 0 && coords[peakIndex] && (
              <g>
                <circle
                  cx={coords[peakIndex].x}
                  cy={coords[peakIndex].y}
                  r="5"
                  fill="rgba(255,255,255,0.12)"
                />
                <circle
                  cx={coords[peakIndex].x}
                  cy={coords[peakIndex].y}
                  r="2.5"
                  fill="#FAFAFA"
                />
              </g>
            )}

            {/* Highlighted active point */}
            {activeCoord && (
              <g>
                <circle
                  cx={activeCoord.x}
                  cy={activeCoord.y}
                  r="7"
                  fill="rgba(255,255,255,0.14)"
                />
                <circle
                  cx={activeCoord.x}
                  cy={activeCoord.y}
                  r="3.5"
                  fill="#FFFFFF"
                  stroke="#0C0C0E"
                  strokeWidth="1.5"
                />
              </g>
            )}
          </g>
        )}

        {/* Week & Month Rounded Bar Charts */}
        {period !== 'day' && (
          <g key={`${period}-${selectedMonth}`}>
            {points.map((p, i) => {
              const cx = coords[i].x
              const barH = Math.max(p.amount > 0 ? 4 : 0, (p.amount / yMax) * plotH)
              const x = cx - barWidth / 2
              const y = pad.top + plotH - barH
              const isHovered = activeIndex === i
              const isSelected = p.isCurrent
              const fill = isHovered
                ? '#FFFFFF'
                : isSelected
                  ? 'rgba(255,255,255,0.88)'
                  : activeIndex !== null
                    ? 'rgba(255,255,255,0.18)'
                    : 'rgba(255,255,255,0.32)'

              return (
                <g key={p.key}>
                  {/* Subtle hover track */}
                  <rect
                    x={x - 4}
                    y={pad.top}
                    width={barWidth + 8}
                    height={plotH}
                    rx={8}
                    fill={isHovered ? 'rgba(255,255,255,0.03)' : 'transparent'}
                  />
                  {barH > 0 && (
                    <motion.rect
                      x={x}
                      y={y}
                      width={barWidth}
                      height={barH}
                      rx={6}
                      fill={fill}
                      style={{ transformOrigin: `${cx}px ${pad.top + plotH}px` }}
                      initial={reduceMotion ? false : { scaleY: 0, opacity: 0.4 }}
                      animate={{ scaleY: 1, opacity: 1 }}
                      transition={
                        reduceMotion
                          ? { duration: 0 }
                          : {
                              duration: 0.26,
                              delay: i * 0.03,
                              ease: [0.22, 1, 0.36, 1],
                            }
                      }
                    />
                  )}
                </g>
              )
            })}
          </g>
        )}

        {/* X Axis labels */}
        {xLabelIndices.map((idx) => {
          const point = points[idx]
          const coord = coords[idx]
          if (!point || !coord) return null
          return (
            <text
              key={point.key}
              x={coord.x}
              y={H - 6}
              textAnchor="middle"
              className={cn(
                'font-money-mono text-[10px] transition-colors',
                activeIndex === idx || point.isCurrent ? 'fill-zinc-200' : 'fill-zinc-500'
              )}
            >
              {period === 'day' ? `${monthLabelShort} ${point.label}` : point.label}
            </text>
          )
        })}
      </svg>
    </div>
  )
}

/** Backwards-compatible wrapper if called directly anywhere */
export function DailySpendingChart({ data }: { data: { date: string; amount: number }[] }) {
  const month = data[0]?.date?.slice(0, 7) || format(new Date(), 'yyyy-MM')
  const [y, m] = month.split('-').map(Number)
  const daysInMonth = new Date(y, m, 0).getDate()
  return (
    <SpendingTrendChart
      selectedMonth={month}
      daysInMonth={daysInMonth}
      daysElapsed={daysInMonth}
      isCurrentMonth={false}
      dailyData={data}
      monthlyHistory={[]}
      period="day"
    />
  )
}

export function CategoryPieChart({
  data,
  activeIndex: controlledIndex,
  onHoverIndex,
  totalAmount,
}: {
  data: CategoryDatum[]
  activeIndex?: number | null
  onHoverIndex?: (index: number | null) => void
  totalAmount?: number
}) {
  const reduceMotion = useReducedMotion()
  const [internalIndex, setInternalIndex] = useState<number | null>(null)
  const activeIndex = controlledIndex !== undefined ? controlledIndex : internalIndex
  const setHover = onHoverIndex ?? setInternalIndex

  if (!data || data.length === 0) {
    return (
      <MoneyEmptyState
        iconName="PieChart"
        title="No category split yet"
        description="Add an expense to see how your spending distributes across categories."
        minHeight="min-h-[200px]"
      />
    )
  }

  const total = totalAmount ?? data.reduce((sum, item) => sum + item.amount, 0)
  const size = 188
  const cx = size / 2
  const cy = size / 2
  const radius = 70
  const strokeWidth = 16
  const circumference = 2 * Math.PI * radius
  const isSingle = data.length === 1
  const gapPx = isSingle ? 0 : 4.5
  const totalGap = gapPx * data.length
  const usableCircumference = Math.max(10, circumference - totalGap)

  let runningOffset = 0
  const segments = data.map((item, idx) => {
    const share = total > 0 ? item.amount / total : 1 / data.length
    const dashLen = isSingle
      ? circumference
      : Math.max(3, share * usableCircumference)
    const offset = -runningOffset
    runningOffset += dashLen + gapPx
    return {
      ...item,
      index: idx,
      dashLen,
      offset,
      color: MONOCHROME_SHADES[idx % MONOCHROME_SHADES.length],
    }
  })

  const hoveredSegment = activeIndex !== null ? segments[activeIndex] : null

  return (
    <div className="relative flex items-center justify-center w-full py-1 select-none">
      <div className="relative size-[188px]">
        <svg
          viewBox={`0 0 ${size} ${size}`}
          className="size-full -rotate-90 overflow-visible"
          role="img"
          aria-label="Spending by category donut chart"
        >
          {/* Subtle track */}
          <circle
            cx={cx}
            cy={cy}
            r={radius}
            fill="none"
            stroke="rgba(255,255,255,0.05)"
            strokeWidth={strokeWidth}
          />

          {segments.map((seg) => {
            const isHovered = activeIndex === seg.index
            const isDimmed = activeIndex !== null && !isHovered
            return (
              <motion.circle
                key={seg.category}
                cx={cx}
                cy={cy}
                r={radius}
                fill="none"
                stroke={seg.color}
                strokeWidth={isHovered ? strokeWidth + 3 : strokeWidth}
                strokeDasharray={`${seg.dashLen} ${circumference}`}
                strokeDashoffset={seg.offset}
                initial={
                  reduceMotion
                    ? false
                    : { strokeDasharray: `0 ${circumference}`, opacity: 0.4 }
                }
                animate={{
                  strokeDasharray: `${seg.dashLen} ${circumference}`,
                  strokeDashoffset: seg.offset,
                  opacity: isDimmed ? 0.32 : 1,
                }}
                transition={
                  reduceMotion
                    ? { duration: 0 }
                    : {
                        duration: 0.32,
                        delay: seg.index * 0.04,
                        ease: [0.22, 1, 0.36, 1],
                      }
                }
                onPointerEnter={() => setHover(seg.index)}
                onPointerLeave={() => setHover(null)}
                onClick={() => setHover(isHovered ? null : seg.index)}
                className="cursor-pointer transition-[stroke-width] duration-150"
              />
            )
          })}
        </svg>

        {/* Center Donut Readout */}
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
          <AnimatePresence mode="wait">
            {hoveredSegment ? (
              <motion.div
                key={hoveredSegment.category}
                initial={reduceMotion ? false : { opacity: 0, y: 2 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduceMotion ? undefined : { opacity: 0, y: -2 }}
                transition={{ duration: 0.14 }}
                className="space-y-0.5"
              >
                <p className="font-money-mono text-[10px] uppercase tracking-wider text-zinc-400 truncate max-w-[100px]">
                  {hoveredSegment.category}
                </p>
                <p className="font-money-display text-base font-semibold text-white tabular-nums">
                  {rupees(hoveredSegment.amount)}
                </p>
                <p className="font-money-mono text-[10px] text-zinc-400">
                  {hoveredSegment.percentage}%
                </p>
              </motion.div>
            ) : (
              <motion.div
                key="total"
                initial={reduceMotion ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={reduceMotion ? undefined : { opacity: 0 }}
                transition={{ duration: 0.14 }}
                className="space-y-0.5"
              >
                <p className="font-money-mono text-[10px] uppercase tracking-wider text-zinc-500">
                  {data.length} {data.length === 1 ? 'Category' : 'Categories'}
                </p>
                <p className="font-money-display text-lg font-semibold text-white tabular-nums">
                  {rupees(total)}
                </p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  )
}
