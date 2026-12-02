import type { LookupFunction } from "node:net"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { RequestInit as RemoteRequestInit } from "undici"

import { fetchSafeRemoteSource } from "./drive.server"

const transport = vi.hoisted(() => ({
  fetch: vi.fn<(url: URL, init: RemoteRequestInit) => Promise<Response>>(),
  clients: [] as Array<{
    origin: string
    lookup: LookupFunction
    close: () => Promise<void>
  }>,
}))

vi.mock("undici", () => ({
  Client: class {
    close = vi.fn(async () => {})
    lookup: LookupFunction
    constructor(
      readonly origin: string,
      options: { connect: { lookup: LookupFunction } }
    ) {
      this.lookup = options.connect.lookup
      transport.clients.push(this)
    }
  },
  fetch: transport.fetch,
}))

afterEach(() => {
  transport.fetch.mockReset()
  transport.clients.length = 0
  vi.unstubAllGlobals()
})

describe("remote media connections", () => {
  it("pins each socket lookup and preserves the original HTTPS authority and streaming body", async () => {
    // Fail closed even if a future change accidentally uses the global transport.
    vi.stubGlobal(
      "fetch",
      vi.fn(() => {
        throw new Error("unexpected transport")
      })
    )
    const first = new URL("https://media.example:9443/cover")
    const second = new URL("https://assets.example/cover")
    const addresses = ["1.1.1.1", "2606:4700:4700::1111"]
    const resolveAddresses = vi
      .fn()
      .mockResolvedValueOnce(addresses)
      .mockResolvedValueOnce(["8.8.8.8"])
    const redirected = vi.fn()
    const redirect = new Response(new ReadableStream({ cancel: redirected }), {
      status: 302,
      headers: { Location: second.href },
    })
    const stream = new TransformStream<Uint8Array, Uint8Array>()
    const writer = stream.writable.getWriter()
    const finalResponse = new Response(stream.readable)
    transport.fetch
      .mockResolvedValueOnce(redirect)
      .mockResolvedValueOnce(finalResponse)
    const signal = AbortSignal.timeout(10_000)
    const response = await fetchSafeRemoteSource(
      first.href,
      { signal },
      { resolveAddresses }
    )
    expect(resolveAddresses.mock.calls).toEqual([
      [first.hostname],
      [second.hostname],
    ])
    expect(redirected).toHaveBeenCalledOnce()
    for (const [index, url] of [first, second].entries()) {
      const client = transport.clients[index]
      expect(client.origin).toBe(url.origin)
      expect(transport.fetch).toHaveBeenNthCalledWith(index + 1, url, {
        dispatcher: client,
        redirect: "manual",
        signal,
      })
      const records =
        index === 0
          ? [
              { address: addresses[0], family: 4 },
              { address: addresses[1], family: 6 },
            ]
          : [{ address: "8.8.8.8", family: 4 }]
      const callback = vi.fn()
      client.lookup(url.hostname, { all: true }, callback)
      expect(callback).toHaveBeenCalledWith(null, records)
      client.lookup(url.hostname, {}, callback)
      expect(callback).toHaveBeenLastCalledWith(null, records[0].address, 4)
      expect(client.close).toHaveBeenCalledOnce()
    }
    expect(resolveAddresses).toHaveBeenCalledTimes(2)
    const reader = response.body!.getReader()
    const chunk = new Uint8Array([1, 2])
    const write = writer.write(chunk)
    expect(await reader.read()).toEqual({ done: false, value: chunk })
    await write
    await reader.cancel()
    await expect(writer.closed).rejects.toBeUndefined()
  })

  it("stops before creating a connection when resolution is cancelled", async () => {
    const controller = new AbortController()
    const resolveAddresses = () => new Promise<string[]>(() => {})
    const pending = fetchSafeRemoteSource(
      "https://media.example/cover",
      { signal: controller.signal },
      { resolveAddresses }
    )
    const reason = new Error("cancelled")
    controller.abort(reason)
    await expect(pending).rejects.toBe(reason)
    expect(transport.clients).toHaveLength(0)
  })

  it("rejects a mixed or malformed DNS answer before handing it to a connection", async () => {
    for (const answer of [["1.1.1.1", "127.0.0.1"], ["not-an-address"], []]) {
      await expect(
        fetchSafeRemoteSource(
          "https://media.example/cover",
          {},
          {
            resolveAddresses: async () => answer,
          }
        )
      ).rejects.toThrow("private addresses")
    }
    expect(transport.clients).toHaveLength(0)
  })
})
