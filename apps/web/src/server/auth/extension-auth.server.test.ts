import { describe, expect, it } from "vitest"

import {
  AKASHA_EXTENSION_ID,
  authenticateExtensionRequest,
  createExtensionCallbackUrl,
  requireExtensionRedirectUri,
} from "./extension-auth.server"

const redirectUri = `https://${AKASHA_EXTENSION_ID}.chromiumapp.org/oauth2`

describe("extension auth redirects", () => {
  it("accepts only the fixed Akasha extension redirect", () => {
    expect(requireExtensionRedirectUri(redirectUri)).toBe(redirectUri)
    expect(() =>
      requireExtensionRedirectUri("https://attacker.example/callback")
    ).toThrow("verify")
  })

  it("returns credentials in the URL fragment", () => {
    const callbackUrl = createExtensionCallbackUrl(redirectUri, {
      credential: "encrypted-credential",
    })

    expect(callbackUrl.origin).toBe(
      `https://${AKASHA_EXTENSION_ID}.chromiumapp.org`
    )
    expect(callbackUrl.search).toBe("")
    expect(callbackUrl.hash).toBe("#credential=encrypted-credential")
  })
})

describe("extension API authentication", () => {
  it("returns a private 401 without issuing a credential on failure", async () => {
    const origin = `chrome-extension://${AKASHA_EXTENSION_ID}`
    const result = await authenticateExtensionRequest(
      new Request("https://akasha.test/api/extension/folders", {
        headers: { Origin: origin },
      })
    )
    expect(result).toBeInstanceOf(Response)
    if (!(result instanceof Response))
      throw new Error("Expected a 401 response")
    expect(result.status).toBe(401)
    expect(result.headers.get("Cache-Control")).toBe("private, no-store")
    expect(result.headers.get("Access-Control-Allow-Origin")).toBe(origin)
    expect(result.headers.has("X-Akasha-Credential")).toBe(false)
  })
})
