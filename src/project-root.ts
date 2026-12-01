import { existsSync } from 'node:fs'
import path from 'node:path'

import { GromaFileSystem, readGromaDirectorySelection } from './groma-filesystem.ts'

/** A directory that carries Groma's own root markers: a config selection or a discovered Groma directory. */
function isGromaRoot(directory: string): boolean {
  return readGromaDirectorySelection(directory) !== undefined
    || GromaFileSystem.find(directory) !== undefined
}

/**
 * The nearest ancestor, including `startDir`, that Groma owns; undefined when no ancestor does.
 * A malformed root config throws instead of being skipped.
 */
export function findGromaRoot(startDir: string): string | undefined {
  for (let directory = path.resolve(startDir); ; directory = path.dirname(directory)) {
    if (isGromaRoot(directory)) return directory
    if (path.dirname(directory) === directory) return undefined
  }
}

/** The nearest ancestor, including `startDir`, that holds a `.git` directory or file; undefined when none does. */
export function findGitRoot(startDir: string): string | undefined {
  for (let directory = path.resolve(startDir); ; directory = path.dirname(directory)) {
    if (existsSync(path.join(directory, '.git'))) return directory
    if (path.dirname(directory) === directory) return undefined
  }
}

/**
 * The repository root every command works from: the nearest directory that is a Groma root or holds `.git`,
 * else the starting directory. Nearest wins, so a Git root below a Groma root stays the boundary.
 */
export function resolveRepositoryRoot(startDir: string = process.cwd()): string {
  const start = path.resolve(startDir)
  for (let directory = start; ; directory = path.dirname(directory)) {
    if (isGromaRoot(directory) || existsSync(path.join(directory, '.git'))) return directory
    if (path.dirname(directory) === directory) return start
  }
}
