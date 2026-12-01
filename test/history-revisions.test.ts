import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { promisify } from 'node:util'

import { loadArchitecture } from '../src/architecture-reader.ts'
import { annotateArchitecture } from '../src/core.ts'
import { GromaFileSystem, ROOT_CONFIG_FILENAME } from '../src/groma-filesystem.ts'
import { listGromaRevisions, readGitRevision } from '../src/history/revisions.ts'
import { atRevision, readComparison } from '../src/history/snapshots.ts'

const execFileAsync = promisify(execFile)

async function git(root: string, ...arguments_: string[]): Promise<string> {
  const { stdout } = await execFileAsync('git', arguments_, { cwd: root })
  return stdout
}

async function writeFileIn(root: string, relative: string, source: string): Promise<void> {
  const filename = path.join(root, ...relative.split('/'))
  await mkdir(path.dirname(filename), { recursive: true })
  await writeFile(filename, source)
}

async function writeBundle(root: string, directory: string, title: string): Promise<void> {
  await writeFileIn(root, `${directory}/index.md`, '---\nokf_version: "0.2"\n---\n\n# Contents\n\n- [project.md](<project.md>)\n')
  await writeFileIn(root, `${directory}/project.md`, `---\ntype: Groma Project\ntitle: ${title}\ngroma:\n  profile: architecture\n---\n\nArchitecture for ${title}.\n`)
  await writeFileIn(root, `${directory}/systems/shop/system.md`, '---\ntype: C4 System\ntitle: Shop\nstatus: stable\ngroma:\n  id: shop\n---\n\nSells things.\n')
}

async function writeRootConfig(root: string, directory: string): Promise<void> {
  await writeFileIn(root, ROOT_CONFIG_FILENAME, `${JSON.stringify({ groma_directory: directory })}\n`)
}

test('a revision resolves the Groma directory its own root config selects', { concurrency: true }, async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'groma-revisions-'))
  try {
    await git(root, 'init', '--quiet')
    await git(root, 'config', 'user.email', 'tests@groma.md')
    await git(root, 'config', 'user.name', 'Groma Tests')
    await writeBundle(root, 'doc/architecture', 'First')
    await writeRootConfig(root, 'doc/architecture')
    await git(root, 'add', '.')
    await git(root, 'commit', '-q', '-m', 'architecture in doc/architecture')
    const first = (await git(root, 'rev-parse', 'HEAD')).trim()

    await git(root, 'rm', '-q', '-r', 'doc/architecture')
    await writeBundle(root, 'support/groma', 'Second')
    await writeRootConfig(root, 'support/groma')
    await git(root, 'add', '.')
    await git(root, 'commit', '-q', '-m', 'move architecture to support/groma')
    const second = (await git(root, 'rev-parse', 'HEAD')).trim()

    const firstRevision = await readGitRevision(root, first)
    const secondRevision = await readGitRevision(root, second)

    assert.equal(
      await atRevision(root, firstRevision, async snapshot => GromaFileSystem.open(snapshot).directory),
      'doc/architecture',
    )
    assert.equal(
      await atRevision(root, secondRevision, async snapshot => GromaFileSystem.open(snapshot).directory),
      'support/groma',
    )

    const firstWorld = await atRevision(root, firstRevision, async snapshot => {
      return annotateArchitecture(await loadArchitecture(snapshot))
    })
    assert.ok(firstWorld.elements.some(element => element.id === 'shop'))

    const compared = await readComparison(root, firstRevision, secondRevision)
    assert.equal(compared.comparison.from?.id, firstRevision.id)
    assert.ok(compared.world.elements.some(element => element.id === 'shop'))

    // Compatibility checks materialize the whole revision, so the revision's own config resolves.
    const revisions = await listGromaRevisions(root)
    assert.equal(revisions.length, 1)
    assert.equal(revisions[0]!.id, second)
    assert.equal(revisions[0]!.compatible, true)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
