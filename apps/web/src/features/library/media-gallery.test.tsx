// @vitest-environment jsdom

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { LibraryItem } from "@akasha/contracts"

import { MediaGallery } from "./media-gallery"

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

function createItem(
  kind: LibraryItem["kind"],
  overrides: Partial<LibraryItem> = {}
): LibraryItem {
  return {
    capturedAt: "2026-08-23T10:00:00.000Z",
    driveFileId: `${kind}-file`,
    folderId: "references",
    id: kind,
    kind,
    mimeType: kind === "image" ? "image/jpeg" : "video/mp4",
    sourceLabel: "example.com",
    sourceUrl: `https://example.com/${kind}`,
    storageMode: "binary",
    thumbnailUrl: `/api/media/${kind}-preview?preview=signed-token`,
    title: `${kind} reference`,
    ...overrides,
  }
}

function renderGallery(items: LibraryItem[], isSelectionMode = false) {
  render(
    <MediaGallery
      isSelectionMode={isSelectionMode}
      items={items}
      onMoveItem={vi.fn()}
      onOpenFolder={vi.fn()}
      onRemoveItem={vi.fn()}
      onSelectionChange={vi.fn()}
      selectedItemIds={new Set()}
    />
  )
}

function openImagePreview() {
  fireEvent.click(screen.getByRole("button", { name: "Open image reference" }))
  return screen.getByRole("dialog")
}

describe("MediaGallery context menu", () => {
  it("downloads the full image with its title and file extension", async () => {
    let downloadLink: HTMLAnchorElement | undefined
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(
      function captureDownload(this: HTMLAnchorElement) {
        downloadLink = this
      }
    )
    renderGallery([createItem("image")])

    fireEvent.contextMenu(
      screen.getByRole("button", { name: "Open image reference" })
    )
    fireEvent.click(await screen.findByRole("menuitem", { name: "Download" }))

    expect(downloadLink?.getAttribute("href")).toBe("/api/media/image-file")
    expect(downloadLink?.download).toBe("image reference.jpg")
  })

  it("offers downloads for stored videos", async () => {
    renderGallery([createItem("video")])

    fireEvent.contextMenu(
      screen.getByRole("button", { name: "Open video reference" })
    )

    expect(
      await screen.findByRole("menuitem", { name: "Download" })
    ).toBeTruthy()
  })
})

describe("MediaGallery image loading", () => {
  it("renders all cards without requesting originals on hover or focus", () => {
    vi.useFakeTimers()
    const requests = vi.spyOn(window, "Image")
    const items = Array.from({ length: 50 }, (_, index) =>
      createItem("image", {
        id: String(index),
        title: `Photo ${index}`,
        driveFileId: `photo-${index}`,
      })
    )
    renderGallery(items)
    const cards = screen.getAllByRole("button", { name: /^Open Photo/ })
    expect(cards).toHaveLength(items.length)
    for (const card of [cards[0], cards[cards.length - 1]]) {
      fireEvent.pointerEnter(card, { pointerType: "mouse" })
      vi.advanceTimersByTime(500)
      fireEvent.pointerLeave(card)
      fireEvent.focus(card)
    }
    expect(requests).not.toHaveBeenCalled()
    expect(document.querySelector('img[src^="/api/media/photo-"]')).toBeNull()
  })

  it("keeps intrinsic image geometry and limits high-priority previews", () => {
    renderGallery([
      createItem("image", {
        height: 800,
        id: "first",
        title: "First",
        width: 600,
      }),
      createItem("image", { id: "second", title: "Second" }),
      createItem("image", { id: "third", title: "Third" }),
    ])

    const images = screen.getAllByRole("img")
    expect(images).toHaveLength(3)
    expect(images[0]?.getAttribute("fetchpriority")).toBe("high")
    expect(images[0]?.getAttribute("loading")).toBe("eager")
    expect(images[1]?.getAttribute("fetchpriority")).toBe("high")
    expect(images[2]?.getAttribute("fetchpriority")).toBe("auto")
    expect(images[2]?.getAttribute("loading")).toBe("lazy")
    expect(
      images.every((image) => image.getAttribute("decoding") === "async")
    ).toBe(true)
    expect(images[0]?.getAttribute("width")).toBe("600")
    expect(images[0]?.getAttribute("height")).toBe("800")
  })

  it("keeps the thumbnail visible until the original decodes", async () => {
    renderGallery([createItem("image", { width: 1600, height: 1200 })])
    const dialog = openImagePreview()
    const preview = within(dialog).getByRole("img", {
      name: "image reference",
    })
    expect(preview.getAttribute("src")).toBe(
      "/api/media/image-preview?preview=signed-token"
    )
    expect(preview.getAttribute("width")).toBe("1600")
    expect(preview.getAttribute("height")).toBe("1200")
    expect(preview.getAttribute("fetchpriority")).toBe("high")
    const originals = dialog.querySelectorAll(
      'img[src="/api/media/image-file"]'
    )
    expect(originals).toHaveLength(1)
    const original = originals[0]
    expect(original.getAttribute("fetchpriority")).toBe("auto")
    expect(within(dialog).getByRole("img", { name: "image reference" })).toBe(
      preview
    )
    let finishDecoding!: () => void
    Object.defineProperty(original, "decode", {
      value: () =>
        new Promise<void>((resolve) => {
          finishDecoding = resolve
        }),
    })
    fireEvent.load(original)
    expect(preview.isConnected).toBe(true)
    await act(async () => finishDecoding())
    expect(within(dialog).getByRole("img", { name: "image reference" })).toBe(
      original
    )
    expect(preview.isConnected).toBe(false)
  })

  it("opens the original directly after a failed card thumbnail and reserves its geometry", () => {
    renderGallery([createItem("image", { width: 600, height: 800 })])
    const thumbnail = screen.getByRole("img")
    const frame = thumbnail.parentElement!
    fireEvent.error(thumbnail)
    expect(frame.style.aspectRatio).toBe("600 / 800")
    expect(screen.queryByRole("img")).toBeNull()
    const dialog = openImagePreview()
    const original = within(dialog).getByRole("img", {
      name: "image reference",
    })
    expect(original.getAttribute("src")).toBe("/api/media/image-file")
    expect(dialog.querySelectorAll("img")).toHaveLength(1)
    fireEvent.error(original)
    expect(
      within(dialog).getByRole("img", {
        name: "Preview unavailable: image reference",
      })
    ).toBeTruthy()
  })

  it("can inspect the original immediately and keeps the named preview if the original fails", () => {
    renderGallery([createItem("image")])
    const dialog = openImagePreview()
    const preview = within(dialog).getByRole("img", { name: "image reference" })
    fireEvent.click(within(dialog).getByRole("button", { name: "Zoom in" }))
    const original = dialog.querySelector('img[src="/api/media/image-file"]')!
    expect(original.getAttribute("fetchpriority")).toBe("high")
    fireEvent.click(within(dialog).getByRole("button", { name: "Reset zoom" }))
    expect(original.isConnected).toBe(true)
    fireEvent.error(original)
    expect(within(dialog).getByRole("img", { name: "image reference" })).toBe(
      preview
    )
    expect(original.isConnected).toBe(false)
  })

  it("starts over on navigation and falls back when the lightbox thumbnail fails", () => {
    renderGallery([
      createItem("image"),
      createItem("image", {
        id: "next",
        title: "Next",
        driveFileId: "next/file",
      }),
    ])
    const dialog = openImagePreview()
    const old = within(dialog).getByRole("img")
    fireEvent.keyDown(window, { key: "ArrowRight" })
    expect(old.isConnected).toBe(false)
    expect(dialog.querySelector('img[src="/api/media/image-file"]')).toBeNull()
    fireEvent.error(within(dialog).getByRole("img", { name: "Next" }))
    expect(
      within(dialog).getByRole("img", { name: "Next" }).getAttribute("src")
    ).toBe("/api/media/next%2Ffile")
  })

  it("requests the original once when it is also the thumbnail", () => {
    renderGallery([
      createItem("image", { thumbnailUrl: "/api/media/image-file" }),
    ])
    const dialog = openImagePreview()
    expect(dialog.querySelectorAll("img")).toHaveLength(1)
    const image = within(dialog).getByRole("img", { name: "image reference" })
    expect(image.getAttribute("src")).toBe("/api/media/image-file")
    expect(image.getAttribute("fetchpriority")).toBe("high")
  })

  it("keeps pointer-centered inspection across navigation without pointer re-entry", () => {
    renderGallery([
      createItem("image", { id: "first", title: "First" }),
      createItem("image", { id: "second", title: "Second" }),
      createItem("video"),
      createItem("image", { id: "third", title: "Third" }),
    ])
    fireEvent.click(screen.getByRole("button", { name: "Open First" }))
    const dialog = screen.getByRole("dialog")
    let content = within(dialog).getByRole("img", {
      name: "First",
    }).parentElement!
    let frame = content.parentElement!
    const bounds = {
      left: 0,
      top: 0,
      right: 200,
      bottom: 100,
      width: 200,
      height: 100,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }
    const measure = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockReturnValue(bounds)

    fireEvent.pointerEnter(frame, { clientX: 150, clientY: 25 })
    fireEvent.keyDown(window, { key: "Shift", shiftKey: true })
    expect(content.style.transform).toBe("scale(2)")
    expect(content.style.getPropertyValue("--zoom-origin")).toBe("75% 25%")
    fireEvent.keyDown(window, { key: "ArrowRight", shiftKey: true })
    expect(within(dialog).getByRole("img", { name: "Second" })).toBeTruthy()
    expect(content.style.transform).toBe("scale(2)")
    fireEvent.pointerMove(frame, { clientX: 50, clientY: 75, shiftKey: true })
    expect(content.style.getPropertyValue("--zoom-origin")).toBe("25% 75%")

    fireEvent.keyUp(window, { key: "Shift" })
    expect(content.style.transform).toBe("scale(1)")
    measure.mockReturnValue({
      ...bounds,
      right: 100,
      bottom: 200,
      width: 100,
      height: 200,
    })
    fireEvent.keyDown(window, { key: "ArrowRight" })
    const video = dialog.querySelector("video")!
    expect(video.autoplay).toBe(false)
    fireEvent.keyDown(video, { key: "ArrowRight" })
    expect(dialog.querySelector("video")).toBe(video)
    fireEvent.keyDown(window, { key: "Alt", altKey: true })
    fireEvent.keyDown(window, { key: "ArrowRight", altKey: true })
    content = within(dialog).getByRole("img", { name: "Third" }).parentElement!
    frame = content.parentElement!
    expect(within(dialog).getByRole("img", { name: "Third" })).toBeTruthy()
    expect(content.style.getPropertyValue("--zoom-origin")).toBe("50% 37.5%")
    expect(content.style.transform).toBe("scale(2)")
    fireEvent.blur(window)
    expect(content.style.transform).toBe("scale(1)")
    fireEvent.keyDown(window, { key: "ArrowLeft" })
    fireEvent.keyDown(window, { key: "ArrowLeft" })
    content = within(dialog).getByRole("img", { name: "Second" }).parentElement!
    frame = content.parentElement!
    fireEvent.pointerMove(frame, { clientX: 25, clientY: 100, altKey: true })
    expect(content.style.getPropertyValue("--zoom-origin")).toBe("25% 50%")
    fireEvent.pointerLeave(frame)
    expect(content.style.transform).toBe("scale(1)")
    fireEvent.keyDown(window, { key: "ArrowLeft" })
    fireEvent.keyDown(window, { key: "Shift", shiftKey: true })
    expect(
      within(dialog).getByRole("img", { name: "First" }).parentElement!.style
        .transform
    ).toBe("scale(1)")
  })
})

describe("opened image renditions", () => {
  const small = "/api/media/image-file?preview=signed-token"
  const original = "/api/media/image-file"
  const beforeDensity = window.devicePixelRatio
  afterEach(() => {
    Object.defineProperty(window, "devicePixelRatio", {
      configurable: true,
      value: beforeDensity,
    })
  })

  function openPhoto(
    width = 800,
    height = 450,
    dpr = 1,
    item: Partial<LibraryItem> = {}
  ) {
    Object.defineProperty(window, "devicePixelRatio", {
      configurable: true,
      value: dpr,
    })
    const box = { width, height }
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
      () => new DOMRect(0, 0, box.width, box.height)
    )
    renderGallery([
      createItem("image", {
        thumbnailUrl: small,
        width: 4800,
        height: 2700,
        ...item,
      }),
    ])
    const dialog = openImagePreview()
    const img = (src: string) =>
      dialog.querySelector<HTMLImageElement>(`img[src="${src}"]`)
    return { box, dialog, img }
  }
  async function loadImage(
    img: HTMLImageElement,
    width: number,
    height: number
  ) {
    Object.defineProperties(img, {
      naturalWidth: { value: width },
      naturalHeight: { value: height },
      decode: { value: () => Promise.resolve() },
    })
    await act(async () => {
      fireEvent.load(img)
    })
  }

  function warmable(id: string) {
    return createItem("image", {
      id,
      title: id,
      driveFileId: id,
      width: 4800,
      height: 2700,
      thumbnailUrl: `/api/media/${id}?preview=signed-token`,
    })
  }

  function observeWarms(width = 1100, height = 619) {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 0, width, height)
    )
    const images: HTMLImageElement[] = []
    vi.spyOn(window, "Image").mockImplementation(function () {
      const image = document.createElement("img")
      images.push(image)
      return image
    })
    return images
  }

  it("warms the opened URL after dwell and only the next URL after sharp decode", async () => {
    vi.useFakeTimers()
    const warms = observeWarms()
    const items = ["dwell", "adjacent", "last"].map(warmable)
    renderGallery(items)
    const card = (id: string) =>
      screen.getByRole("button", { name: "Open " + id })
    fireEvent.pointerEnter(card("last"), { pointerType: "mouse" })
    vi.advanceTimersByTime(50)
    fireEvent.pointerLeave(card("last"))
    vi.advanceTimersByTime(200)
    expect(warms).toHaveLength(0)
    fireEvent.pointerEnter(card("dwell"), { pointerType: "mouse" })
    vi.advanceTimersByTime(200)
    expect(warms).toHaveLength(1)
    expect(warms[0].fetchPriority).toBe("low")
    fireEvent.click(card("dwell"))
    const dialog = screen.getByRole("dialog")
    const sharp = () =>
      dialog.querySelector<HTMLImageElement>('img[src*="size="]')!
    expect(sharp().src).toBe(warms[0].src)
    expect(sharp().src).toContain("size=1600")
    expect(sharp().getAttribute("fetchpriority")).toBe("high")
    await loadImage(sharp(), 1600, 900)
    // Hold the speculative load event: a second speculative transfer must wait.
    expect(warms).toHaveLength(1)
    fireEvent.load(warms[0])
    expect(warms).toHaveLength(2)
    expect(warms[1].src).toContain(
      "/api/media/adjacent?preview=signed-token&size=1600"
    )
    fireEvent.load(warms[1])
    fireEvent.keyDown(window, { key: "ArrowRight" })
    expect(sharp().src).toBe(warms[1].src)
    fireEvent.keyDown(window, { key: "ArrowLeft" })
    await loadImage(sharp(), 1600, 900)
    expect(warms).toHaveLength(2)
  })

  it("warms on keyboard focus and immediate primary touch, keeping only live intent", () => {
    vi.useFakeTimers()
    const warms = observeWarms()
    const items = ["keyboard", "abandoned", "touch"].map(warmable)
    renderGallery(items)
    const [first, second, third] = screen.getAllByRole("button", {
      name: /^Open /,
    })
    act(() => first.focus())
    vi.advanceTimersByTime(200)
    expect(warms).toHaveLength(1)
    expect(warms[0].src).toContain("/keyboard?preview=")
    fireEvent.pointerEnter(second, { pointerType: "mouse" })
    vi.advanceTimersByTime(200)
    expect(warms).toHaveLength(1)
    fireEvent.pointerLeave(second)
    fireEvent.load(warms[0])
    expect(warms).toHaveLength(1)
    fireEvent.pointerDown(third, {
      pointerType: "touch",
      button: 0,
      isPrimary: true,
    })
    expect(warms).toHaveLength(2)
    expect(warms[1].src).toContain("/touch?preview=signed-token&size=1600")
    fireEvent.load(warms[1])
  })

  it("skips selection, data saver, slow connections, unsafe URLs and native-only images", () => {
    const warms = observeWarms()
    const item = warmable("restricted")
    function touch(name: string) {
      fireEvent.pointerDown(screen.getByRole("button", { name }), {
        pointerType: "touch",
        button: 0,
        isPrimary: true,
      })
    }
    renderGallery([item], true)
    touch("Select restricted")
    cleanup()
    renderGallery([
      item,
      {
        ...warmable("external"),
        thumbnailUrl: "https://other.example/api/media/external?preview=token",
      },
      { ...warmable("small"), byteSize: 1000 },
    ])
    touch("Open external")
    touch("Open small")
    const connection = { saveData: true, effectiveType: "4g" }
    Object.defineProperty(navigator, "connection", {
      value: connection,
      configurable: true,
    })
    try {
      touch("Open restricted")
      connection.saveData = false
      connection.effectiveType = "3g"
      touch("Open restricted")
      expect(warms).toHaveLength(0)
    } finally {
      Reflect.deleteProperty(navigator, "connection")
    }
  })

  it("decodes one sharp portrait rendition on a high-density screen", async () => {
    const { dialog, img } = openPhoto(410, 820, 3, {
      width: 2400,
      height: 4800,
    })
    const url = small + "&size=2560"
    expect(img(small)).toBeTruthy()
    expect(img(original)).toBeNull()
    expect(dialog.querySelectorAll('img[src*="size="]')).toHaveLength(1)
    const rendition = img(url)!
    expect(rendition.getAttribute("fetchpriority")).toBe("high")
    await loadImage(rendition, 1280, 2560)
    expect(within(dialog).getByRole("img", { name: "image reference" })).toBe(
      rendition
    )
    expect(img(small)).toBeNull()
    expect(img(original)).toBeNull()
  })

  it("keeps the decoded image on resize and requests native detail on zoom", async () => {
    const { box, dialog, img } = openPhoto()
    const first = img(small + "&size=1024")!
    await loadImage(first, 1024, 576)
    box.width = 1040
    box.height = 585
    fireEvent(window, new Event("resize"))
    const second = img(small + "&size=1600")!
    expect(within(dialog).getByRole("img")).toBe(first)
    await loadImage(second, 1600, 900)
    expect(img(original)).toBeNull()
    Object.defineProperty(window, "devicePixelRatio", { value: 2 })
    fireEvent(window, new Event("resize"))
    expect(img(small + "&size=2560")).toBeTruthy()
    fireEvent.click(within(dialog).getByRole("button", { name: "Zoom in" }))
    const full = img(original)!
    expect(full.getAttribute("fetchpriority")).toBe("high")
    expect(within(dialog).getByRole("img")).toBe(second)
    fireEvent.click(within(dialog).getByRole("button", { name: "Reset zoom" }))
    await loadImage(full, 4800, 2700)
    expect(dialog.querySelectorAll("img")).toHaveLength(1)
    expect(within(dialog).getByRole("img")).toBe(full)
  })

  it.each(["error", "insufficient pixels", "cropped"])(
    "falls back to the original on a derivative %s",
    async (reason) => {
      const { img } = openPhoto()
      const derivative = img(small + "&size=1024")!
      if (reason === "error") fireEvent.error(derivative)
      else
        await loadImage(
          derivative,
          reason === "cropped" ? 1024 : 320,
          reason === "cropped" ? 1024 : 180
        )
      expect(img(original)).toBeTruthy()
      expect(img(small)).toBeTruthy()
      expect(derivative.isConnected).toBe(false)
    }
  )

  it("lets a slow rendition become visible while the timeout fallback is still downloading", async () => {
    vi.useFakeTimers()
    const { dialog, img } = openPhoto()
    const derivative = img(small + "&size=1024")!
    expect(img(original)).toBeNull()
    act(() => vi.advanceTimersByTime(1200))
    const full = img(original)!
    expect(full).toBeTruthy()
    expect(derivative.isConnected).toBe(true)
    await loadImage(derivative, 1024, 576)
    expect(within(dialog).getByRole("img")).toBe(derivative)
    await loadImage(full, 4800, 2700)
    expect(within(dialog).getByRole("img")).toBe(full)
    expect(derivative.isConnected).toBe(false)
  })

  it("keeps a WebP rendition visible until native pixels replace it", async () => {
    const { dialog, img } = openPhoto(800, 450, 1, { mimeType: "image/webp" })
    const derivative = img(small + "&size=1024")!
    const full = img(original)!
    expect(full).toBeTruthy()
    await loadImage(derivative, 1024, 576)
    expect(within(dialog).getByRole("img")).toBe(derivative)
    await loadImage(full, 4800, 2700)
    expect(within(dialog).getByRole("img")).toBe(full)
    expect(dialog.querySelectorAll("img")).toHaveLength(1)
  })

  it.each([
    { width: 800, height: 450 },
    { width: undefined },
    { byteSize: 8192 },
    { mimeType: "image/gif" },
    { thumbnailUrl: "/legacy/preview?preview=signed-token" },
    {
      thumbnailUrl:
        "https://other.example/api/media/image-file?preview=signed-token",
    },
  ])("uses the original directly for an ineligible source %j", (overrides) => {
    const { dialog, img } = openPhoto(640, 360, 1, overrides)
    expect(img(original)).toBeTruthy()
    expect(dialog.querySelector('img[src*="size="]')).toBeNull()
  })

  it("resets button zoom before choosing the next item's rendition", () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 0, 800, 450)
    )
    renderGallery(
      ["first", "second"].map((id) =>
        createItem("image", {
          id,
          title: id,
          driveFileId: id,
          width: 4800,
          height: 2700,
          thumbnailUrl: `/api/media/${id}?preview=signed`,
        })
      )
    )
    fireEvent.click(screen.getByRole("button", { name: "Open first" }))
    const dialog = screen.getByRole("dialog")
    fireEvent.click(within(dialog).getByRole("button", { name: "Zoom in" }))
    expect(dialog.querySelector('img[src="/api/media/first"]')).toBeTruthy()
    fireEvent.keyDown(window, { key: "ArrowRight" })
    expect(
      dialog.querySelector(
        'img[src="/api/media/second?preview=signed&size=1024"]'
      )
    ).toBeTruthy()
    expect(dialog.querySelector('img[src="/api/media/second"]')).toBeNull()
  })

  it("requests native detail if resize outgrows the actual pixels within the same tier", async () => {
    const { box, img } = openPhoto()
    await loadImage(img(small + "&size=1024")!, 832, 468)
    expect(img(original)).toBeNull()
    box.width = 960
    box.height = 540
    fireEvent(window, new Event("resize"))
    expect(img(original)).toBeTruthy()
  })

  it("keeps native pixels if the original decodes before the rendition", async () => {
    const { dialog, img } = openPhoto(800, 450, 1, { mimeType: "image/png" })
    const rendition = img(small + "&size=1024")!
    const full = img(original)!
    await loadImage(full, 4800, 2700)
    expect(rendition.isConnected).toBe(false)
    expect(within(dialog).getByRole("img")).toBe(full)
  })

  it("uses the original when the screen exceeds the largest tier", () => {
    const { dialog, img } = openPhoto(1440, 810, 2)
    expect(img(original)).toBeTruthy()
    expect(dialog.querySelector('img[src*="size="]')).toBeNull()
  })
})
