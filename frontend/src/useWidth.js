import { useLayoutEffect, useRef, useState } from 'react'

/** The current width of an element, so charts are drawn at their real size and their text stays readable. */
export function useWidth (initial = 340) {
  const ref = useRef(null)
  const [width, setWidth] = useState(initial)
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width) || initial))
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [initial])
  return [ref, width]
}
