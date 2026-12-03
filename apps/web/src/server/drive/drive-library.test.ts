import { expect, it, vi } from "vitest"
import type { drive_v3 } from "googleapis"

import { listStillroomLibrary } from "./drive.server"

it("reuses the listed root without another Drive request", async () => {
  const root = {
    appProperties: { stillroomRole: "root" },
    id: "root",
    name: "Akasha",
    mimeType: "application/vnd.google-apps.folder",
  }
  const files = [root, { id: "asset", name: "Asset" }]
  const list = vi.fn().mockResolvedValue({ data: { files } })
  const drive = { files: { list } } as unknown as drive_v3.Drive
  expect(await listStillroomLibrary(drive)).toEqual({ files, root })
  expect(list).toHaveBeenCalledOnce()
})
