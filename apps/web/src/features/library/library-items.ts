import type { LibraryItem, MediaKind } from "@akasha/contracts"

export type LibrarySortOrder = "newest" | "oldest" | "title"

type FilterLibraryItemsOptions = {
  mediaFilter: "all" | MediaKind
  rootFolderId: string
  selectedFolderId: string
  sortOrder: LibrarySortOrder
}

const titleCollator = new Intl.Collator(undefined, { sensitivity: "base" })

export function filterLibraryItems(
  items: LibraryItem[],
  options: FilterLibraryItemsOptions
) {
  const { mediaFilter, rootFolderId, selectedFolderId, sortOrder } = options
  const allFolders = selectedFolderId === rootFolderId
  const visible = items.filter(
    (item) =>
      (allFolders || item.folderId === selectedFolderId) &&
      (mediaFilter === "all" || item.kind === mediaFilter)
  )

  if (visible.length < 2) return visible
  if (sortOrder === "title") return visible.sort(compareTitles)

  const direction = sortOrder === "newest" ? -1 : 1
  return visible
    .map((item) => ({ item, timestamp: Date.parse(item.capturedAt) }))
    .sort((left, right) => {
      const difference = (left.timestamp - right.timestamp) * direction
      return difference === 0 ? compareTitles(left.item, right.item) : difference
    })
    .map(({ item }) => item)
}

function compareTitles(left: LibraryItem, right: LibraryItem) {
  return titleCollator.compare(left.title, right.title)
}
