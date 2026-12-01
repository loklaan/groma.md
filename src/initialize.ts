import { readFile } from 'node:fs/promises'
import path from 'node:path'

import { parseFrontmatter } from 'comark'

import { initializeAgentInstructions } from './agent-instructions.ts'
import { recordDefaultWebHost } from './config.ts'
import {
  GromaFileSystem,
  readGromaDirectorySelection,
  writeGromaDirectorySelection,
} from './groma-filesystem.ts'
import { requireBundleIndex } from './okf-profile.ts'
import {
  type ProjectProfile,
  parseProjectProfile,
  renderProjectProfile,
  saveProjectProfile,
} from './project-profile.ts'

export interface GromaInitInput {
  projectName?: string
  directory?: string
}

export interface GromaInitPrompts {
  projectName(current?: string): Promise<string>
  directory(): Promise<string>
}

export interface GromaInitResult {
  directory: string
  projectName: string
  status: 'initialized' | 'unchanged' | 'updated'
}

/** A storage folder alone is not a project; both initialization records must exist. */
export function gromaInitialization(repositoryRoot: string): { directory?: string; initialized: boolean } {
  const filesystem = GromaFileSystem.find(repositoryRoot)
  if (filesystem === undefined) {
    // A configured directory that is missing still tells setup where the project expects its architecture.
    const configured = readGromaDirectorySelection(repositoryRoot)
    return {
      ...(configured === undefined ? {} : { directory: configured }),
      initialized: false,
    }
  }
  return {
    directory: filesystem.directory,
    initialized: filesystem.exists('index.md') === true && filesystem.exists('project.md'),
  }
}

/** The reason the existing index.md and project.md are not a Groma bundle, or undefined when they are. */
async function bundleProblem(filesystem: GromaFileSystem): Promise<string | undefined> {
  try {
    const index = parseFrontmatter(await readFile(filesystem.absolute('index.md'), 'utf8'))
    requireBundleIndex(index.data, filesystem.sourceFilename('index.md'))
    await parseProjectProfile(
      await readFile(filesystem.absolute('project.md'), 'utf8'),
      filesystem.sourceFilename('project.md'),
    )
    return undefined
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
}

/**
 * Refuse only the files `init` would overwrite: an existing index.md or project.md that is not a valid Groma
 * bundle. Other files are left alone, so an existing docs directory can still be initialized.
 */
export async function assertGromaOwnedDirectory(filesystem: GromaFileSystem): Promise<void> {
  const directory = filesystem.absolute()
  const indexFilename = path.join(directory, 'index.md')
  const projectFilename = path.join(directory, 'project.md')
  const hasIndex = filesystem.exists('index.md')
  const hasProject = filesystem.exists('project.md')
  if (!hasIndex && !hasProject) return
  if (!hasIndex || !hasProject) {
    const missing = hasIndex ? projectFilename : indexFilename
    throw new Error(
      `Groma cannot initialize ${directory}: ${missing} is missing, `
        + `so ${indexFilename} and ${projectFilename} are not a Groma bundle. `
        + 'Move them elsewhere or choose an empty directory first.',
    )
  }

  const problem = await bundleProblem(filesystem)
  if (problem !== undefined) {
    throw new Error(
      `Groma cannot initialize ${directory}: ${indexFilename} and ${projectFilename} `
        + `are not a valid Groma bundle (${problem}). `
        + 'Move them elsewhere or choose an empty directory first.',
    )
  }
}

async function existingProjectProfile(
  filesystem: GromaFileSystem | undefined,
): Promise<ProjectProfile | undefined> {
  if (filesystem === undefined || !filesystem.exists('project.md')) return undefined
  const sourceFilename = filesystem.sourceFilename('project.md')
  return parseProjectProfile(
    await filesystem.read('project.md'),
    sourceFilename,
  )
}

async function requiredProjectName(
  supplied: string | undefined,
  current: string | undefined,
  prompts: GromaInitPrompts | undefined,
): Promise<string> {
  const selected = supplied ?? (prompts === undefined
    ? current
    : await prompts.projectName(current))
  const projectName = selected?.trim()
  if (!projectName) {
    throw new Error('project name is required when Groma is not initialized')
  }
  return projectName
}

async function requiredDirectory(
  prompts: GromaInitPrompts | undefined,
): Promise<string> {
  const directory = (await prompts?.directory())?.trim()
  if (!directory) {
    throw new Error('--directory is required when Groma is not initialized; use groma, .groma, or a project-relative path')
  }
  return directory
}

export async function initializeGroma(
  repositoryRoot: string,
  input: GromaInitInput = {},
  prompts?: GromaInitPrompts,
): Promise<GromaInitResult> {
  const existing = GromaFileSystem.find(repositoryRoot)
  if (existing !== undefined && input.directory !== undefined) {
    GromaFileSystem.initialize(repositoryRoot, input.directory)
  }
  const storedProfile = await existingProjectProfile(existing)
  const projectName = await requiredProjectName(
    input.projectName,
    storedProfile?.title,
    prompts,
  )
  const requestedDirectory = existing?.directory
    ?? input.directory
    ?? readGromaDirectorySelection(repositoryRoot)
    ?? await requiredDirectory(prompts)
  const filesystem = GromaFileSystem.initialize(
    repositoryRoot,
    existing === undefined ? requestedDirectory : input.directory,
  )
  await assertGromaOwnedDirectory(filesystem)
  writeGromaDirectorySelection(repositoryRoot, filesystem.directory)

  const status = await filesystem.withAccess(async () => {
    const current = await existingProjectProfile(filesystem)
    const status = current === undefined ? 'initialized' : current.title === projectName ? 'unchanged' : 'updated'
    if (current === undefined) {
      await filesystem.write('project.md', await renderProjectProfile({ title: projectName, overview: `Architecture for ${projectName}.` }))
      await recordDefaultWebHost(repositoryRoot)
    } else if (status === 'updated') {
      await saveProjectProfile(repositoryRoot, { ...current, title: projectName })
    }
    await filesystem.refreshIndex()
    return status
  })
  await initializeAgentInstructions(repositoryRoot)

  return {
    directory: filesystem.directory,
    projectName,
    status,
  }
}
