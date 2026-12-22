import { useCallback, useEffect, useMemo, useState } from 'react'
import { Snowflake } from 'lucide-react'
import { fetchForecast } from './api'
import { answer, metres, placeName } from './forecast'
import { HourFacts, HourHead } from './components/HourDetail'
import SearchForm from './components/SearchForm'
import SnowLineChart from './components/SnowLineChart'
import WeatherBackground from './components/WeatherBackground'

const TITLE = 'Swiss Snow: will it snow at your altitude?'
const KEY = 'snow_history'

function readSearch () {
  const params = new URLSearchParams(window.location.search)
  const get = name => params.get(name) || ''
  // Links from the earlier version can carry the word "null" as altitude.
  const elevation = get('elevation') === 'null' ? '' : get('elevation')
  return { location: get('location'), elevation, lat: get('lat'), lon: get('lon') }
}

function readHistory () {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY))
    return Array.isArray(saved) ? saved.filter(entry => entry?.location).slice(0, 5) : []
  } catch {
    return []
  }
}

function remember (search, history) {
  const same = entry => entry.location.toLowerCase() === search.location.toLowerCase() && (entry.elevation || '') === (search.elevation || '')
  const next = [search, ...history.filter(entry => !same(entry))].slice(0, 5)
  try { localStorage.setItem(KEY, JSON.stringify(next)) } catch { /* private window: just not remembered */ }
  return next
}

export default function App () {
  const [search, setSearch] = useState(readSearch)
  // What came back, together with the search it belongs to: anything else on screen is out of date.
  const [result, setResult] = useState(null)
  const [selected, setSelected] = useState(0)
  const [history, setHistory] = useState(readHistory)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const onBack = () => setSearch(readSearch())
    window.addEventListener('popstate', onBack)
    return () => window.removeEventListener('popstate', onBack)
  }, [])

  useEffect(() => {
    if (!search.location) return
    const request = new AbortController()
    fetchForecast(search, request.signal).then((forecast) => {
      setResult({ search, forecast })
      setSelected(0)
      setHistory(before => remember(search, before))
    }).catch((error) => {
      if (error.name !== 'AbortError') setResult({ search, error: error.message })
    })
    return () => request.abort()
  }, [search, attempt])

  const current = result?.search === search ? result : null
  const forecast = search.location ? current?.forecast : null
  const error = search.location ? current?.error : null
  const busy = Boolean(search.location) && !current

  useEffect(() => {
    document.title = forecast ? `${placeName(search.location)}, ${metres(forecast.elevation)}: will it snow? | Swiss Snow` : TITLE
  }, [forecast, search])

  const go = useCallback((next) => {
    const params = new URLSearchParams()
    for (const [name, value] of Object.entries(next)) if (value) params.set(name, value)
    const query = params.toString()
    window.history.pushState(null, '', query ? `?${query}` : window.location.pathname)
    window.scrollTo({ top: 0 })
    if (!next.location) return setSearch({ location: '', elevation: '', lat: '', lon: '' })
    setSearch({ elevation: '', lat: '', lon: '', ...next })
    setAttempt(count => count + 1)
  }, [])

  const step = by => setSelected(at => Math.min(forecast.hours.length - 1, Math.max(0, at + by)))
  const verdict = useMemo(() => forecast && answer(forecast.hours, forecast.elevation), [forecast])

  return (
    <>
      <WeatherBackground hour={forecast?.hours[selected]} />
      <div className={`page ${forecast ? 'page--result' : ''}`}>
        <header className="top">
          <a className="brand" href="/" onClick={(event) => { event.preventDefault(); go({}) }}><Snowflake size={22} aria-hidden="true" /> Swiss Snow</a>
          {forecast && <button type="button" className="button button--quiet" onClick={() => go({})}>New search</button>}
        </header>

        <main>
          {forecast ? (
            <div className="result">
              <section className="answer">
                <p className="answer__place">{placeName(search.location)}, {metres(forecast.elevation)}</p>
                <h1>{verdict.title}</h1>
                <p className="answer__detail">{verdict.detail}</p>
                {verdict.warning && <p className="answer__warning">{verdict.warning}</p>}
              </section>
              <HourHead hours={forecast.hours} selected={selected} go={step} />
              <SnowLineChart hours={forecast.hours} elevation={forecast.elevation} selected={selected} onSelect={setSelected} />
              <HourFacts hour={forecast.hours[selected]} elevation={forecast.elevation} go={step} />
            </div>
          ) : (
            <div className="home">
              <h1>Will it snow at your altitude?</h1>
              <p className="home__intro">Pick a place in Switzerland and how high you are. You get the next 24 hours, hour by hour.</p>
              <SearchForm key={JSON.stringify(search)} initial={search} onSearch={go} busy={busy} />
              <p className="message" role="status">{busy ? 'Getting the forecast…' : error}</p>
              {history.length > 0 && (
                <section className="recent">
                  <h2>Your last searches</h2>
                  <ul>
                    {history.map(entry => (
                      <li key={`${entry.location}-${entry.elevation}`}>
                        <button type="button" onClick={() => go({ location: entry.location, elevation: entry.elevation || '', lat: entry.lat || '', lon: entry.lon || '' })}>
                          <span>{placeName(entry.location)}</span>{entry.elevation && <small>{metres(entry.elevation)}</small>}
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          )}
        </main>

        <footer className="foot">
          <p>Weather: <a href="https://open-meteo.com/">Open-Meteo</a> (ICON models). Places: <a href="https://www.swisstopo.admin.ch/">swisstopo</a> and <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>.</p>
          <p>A forecast, not a promise. For avalanches see <a href="https://www.slf.ch/">SLF</a>.</p>
          <p>Made by <a href="https://burn.codes">Moritz Burn</a></p>
        </footer>
      </div>
    </>
  )
}
