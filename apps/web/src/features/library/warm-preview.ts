import type { LibraryItem } from "@akasha/contracts"

import {
  fitScale,
  frameSize,
  renditionForScale,
  signedRenditionSource,
} from "./preview-rendition"

type Connection = { saveData?: boolean; effectiveType?: string }

// The main grid and pool share a single network slot. Only the latest intent can wait for it.
let inFlight: HTMLImageElement | undefined
let pending: (() => void) | undefined
const recent = new Set<string>()

export function rememberRendition(src: string) {
  recent.add(src)
  if (recent.size > 32) recent.delete(recent.values().next().value!)
}

function canWarm() {
  const { connection } = navigator as Navigator & { connection?: Connection }
  return (
    !document.hidden &&
    navigator.onLine &&
    !connection?.saveData &&
    !["slow-2g", "2g", "3g"].includes(connection?.effectiveType ?? "")
  )
}

function displayRendition(item: LibraryItem, thumbnail: string | undefined) {
  const source = signedRenditionSource(item, thumbnail)
  if (!source || !item.width || !item.height) return

  // Measure the same CSS frame before the modal exists. Its full-width dialog
  // has p-6 and its media pane p-4, leaving five rem less than the viewport.
  const frame = document.createElement("div")
  Object.assign(
    frame.style,
    frameSize(item.width, item.height, "calc(100dvw - 5rem)"),
    {
      position: "fixed",
      top: "0",
      left: "0",
      visibility: "hidden",
      pointerEvents: "none",
    }
  )
  document.body.append(frame)
  const scale = fitScale(frame, item.width, item.height)
  frame.remove()
  return renditionForScale(source, scale, Math.max(item.width, item.height))
}

export function schedulePreviewWarm(
  item: LibraryItem,
  thumbnail: string | undefined,
  delay = 0
) {
  let due = delay === 0
  function start() {
    if (pending !== start || !due || inFlight) return
    pending = undefined
    if (!canWarm()) return
    const src = displayRendition(item, thumbnail)
    if (!src || recent.has(src)) return

    const image = new Image()
    inFlight = image
    rememberRendition(src)
    image.fetchPriority = "low"
    image.onload = image.onerror = () => {
      inFlight = undefined
      pending?.()
    }
    image.src = src
  }
  pending = start
  const timer = due
    ? undefined
    : window.setTimeout(() => {
        due = true
        start()
      }, delay)
  start()
  return () => {
    window.clearTimeout(timer)
    if (pending === start) pending = undefined
  }
}
