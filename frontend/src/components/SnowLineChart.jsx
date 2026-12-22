import { useWidth } from '../useWidth'
import { LABELS, metres } from '../forecast'

const HEIGHT = 280
const LEFT = 52
const RIGHT = 18
const TOP = 16
const PLOT = 180      // height of the altitude part
const RAIN_TOP = 212  // the precipitation bars sit underneath it
const RAIN = 38

const COLOURS = { Snow: '#e0f2fe', 'Wet Snow': '#bae6fd', Mix: '#7dd3fc', Rain: '#3b82f6', 'Freezing Rain': '#fb7185', 'Ice Pellets': '#fda4af' }

/** The next 24 hours: where the snow line runs, where you are, and how much falls. Drag across it to pick an hour. */
export default function SnowLineChart ({ hours, elevation, selected, onSelect }) {
  const [ref, width] = useWidth()
  const lines = hours.map(hour => hour.snowLine)
  let low = Math.min(...lines, elevation) - 150
  let high = Math.max(...lines, elevation) + 250
  if (high - low < 1000) { const middle = (high + low) / 2; low = middle - 500; high = middle + 500 }
  low = Math.max(0, low)

  const last = hours.length - 1
  const x = index => LEFT + index / last * (width - LEFT - RIGHT)
  const y = altitude => TOP + (high - altitude) / (high - low) * PLOT
  const line = lines.map((altitude, index) => `${index ? 'L' : 'M'}${x(index).toFixed(1)} ${y(altitude).toFixed(1)}`).join('')
  const most = Math.max(2, ...hours.map(hour => hour.precip))
  const bar = Math.max(3, (width - LEFT - RIGHT) / last - 3)

  const step = high - low > 2400 ? 1000 : high - low > 1200 ? 500 : 250
  const ticks = []
  for (let altitude = Math.ceil(low / step) * step; altitude < high; altitude += step) if (Math.abs(y(altitude) - y(elevation)) > 13) ticks.push(altitude)

  const pick = (event) => {
    const box = event.currentTarget.getBoundingClientRect()
    const index = Math.round((event.clientX - box.left - LEFT) / (width - LEFT - RIGHT) * last)
    onSelect(Math.min(last, Math.max(0, index)))
  }
  const hour = hours[selected]
  const labelLeft = x(selected) > width * 0.6

  return (
    <div className="chart chart--snow" ref={ref}>
      <input
        className="chart__range" type="range" min="0" max={last} value={selected}
        aria-label="Hour" aria-valuetext={`${hour.day} ${hour.time}: ${LABELS[hour.type]}, snow line at ${metres(hour.snowLine)}`}
        onChange={event => onSelect(Number(event.target.value))}
      />
      <svg
        width={width} height={HEIGHT} aria-hidden="true"
        onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); pick(event) }}
        onPointerMove={(event) => { if (event.buttons) pick(event) }}
      >
        <defs>
          <linearGradient id="snow" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#e0f2fe" stopOpacity="0.05" />
            <stop offset="1" stopColor="#7dd3fc" stopOpacity="0.34" />
          </linearGradient>
        </defs>

        {ticks.map(altitude => (
          <g key={altitude}>
            <line x1={LEFT} x2={width - RIGHT} y1={y(altitude)} y2={y(altitude)} className="grid" />
            <text x={LEFT - 8} y={y(altitude) + 4} textAnchor="end">{metres(altitude).replace(' m', '')}</text>
          </g>
        ))}

        <path d={`${line}L${x(last)} ${TOP}L${LEFT} ${TOP}Z`} fill="url(#snow)" />
        <path d={line} fill="none" stroke="#7dd3fc" strokeWidth="2.5" strokeLinejoin="round" />

        <line x1={LEFT} x2={width - RIGHT} y1={y(elevation)} y2={y(elevation)} stroke="#fbbf24" strokeWidth="2" strokeDasharray="2 5" strokeLinecap="round" />
        <text x={LEFT - 8} y={y(elevation) + 4} textAnchor="end" className="you">{metres(elevation).replace(' m', '')}</text>

        {hours.map((entry, index) => entry.precip > 0 && (
          <rect
            key={entry.iso || index} x={x(index) - bar / 2} width={bar} rx="1.5"
            y={RAIN_TOP + RAIN - Math.max(3, entry.precip / most * RAIN)} height={Math.max(3, entry.precip / most * RAIN)}
            fill={COLOURS[entry.type] || COLOURS.Rain}
          />
        ))}
        <line x1={LEFT} x2={width - RIGHT} y1={RAIN_TOP + RAIN} y2={RAIN_TOP + RAIN} className="axis" />
        {hours.map((entry, index) => Number(entry.time.slice(0, 2)) % 6 === 0 && (
          <text key={index} x={Math.min(x(index), width - 18)} y={HEIGHT - 8} textAnchor="middle">{entry.time}</text>
        ))}

        <line x1={x(selected)} x2={x(selected)} y1={TOP} y2={RAIN_TOP + RAIN} stroke="#fff" strokeOpacity="0.55" />
        <circle cx={x(selected)} cy={y(hour.snowLine)} r="6" fill="#fff" stroke="#0369a1" strokeWidth="2" />
        <text x={x(selected) + (labelLeft ? -10 : 10)} y={Math.max(TOP + 12, y(hour.snowLine) - 11)} textAnchor={labelLeft ? 'end' : 'start'} className="value">{metres(hour.snowLine)}</text>
      </svg>
      <ul className="legend">
        <li><i style={{ background: '#7dd3fc' }} />Snow line, snow above it</li>
        <li><i style={{ background: '#fbbf24' }} />You</li>
        <li>{hours.some(entry => entry.precip > 0) ? `Bars: what falls, up to ${Math.max(...hours.map(entry => entry.precip))} mm an hour` : 'Nothing falls'}</li>
      </ul>
    </div>
  )
}
