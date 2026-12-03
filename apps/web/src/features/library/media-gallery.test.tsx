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

type GalleryOptions = {
  isSelectionMode?: boolean
  onSelectionChange?: (itemId: string, isSelected: boolean) => void
  selectedItemIds?: ReadonlySet<string>
}

function renderGallery(
  items: LibraryItem[],
  {
    isSelectionMode = false,
    onSelectionChange = vi.fn(),
    selectedItemIds = new Set<string>(),
  }: GalleryOptions = {}
) {
  render(
    <MediaGallery
      isSelectionMode={isSelectionMode}
      items={items}
      onMoveItem={vi.fn()}
      onOpenFolder={vi.fn()}
      onRemoveItem={vi.fn()}
      onSelectionChange={onSelectionChange}
      selectedItemIds={selectedItemIds}
    />
  )
}

describe("MediaGallery selection", () => {
  it("selects a card instead of opening its preview in selection mode", () => {
    const onSelectionChange = vi.fn()
    renderGallery([createItem("image")], {
      isSelectionMode: true,
      onSelectionChange,
    })

    fireEvent.click(
      screen.getByRole("button", { name: "Select image reference" })
    )

    expect(onSelectionChange).toHaveBeenCalledWith("image", true)
    expect(screen.queryByRole("dialog")).toBeNull()
    expect(
      screen.getByRole("checkbox", { name: "Select image reference" })
    ).toBeTruthy()
  })

  it("exposes selected cards as pressed and checked", () => {
    renderGallery([createItem("image")], {
      isSelectionMode: true,
      selectedItemIds: new Set(["image"]),
    })

    expect(
      screen
        .getByRole("button", { name: "Deselect image reference" })
        .getAttribute("aria-pressed")
    ).toBe("true")
    expect(
      screen.getByRole("checkbox", {
        name: "Deselect image reference",
      })
    ).toHaveProperty("checked", true)
  })
})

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

    expect(await screen.findByRole("menuitem", { name: "Move to folder" }))
    expect(screen.queryByRole("menuitem", { name: "Download" })).not.toBeNull()
  })
})

describe("MediaGallery image loading", () => {
  it("keeps originals off the network while browsing and focusing cards", () => {
    vi.useFakeTimers()
    const requests = vi.spyOn(window, "Image")
    const items = Array.from({ length: 6 }, (_, index) =>
      createItem("image", {
        id: String(index),
        title: `Photo ${index}`,
        driveFileId: `photo-${index}`,
      })
    )
    renderGallery(items)
    for (const card of screen.getAllByRole("button", { name: /^Open Photo/ })) {
      fireEvent.pointerEnter(card, { pointerType: "mouse" })
      vi.advanceTimersByTime(500)
      fireEvent.pointerLeave(card)
      fireEvent.focus(card)
    }
    expect(requests).not.toHaveBeenCalled()
    expect(document.querySelector('img[src^="/api/media/photo-"]')).toBeNull()
  })

  it("fills each masonry column through the context-menu trigger", () => {
    renderGallery([createItem("image")])

    expect(
      screen
        .getByRole("button", { name: "Open image reference" })
        .closest('[data-slot="context-menu-trigger"]')?.className
    ).toContain("w-full")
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

  it.each(["cached", "stalled"])(
    "opens the selected original alongside a %s thumbnail and promotes it after decode",
    async (thumbnailState) => {
      renderGallery([createItem("image")])
      fireEvent.click(
        screen.getByRole("button", { name: "Open image reference" })
      )

      const dialog = screen.getByRole("dialog")
      const preview = within(dialog).getByRole("img", {
        name: "image reference",
      })
      expect(preview.getAttribute("src")).toBe(
        "/api/media/image-preview?preview=signed-token"
      )
      expect(preview.getAttribute("fetchpriority")).toBe("high")
      const originals = dialog.querySelectorAll(
        'img[src="/api/media/image-file"]'
      )
      expect(originals).toHaveLength(1)
      if (thumbnailState === "cached") fireEvent.load(preview)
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
    }
  )

  it("sizes the lightbox preview from the original image geometry", () => {
    renderGallery([
      createItem("image", {
        height: 1200,
        width: 1600,
      }),
    ])

    fireEvent.click(
      screen.getByRole("button", { name: "Open image reference" })
    )

    const dialog = screen.getByRole("dialog")
    const preview = dialog.querySelector(
      'img[src="/api/media/image-preview?preview=signed-token"]'
    )
    expect(preview?.getAttribute("width")).toBe("1600")
    expect(preview?.getAttribute("height")).toBe("1200")
  })

  it("opens the original directly after a failed card thumbnail and reserves its geometry", () => {
    renderGallery([createItem("image", { width: 600, height: 800 })])
    const thumbnail = screen.getByRole("img")
    const frame = thumbnail.parentElement!
    fireEvent.error(thumbnail)
    expect(frame.style.aspectRatio).toBe("600 / 800")
    expect(screen.queryByRole("img")).toBeNull()
    fireEvent.click(
      screen.getByRole("button", { name: "Open image reference" })
    )
    const dialog = screen.getByRole("dialog")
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
    fireEvent.click(
      screen.getByRole("button", { name: "Open image reference" })
    )
    const dialog = screen.getByRole("dialog")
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
    fireEvent.click(
      screen.getByRole("button", { name: "Open image reference" })
    )
    const dialog = screen.getByRole("dialog")
    const old = within(dialog).getByRole("img")
    fireEvent.keyDown(window, { key: "ArrowRight" })
    expect(old.isConnected).toBe(false)
    expect(dialog.querySelector('img[src="/api/media/image-file"]')).toBeNull()
    fireEvent.error(within(dialog).getByRole("img", { name: "Next" }))
    expect(
      within(dialog).getByRole("img", { name: "Next" }).getAttribute("src")
    ).toBe("/api/media/next%2Ffile")
  })

  it.each([undefined, "/api/media/image-file"])(
    "requests a single original when there is no distinct thumbnail (%s)",
    (thumbnailUrl) => {
      renderGallery([createItem("image", { thumbnailUrl })])
      fireEvent.click(
        screen.getByRole("button", { name: "Open image reference" })
      )
      const dialog = screen.getByRole("dialog")
      expect(dialog.querySelectorAll("img")).toHaveLength(1)
      const image = within(dialog).getByRole("img", { name: "image reference" })
      expect(image.getAttribute("src")).toBe("/api/media/image-file")
      expect(image.getAttribute("fetchpriority")).toBe("high")
    }
  )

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

  it("renders every item before lazy image loading begins", () => {
    const items = Array.from({ length: 50 }, (_, index) =>
      createItem("image", { id: `image-${index}`, title: `Image ${index}` })
    )

    renderGallery(items)

    expect(
      screen.getAllByRole("button", { name: /^Open Image / })
    ).toHaveLength(50)
  })
})
