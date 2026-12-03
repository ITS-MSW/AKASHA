// @vitest-environment jsdom

import { cleanup, fireEvent, render } from "@testing-library/react"
import { afterEach, expect, it } from "vitest"

import { AuthLanding } from "./auth-landing"

afterEach(cleanup)

it("toggles theme on 'd' key shortcut", () => {
  render(<AuthLanding />)
  const initialIsDark = document.documentElement.classList.contains("dark")

  fireEvent.keyDown(window, { key: "d" })

  expect(document.documentElement.classList.contains("dark")).toBe(
    !initialIsDark
  )
})
