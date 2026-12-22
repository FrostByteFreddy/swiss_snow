import { useRef } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { LABELS, metres } from '../forecast'
import VerticalProfile from './VerticalProfile'

const degrees = value => `${value.toFixed(1).replace('-', '−')} °C`

/** Swiping sideways goes to the hour before or after; charts keep their own gestures. */
function useSwipe (go) {
  const start = useRef(null)
  return {
    onTouchStart (event) {
      const { clientX, clientY } = event.touches[0]
      start.current = event.touches.length === 1 && !event.target.closest('.chart') ? [clientX, clientY] : null
    },
    onTouchEnd (event) {
      if (!start.current) return
      const { clientX, clientY } = event.changedTouches[0]
      const [dx, dy] = [clientX - start.current[0], clientY - start.current[1]]
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1)
    },
  }
}

const relative = (hour, elevation) => hour.snowLine === elevation ? 'right at your altitude'
  : hour.snowLine < elevation ? `${metres(elevation - hour.snowLine)} below you` : `${metres(hour.snowLine - elevation)} above you`

/** The chosen hour at a glance. On phones it sits right above the chart, so it can be read while dragging. */
export function HourHead ({ hours, selected, go }) {
  const hour = hours[selected]
  return (
    <section className="hour" aria-label="The chosen hour" {...useSwipe(go)}>
      <button type="button" className="icon" onClick={() => go(-1)} disabled={selected === 0} aria-label="Hour before"><ChevronLeft size={26} /></button>
      <div className="hour__what">
        <h2>{selected === 0 ? 'Now' : `${hour.day} ${hour.time}`}</h2>
        <p className="hour__type">{LABELS[hour.type] || hour.type}{hour.precip > 0 && <span>, {hour.precip} mm</span>}</p>
      </div>
      <p className="hour__temp">{String(Math.round(hour.temp) || 0).replace('-', '−')}°</p>
      <button type="button" className="icon" onClick={() => go(1)} disabled={selected === hours.length - 1} aria-label="Hour after"><ChevronRight size={26} /></button>
    </section>
  )
}

/** The same hour in numbers, and the air above it. */
export function HourFacts ({ hour, elevation, go }) {
  const facts = [
    ['Snow line', metres(hour.snowLine), relative(hour, elevation)],
    ['Precipitation', `${hour.precip} mm`, 'in this hour'],
    ['Wet-bulb temperature', degrees(hour.wet_bulb), 'what a falling flake feels; below about 1 °C it stays snow'],
    ['Freezing level', metres(hour.fl), 'where the air is at 0 °C'],
    ['Humidity', `${hour.humidity} %`, 'the drier the air, the further down snow gets'],
  ]
  return (
    <section className="details" aria-label="Details for the chosen hour" {...useSwipe(go)}>
      <dl className="facts">
        {facts.map(([name, value, note]) => <div key={name}><dt>{name}<small>{note}</small></dt><dd>{value}</dd></div>)}
      </dl>
      <h3>The air above you</h3>
      <VerticalProfile hour={hour} elevation={elevation} />
    </section>
  )
}
