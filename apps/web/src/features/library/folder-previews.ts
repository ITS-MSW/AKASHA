import type { LibraryFolder, LibraryItem } from "@akasha/contracts"

const maximumFolderPreviews = 3

export function getFolderPreviews(
  visibleFolders: LibraryFolder[],
  libraryFolders: LibraryFolder[],
  items: LibraryItem[]
) {
  const result = new Map<string, LibraryItem[]>()
  if (!visibleFolders.length) return result

  const children = new Map<string, string[]>()
  for (const folder of libraryFolders) {
    if (!folder.parentId) continue
    const siblings = children.get(folder.parentId)
    if (siblings) siblings.push(folder.id)
    else children.set(folder.parentId, [folder.id])
  }

  const media = new Map<string, LibraryItem[]>()
  for (const item of items) {
    if (!item.thumbnailUrl) continue
    const previews = media.get(item.folderId)
    if (!previews) media.set(item.folderId, [item])
    else if (previews.length < maximumFolderPreviews) previews.push(item)
  }

  for (const folder of visibleFolders) {
    const previews: LibraryItem[] = []
    const pending = [folder.id]
    const visited = new Set<string>()
    while (pending.length && previews.length < maximumFolderPreviews) {
      const id = pending.pop()!
      if (visited.has(id)) continue
      visited.add(id)
      const direct = media.get(id)
      if (direct)
        previews.push(
          ...direct.slice(0, maximumFolderPreviews - previews.length)
        )
      if (previews.length === maximumFolderPreviews) break
      const childIds = children.get(id) ?? []
      for (let i = childIds.length - 1; i >= 0; i--) pending.push(childIds[i])
    }
    result.set(folder.id, previews)
  }
  return result
}
