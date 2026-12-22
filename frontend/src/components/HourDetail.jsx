import { useRef } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { LABELS, metres } from '../forecast'
import VerticalProfile from './VerticalProfile'

const degrees = value => `${value.toFixed(1).replace('-', '−')} °C`

/** One hour in full. Swipe sideways or use the arrows for the hour before or after. */
export default function HourDetail ({ hours, elevation, selected, onSelect }) {
  const hour = hours[selected]
  const touch = useRef(null)
  const go = step => onSelect(Math.min(hours.length - 1, Math.max(0, selected + step)))

  const facts = [
    ['Precipitation', `${hour.precip} mm`, 'in this hour'],
    ['Wet-bulb temperature', degrees(hour.wet_bulb), 'what a falling flake feels; below about 1 °C it stays snow'],
    ['Snow line', metres(hour.snowLine), hour.snowLine <= elevation ? `${metres(elevation - hour.snowLine)} below you` : `${metres(hour.snowLine - elevation)} above you`],
    ['Freezing level', metres(hour.fl), 'where the air is at 0 °C'],
    ['Humidity', `${hour.humidity} %`, 'the drier the air, the further down snow gets'],
  ]

  return (
    <section
      className="hour" aria-label="The chosen hour"
      onTouchStart={(event) => { touch.current = event.target.closest('.chart') ? null : [event.touches[0].clientX, event.touches[0].clientY] }}
      onTouchEnd={(event) => {
        if (!touch.current) return
        const [dx, dy] = [event.changedTouches[0].clientX - touch.current[0], event.changedTouches[0].clientY - touch.current[1]]
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1)
      }}
    >
      <div className="hour__head">
        <button type="button" className="icon" onClick={() => go(-1)} disabled={selected === 0} aria-label="Hour before"><ChevronLeft size={22} /></button>
        <h2>{selected === 0 ? 'Now' : `${hour.day} ${hour.time}`}</h2>
        <button type="button" className="icon" onClick={() => go(1)} disabled={selected === hours.length - 1} aria-label="Hour after"><ChevronRight size={22} /></button>
      </div>
      <p className="hour__temp">{String(Math.round(hour.temp) || 0).replace('-', '−')}°</p>
      <p className="hour__type">{LABELS[hour.type] || hour.type}</p>
      <dl className="facts">
        {facts.map(([name, value, note]) => <div key={name}><dt>{name}<small>{note}</small></dt><dd>{value}</dd></div>)}
      </dl>
      <h3>The air above you</h3>
      <VerticalProfile hour={hour} elevation={elevation} />
    </section>
  )
}
