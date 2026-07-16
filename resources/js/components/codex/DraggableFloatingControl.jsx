import { useEffect, useRef, useState } from 'react'

const DRAG_HOLD_DELAY_MS = 1000

function loadPosition(storageKey, fallback) {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey))
    if (Number.isFinite(saved?.x) && Number.isFinite(saved?.y)) return saved
  } catch {
    localStorage.removeItem(storageKey)
  }

  return fallback
}

function clamp(value, min, max) {
  if (max < min) return min
  return Math.max(min, Math.min(max, value))
}

function DraggableFloatingControl({
  ariaLabel,
  children,
  className = '',
  fallbackPosition,
  onClick,
  storageKey,
  ...buttonProps
}) {
  const controlRef = useRef(null)
  const holdTimer = useRef(null)
  const dragOffset = useRef({ x: 0, y: 0 })
  const didDrag = useRef(false)
  const activePointerId = useRef(null)
  const startPoint = useRef({ x: 0, y: 0 })
  const [dragging, setDragging] = useState(false)
  const [holding, setHolding] = useState(false)
  const [position, setPosition] = useState(() => loadPosition(storageKey, fallbackPosition))

  useEffect(() => {
    localStorage.setItem(storageKey, JSON.stringify(position))
  }, [position, storageKey])

  useEffect(() => {
    const clampCurrentPosition = () => {
      const rect = controlRef.current?.getBoundingClientRect()
      const width = rect?.width || 64
      const height = rect?.height || 64

      setPosition((current) => {
        const next = {
          x: clamp(current.x, 8, window.innerWidth - width - 8),
          y: clamp(current.y, 8, window.innerHeight - height - 8),
        }

        return next.x === current.x && next.y === current.y ? current : next
      })
    }

    const frame = window.requestAnimationFrame(clampCurrentPosition)
    window.addEventListener('resize', clampCurrentPosition)

    return () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener('resize', clampCurrentPosition)
    }
  }, [])

  useEffect(
    () => () => {
      window.clearTimeout(holdTimer.current)
    },
    [],
  )

  const moveTo = (clientX, clientY) => {
    const rect = controlRef.current?.getBoundingClientRect()
    const width = rect?.width || 64
    const height = rect?.height || 64

    setPosition({
      x: clamp(clientX - dragOffset.current.x, 8, window.innerWidth - width - 8),
      y: clamp(clientY - dragOffset.current.y, 8, window.innerHeight - height - 8),
    })
  }

  const handlePointerDown = (event) => {
    if (event.button !== undefined && event.button !== 0) return

    const rect = controlRef.current.getBoundingClientRect()
    dragOffset.current = {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    }
    startPoint.current = {
      x: event.clientX,
      y: event.clientY,
    }
    activePointerId.current = event.pointerId
    didDrag.current = false
    setHolding(true)
    window.clearTimeout(holdTimer.current)
    controlRef.current?.setPointerCapture(event.pointerId)
    holdTimer.current = window.setTimeout(() => {
      didDrag.current = true
      setHolding(false)
      setDragging(true)
    }, DRAG_HOLD_DELAY_MS)
  }

  const handlePointerMove = (event) => {
    if (activePointerId.current !== event.pointerId) return

    if (holding && !dragging) {
      const deltaX = Math.abs(event.clientX - startPoint.current.x)
      const deltaY = Math.abs(event.clientY - startPoint.current.y)
      if (deltaX > 12 || deltaY > 12) {
        window.clearTimeout(holdTimer.current)
        setHolding(false)
      }
      return
    }

    if (!dragging) return

    didDrag.current = true
    moveTo(event.clientX, event.clientY)
  }

  const stopPointer = (event) => {
    window.clearTimeout(holdTimer.current)
    setHolding(false)
    activePointerId.current = null
    try {
      controlRef.current?.releasePointerCapture(event.pointerId)
    } catch {
      // Pointer capture may already be released by the browser.
    }

    if (dragging) {
      setDragging(false)
      return
    }

    if (!didDrag.current) onClick?.()
  }

  return (
    <button
      aria-label={ariaLabel}
      className={`${className} touch-none select-none ${
        dragging
          ? 'cursor-grabbing ring-2 ring-agent'
          : holding
            ? 'cursor-progress ring-2 ring-agent/50'
            : 'cursor-pointer'
      }`}
      onPointerCancel={stopPointer}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={stopPointer}
      ref={controlRef}
      style={{
        left: position.x,
        top: position.y,
      }}
      type="button"
      {...buttonProps}
    >
      {children}
      {holding && !dragging && (
        <span className="pointer-events-none absolute -inset-1 rounded-full border border-agent/60 opacity-80" />
      )}
    </button>
  )
}

export default DraggableFloatingControl
