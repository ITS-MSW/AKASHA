import { describe, expect, it } from "vitest"

import { buildDriveLibrarySnapshot } from "./library.server"

describe("buildDriveLibrarySnapshot", () => {
  it("builds a nested library from a single Drive listing", () => {
    const snapshot = buildDriveLibrarySnapshot("root", [
      {
        id: "nested",
        mimeType: "application/vnd.google-apps.folder",
        name: "Nested",
        parents: ["folder"],
      },
      {
        id: "folder",
        mimeType: "application/vnd.google-apps.folder",
        name: "Ideas",
        parents: ["root"],
      },
      {
        createdTime: "2026-08-15T09:00:00.000Z",
        description: JSON.stringify({
          sourceUrl: "https://example.com/reference",
          title: "Reference layout",
        }),
        id: "image",
        mimeType: "image/jpeg",
        name: "reference.jpeg",
        parents: ["nested"],
      },
      {
        id: "untracked",
        name: "untracked.jpg",
        createdTime: "2026-08-15T09:00:00.000Z",
        parents: ["nested"],
      },
      {
        id: "unrelated",
        mimeType: "application/vnd.google-apps.folder",
        name: "Unrelated",
        parents: ["outside"],
      },
    ])

    expect(snapshot.folders).toEqual([
      { id: "folder", name: "Ideas", parentId: null },
      { id: "nested", name: "Nested", parentId: "folder" },
    ])
    expect(snapshot.items).toMatchObject([
      {
        id: "image",
        folderId: "nested",
        kind: "image",
        sourceLabel: "example.com",
        title: "Reference layout",
      },
    ])
  })
})
