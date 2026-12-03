import { beforeEach, describe, expect, it, vi } from "vitest"
import { loadDriveLibrary } from "./library.server"
import type * as DriveModule from "./drive.server"

const { list, profile } = vi.hoisted(() => ({
  list: vi.fn(),
  profile: vi.fn(),
}))
vi.mock("./drive.server", async (importOriginal) => ({
  ...(await importOriginal<typeof DriveModule>()),
  createDriveClient: () => ({ about: { get: profile }, files: { list } }),
}))

beforeEach(() => {
  list.mockReset().mockResolvedValue({
    data: {
      files: [
        {
          id: "root",
          name: "Akasha",
          mimeType: "application/vnd.google-apps.folder",
          appProperties: { stillroomRole: "root" },
        },
        {
          id: "child",
          name: "Ideas",
          mimeType: "application/vnd.google-apps.folder",
          parents: ["root"],
        },
      ],
    },
  })
})

const credentials = {
  accessToken: "test",
  refreshToken: "test",
  accessTokenExpiresAt: 0,
}

describe("library preview loading", () => {
  it("returns the library while the account avatar is still loading", async () => {
    let finishProfile = () => {}
    profile.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishProfile = () =>
            resolve({ data: { user: { displayName: "Reader" } } })
        })
    )
    const snapshot = await loadDriveLibrary(credentials)
    expect(snapshot.rootFolderId).toBe("root")
    expect(list).toHaveBeenCalledOnce()
    expect(snapshot.folders).toEqual([
      { id: "child", name: "Ideas", parentId: null },
    ])
    finishProfile()
    expect(await snapshot.user).toMatchObject({ displayName: "Reader" })
  })

  it("keeps the library available when only the profile request fails", async () => {
    profile.mockRejectedValueOnce(new Error("Profile unavailable"))
    const snapshot = await loadDriveLibrary(credentials)
    expect(snapshot.rootFolderId).toBe("root")
    expect(await snapshot.user).toBeUndefined()
  })
})
