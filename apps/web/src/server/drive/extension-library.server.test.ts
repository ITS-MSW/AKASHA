import { expect, it } from "vitest"

import {
  buildExtensionFolderOptions,
  buildReachableFolders,
} from "./extension-library.server"

it("offers only reachable folders with their depth beneath the Akasha root", () => {
  const folders = buildReachableFolders("root", [
    { id: "child", name: "Editorial", parents: ["parent"] },
    { id: "parent", name: "Design", parents: ["root"] },
    { id: "outside", name: "Outside", parents: ["another-root"] },
  ])
  expect(
    buildExtensionFolderOptions({ folders, rootFolderId: "root" })
  ).toEqual([
    { depth: 0, id: "root", label: "Akasha" },
    { depth: 1, id: "parent", label: "Design" },
    { depth: 2, id: "child", label: "Editorial" },
  ])
})
