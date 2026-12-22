// Built for the live site unless told otherwise; "npm run dev" talks to the backend on this machine.
const FALLBACK = import.meta.env.PROD ? 'https://swiss-snow.vercel.app' : 'http://127.0.0.1:5001'
const BASE = (import.meta.env.VITE_API_BASE_URL || FALLBACK).replace(/\/$/, '')

const OFFLINE = 'The forecast can’t be reached right now. Check your connection and try again.'

export async function fetchForecast ({ location, elevation, lat, lon }, signal) {
  let response
  try {
    response = await fetch(`${BASE}/api/predict`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ location, elevation: elevation || null, lat, lon }),
      signal,
    })
  } catch (error) {
    if (error.name === 'AbortError') throw error
    throw new Error(OFFLINE, { cause: error })
  }
  const data = await response.json().catch(() => null)
  if (!response.ok || !data?.hourly_data?.length) throw new Error(data?.error || OFFLINE)
  return {
    name: data.location.name || data.location.display_name.split(',')[0],
    region: data.location.display_name,
    elevation: data.elevation,
    hours: data.hourly_data.map(hour => ({
      ...hour,
      humidity: Math.round(hour.humidity),
      // To the nearest 10 m: the forecast is not more exact than that.
      fl: Math.round(hour.fl / 10) * 10,
      snowLine: Math.round((hour.snow_line ?? hour.viz?.sfg ?? hour.fl) / 10) * 10,
    })),
  }
}

// Suggestions are a help, not a must: without them the search still works.
export async function fetchPlaces (query, signal) {
  try {
    const response = await fetch(`${BASE}/api/places?q=${encodeURIComponent(query)}`, { signal })
    return response.ok ? await response.json() : []
  } catch {
    return []
  }
}
