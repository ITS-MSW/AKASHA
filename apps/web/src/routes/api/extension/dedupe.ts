import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import {
  authenticateExtensionRequest,
  extensionPreflight,
} from "@/server/auth/extension-auth.server"
import { backfillCaptureDedupeMetadata } from "@/server/drive/drive.server"

const backfillRequestSchema = z.object({
  pageToken: z.string().min(1).max(2048).optional(),
})

export const Route = createFileRoute("/api/extension/dedupe")({
  server: {
    handlers: {
      OPTIONS: extensionPreflight,
      POST: async ({ request }) => {
        const auth = await authenticateExtensionRequest(request)
        if (auth instanceof Response) return auth
        const { credentials, headers } = auth
        const input = backfillRequestSchema.safeParse(
          await request.json().catch(() => null)
        )

        if (!input.success) {
          return Response.json(
            { error: "Akasha received an invalid library scan request." },
            { headers, status: 400 }
          )
        }

        try {
          return Response.json(
            await backfillCaptureDedupeMetadata(
              credentials,
              input.data.pageToken
            ),
            { headers }
          )
        } catch (error) {
          if (
            input.data.pageToken &&
            typeof error === "object" &&
            error &&
            "code" in error &&
            Number(error.code) === 400
          ) {
            return Response.json(
              {
                restart: true,
                scannedCount: 0,
                updatedCount: 0,
              },
              { headers }
            )
          }

          return Response.json(
            { error: "Akasha could not scan the library." },
            { headers, status: 502 }
          )
        }
      },
    },
  },
})
