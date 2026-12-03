import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { Route } from "../../routes/api/media/$fileId"
import { createDriveThumbnailUrl } from "./drive-thumbnail.server"

const { getMetadata, getSession } = vi.hoisted(() => ({
  getMetadata: vi.fn(),
  getSession: vi.fn<() => { data: { googleRefreshToken?: string } }>(),
}))
vi.mock("./drive.server", () => ({
  createDriveClient: () => ({ files: { get: getMetadata } }),
}))
vi.mock("../auth/session.server", () => ({
  useStillroomSession: getSession,
  getSessionGoogleCredentials: () => ({ accessToken: "fixture-access" }),
}))

const secret = "signed-preview-fixture-secret-at-least-32-characters"
const origin = "https://akasha.test"
const link = "https://lh3.googleusercontent.com/d/fixture=s220-c"
const fetcher = vi.fn<typeof fetch>()
function preview(source = link) {
  return createDriveThumbnailUrl("fixture", source, { secret })
}

async function get(path: string) {
  const request = new Request(new URL(path, origin), {
    headers: { "If-None-Match": '"etag"' },
  })
  const handlers = Route.options.server?.handlers
  if (
    !handlers ||
    typeof handlers === "function" ||
    typeof handlers.GET !== "function"
  )
    throw new Error("Expected the media GET handler")
  const result = await handlers.GET({
    context: undefined,
    next: () => {
      throw new Error("Unexpected next handler")
    },
    params: { fileId: new URL(request.url).pathname.split("/").pop()! },
    pathname: "/api/media/$fileId",
    request,
  })
  if (!(result instanceof Response))
    throw new Error("Expected a media response")
  return result
}

beforeEach(() => {
  vi.stubEnv("SESSION_SECRET", secret)
  vi.stubGlobal("fetch", fetcher)
  getSession.mockReturnValue({
    data: { googleRefreshToken: "fixture-refresh" },
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  fetcher.mockReset()
  getMetadata.mockReset()
})

describe("signed Drive thumbnail renditions", () => {
  it("requires a signed-in session even with a valid preview token", async () => {
    getSession.mockReturnValueOnce({ data: {} })
    expect((await get(preview() + "&size=1600")).status).toBe(401)
    expect(fetcher).not.toHaveBeenCalled()
  })
  it.each([
    ["lh3", "d", "1024"],
    ["lh4", "rd-d", "1600"],
    ["lh6", "drive-storage", "2560"],
  ])(
    "requests an uncropped bound on %s/%s at %s",
    async (host, family, size) => {
      const base = `https://${host}.googleusercontent.com/${family}/file-X_y`
      fetcher.mockResolvedValue(
        new Response("fixture bytes", { headers: { ETag: '"etag"' } })
      )
      const response = await get(
        preview(base + "=s220-c?key=value") + "&size=" + size
      )
      expect(response.status).toBe(200)
      expect(await response.text()).toBe("fixture bytes")
      expect(response.headers.get("ETag")).toBe('"etag"')
      expect(response.headers.get("Cache-Control")).toContain("private")
      expect(response.headers.get("Vary")).toContain("Cookie")
      expect(fetcher).toHaveBeenCalledTimes(1)
      const [url, options] = fetcher.mock.calls[0]
      expect(url).toBe(base + "=s" + size + "?key=value")
      const headers = new Headers(options?.headers)
      expect(headers.get("Authorization")).toBe("Bearer fixture-access")
      expect(headers.get("If-None-Match")).toBe('"etag"')
      expect(getMetadata).not.toHaveBeenCalled()
    }
  )

  it.each(["", "1023", "01024", "1600.0", "1024&size=1024"])(
    "rejects invalid size %j",
    async (size) => {
      expect((await get(preview() + "&size=" + size)).status).toBe(400)
      expect(fetcher).not.toHaveBeenCalled()
    }
  )

  it("requires a verified preview for a size", async () => {
    expect((await get("/api/media/fixture?size=1024")).status).toBe(400)
    expect(
      (await get("/api/media/fixture?preview=invalid&size=1024")).status
    ).toBe(400)
    const otherFile = createDriveThumbnailUrl("other", link, { secret })
    expect(
      (
        await get(
          otherFile.replace("/api/media/other?", "/api/media/fixture?") +
            "&size=1600"
        )
      ).status
    ).toBe(400)
    expect(fetcher).not.toHaveBeenCalled()
  })

  it.each([
    "https://lh3.googleusercontent.com/d/fixture",
    "https://lh3.googleusercontent.com/d/fixture=s220-extra",
    "https://lh3.googleusercontent.com/unrelated/fixture=s220",
    "https://lh7.googleusercontent.com/d/fixture=s220",
    "https://lh3.googleusercontent.com/d/nested/file=s220",
    "https://drive.google.com/thumbnail?id=fixture&sz=s220",
  ])(
    "declines unsupported rendition syntax before upstream work: %s",
    async (source) => {
      expect((await get(preview(source) + "&size=1600")).status).toBe(422)
      expect(fetcher).not.toHaveBeenCalled()
      expect(getMetadata).not.toHaveBeenCalled()
    }
  )

  it("requests the same bound after refreshing a stale thumbnail link", async () => {
    const cancel = vi.fn()
    fetcher
      .mockResolvedValueOnce(
        new Response(new ReadableStream({ cancel }), { status: 403 })
      )
      .mockResolvedValueOnce(new Response(null, { status: 304 }))
    getMetadata.mockResolvedValue({
      data: {
        thumbnailLink:
          "https://lh5.googleusercontent.com/drive-storage/new=s320",
      },
    })
    const response = await get(preview() + "&size=2560")
    expect(response.status).toBe(304)
    expect(response.body).toBeNull()
    expect(cancel).toHaveBeenCalledOnce()
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
      "https://lh3.googleusercontent.com/d/fixture=s2560",
      "https://lh5.googleusercontent.com/drive-storage/new=s2560",
    ])
    expect(getMetadata).toHaveBeenCalledOnce()
    const signal = fetcher.mock.calls[0]?.[1]?.signal
    expect(signal).toBeInstanceOf(AbortSignal)
    expect(getMetadata).toHaveBeenCalledWith(
      { fileId: "fixture", fields: "thumbnailLink" },
      { signal }
    )
    expect(fetcher.mock.calls[1]?.[1]?.signal).toBe(signal)
  })

  it("declines an unsupported refreshed link without fetching its small image", async () => {
    fetcher.mockResolvedValue(new Response(null, { status: 404 }))
    getMetadata.mockResolvedValue({
      data: { thumbnailLink: "https://lh3.googleusercontent.com/d/new" },
    })
    expect((await get(preview() + "&size=2560")).status).toBe(422)
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it("preserves default thumbnail URLs and original media downloads", async () => {
    fetcher.mockImplementation(async () => new Response("unchanged bytes"))
    expect(await (await get(preview())).text()).toBe("unchanged bytes")
    expect(await (await get("/api/media/fixture")).text()).toBe(
      "unchanged bytes"
    )
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
      link,
      "https://www.googleapis.com/drive/v3/files/fixture?alt=media",
    ])
  })
})
