import { expect, it } from "vitest"

import { createCaptureOutboxJob, prepareDeliveryAttempt } from "./outbox"

const draft = {
  kind: "image" as const,
  pageUrl: "https://example.com/inspiration",
  sourceUrl: "https://example.com/image.jpg",
  title: "Reference",
}

it("records an attempt before network delivery", () => {
  const job = createCaptureOutboxJob(draft, "folder", { now: 1_000 })
  const prepared = prepareDeliveryAttempt(job, 2_000)

  expect(job.captureId).toBeTruthy()
  expect(prepared.captureId).toBe(job.captureId)
  expect(prepared.attempt).toBe(1)
  expect(prepared.nextAttemptAt).toBe(62_000)
})
