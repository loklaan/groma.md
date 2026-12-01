import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { ROOT_CONFIG_FILENAME } from '../src/groma-filesystem.ts'
import {
  findGitRoot,
  findGromaRoot,
  resolveRepositoryRoot,
} from '../src/project-root.ts'

async function withRoot(operation: (root: string) => Promise<void>): Promise<void> {
  const root = await mkdtemp(path.join(tmpdir(), 'groma-project-root-'))
  try {
    await operation(root)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

async function directory(...segments: string[]): Promise<string> {
  const filename = path.join(...segments)
  await mkdir(filename, { recursive: true })
  return filename
}

test('walks up to a parent root config selection', { concurrency: true }, async () => {
  await withRoot(async root => {
    const project = await directory(root, 'project')
    await writeFile(
      path.join(project, ROOT_CONFIG_FILENAME),
      `${JSON.stringify({ groma_directory: 'architecture' })}\n`,
    )
    await directory(project, 'architecture')
    const start = await directory(project, 'src', 'deep')

    assert.equal(findGromaRoot(start), project)
    assert.equal(resolveRepositoryRoot(start), project)
  })
})

test('walks up to a parent default groma directory', { concurrency: true }, async () => {
  await withRoot(async root => {
    const project = await directory(root, 'project')
    await directory(project, 'groma')
    const start = await directory(project, 'src', 'deep')

    assert.equal(findGromaRoot(start), project)
    assert.equal(resolveRepositoryRoot(start), project)
  })
})

test('falls back to the nearest git root', { concurrency: true }, async () => {
  await withRoot(async root => {
    const repository = await directory(root, 'repository')
    await directory(repository, '.git')
    const start = await directory(repository, 'src', 'deep')

    assert.equal(findGromaRoot(start), undefined)
    assert.equal(findGitRoot(start), repository)
    assert.equal(resolveRepositoryRoot(start), repository)
  })
})

test('treats a .git file as a git root', { concurrency: true }, async () => {
  await withRoot(async root => {
    const repository = await directory(root, 'repository')
    await writeFile(path.join(repository, '.git'), 'gitdir: ../worktree\n')
    const start = await directory(repository, 'src')

    assert.equal(findGitRoot(start), repository)
    assert.equal(resolveRepositoryRoot(start), repository)
  })
})

test('the nearest marker wins over a farther one', { concurrency: true }, async () => {
  await withRoot(async root => {
    const outer = await directory(root, 'outer')
    await directory(outer, '.git')
    const inner = await directory(outer, 'inner')
    await directory(inner, 'groma')
    const start = await directory(inner, 'src')

    assert.equal(resolveRepositoryRoot(start), inner)

    const second = await directory(root, 'second')
    await directory(second, 'groma')
    const nested = await directory(second, 'nested')
    await directory(nested, '.git')
    const nestedStart = await directory(nested, 'src')

    assert.equal(findGromaRoot(nestedStart), second)
    assert.equal(findGitRoot(nestedStart), nested)
    assert.equal(resolveRepositoryRoot(nestedStart), nested)
  })
})

test('returns the starting directory when no root exists', { concurrency: true }, async () => {
  await withRoot(async root => {
    const start = await directory(root, 'some', 'directory')

    assert.equal(findGromaRoot(start), undefined)
    assert.equal(findGitRoot(start), undefined)
    assert.equal(resolveRepositoryRoot(start), start)
  })
})

test('propagates a malformed root config instead of skipping it', { concurrency: true }, async () => {
  await withRoot(async root => {
    const project = await directory(root, 'project')
    await writeFile(path.join(project, ROOT_CONFIG_FILENAME), 'not json')
    const start = await directory(project, 'src')

    assert.throws(() => resolveRepositoryRoot(start), /groma\.config\.json must contain valid JSON/)
  })
})
