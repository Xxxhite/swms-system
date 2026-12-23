import assert from "node:assert/strict"
import { lstat, readFile } from "node:fs/promises"
import { dirname, resolve } from "node:path"
import { createHash } from "node:crypto"
import * as tables from "../../schema"
import { db } from "../../index"
import { env } from "@/utils/env"

export async function verifyAttachments() {
  const contracts = await db.select().from(tables.contractFiles)
  const execution = await db.select().from(tables.executionEvidence)
  const headquarters = await db.select().from(tables.headquartersMaterialFiles)
  const knowledge = await db.select().from(tables.knowledgeVersions)
  const verify = async (
    dir: string,
    row: { storageKey: string; size: number; sha256?: string },
  ) => {
    assert.match(row.storageKey, /^[a-zA-Z0-9_-]+$/)
    const path = resolve(dir, row.storageKey)
    assert.equal(dirname(path), resolve(dir))
    const file = await lstat(path)
    assert.ok(file.isFile() && !file.isSymbolicLink())
    const bytes = await readFile(path)
    assert.equal(bytes.length, row.size)
    assert.equal(bytes.subarray(0, 5).toString(), "%PDF-")
    if (row.sha256) assert.equal(createHash("sha256").update(bytes).digest("hex"), row.sha256)
    return bytes.length
  }
  const sizes = await Promise.all([
    ...contracts.map((row) => verify(env.uploadDir, row)),
    ...execution.map((row) => verify(env.executionUploadDir, row)),
    ...headquarters.map((row) => verify(env.headquartersUploadDir, row)),
    ...knowledge.flatMap((row) =>
      row.storageKey && row.fileSize
        ? [verify(env.knowledgeUploadDir, { storageKey: row.storageKey, size: row.fileSize })]
        : [],
    ),
  ])
  return {
    contracts: contracts.length,
    execution: execution.length,
    headquarters: headquarters.length,
    knowledge: knowledge.filter((row) => row.storageKey).length,
    files: sizes.length,
    bytes: sizes.reduce((n, v) => n + v, 0),
  }
}
