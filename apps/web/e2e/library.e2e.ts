import { expect, test } from "@playwright/test"

test("presents the Google authentication entry point", async ({ page }) => {
  await page.goto("/")

  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Keep the ideas worth returning to.",
    })
  ).toBeVisible()
  await page.route("**/api/auth/google*", (route) =>
    route.fulfill({ contentType: "text/plain", body: "OAuth handoff" })
  )
  await page.getByRole("button", { name: "Get started" }).click()
  await expect(page).toHaveURL(/\/api\/auth\/google\??$/)
})

test("keeps the primary action visible on compact screens", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "Compact layout is covered by the mobile project")
  await page.goto("/")

  await expect(
    page.getByRole("button", { name: "Get started" })
  ).toBeInViewport()
})

test("offers recovery when Google connection fails", async ({ page }) => {
  await page.goto("/?connection=failed")

  await expect(page.getByRole("alert")).toContainText(
    "Akasha couldn’t connect your library"
  )
  await expect(
    page.getByRole("button", { name: "Get started" })
  ).toBeVisible()
})
