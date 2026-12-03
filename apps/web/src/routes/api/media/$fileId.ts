import { createFileRoute } from "@tanstack/react-router"

import {
  getSessionGoogleCredentials,
  useStillroomSession,
} from "@/server/auth/session.server"
import {
  createDriveMediaRequestHeaders,
  createMediaProxyResponse,
} from "@/server/drive/media-proxy.server"
import {
  fetchDriveThumbnail,
  isDriveThumbnailSize,
  verifyDriveThumbnailToken,
} from "@/server/drive/drive-thumbnail.server"
import { createDriveClient } from "@/server/drive/drive.server"

export const Route = createFileRoute("/api/media/$fileId")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        try {
          return await getDriveMedia(request, params.fileId)
        } catch (error) {
          if (request.signal.aborted) return new Response(null, { status: 499 })
          throw error
        }
      },
    },
  },
})

async function getDriveMedia(request: Request, fileId: string) {
  request.signal.throwIfAborted()
  if (!process.env.SESSION_SECRET) {
    return new Response("Library access is not available.", {
      status: 401,
    })
  }

  const session = await useStillroomSession()
  if (!session.data.googleRefreshToken) {
    return new Response("Library access is required.", { status: 401 })
  }

  request.signal.throwIfAborted()
  const credentials = await getSessionGoogleCredentials(session)

  if (!credentials) {
    return new Response("Library access expired.", { status: 401 })
  }

  const params = new URL(request.url).searchParams
  const previewToken = params.get("preview")
  const sizes = params.getAll("size")
  const size = sizes.at(0)
  if (
    size !== undefined &&
    (!previewToken || sizes.length !== 1 || !isDriveThumbnailSize(size))
  ) {
    return new Response("Invalid preview size.", { status: 400 })
  }
  if (previewToken) {
    let thumbnailPayload: ReturnType<typeof verifyDriveThumbnailToken>

    try {
      thumbnailPayload = verifyDriveThumbnailToken(previewToken, {
        secret: process.env.SESSION_SECRET,
      })
    } catch {
      return new Response("Media could not be loaded.", { status: 400 })
    }

    if (thumbnailPayload.fileId !== fileId) {
      return new Response("Media could not be loaded.", { status: 400 })
    }

    let thumbnailResponse = await fetchDriveThumbnail(
      thumbnailPayload.thumbnailUrl,
      credentials.accessToken,
      request,
      { size }
    )

    if ([401, 403, 404].includes(thumbnailResponse.status)) {
      await thumbnailResponse.body?.cancel()
      request.signal.throwIfAborted()
      const drive = createDriveClient(credentials)
      const refreshedFile = await drive.files.get(
        { fields: "thumbnailLink", fileId },
        { signal: request.signal }
      )

      if (!refreshedFile.data.thumbnailLink) {
        return new Response("Media could not be loaded.", {
          status: thumbnailResponse.status,
        })
      }
      thumbnailResponse = await fetchDriveThumbnail(
        refreshedFile.data.thumbnailLink,
        credentials.accessToken,
        request,
        { size }
      )
    }

    if (!thumbnailResponse.ok && thumbnailResponse.status !== 304) {
      await thumbnailResponse.body?.cancel()
      return new Response("Media could not be loaded.", {
        status: thumbnailResponse.status,
      })
    }

    return createMediaProxyResponse(thumbnailResponse)
  }

  const driveResponse = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    {
      signal: request.signal,
      headers: createDriveMediaRequestHeaders(
        request.headers,
        credentials.accessToken
      ),
    }
  )

  if (!driveResponse.ok && ![304, 416].includes(driveResponse.status)) {
    await driveResponse.body?.cancel()
    return new Response("Media could not be loaded.", {
      status: driveResponse.status,
    })
  }

  return createMediaProxyResponse(driveResponse)
}
