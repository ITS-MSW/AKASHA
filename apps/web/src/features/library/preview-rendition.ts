import type { LibraryItem } from "@akasha/contracts"

const renditionSizes = [1024, 1600, 2560]

export function signedRenditionSource(
  item: LibraryItem,
  thumbnail: string | undefined
) {
  const { width, height, mimeType } = item
  if (
    item.kind !== "image" ||
    !width ||
    !height ||
    Math.max(width, height) <= renditionSizes[0] ||
    (item.byteSize !== undefined && item.byteSize <= 64 * 1024) ||
    (mimeType !== "image/jpeg" &&
      mimeType !== "image/png" &&
      mimeType !== "image/webp") ||
    !thumbnail ||
    !URL.canParse(thumbnail, window.location.href)
  )
    return

  const url = new URL(thumbnail, window.location.href)
  if (
    url.origin === window.location.origin &&
    !url.username &&
    !url.password &&
    url.pathname === `/api/media/${encodeURIComponent(item.driveFileId)}` &&
    url.searchParams.get("preview")
  )
    return url
}

export function renditionForScale(source: URL, scale: number, longest: number) {
  const tier = renditionSizes.find((size) => size >= Math.ceil(scale * longest))
  if (scale <= 0 || !tier || tier >= longest) return
  const url = new URL(source)
  url.searchParams.set("size", String(tier))
  return url.pathname + url.search
}

export function frameSize(
  width: number,
  height: number,
  availableWidth = "100%"
) {
  return {
    width: `min(${availableWidth}, 100rem, ${width}px, calc((100dvh - 6rem) * ${width / height}))`,
    aspectRatio: `${width} / ${height}`,
  }
}

export function fitScale(frame: HTMLElement, width: number, height: number) {
  // Layout dimensions exclude the modal entrance animation and inspection transform.
  const box = frame.getBoundingClientRect()
  return Math.min(
    1,
    ((frame.clientWidth || box.width) * window.devicePixelRatio) / width,
    ((frame.clientHeight || box.height) * window.devicePixelRatio) / height
  )
}
