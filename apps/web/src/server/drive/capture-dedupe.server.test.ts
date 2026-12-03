import { describe, expect, it } from "vitest"

import {
  buildCapturePropertyQuery,
  CONTENT_HASH_PROPERTY,
  createBackfillProperties,
  createSourceFingerprint,
  SOURCE_HASH_PROPERTY,
} from "./capture-dedupe.server"

describe("capture duplicate fingerprints", () => {
  it("ignores URL fragments without collapsing meaningful query variants", () => {
    expect(
      createSourceFingerprint("https://EXAMPLE.com/image.jpg#preview")
    ).toBe(createSourceFingerprint("https://example.com/image.jpg"))
    expect(
      createSourceFingerprint("https://example.com/image.jpg?w=800")
    ).not.toBe(createSourceFingerprint("https://example.com/image.jpg?w=1200"))
  })

  it("escapes values in a scoped exact-property Drive query", () => {
    expect(buildCapturePropertyQuery("hash", "folder\\'one")).toBe(
      "appProperties has { key='hash' and value='folder\\\\\\'one' } and appProperties has { key='stillroomType' and value='item' } and trashed = false"
    )
  })

  it("does not treat a reference descriptor checksum as video content", () => {
    const properties = createBackfillProperties({
      appProperties: { stillroomKind: "video", stillroomType: "item" },
      description: JSON.stringify({
        sourceUrl: "https://example.com/stream.m3u8",
      }),
      mimeType: "application/json",
      sha256Checksum: "descriptor-hash",
    })

    expect(properties[SOURCE_HASH_PROPERTY]).toBeDefined()
    expect(properties[CONTENT_HASH_PROPERTY]).toBeUndefined()
  })
})
