import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { verifyDriveThumbnailToken } from "./drive-thumbnail.server"
import { buildDriveLibrarySnapshot } from "./library.server"

const createdTime = "2026-08-23T10:00:00.000Z"
const sourceUrl = "https://example.com/reference"
const secret = "a-secure-session-secret-with-32-characters"

beforeEach(() => vi.stubEnv("SESSION_SECRET", secret))
afterEach(() => vi.unstubAllEnvs())

function getThumbnailPayload(thumbnailUrl?: string) {
  const token = new URL(thumbnailUrl!, "https://akasha.test").searchParams.get(
    "preview"
  )
  return verifyDriveThumbnailToken(token!, { secret })
}

describe("Drive library thumbnails", () => {
  it("maps Drive thumbnails to preview URLs without using original media", () => {
    const image = {
      createdTime,
      description: JSON.stringify({ sourceUrl }),
      mimeType: "image/jpeg",
      name: "preview.jpg",
      parents: ["root"],
    }
    const snapshot = buildDriveLibrarySnapshot("root", [
      {
        ...image,
        id: "image-with-preview",
        thumbnailLink: "https://lh3.googleusercontent.com/preview",
      },
      { ...image, id: "image-without-preview" },
    ])

    expect(snapshot.items[1]?.thumbnailUrl).toBeUndefined()
    expect(getThumbnailPayload(snapshot.items[0]?.thumbnailUrl)).toMatchObject({
      fileId: "image-with-preview",
      thumbnailUrl: "https://lh3.googleusercontent.com/preview",
    })
  })

  function videoWithPoster(posterParent: string) {
    const video = {
      id: "video",
      mimeType: "video/mp4",
      name: "clip.mp4",
      size: "2048",
      appProperties: { stillroomKind: "video", stillroomType: "item" },
      description: JSON.stringify({ sourceUrl, posterDriveFileId: "poster" }),
      createdTime,
      parents: ["root"],
    }
    const poster = {
      id: "poster",
      mimeType: "image/jpeg",
      name: "poster.jpg",
      appProperties: { stillroomType: "poster" },
      description: JSON.stringify({ sourceUrl }),
      createdTime,
      parents: [posterParent],
      thumbnailLink: "https://lh3.googleusercontent.com/poster",
    }
    return buildDriveLibrarySnapshot("root", [video, poster]).items
  }

  it("uses a sibling poster without exposing it as a library item", () => {
    const items = videoWithPoster("root")
    expect(items).toMatchObject([
      {
        kind: "video",
        byteSize: 2048,
        storageMode: "binary",
        mimeType: "video/mp4",
      },
    ])
    expect(getThumbnailPayload(items[0]?.thumbnailUrl)).toMatchObject({
      fileId: "poster",
    })
  })

  it("rejects poster references outside the video's folder", () => {
    const items = videoWithPoster("outside")
    expect(items).toHaveLength(1)
    expect(items[0].thumbnailUrl).toBeUndefined()
  })
})
