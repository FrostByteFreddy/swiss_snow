import { useEffect, useId, useRef, useState } from 'react'
import { ArrowRight, MapPin, Mountain } from 'lucide-react'
import { fetchPlaces } from '../api'

/** Place and altitude. While typing, the official place directory suggests what could be meant. */
export default function SearchForm ({ initial, onSearch, busy }) {
  const [place, setPlace] = useState(initial?.location || '')
  const [elevation, setElevation] = useState(initial?.elevation || '')
  const [chosen, setChosen] = useState(initial?.lat ? { lat: initial.lat, lon: initial.lon } : null)
  const [found, setFound] = useState([])
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const typed = useRef(false)
  const altitude = useRef(null)
  const id = useId()

  useEffect(() => {
    if (!typed.current || place.trim().length < 2) return
    const request = new AbortController()
    const timer = setTimeout(async () => {
      const places = await fetchPlaces(place.trim(), request.signal)
      if (!request.signal.aborted) { setFound(places); setActive(-1); setOpen(true) }
    }, 220)
    return () => { clearTimeout(timer); request.abort() }
  }, [place])

  const shown = open && found.length > 0 && place.trim().length >= 2

  function choose (suggestion) {
    typed.current = false
    setPlace(suggestion.name)
    // For a municipality the position is the middle of its area; the server finds the village itself.
    setChosen(suggestion.kind === 'Municipality' ? null : { lat: suggestion.lat, lon: suggestion.lon })
    setOpen(false)
    altitude.current?.focus()
  }

  function onKeyDown (event) {
    if (!shown) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const step = event.key === 'ArrowDown' ? 1 : -1
      setActive((active + step + found.length + (active < 0 && step < 0 ? 1 : 0)) % found.length)
    } else if (event.key === 'Enter' && active >= 0) {
      event.preventDefault()
      choose(found[active])
    } else if (event.key === 'Escape') setOpen(false)
  }

  return (
    <form className="search" onSubmit={(event) => { event.preventDefault(); setOpen(false); typed.current = false; onSearch({ location: place.trim(), elevation, ...chosen }) }}>
      <div className="field field--place">
        <label htmlFor={`${id}-place`}>Place</label>
        <div className="field__box">
          <MapPin size={18} aria-hidden="true" />
          <input
            id={`${id}-place`} type="text" value={place} placeholder="Summit, village or postcode" required autoComplete="off" spellCheck="false" enterKeyHint="search"
            role="combobox" aria-expanded={shown} aria-controls={`${id}-list`} aria-autocomplete="list" aria-activedescendant={shown && active >= 0 ? `${id}-${active}` : undefined}
            onChange={(event) => { typed.current = true; setPlace(event.target.value); setChosen(null) }}
            onKeyDown={onKeyDown} onBlur={() => setOpen(false)}
          />
        </div>
        <ul id={`${id}-list`} role="listbox" aria-label="Places" className="suggestions" hidden={!shown}>
          {found.map((suggestion, index) => (
            <li
              key={`${suggestion.name}-${suggestion.lat}-${suggestion.lon}`} id={`${id}-${index}`} role="option" aria-selected={index === active}
              onPointerDown={event => event.preventDefault()} onClick={() => choose(suggestion)}
            >
              <span>{suggestion.name}</span><small>{[suggestion.kind, suggestion.region].filter(Boolean).join(' · ')}</small>
            </li>
          ))}
        </ul>
      </div>
      <div className="field">
        <label htmlFor={`${id}-altitude`}>Your altitude <small>optional</small></label>
        <div className="field__box">
          <Mountain size={18} aria-hidden="true" />
          <input ref={altitude} id={`${id}-altitude`} type="number" inputMode="numeric" min="0" max="4900" step="1" value={elevation} placeholder="Altitude of the place" onChange={event => setElevation(event.target.value)} />
          <span className="field__unit" aria-hidden="true">m</span>
        </div>
      </div>
      <button type="submit" className="button" disabled={busy}>{busy ? 'Looking up…' : 'Will it snow?'} {!busy && <ArrowRight size={18} aria-hidden="true" />}</button>
    </form>
  )
}
