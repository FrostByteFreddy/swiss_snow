import { memo, useState } from 'react'

const random = (count, make) => Array.from({ length: count }, make)
const between = (low, high) => low + Math.random() * (high - low)

const KINDS = {
  Snow: { count: 110, className: 'flake', size: [3, 7], seconds: [5, 11] },
  'Wet Snow': { count: 90, className: 'flake', size: [5, 9], seconds: [2.6, 5] },
  Mix: { count: 90, className: 'flake', size: [4, 7], seconds: [1.8, 3.6] },
  'Ice Pellets': { count: 80, className: 'flake', size: [2, 4], seconds: [1, 1.8] },
  'Freezing Rain': { count: 100, className: 'drop', size: [14, 32], seconds: [0.6, 1] },
  Rain: { count: 110, className: 'drop', size: [14, 32], seconds: [0.6, 1] },
}

const Particles = memo(function Particles ({ type, amount }) {
  const kind = KINDS[type]
  const [particles] = useState(() => random(Math.round(kind.count * (window.innerWidth < 600 ? 0.6 : 1)), () => ({
    left: `${between(-2, 100)}%`,
    '--size': `${between(...kind.size)}px`,
    animationDuration: `${between(...kind.seconds)}s`,
    // Already on its way when it appears, so the sky is never empty at first.
    animationDelay: `-${between(0, 11)}s`,
    opacity: between(0.35, 0.9),
  })))
  return <div className="sky__layer">{particles.slice(0, Math.ceil(particles.length * amount)).map((style, i) => <i key={i} className={kind.className} style={style} />)}</div>
})

/** The sky behind the page: day or night, clouds, stars, and whatever falls in the chosen hour. */
export default function WeatherBackground ({ hour }) {
  const [stars] = useState(() => random(60, () => ({ top: `${between(0, 75)}%`, left: `${between(0, 100)}%`, '--size': `${between(1, 2.6)}px`, animationDelay: `-${between(0, 5)}s` })))
  const [clouds] = useState(() => random(9, () => ({ top: `${between(-12, 35)}%`, left: `${between(-20, 85)}%`, '--size': `${between(320, 720)}px`, animationDuration: `${between(40, 80)}s`, animationDelay: `-${between(0, 60)}s` })))

  if (!hour) return <div className="sky" aria-hidden="true"><div className="sky__layer sky__night" /><div className="sky__layer">{stars.map((style, i) => <i key={i} className="star" style={style} />)}</div></div>

  const start = Number(hour.time.slice(0, 2))
  const day = hour.is_day ?? (start >= 7 && start < 19)
  const cover = hour.clouds === undefined ? (hour.type === 'Clear' ? 0 : hour.type === 'Partly Cloudy' ? 0.5 : 1) : hour.clouds / 100
  const amount = hour.precip > 2 ? 1 : hour.precip > 0.5 ? 0.65 : 0.35

  return (
    <div className="sky" aria-hidden="true">
      <div className="sky__layer sky__night" />
      <div className="sky__layer sky__day" style={{ opacity: day ? 1 - cover * 0.55 : 0 }} />
      <div className="sky__layer sky__sun" style={{ opacity: day ? 1 - cover : 0 }} />
      <div className="sky__layer" style={{ opacity: day ? 0 : 1 - cover }}>{stars.map((style, i) => <i key={i} className="star" style={style} />)}</div>
      <div className="sky__layer" style={{ opacity: cover }}>{clouds.map((style, i) => <i key={i} className="cloud" style={style} />)}</div>
      {hour.precip > 0 && KINDS[hour.type] && <Particles key={hour.type} type={hour.type} amount={amount} />}
    </div>
  )
}
