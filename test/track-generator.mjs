// Runs a room's track generator on a copy in a temporary folder, so that it never writes over the tracked files while other tests are
// reading them. Not a test by itself.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))

/** Check that each of `files` (paths from the project root) is what art/<room>/build-<room>.mjs writes. `needs` is what else the generator reads from its folder. */
export const matchesGenerator = (room, files, needs = []) => {
  const copy = mkdtempSync(join(tmpdir(), 'rally-track-')), art = join('art', room), script = join(art, `build-${room}.mjs`)
  try {
    for (const folder of [art, join('src', 'assets', room)]) mkdirSync(join(copy, folder), { recursive: true })
    for (const file of [script, ...needs.map(name => join(art, name))]) copyFileSync(join(root, file), join(copy, file))
    execFileSync(process.execPath, [join(copy, script)])
    for (const file of files) assert.equal(readFileSync(join(root, file), 'utf8'), readFileSync(join(copy, file), 'utf8'))
  } finally { rmSync(copy, { force: true, recursive: true }) }
}
