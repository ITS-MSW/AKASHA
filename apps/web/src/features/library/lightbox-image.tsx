import { useEffect, useState } from "react"
import { ImageIcon } from "@phosphor-icons/react"
import type { RefObject } from "react"
import type { LibraryItem } from "@akasha/contracts"

import {
  fitScale,
  renditionForScale,
  signedRenditionSource,
} from "./preview-rendition"
import { rememberRendition, schedulePreviewWarm } from "./warm-preview"

const fallbackDelayMs = 1200

type Pixels = { width: number; height: number }

function isSharp(image: Pixels, target: Pixels, native: Pixels) {
  const scale =
    Math.max(image.width, image.height) / Math.max(native.width, native.height)
  // Drive rounds each resized axis to whole pixels. Reject crops and distorted thumbnails.
  return (
    image.width > 0 &&
    image.height > 0 &&
    image.width + 1 >= target.width &&
    image.height + 1 >= target.height &&
    Math.abs(image.width - native.width * scale) <= 1 &&
    Math.abs(image.height - native.height * scale) <= 1
  )
}

export function LightboxImage({
  item,
  thumbnailUrl,
  inspecting,
  frame,
  nextItem,
}: {
  item: LibraryItem
  thumbnailUrl: string | undefined
  nextItem?: LibraryItem
  inspecting: boolean
  frame: RefObject<HTMLDivElement | null>
}) {
  const original = `/api/media/${encodeURIComponent(item.driveFileId)}`
  const { width = 0, height = 0, mimeType } = item
  const longest = Math.max(width, height)
  const url = signedRenditionSource(item, thumbnailUrl)
  const eligible = Boolean(url)

  const [scale, setScale] = useState(0)
  const [originalOnly, setOriginalOnly] = useState(false)
  const [fallbackDue, setFallbackDue] = useState(false)
  const [smallFailed, setSmallFailed] = useState(false)
  const [ready, setReady] = useState<(Pixels & { src: string }) | null>(null)
  const [originalState, setOriginalState] = useState<
    "pending" | "ready" | "failed"
  >("pending")
  const measuring =
    eligible && !originalOnly && !inspecting && originalState !== "ready"

  useEffect(() => {
    if (!measuring || !frame.current) return
    const element = frame.current
    function measure() {
      const next = fitScale(element, width, height)
      // Keep a sharp image on shrink and request more pixels on growth.
      setScale((previous) => Math.max(previous, next))
    }
    let resolution = window.matchMedia(
      `(resolution: ${window.devicePixelRatio}dppx)`
    )
    function densityChanged() {
      resolution.removeEventListener("change", densityChanged)
      resolution = window.matchMedia(
        `(resolution: ${window.devicePixelRatio}dppx)`
      )
      resolution.addEventListener("change", densityChanged)
      measure()
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    resolution.addEventListener("change", densityChanged)
    window.addEventListener("resize", measure)
    return () => {
      observer.disconnect()
      resolution.removeEventListener("change", densityChanged)
      window.removeEventListener("resize", measure)
    }
  }, [frame, width, height, measuring])

  const target = { width: width * scale, height: height * scale }
  const rendition =
    measuring && !smallFailed && url
      ? renditionForScale(url, scale, longest)
      : undefined
  const outgrown =
    ready &&
    ready.src === rendition &&
    !isSharp(ready, target, { width, height })
  const needOriginal =
    mimeType !== "image/jpeg" ||
    !eligible ||
    originalOnly ||
    fallbackDue ||
    inspecting ||
    smallFailed ||
    outgrown ||
    (scale > 0 && !rendition)

  useEffect(() => {
    if (inspecting || outgrown) setOriginalOnly(true)
  }, [inspecting, outgrown])

  useEffect(() => {
    if (needOriginal || !measuring || (rendition && ready?.src === rendition))
      return
    const timer = window.setTimeout(() => setFallbackDue(true), fallbackDelayMs)
    return () => window.clearTimeout(timer)
  }, [needOriginal, measuring, ready?.src, rendition])

  const settled =
    originalState === "ready" ||
    ((!needOriginal || originalState === "failed") &&
      !outgrown &&
      rendition !== undefined &&
      ready?.src === rendition)
  useEffect(() => {
    if (settled && !inspecting && nextItem) {
      return schedulePreviewWarm(nextItem, nextItem.thumbnailUrl)
    }
  }, [settled, inspecting, nextItem])

  const small =
    thumbnailUrl && thumbnailUrl !== original && !smallFailed
      ? thumbnailUrl
      : undefined
  const visible = originalState === "ready" ? original : (ready?.src ?? small)
  const sources = new Set<string>()
  if (visible) sources.add(visible)
  if (rendition) sources.add(rendition)
  if (needOriginal && originalState !== "failed") sources.add(original)

  function fail(src: string) {
    if (src === original) setOriginalState("failed")
    else if (src === small) setSmallFailed(true)
    else setOriginalOnly(true)
  }

  async function loaded(image: HTMLImageElement, src: string) {
    if (src === small) return
    if (visible && visible !== src) {
      try {
        await image.decode()
      } catch {
        if (image.isConnected) fail(src)
        return
      }
    }
    if (!image.isConnected) return
    if (src === original) {
      setOriginalState("ready")
      return
    }
    const pixels = { width: image.naturalWidth, height: image.naturalHeight }
    const currentScale = frame.current
      ? Math.max(scale, fitScale(frame.current, width, height))
      : scale
    if (
      !isSharp(
        pixels,
        { width: width * currentScale, height: height * currentScale },
        { width, height }
      )
    ) {
      setOriginalOnly(true)
      return
    }
    rememberRendition(src)
    setReady({ ...pixels, src })
  }

  if (!sources.size)
    return (
      <span
        role="img"
        aria-label={`Preview unavailable: ${item.title}`}
        className="grid min-h-64 min-w-64 place-items-center text-muted [grid-area:1/1]"
      >
        <ImageIcon aria-hidden="true" size={48} />
      </span>
    )

  return (
    <>
      {Array.from(sources, (src) => (
        <img
          key={src}
          alt={src === visible || !visible ? item.title : ""}
          className="block h-auto max-h-[calc(100dvh-6rem)] w-auto max-w-full object-contain [grid-area:1/1]"
          decoding="async"
          fetchPriority={
            src === original && visible && !inspecting ? "auto" : "high"
          }
          height={item.height}
          width={item.width}
          style={{
            width: width && height ? "100%" : undefined,
            visibility: visible && src !== visible ? "hidden" : undefined,
          }}
          onError={() => fail(src)}
          onLoad={({ currentTarget }) => void loaded(currentTarget, src)}
          src={src}
        />
      ))}
    </>
  )
}
