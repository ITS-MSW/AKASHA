import { auth } from "googleapis/build/src/apis/drive/index.js"

import { getServerEnv } from "../env.server"

const DRIVE_FILE_SCOPE = "https://www.googleapis.com/auth/drive.file"
const ACCESS_TOKEN_EXPIRY_BUFFER_MS = 60_000
const pendingRefreshes = new Map<
  string,
  ReturnType<typeof refreshGoogleAccessToken>
>()

export type GoogleTokenCredentials = {
  accessToken?: string
  accessTokenExpiresAt?: number
  refreshToken: string
}

type GoogleTokenError = {
  response?: { data?: { error?: string } }
}

export function isGoogleRefreshTokenRejected(error: unknown) {
  return (
    (error as GoogleTokenError | null)?.response?.data?.error ===
    "invalid_grant"
  )
}

export function createGoogleOAuthClient() {
  const environment = getServerEnv()

  return new auth.OAuth2(
    environment.GOOGLE_CLIENT_ID,
    environment.GOOGLE_CLIENT_SECRET,
    environment.GOOGLE_REDIRECT_URI
  )
}

export function createGoogleAuthorizationUrl(state: string) {
  return createGoogleOAuthClient().generateAuthUrl({
    access_type: "offline",
    include_granted_scopes: true,
    prompt: "consent",
    scope: [DRIVE_FILE_SCOPE],
    state,
  })
}

export async function getGoogleAccessToken({
  accessToken,
  accessTokenExpiresAt,
  refreshToken,
}: GoogleTokenCredentials) {
  if (
    accessToken &&
    accessTokenExpiresAt &&
    accessTokenExpiresAt > Date.now() + ACCESS_TOKEN_EXPIRY_BUFFER_MS
  ) {
    return { accessToken, accessTokenExpiresAt }
  }

  const pending = pendingRefreshes.get(refreshToken)
  if (pending) return pending

  const refresh = refreshGoogleAccessToken(refreshToken).finally(() => {
    pendingRefreshes.delete(refreshToken)
  })
  pendingRefreshes.set(refreshToken, refresh)
  return refresh
}

async function refreshGoogleAccessToken(refreshToken: string) {
  const oauthClient = createGoogleOAuthClient()
  oauthClient.setCredentials({ refresh_token: refreshToken })
  const refreshedToken = await oauthClient.getAccessToken()

  if (!refreshedToken.token) return null

  return {
    accessToken: refreshedToken.token,
    accessTokenExpiresAt:
      oauthClient.credentials.expiry_date ?? Date.now() + 3_600_000,
  }
}
