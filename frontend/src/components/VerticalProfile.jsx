import { useWidth } from '../useWidth'
import { metres } from '../forecast'

const HEIGHT = 300
const LEFT = 52
const RIGHT = 14
const TOP = 12
const BOTTOM = 28

/** Temperature by altitude for one hour, with the freezing level, the snow line and your altitude. */
export default function VerticalProfile ({ hour, elevation }) {
  const [ref, width] = useWidth()
  const points = hour.viz?.profile
  if (!points || points.length < 2) return <div ref={ref} />

  const marks = [elevation, hour.fl, hour.snowLine]
  let low = Math.max(0, Math.min(...marks) - 300)
  let high = Math.max(...marks) + 400
  if (high - low < 1500) high = low + 1500

  // The temperature at the lower and upper edge, so the scale fits what is visible.
  const at = (altitude) => {
    const next = points.findIndex(point => point.z >= altitude)
    if (next === 0) return points[0].temp
    if (next < 0) return points[points.length - 1].temp
    const [a, b] = [points[next - 1], points[next]]
    return a.temp + (altitude - a.z) / (b.z - a.z) * (b.temp - a.temp)
  }
  const visible = points.filter(point => point.z >= low && point.z <= high)
  const temps = [...visible.map(point => point.temp), at(low), at(high), 0]
  const cold = Math.floor(Math.min(...temps)) - 1
  const warm = Math.ceil(Math.max(...temps)) + 1

  const x = temp => LEFT + (temp - cold) / (warm - cold) * (width - LEFT - RIGHT)
  const y = altitude => TOP + (high - altitude) / (high - low) * (HEIGHT - TOP - BOTTOM)
  const curve = points.map((point, index) => `${index ? 'L' : 'M'}${x(point.temp).toFixed(1)} ${y(point.z).toFixed(1)}`).join('')

  const step = high - low > 2600 ? 1000 : 500
  const altitudes = []
  for (let altitude = Math.ceil(low / step) * step; altitude < high; altitude += step) if (Math.abs(y(altitude) - y(elevation)) > 13) altitudes.push(altitude)
  const every = warm - cold > 24 ? 10 : 5
  const degrees = []
  for (let temp = Math.ceil(cold / every) * every; temp <= warm; temp += every) degrees.push(temp)

  return (
    <div className="chart" ref={ref}>
      <svg width={width} height={HEIGHT} role="img" aria-label={`Temperature by altitude: freezing level at ${metres(hour.fl)}, snow line at ${metres(hour.snowLine)}.`}>
        <defs>
          <clipPath id="plot"><rect x={LEFT} y={TOP} width={Math.max(0, width - LEFT - RIGHT)} height={HEIGHT - TOP - BOTTOM} /></clipPath>
        </defs>
        {altitudes.map(altitude => (
          <g key={altitude}>
            <line x1={LEFT} x2={width - RIGHT} y1={y(altitude)} y2={y(altitude)} className="grid" />
            <text x={LEFT - 8} y={y(altitude) + 4} textAnchor="end">{metres(altitude).replace(' m', '')}</text>
          </g>
        ))}
        {degrees.map(temp => <text key={temp} x={x(temp)} y={HEIGHT - 8} textAnchor="middle">{temp}°</text>)}
        <line x1={x(0)} x2={x(0)} y1={TOP} y2={HEIGHT - BOTTOM} className="axis" />

        <g clipPath="url(#plot)">
          <line x1={LEFT} x2={width} y1={y(hour.fl)} y2={y(hour.fl)} stroke="#f0abfc" strokeWidth="1.5" strokeDasharray="6 4" />
          <line x1={LEFT} x2={width} y1={y(hour.snowLine)} y2={y(hour.snowLine)} stroke="#7dd3fc" strokeWidth="2" />
          <line x1={LEFT} x2={width} y1={y(elevation)} y2={y(elevation)} stroke="#fbbf24" strokeWidth="2" strokeDasharray="2 5" strokeLinecap="round" />
          <path d={curve} fill="none" stroke="#fff" strokeWidth="2.5" strokeLinejoin="round" />
        </g>
        <text x={LEFT - 8} y={y(elevation) + 4} textAnchor="end" className="you">{metres(elevation).replace(' m', '')}</text>
      </svg>
      <ul className="legend">
        <li><i style={{ background: '#fff' }} />Temperature</li>
        <li><i style={{ background: '#f0abfc' }} />0 °C at {metres(hour.fl)}</li>
        <li><i style={{ background: '#7dd3fc' }} />Snow line {metres(hour.snowLine)}</li>
        <li><i style={{ background: '#fbbf24' }} />You</li>
      </ul>
    </div>
  )
}
