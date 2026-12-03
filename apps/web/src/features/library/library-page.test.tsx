// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import { toastQueue } from "@heroui/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { LibraryPage } from "./library-page"

const emptyLibrary = { folders: [], items: [], rootFolderId: "root" }
const poolStorageKey = "akasha:temporary-pool:root"
const storedPool = () =>
  JSON.parse(localStorage.getItem(poolStorageKey) ?? "null")
const button = (name: string) => screen.getByRole("button", { name })
const pool = () =>
  within(screen.getByRole("complementary", { name: "Temporary pool" }))

type PageProps = React.ComponentProps<typeof LibraryPage>

function renderLibrary(
  snapshot: Partial<PageProps["initialSnapshot"]> = {},
  props: Omit<PageProps, "initialSnapshot"> = {}
) {
  return render(
    <LibraryPage
      initialSnapshot={{ ...emptyLibrary, ...snapshot }}
      {...props}
    />
  )
}

function chooseFilterOrSort(option: string) {
  fireEvent.click(button("Filter and sort"))
  fireEvent.click(screen.getByText(option))
  fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" })
}

const actionMocks = vi.hoisted(() => ({
  createLibraryFolder: vi.fn(),
  moveLibraryFolder: vi.fn(),
  moveLibraryItems: vi.fn(),
  removeLibraryFolder: vi.fn(),
  removeLibraryItems: vi.fn(),
  renameLibraryFolder: vi.fn(),
}))

vi.mock("./library.functions", () => actionMocks)

vi.mock("@tanstack/react-router", async () => {
  const { forwardRef } = await import("react")

  return {
    Link: forwardRef<
      HTMLAnchorElement,
      React.ComponentProps<"a"> & { search?: unknown; to?: string }
    >(function TestLink({ search: _search, to = "/", ...props }, ref) {
      return <a {...props} href={to} ref={ref} />
    }),
    useNavigate: () => vi.fn(),
  }
})

const TestResizeObserver = globalThis.ResizeObserver

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", TestResizeObserver)
  vi.stubGlobal("CSS", { escape: (value: string) => value })
  for (const action of Object.values(actionMocks)) action.mockReset()
})

afterEach(async () => {
  cleanup()
  if (toastQueue.visibleToasts.length) {
    toastQueue.clear()
    await waitFor(() => expect(toastQueue.visibleToasts).toHaveLength(0))
  }
  sessionStorage.clear()
  localStorage.clear()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe("LibraryPage", () => {
  it("collects across folders, restores the pool, and dismisses without deleting assets", () => {
    const snapshot = {
      folders: [
        { id: "source", name: "Source", parentId: null },
        { id: "target", name: "Target", parentId: null },
      ],
      items: [
        createLibraryItem("one", "First asset", "source"),
        createLibraryItem("two", "Second asset", "target"),
      ],
      rootFolderId: "root",
    }
    sessionStorage.setItem(poolStorageKey, JSON.stringify(["one", "one"]))
    const page = renderLibrary(snapshot, { requestedFolderId: "source" })
    expect(sessionStorage.getItem(poolStorageKey)).toBeNull()
    expect(storedPool()).toEqual(["one"])
    page.rerender(
      <LibraryPage initialSnapshot={snapshot} requestedFolderId="target" />
    )
    expect(
      pool().getByRole("button", { name: "Open First asset" })
    ).toBeTruthy()
    fireEvent.keyDown(window, { key: "m" })
    fireEvent.click(button("Select Second asset"))
    fireEvent.click(button("Add selected assets to pool"))
    expect(storedPool()).toEqual(["one", "two"])
    fireEvent.click(button("Collapse pool"))
    expect(screen.queryByRole("complementary")).toBeNull()
    expect(document.activeElement).toBe(button("Temporary pool"))
    page.unmount()
    renderLibrary(snapshot)
    fireEvent.click(pool().getByRole("button", { name: "Open First asset" }))
    const preview = screen.getByRole("dialog", { name: "First asset" })
    fireEvent.click(within(preview).getByRole("button", { name: "Close" }))
    fireEvent.click(
      pool().getByRole("button", { name: "Remove from pool: First asset" })
    )
    expect(
      pool().queryByRole("button", { name: "Open First asset" })
    ).toBeNull()
    fireEvent.click(pool().getByRole("button", { name: "Dismiss pool" }))
    expect(localStorage.getItem(poolStorageKey)).toBe("null")
    expect(button("Open First asset")).toBeTruthy()
    expect(button("Open Second asset")).toBeTruthy()
    cleanup()
    sessionStorage.setItem(poolStorageKey, JSON.stringify(["one"]))
    renderLibrary(snapshot)
    expect(screen.queryByRole("complementary")).toBeNull()
    fireEvent(
      window,
      new StorageEvent("storage", {
        key: poolStorageKey,
        newValue: JSON.stringify(["two"]),
        storageArea: localStorage,
      })
    )
    expect(
      pool().getByRole("button", {
        name: "Open Second asset",
      })
    ).toBeTruthy()
    fireEvent(
      window,
      new StorageEvent("storage", {
        key: poolStorageKey,
        newValue: "null",
        storageArea: localStorage,
      })
    )
    expect(screen.queryByRole("complementary")).toBeNull()
    for (const action of Object.values(actionMocks))
      expect(action).not.toHaveBeenCalled()
  })

  it("recovers from invalid or blocked pool storage and isolates libraries", () => {
    localStorage.setItem(poolStorageKey, '{"invalid":true}')
    const snapshot = {
      folders: [],
      items: [createLibraryItem("one", "First asset")],
      rootFolderId: "root",
    }
    let page = renderLibrary(snapshot)
    expect(screen.queryByRole("complementary")).toBeNull()
    page.unmount()
    sessionStorage.setItem(poolStorageKey, JSON.stringify(["one"]))
    const originalGet = Storage.prototype.getItem
    const getItem = vi
      .spyOn(Storage.prototype, "getItem")
      .mockImplementation(function (this: Storage, key) {
        if (this === localStorage) throw new Error("Storage blocked")
        return originalGet.call(this, key)
      })
    const setItem = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => {
        throw new Error("Storage blocked")
      })
    page = renderLibrary(snapshot)
    expect(sessionStorage.getItem(poolStorageKey)).toBe('["one"]')
    fireEvent.click(
      pool().getByRole("button", {
        name: "Remove from pool: First asset",
      })
    )
    fireEvent.click(button("Add to pool: First asset"))
    expect(
      pool().getByRole("button", {
        name: "Open First asset",
      })
    ).toBeTruthy()
    setItem.mockRestore()
    getItem.mockRestore()
    page.rerender(
      <LibraryPage
        initialSnapshot={{ ...snapshot, rootFolderId: "other-root" }}
      />
    )
    expect(screen.queryByRole("complementary")).toBeNull()
    fireEvent.click(button("Temporary pool"))
    expect(
      pool().queryByRole("button", {
        name: "Open First asset",
      })
    ).toBeNull()
  })

  it("adds the active preview to the pool with P or its action without closing", () => {
    const snapshot = {
      folders: [],
      rootFolderId: "root",
      items: [
        createLibraryItem("one", "First asset"),
        { ...createLibraryItem("two", "Second asset"), kind: "video" as const },
      ],
    }
    renderLibrary(snapshot)
    fireEvent.click(button("Open First asset"))
    fireEvent.keyDown(window, { key: "p" })
    expect(storedPool()).toEqual(["one"])
    expect(screen.getByRole("dialog").getAttribute("aria-label")).toBe(
      "First asset"
    )
    expect(button("Added to pool").hasAttribute("disabled")).toBe(true)
    fireEvent.keyDown(window, { key: "p" })
    fireEvent.keyDown(window, { key: "ArrowRight" })
    fireEvent.click(button("Add to pool"))
    expect(storedPool()).toEqual(["one", "two"])
    const preview = screen.getByRole("dialog", { name: "Second asset" })
    fireEvent.click(within(preview).getByRole("button", { name: "Close" }))
    fireEvent.click(
      pool().getByRole("button", {
        name: "Open First asset",
      })
    )
    fireEvent.keyDown(window, { key: "p" })
    expect(button("Added to pool")).toBeTruthy()
    expect(storedPool()).toEqual(["one", "two"])
  })

  it("ignores pool shortcuts outside preview, while typing, or beneath another dialog", () => {
    renderLibrary({
      items: [createLibraryItem("one", "First asset")],
    })
    fireEvent.keyDown(window, { key: "p" })
    expect(localStorage.getItem(poolStorageKey)).toBeNull()
    fireEvent.click(button("Open First asset"))
    const dialog = screen.getByRole("dialog")
    const input = document.createElement("input")
    dialog.append(input)
    fireEvent.keyDown(input, { key: "p" })
    input.remove()
    for (const modifier of [
      "ctrlKey",
      "altKey",
      "metaKey",
      "shiftKey",
      "repeat",
      "isComposing",
    ]) {
      fireEvent.keyDown(window, { key: "p", [modifier]: true })
    }
    const other = document.createElement("div")
    other.setAttribute("role", "dialog")
    document.body.append(other)
    fireEvent.keyDown(window, { key: "p" })
    other.remove()
    expect(localStorage.getItem(poolStorageKey)).toBeNull()
    fireEvent.keyDown(window, { key: "p" })
    expect(storedPool()).toEqual(["one"])
  })

  it("adds a created folder without reloading the Drive library", async () => {
    const onRefresh = vi.fn()
    actionMocks.createLibraryFolder.mockResolvedValueOnce({
      id: "design",
      name: "Design",
    })
    renderLibrary({}, { onRefresh })

    fireEvent.click(button("Create folder"))
    const dialog = screen.getByRole("dialog")
    fireEvent.change(
      within(dialog).getByRole("textbox", { name: "Folder name" }),
      { target: { value: "Design" } }
    )
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Create folder" })
    )

    await screen.findByText("No media here yet.")
    fireEvent.click(screen.getByRole("radio", { name: "Folders" }))

    expect(await screen.findByText("Design")).toBeTruthy()
    expect(onRefresh).not.toHaveBeenCalled()
  })

  it("opens the image picker with the U shortcut", () => {
    const click = vi
      .spyOn(HTMLInputElement.prototype, "click")
      .mockImplementation(() => undefined)

    renderLibrary()

    fireEvent.keyDown(window, { key: "u" })
    expect(click).toHaveBeenCalledOnce()
  })

  it("shows the current upload destination while files are dragged", () => {
    renderLibrary()

    const uploadZone = document.querySelector("[data-library-upload-zone]")
    expect(uploadZone).toBeTruthy()
    fireEvent.dragEnter(uploadZone!, { dataTransfer: { types: ["Files"] } })
    expect(screen.getByText("Drop into Akasha")).toBeTruthy()
    fireEvent.dragLeave(uploadZone!, { dataTransfer: { types: ["Files"] } })
    expect(screen.queryByText("Drop into Akasha")).toBeNull()
  })

  it("enters selection mode from the toolbar or M shortcut", () => {
    renderLibrary({
      items: [createLibraryItem("one", "First asset")],
    })

    fireEvent.click(button("Select multiple assets"))
    expect(button("Exit selection mode").getAttribute("aria-pressed")).toBe(
      "true"
    )

    fireEvent.keyDown(window, { key: "Escape" })
    expect(button("Select multiple assets")).toBeTruthy()

    fireEvent.keyDown(window, { key: "m" })
    expect(
      screen.getByRole("checkbox", { name: "Select First asset" })
    ).toBeTruthy()
  })

  it("opens bulk move and delete actions for selected assets", () => {
    renderLibrary({
      folders: [
        { id: "source", name: "Source", parentId: null },
        { id: "target", name: "Target", parentId: null },
      ],
      items: [
        createLibraryItem("one", "First asset", "source"),
        createLibraryItem("two", "Second asset", "source"),
      ],
    })

    fireEvent.keyDown(window, { key: "m" })
    fireEvent.click(button("Select First asset"))
    fireEvent.click(button("Select Second asset"))

    expect(screen.queryByRole("dialog")).toBeNull()
    expect(button("Deselect First asset").getAttribute("aria-pressed")).toBe(
      "true"
    )
    expect(
      screen.getByRole("checkbox", { name: "Deselect First asset" })
    ).toHaveProperty("checked", true)
    fireEvent.click(button("Move selected assets"))
    expect(screen.getByRole("heading", { name: "Move 2 assets" })).toBeTruthy()
    fireEvent.click(button("Cancel"))

    fireEvent.click(button("Delete selected assets"))
    expect(
      screen.getByRole("heading", { name: "Delete 2 assets?" })
    ).toBeTruthy()
  })

  it("returns to the parent folder from both library views with ArrowDown", () => {
    const onFolderNavigate = vi.fn()

    renderLibrary(
      {
        folders: [
          { id: "parent", name: "Parent", parentId: null },
          { id: "current", name: "Current", parentId: "parent" },
        ],
      },
      { onFolderNavigate, requestedFolderId: "current" }
    )

    fireEvent.keyDown(window, { key: "ArrowDown" })
    expect(onFolderNavigate).toHaveBeenCalledWith("parent")

    fireEvent.keyDown(window, { key: "s" })
    expect(
      screen
        .getByRole("radio", { name: "Folders" })
        .getAttribute("aria-checked")
    ).toBe("true")
    fireEvent.keyDown(window, { key: "ArrowDown" })

    expect(onFolderNavigate).toHaveBeenNthCalledWith(2, "parent")
    fireEvent.keyDown(window, { key: "S" })
    expect(
      screen.getByRole("radio", { name: "All" }).getAttribute("aria-checked")
    ).toBe("true")
  })

  it("opens the focused media folder with ArrowUp from the All view", () => {
    const onFolderNavigate = vi.fn()

    renderLibrary(
      {
        folders: [{ id: "references", name: "References", parentId: null }],
        items: [createLibraryItem("item", "Connected reference", "references")],
      },
      { onFolderNavigate }
    )

    const media = button("Open Connected reference")
    media.focus()
    fireEvent.keyDown(media, { key: "ArrowUp" })

    expect(onFolderNavigate).toHaveBeenCalledWith("references")
  })

  it("filters the library from the icon-only menu", () => {
    renderLibrary({
      items: [
        createLibraryItem("image-file", "Image reference"),
        {
          ...createLibraryItem("video-file", "Video reference"),
          kind: "video",
        },
      ],
    })

    chooseFilterOrSort("Videos")
    expect(
      screen.queryByRole("button", { name: "Open Image reference" })
    ).toBeNull()
    fireEvent.click(button("Open Video reference"))
    const preview = screen.getByRole("dialog", { name: "Video reference" })
    const video = preview.querySelector("video")
    expect(video?.getAttribute("preload")).toBe("metadata")
    expect(video?.getAttribute("src")).toBe("/api/media/video-file")
    fireEvent.click(within(preview).getByRole("button", { name: "Close" }))

    chooseFilterOrSort("Images")
    expect(button("Open Image reference")).toBeTruthy()
    expect(
      screen.queryByRole("button", { name: "Open Video reference" })
    ).toBeNull()

    fireEvent.keyDown(window, { key: "f" })
    expect(button("Open Video reference")).toBeTruthy()
    expect(
      screen.queryByRole("button", { name: "Open Image reference" })
    ).toBeNull()

    fireEvent.keyDown(window, { key: "F" })
    expect(button("Open Image reference")).toBeTruthy()
    expect(button("Open Video reference")).toBeTruthy()
  })

  it("sorts the library from the icon-only menu", () => {
    renderLibrary({
      items: [
        createLibraryItem(
          "older",
          "Alpha older",
          "root",
          "2026-08-20T10:00:00.000Z"
        ),
        createLibraryItem(
          "newer",
          "Zulu newest",
          "root",
          "2026-08-30T10:00:00.000Z"
        ),
      ],
    })

    const visibleTitles = () =>
      within(screen.getByLabelText("Saved media"))
        .getAllByRole("button")
        .map((item) => item.ariaLabel)
    expect(visibleTitles()).toEqual(["Open Zulu newest", "Open Alpha older"])

    chooseFilterOrSort("Title")

    expect(visibleTitles()).toEqual(["Open Alpha older", "Open Zulu newest"])
  })
})

function createLibraryItem(
  id: string,
  title: string,
  folderId = "root",
  capturedAt = "2026-08-23T10:00:00.000Z"
) {
  return {
    capturedAt,
    driveFileId: id,
    folderId,
    id,
    kind: "image" as const,
    sourceLabel: "example.com",
    sourceUrl: `https://example.com/${id}`,
    storageMode: "binary" as const,
    thumbnailUrl: `/api/media/${id}`,
    title,
  }
}
