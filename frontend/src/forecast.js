const SNOW = ['Snow', 'Wet Snow']
const ICE = ['Freezing Rain', 'Ice Pellets']

// 2100 → 2’100, the Swiss way.
export const metres = value => `${String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, '’')} m`

export const LABELS = {
  Snow: 'Snow', 'Wet Snow': 'Wet snow', Mix: 'Sleet', Rain: 'Rain', 'Freezing Rain': 'Freezing rain',
  'Ice Pellets': 'Ice pellets', Cloudy: 'Cloudy', 'Partly Cloudy': 'Partly cloudy', Clear: 'Clear',
}

// A search from the phone's position is stored as coordinates.
export const isPosition = text => /^\s*-?\d+\.\d+\s*,\s*-?\d+\.\d+\s*$/.test(text)
export const placeName = text => isPosition(text) ? 'Your position' : text

const when = (hour, index) => index === 0 ? 'now' : `${hour.day === 'Tomorrow' ? 'tomorrow ' : ''}${hour.time}`
const spread = (values) => {
  const [low, high] = [Math.min(...values), Math.max(...values)].map(value => Math.round(value / 50) * 50)
  return high - low <= 100 ? `around ${metres((low + high) / 2)}` : `between ${metres(low)} and ${metres(high)}`
}

/** The answer to "will it snow here?", in one line and one or two sentences of detail. */
export function answer (hours, elevation) {
  const falling = hours.map((hour, index) => ({ ...hour, index })).filter(hour => hour.precip > 0)
  const of = types => falling.filter(hour => types.includes(hour.type))
  const snow = of(SNOW)
  const mix = of(['Mix'])
  const rain = of(['Rain'])
  const ice = of(ICE)
  const warning = ice.length ? `Careful: ${LABELS[ice[0].type].toLowerCase()} possible ${ice[0].index === 0 ? 'now' : `from ${when(ice[0], ice[0].index)}`}.` : ''

  if (snow.length) {
    // One millimetre of water makes about a centimetre of fresh snow, less when it is wet.
    const cm = snow.reduce((sum, hour) => sum + hour.precip * (hour.type === 'Snow' ? 1 : 0.6), 0)
    const start = snow[0].index === 0 ? 'it’s snowing now' : `from ${when(snow[0], snow[0].index)}`
    const amount = cm < 1 ? 'Less than 1 cm' : `About ${Math.round(cm)} cm`
    return {
      yes: true,
      title: cm < 1 ? `A few flakes, ${start === 'it’s snowing now' ? 'right now' : start}` : `Yes, ${start}`,
      detail: `${amount} of fresh snow in the next 24 hours. The snow line is ${spread(snow.map(hour => hour.snowLine))}${rain.length || mix.length ? ', and part of it falls as sleet or rain' : ''}.`,
      warning,
    }
  }
  if (mix.length) {
    return { yes: false, title: 'Not quite, sleet at best', detail: `The snow line is ${spread(mix.map(hour => hour.snowLine))}, just above you.`, warning }
  }
  if (rain.length) {
    const lowest = Math.min(...rain.map(hour => hour.snowLine))
    return { yes: false, title: 'No, it rains', detail: `The snow line is ${spread(rain.map(hour => hour.snowLine))}. You would have to be ${metres(Math.max(50, Math.round((lowest - elevation) / 50) * 50))} higher.`, warning }
  }
  if (ice.length) return { yes: false, title: 'No, but it gets icy', detail: 'Rain falls into frozen air near the ground.', warning }

  const cold = hours.filter(hour => hour.snowLine <= elevation).length
  return {
    yes: false,
    title: 'No, it stays dry',
    detail: cold === hours.length ? 'Cold enough for snow all along, but nothing falls in the next 24 hours.' : 'Nothing falls in the next 24 hours.',
    warning,
  }
}
