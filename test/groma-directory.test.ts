import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { cp, mkdir, mkdtemp, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import { loadArchitecture } from '../src/architecture-reader.ts'
import { annotateArchitecture } from '../src/core.ts'
import {
  GromaFileSystem,
  ROOT_CONFIG_FILENAME,
  normalizeGromaDirectory,
  readGromaDirectorySelection,
} from '../src/groma-filesystem.ts'
import { gromaInitialization, initializeGroma } from '../src/initialize.ts'
import { readRelative, writeTree } from './cli-helpers.ts'

async function temporaryRoot(): Promise<string> {
  return await mkdtemp(path.join(tmpdir(), 'groma-directory-'))
}

async function withRoot(operation: (root: string) => Promise<void>): Promise<void> {
  const root = await temporaryRoot()
  try {
    await operation(root)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

function rootConfig(value: unknown): string {
  return `${JSON.stringify(value)}\n`
}

test('resolves and initializes the default groma directory', { concurrency: true }, async () => {
  await withRoot(async root => {
    await mkdir(path.join(root, 'groma'))
    assert.equal(GromaFileSystem.find(root)?.directory, 'groma')
    assert.equal(GromaFileSystem.initialize(root).directory, 'groma')
    assert.equal(existsSync(path.join(root, ROOT_CONFIG_FILENAME)), false)
  })
})

test('resolves and initializes the default .groma directory', { concurrency: true }, async () => {
  await withRoot(async root => {
    await mkdir(path.join(root, '.groma'))
    assert.equal(GromaFileSystem.find(root)?.directory, '.groma')
    assert.equal(GromaFileSystem.initialize(root).directory, '.groma')
    assert.equal(existsSync(path.join(root, ROOT_CONFIG_FILENAME)), false)
  })
})

test('refuses two default directories without a root config', { concurrency: true }, async () => {
  await withRoot(async root => {
    await mkdir(path.join(root, 'groma'))
    await mkdir(path.join(root, '.groma'))
    assert.throws(() => GromaFileSystem.find(root), /Both groma\/ and \.groma\//)
    assert.throws(() => GromaFileSystem.initialize(root), /Both groma\/ and \.groma\//)
  })
})

for (const directory of ['support/groma', 'doc/architecture']) {
  test(`a root config selects ${directory}`, { concurrency: true }, async () => {
    await withRoot(async root => {
      await writeTree(root, {
        [ROOT_CONFIG_FILENAME]: rootConfig({ groma_directory: directory }),
        [`${directory}/project.md`]: 'project',
      })
      const filesystem = GromaFileSystem.open(root)
      assert.equal(filesystem.directory, directory)
      assert.equal(filesystem.sourceFilename('systems/shop/system.md'), `${directory}/systems/shop/system.md`)
      assert.equal(filesystem.relative(`${directory}/systems/shop/system.md`), 'systems/shop/system.md')
      assert.equal(
        filesystem.absolute('systems/shop/system.md'),
        path.join(root, ...directory.split('/'), 'systems', 'shop', 'system.md'),
      )
    })
  })
}

test('accepts the gromaDirectory alias', { concurrency: true }, async () => {
  await withRoot(async root => {
    await writeTree(root, {
      [ROOT_CONFIG_FILENAME]: rootConfig({ gromaDirectory: 'support/groma' }),
      'support/groma/project.md': 'project',
    })
    assert.equal(GromaFileSystem.open(root).directory, 'support/groma')
  })
})

test('a configured directory wins over an existing default', { concurrency: true }, async () => {
  await withRoot(async root => {
    await writeTree(root, {
      [ROOT_CONFIG_FILENAME]: rootConfig({ groma_directory: 'doc/architecture' }),
      'groma/project.md': 'default',
      'doc/architecture/project.md': 'configured',
    })
    assert.equal(GromaFileSystem.find(root)?.directory, 'doc/architecture')
  })
})

test('a missing configured directory does not fall back to a default', { concurrency: true }, async () => {
  await withRoot(async root => {
    await mkdir(path.join(root, 'groma'))
    await writeFile(path.join(root, ROOT_CONFIG_FILENAME), rootConfig({ groma_directory: 'doc/architecture' }))
    assert.equal(GromaFileSystem.find(root), undefined)
  })
})

test('rejects root config files that do not describe one directory', { concurrency: true }, async () => {
  const cases: Array<[string, RegExp]> = [
    ['not json', /groma\.config\.json must contain valid JSON/],
    ['[]', /groma\.config\.json must be an object/],
    [rootConfig({ groma_dir: 'doc/architecture' }), /groma\.config\.json sets only groma_directory/],
    [rootConfig({ groma_directory: 'one', gromaDirectory: 'two' }), /not both/],
    [rootConfig({ groma_directory: 7 }), /must be a project-relative path/],
  ]
  for (const [source, message] of cases) {
    await withRoot(async root => {
      await writeFile(path.join(root, ROOT_CONFIG_FILENAME), source)
      assert.throws(() => readGromaDirectorySelection(root), message)
    })
  }
})

test('rejects paths that are absolute, empty, leave the project, or name .git', { concurrency: true }, () => {
  const cases: Array<[string, RegExp]> = [
    ['', /must name a project-relative directory/],
    ['   ', /must name a project-relative directory/],
    ['/', /must be project-relative, not absolute/],
    ['/doc/architecture', /must be project-relative, not absolute/],
    ['C:/architecture', /must be project-relative, not absolute/],
    ['..', /must not leave the project/],
    ['../architecture', /must not leave the project/],
    ['doc/../architecture', /must not leave the project/],
    ['.git', /must not be \.git/],
    ['doc/.git/architecture', /must not be \.git/],
  ]
  for (const [value, message] of cases) {
    assert.throws(() => normalizeGromaDirectory(value), message)
  }
})

test('normalizes separators, a leading ./ and a trailing slash', { concurrency: true }, () => {
  assert.equal(normalizeGromaDirectory('  .\\support\\groma/  '), 'support/groma')
  assert.equal(normalizeGromaDirectory('doc/architecture/'), 'doc/architecture')
})

test('initializes a custom directory and records it in the root config', { concurrency: true }, async () => {
  await withRoot(async root => {
    const result = await initializeGroma(root, { projectName: 'Shop', directory: 'doc/architecture' })
    assert.equal(result.directory, 'doc/architecture')
    assert.equal(result.status, 'initialized')
    assert.deepEqual(JSON.parse(await readRelative(root, ROOT_CONFIG_FILENAME)), { groma_directory: 'doc/architecture' })
    assert.match(await readRelative(root, 'doc/architecture/project.md'), /title: "?Shop"?/)
    assert.equal(existsSync(path.join(root, 'doc', 'architecture', 'index.md')), true)
    assert.equal(existsSync(path.join(root, 'doc', 'architecture', 'config.json')), true)
    assert.equal(existsSync(path.join(root, 'groma')), false)
    assert.equal(existsSync(path.join(root, '.groma')), false)
  })
})

test('a default initialization writes no root config', { concurrency: true }, async () => {
  await withRoot(async root => {
    const result = await initializeGroma(root, { projectName: 'Shop', directory: 'groma' })
    assert.equal(result.directory, 'groma')
    assert.equal(existsSync(path.join(root, ROOT_CONFIG_FILENAME)), false)
    assert.equal(existsSync(path.join(root, 'groma', 'project.md')), true)
  })
})

test('an existing project refuses a different directory', { concurrency: true }, async () => {
  await withRoot(async root => {
    await initializeGroma(root, { projectName: 'Shop', directory: 'doc/architecture' })
    await assert.rejects(
      initializeGroma(root, { projectName: 'Shop', directory: 'groma' }),
      /Groma already uses doc\/architecture\//,
    )
  })
})

test('initialization reports the configured custom directory', { concurrency: true }, async () => {
  await withRoot(async root => {
    await initializeGroma(root, { projectName: 'Shop', directory: 'support/groma' })
    assert.deepEqual(gromaInitialization(root), { directory: 'support/groma', initialized: true })
  })
})

test('loads, annotates and resolves a fixture stored in a nested custom directory', { concurrency: true }, async () => {
  const fixture = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'containers-view')
  await withRoot(async root => {
    await cp(fixture, root, { recursive: true })
    await mkdir(path.join(root, 'support'), { recursive: true })
    await rename(path.join(root, 'groma'), path.join(root, 'support', 'groma'))
    await writeFile(path.join(root, ROOT_CONFIG_FILENAME), rootConfig({ groma_directory: 'support/groma' }))

    const original = annotateArchitecture(await loadArchitecture(fixture))
    const records = await loadArchitecture(root)
    assert.equal(records.gromaRoot, 'support/groma')
    const model = annotateArchitecture(records)

    assert.deepEqual(model.elements.map(element => element.id), original.elements.map(element => element.id))
    assert.deepEqual(model.groups, original.groups)
    assert.deepEqual(model.flows.map(flow => flow.id), original.flows.map(flow => flow.id))
  })
})

const bundleIndex = '---\nokf_version: "0.2"\n---\n\n# Contents\n\n- [project.md](<project.md>)\n'
const bundleProject = '---\ntype: Groma Project\ntitle: Shop\ngroma:\n  profile: architecture\n---\n\nArchitecture for Shop.\n'

test('init refuses an existing index.md that is not a bundle and writes nothing', { concurrency: true }, async () => {
  await withRoot(async root => {
    await writeTree(root, {
      'doc/architecture/index.md': bundleIndex,
      'doc/architecture/notes.md': 'private notes',
    })

    await assert.rejects(
      initializeGroma(root, { projectName: 'Shop', directory: 'doc/architecture' }),
      /project\.md is missing/,
    )
    assert.equal(await readRelative(root, 'doc/architecture/index.md'), bundleIndex)
    assert.equal(await readRelative(root, 'doc/architecture/notes.md'), 'private notes')
    assert.equal(existsSync(path.join(root, ROOT_CONFIG_FILENAME)), false)
    assert.equal(existsSync(path.join(root, 'doc', 'architecture', 'project.md')), false)
  })
})

test('init leaves unrelated files alone when there is no existing bundle', { concurrency: true }, async () => {
  await withRoot(async root => {
    await writeTree(root, { 'doc/architecture/notes.md': 'private notes' })

    await initializeGroma(root, { projectName: 'Shop', directory: 'doc/architecture' })

    assert.equal(await readRelative(root, 'doc/architecture/notes.md'), 'private notes')
    assert.equal(existsSync(path.join(root, 'doc', 'architecture', 'project.md')), true)
    assert.equal(existsSync(path.join(root, ROOT_CONFIG_FILENAME)), true)
  })
})

test('init re-initializes a valid bundle and preserves unrelated files', { concurrency: true }, async () => {
  await withRoot(async root => {
    await writeTree(root, {
      'doc/architecture/index.md': bundleIndex,
      'doc/architecture/project.md': bundleProject,
      'doc/architecture/.DS_Store': 'os file',
      'doc/architecture/scanners.json': '{"scanners":[]}',
    })

    await initializeGroma(root, { projectName: 'Shop', directory: 'doc/architecture' })

    assert.equal(await readRelative(root, 'doc/architecture/.DS_Store'), 'os file')
    assert.equal(await readRelative(root, 'doc/architecture/scanners.json'), '{"scanners":[]}')
    assert.equal(existsSync(path.join(root, ROOT_CONFIG_FILENAME)), true)
  })
})

test('init refuses a lone index.md that is not part of a bundle', { concurrency: true }, async () => {
  await withRoot(async root => {
    await writeTree(root, { 'doc/architecture/index.md': bundleIndex })
    await assert.rejects(
      initializeGroma(root, { projectName: 'Shop', directory: 'doc/architecture' }),
      /project\.md is missing/,
    )
    assert.equal(existsSync(path.join(root, ROOT_CONFIG_FILENAME)), false)
  })
})

test('init refuses an invalid existing bundle', { concurrency: true }, async () => {
  await withRoot(async root => {
    await writeTree(root, {
      'doc/architecture/index.md': 'not frontmatter',
      'doc/architecture/project.md': bundleProject,
    })
    await assert.rejects(
      initializeGroma(root, { projectName: 'Shop', directory: 'doc/architecture' }),
      /not a valid Groma bundle/,
    )
    assert.equal(existsSync(path.join(root, ROOT_CONFIG_FILENAME)), false)
  })
})

test('init allows a valid existing bundle and leaves index.md intact', { concurrency: true }, async () => {
  await withRoot(async root => {
    await writeTree(root, {
      'doc/architecture/index.md': bundleIndex,
      'doc/architecture/project.md': bundleProject,
    })
    const result = await initializeGroma(root, { projectName: 'Shop', directory: 'doc/architecture' })
    assert.equal(result.status, 'unchanged')
    assert.equal(await readRelative(root, 'doc/architecture/index.md'), bundleIndex)
  })
})

test('init accepts the names Groma writes into its own directory', { concurrency: true }, async () => {
  await withRoot(async root => {
    await writeTree(root, {
      'doc/architecture/config.json': '{"scanners":[]}\n',
      'doc/architecture/groma.theme.json': '{}\n',
      'doc/architecture/actors/reader.md': '---\ntype: C4 Actor\ntitle: Reader\n---\n\nReads.\n',
      'doc/architecture/.groma-state/.gitignore': '*\n',
    })
    const result = await initializeGroma(root, { projectName: 'Shop', directory: 'doc/architecture' })
    assert.equal(result.status, 'initialized')
  })
})

test('rejects a configured path that is a file', { concurrency: true }, async () => {
  await withRoot(async root => {
    await writeTree(root, {
      [ROOT_CONFIG_FILENAME]: rootConfig({ groma_directory: 'architecture' }),
      'architecture': 'not a directory',
    })
    assert.throws(() => GromaFileSystem.find(root), /architecture\/ is not a directory/)
    assert.throws(() => GromaFileSystem.initialize(root), /architecture\/ is not a directory/)
    assert.throws(() => GromaFileSystem.initialize(root, 'architecture'), /architecture\/ is not a directory/)
  })
})

test('rejects a configured directory that is a symlink outside the repository', async t => {
  const outside = await mkdtemp(path.join(tmpdir(), 'groma-outside-'))
  try {
    await withRoot(async root => {
      await mkdir(path.join(outside, 'architecture'))
      await writeTree(root, {
        [ROOT_CONFIG_FILENAME]: rootConfig({ groma_directory: 'architecture' }),
      })
      try {
        await symlink(path.join(outside, 'architecture'), path.join(root, 'architecture'), 'dir')
      } catch (error) {
        if (process.platform === 'win32') {
          t.skip('symlinks require privileges on Windows')
          return
        }
        throw error
      }
      assert.throws(() => GromaFileSystem.find(root), /architecture\/ must be inside the repository/)
      assert.throws(() => GromaFileSystem.initialize(root), /architecture\/ must be inside the repository/)
    })
  } finally {
    await rm(outside, { recursive: true, force: true })
  }
})

test('allows a configured directory that is a symlink inside the repository', async t => {
  await withRoot(async root => {
    await writeTree(root, { 'real/architecture/project.md': 'project' })
    try {
      await symlink(path.join(root, 'real'), path.join(root, 'selected'), 'dir')
    } catch (error) {
      if (process.platform === 'win32') {
        t.skip('symlinks require privileges on Windows')
        return
      }
      throw error
    }
    await writeTree(root, {
      [ROOT_CONFIG_FILENAME]: rootConfig({ groma_directory: 'selected/architecture' }),
    })
    const filesystem = GromaFileSystem.open(root)
    assert.equal(filesystem.directory, 'selected/architecture')
    assert.equal(filesystem.exists('project.md'), true)
  })
})

test('a missing configured directory is not found but can be initialized', { concurrency: true }, async () => {
  await withRoot(async root => {
    await writeTree(root, {
      [ROOT_CONFIG_FILENAME]: rootConfig({ groma_directory: 'doc/architecture' }),
    })
    assert.equal(GromaFileSystem.find(root), undefined)

    const result = await initializeGroma(root, { projectName: 'Shop' })
    assert.equal(result.directory, 'doc/architecture')
    assert.equal(result.status, 'initialized')
    assert.equal(existsSync(path.join(root, 'doc', 'architecture', 'index.md')), true)
    assert.equal(existsSync(path.join(root, 'doc', 'architecture', 'project.md')), true)
  })
})

test('warns once when a configured custom directory leaves a stale default', async () => {
  await withRoot(async root => {
    await writeTree(root, {
      [ROOT_CONFIG_FILENAME]: rootConfig({ groma_directory: 'doc/architecture' }),
      'doc/architecture/index.md': bundleIndex,
      'groma/index.md': bundleIndex,
    })
    const messages: string[] = []
    const original = console.warn
    console.warn = (...args: unknown[]) => { messages.push(args.join(' ')) }
    try {
      GromaFileSystem.find(root)
      GromaFileSystem.find(root)
    } finally {
      console.warn = original
    }
    assert.equal(messages.length, 1)
    assert.match(messages[0]!, /doc\/architecture\//)
    assert.match(messages[0]!, /groma\//)
  })
})

test('does not warn when the config selects a default directory', async () => {
  await withRoot(async root => {
    await writeTree(root, {
      [ROOT_CONFIG_FILENAME]: rootConfig({ groma_directory: 'groma' }),
      'groma/index.md': bundleIndex,
      '.groma/index.md': bundleIndex,
    })
    const messages: string[] = []
    const original = console.warn
    console.warn = (...args: unknown[]) => { messages.push(args.join(' ')) }
    try {
      assert.equal(GromaFileSystem.open(root).directory, 'groma')
      assert.equal(GromaFileSystem.open(root).directory, 'groma')
    } finally {
      console.warn = original
    }
    assert.deepEqual(messages, [])
  })
})

