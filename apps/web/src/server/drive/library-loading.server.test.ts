import { describe, expect, it, vi } from "vitest"
import { loadDriveLibrary } from "./library.server"

const profile = vi.hoisted(() => vi.fn())
vi.mock("./drive.server", () => ({
  FOLDER_MIME_TYPE: "application/vnd.google-apps.folder",
  createDriveClient: () => ({ about: { get: profile } }),
  listStillroomLibrary: () =>
    Promise.resolve({ root: { id: "root" }, files: [] }),
}))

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
