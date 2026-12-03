import { useEffect, useState } from "react"
import { ImageIcon } from "@phosphor-icons/react"
import type { RefObject } from "react"
import type { LibraryItem } from "@akasha/contracts"

const renditionSizes = [1024, 1600, 2560]
const fallbackDelayMs = 1200

type Pixels = { width: number; height: number }

function signedPreview(thumbnail: string | undefined, original: string) {
  if (!thumbnail || !URL.canParse(thumbnail, window.location.href)) return
  const url = new URL(thumbnail, window.location.href)
  if (
    url.origin === window.location.origin &&
    url.pathname === original &&
    url.searchParams.get("preview")
  )
    return url
}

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

function fitScale(frame: HTMLElement, width: number, height: number) {
  // Layout dimensions exclude the modal entrance animation and inspection transform.
  const box = frame.getBoundingClientRect()
  return Math.min(
    1,
    ((frame.clientWidth || box.width) * window.devicePixelRatio) / width,
    ((frame.clientHeight || box.height) * window.devicePixelRatio) / height
  )
}

export function LightboxImage({
  item,
  thumbnailUrl,
  inspecting,
  frame,
}: {
  item: LibraryItem
  thumbnailUrl: string | undefined
  inspecting: boolean
  frame: RefObject<HTMLDivElement | null>
}) {
  const original = `/api/media/${encodeURIComponent(item.driveFileId)}`
  const { width = 0, height = 0, mimeType } = item
  const longest = Math.max(width, height)
  const url = signedPreview(thumbnailUrl, original)
  const eligible = Boolean(
    url &&
    width &&
    height &&
    longest > renditionSizes[0] &&
    (mimeType === "image/jpeg" ||
      mimeType === "image/png" ||
      mimeType === "image/webp") &&
    (item.byteSize === undefined || item.byteSize > 64 * 1024)
  )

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

  const tier = renditionSizes.find((size) => size >= Math.ceil(scale * longest))
  const target = { width: width * scale, height: height * scale }
  let rendition: string | undefined
  if (measuring && !smallFailed && url && scale > 0 && tier && tier < longest) {
    url.searchParams.set("size", String(tier))
    rendition = url.pathname + url.search
  }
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
