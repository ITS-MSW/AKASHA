import { afterEach, describe, expect, it, vi } from "vitest"
import { auth } from "googleapis/build/src/apis/drive/index.js"

import {
  getGoogleAccessToken,
  isGoogleRefreshTokenRejected,
} from "./google-oauth.server"

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

describe("concurrent Google access-token refresh", () => {
  it("shares only an outstanding refresh for the same grant and releases failures", async () => {
    vi.stubEnv("GOOGLE_CLIENT_ID", "fixture")
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "fixture")
    vi.stubEnv("GOOGLE_REDIRECT_URI", "https://akasha.test/auth")
    vi.stubEnv(
      "SESSION_SECRET",
      "fixture-session-secret-at-least-32-characters"
    )
    const refresh = vi.spyOn(auth.OAuth2.prototype, "getAccessToken")
    refresh.mockImplementation(async function (
      this: InstanceType<typeof auth.OAuth2>
    ) {
      return { token: this.credentials.refresh_token + "-access" }
    })

    const first = { refreshToken: "fixture-A" }
    const second = { refreshToken: "fixture-B" }
    const tokens = await Promise.all(
      [first, first, second].map(getGoogleAccessToken)
    )
    expect(tokens.map((result) => result?.accessToken)).toEqual([
      "fixture-A-access",
      "fixture-A-access",
      "fixture-B-access",
    ])
    expect(refresh).toHaveBeenCalledTimes(2)

    refresh.mockRejectedValueOnce(new Error("fixture unavailable"))
    const failed = await Promise.allSettled(
      [first, first].map(getGoogleAccessToken)
    )
    expect(failed.map((result) => result.status)).toEqual([
      "rejected",
      "rejected",
    ])
    expect(refresh).toHaveBeenCalledTimes(3)
    await expect(getGoogleAccessToken(first)).resolves.toMatchObject({
      accessToken: "fixture-A-access",
    })
    expect(refresh).toHaveBeenCalledTimes(4)
  })
})

describe("isGoogleRefreshTokenRejected", () => {
  it("recognizes a revoked Google grant without masking other errors", () => {
    expect(
      isGoogleRefreshTokenRejected({
        response: { data: { error: "invalid_grant" } },
      })
    ).toBe(true)
    expect(
      isGoogleRefreshTokenRejected({
        response: { data: { error: "rate_limit_exceeded" } },
      })
    ).toBe(false)
    expect(isGoogleRefreshTokenRejected(new Error("Network error"))).toBe(false)
  })
})
