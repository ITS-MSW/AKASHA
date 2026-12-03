import { captureRequestSchema } from "@akasha/contracts"
import { createFileRoute } from "@tanstack/react-router"

import {
  parseJsonBody,
  readRequestBody,
} from "@/server/http/request-body.server"
import {
  authenticateExtensionRequest,
  extensionPreflight,
} from "@/server/auth/extension-auth.server"
import {
  assertLibraryUploadDestination,
  LibraryUploadDestinationError,
} from "@/server/drive/library-upload.server"
import { CaptureSourceError, saveCapture } from "@/server/drive/drive.server"

export const Route = createFileRoute("/api/extension/captures")({
  server: {
    handlers: {
      OPTIONS: extensionPreflight,
      POST: async ({ request }) => {
        const authenticationStartedAt = performance.now()
        const auth = await authenticateExtensionRequest(request)
        if (auth instanceof Response) return auth
        const { credentials, headers } = auth
        const authenticationMs = performance.now() - authenticationStartedAt

        if (
          request.headers.get("Content-Type")?.startsWith("multipart/form-data")
        ) {
          return Response.json(
            { error: "Send a downloadable media URL." },
            { headers, status: 422 }
          )
        }

        const bytes = await readRequestBody(request, 128 * 1024)
        if (!bytes) {
          return Response.json(
            { error: "Capture metadata is too large." },
            { headers, status: 413 }
          )
        }
        const captureResult = captureRequestSchema.safeParse(
          parseJsonBody(bytes)
        )
        if (!captureResult.success) {
          return Response.json(
            { error: "Akasha received an invalid capture." },
            { headers, status: 400 }
          )
        }

        try {
          const capture = captureResult.data
          await assertLibraryUploadDestination(credentials, capture.folderId)
          const options = {
            attempt: capture.attempt,
            captureId: capture.captureId,
          }
          const result = await saveCapture(
            credentials,
            capture,
            capture.folderId,
            options
          )
          headers.set(
            "Server-Timing",
            createCaptureServerTiming(authenticationMs, result.timings)
          )
          return Response.json(
            { file: result.file, outcome: result.outcome },
            {
              headers,
              status: result.outcome === "saved" ? 201 : 200,
            }
          )
        } catch (error) {
          const status = getCaptureErrorStatus(error)
          return Response.json(
            {
              error:
                error instanceof CaptureSourceError ||
                error instanceof LibraryUploadDestinationError
                  ? error.message
                  : "Akasha could not save this item.",
            },
            { headers, status }
          )
        }
      },
    },
  },
})

function createCaptureServerTiming(
  authenticationMs: number,
  timings: {
    dedupeMs: number
    driveUploadMs: number
    idempotencyMs: number
    sourceResponseMs: number
  }
) {
  return [
    `auth;dur=${authenticationMs.toFixed(1)}`,
    `source;dur=${timings.sourceResponseMs.toFixed(1)}`,
    `idempotency;dur=${timings.idempotencyMs.toFixed(1)}`,
    `dedupe;dur=${timings.dedupeMs.toFixed(1)}`,
    `drive;dur=${timings.driveUploadMs.toFixed(1)}`,
  ].join(", ")
}

function getCaptureErrorStatus(error: unknown) {
  if (
    error instanceof CaptureSourceError ||
    error instanceof LibraryUploadDestinationError
  )
    return 422

  if (typeof error === "object" && error && "code" in error) {
    const code = Number(error.code)
    if (code === 401) return 401
    if ([400, 403, 404].includes(code)) return 422
  }

  return 502
}
