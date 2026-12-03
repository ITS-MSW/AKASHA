import { describe, expect, it } from "vitest"
import { parseJsonBody, readRequestBody } from "./request-body.server"

describe("bounded request bodies", () => {
  it("checks actual bytes even when the length header is missing or too small", async () => {
    for (const headers of [
      new Headers(),
      new Headers({ "Content-Length": "1" }),
    ]) {
      const request = new Request("https://example.test", {
        body: "double",
        headers,
        method: "POST",
      })
      expect(await readRequestBody(request, 3)).toBeNull()
    }
  })

  it("accepts an exact-size JSON request and rejects malformed JSON", async () => {
    const request = new Request("https://example.test", {
      body: '{"id":1}',
      method: "POST",
    })
    const bytes = await readRequestBody(request, 8)
    expect(bytes && parseJsonBody(bytes)).toEqual({ id: 1 })
    expect(parseJsonBody(Buffer.from("{"))).toBeNull()
  })
})
