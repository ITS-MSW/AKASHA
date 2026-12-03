import { createFileRoute } from "@tanstack/react-router"

import {
  authenticateExtensionRequest,
  extensionPreflight,
} from "@/server/auth/extension-auth.server"
import { listExtensionFolderOptions } from "@/server/drive/extension-library.server"

export const Route = createFileRoute("/api/extension/folders")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const auth = await authenticateExtensionRequest(request)
        if (auth instanceof Response) return auth
        const { credentials, headers } = auth
        try {
          return Response.json(
            { folders: await listExtensionFolderOptions(credentials) },
            { headers }
          )
        } catch {
          return Response.json(
            { error: "Akasha could not load your folders." },
            { headers, status: 502 }
          )
        }
      },
      OPTIONS: extensionPreflight,
    },
  },
})
