import type { C4Kind } from './types.ts'

function posixDirname(filename: string): string {
  const separator = filename.lastIndexOf('/')
  return separator === -1 ? '' : filename.slice(0, separator)
}

/** The folder names the root kind; containers and components nest under their parent's folder. */
export function architectureElementPath(input: {
  root: string
  kind: C4Kind
  id: string
  external?: boolean
  parentSourceFilename?: string
}): string {
  const { root, kind, id, external, parentSourceFilename } = input
  if (kind === 'actor') return `${root}/actors/${id}.md`
  if (kind === 'system') {
    return external === true ? `${root}/externals/${id}.md` : `${root}/systems/${id}/system.md`
  }
  if (parentSourceFilename === undefined) {
    throw new Error(`missing parent for ${id}`)
  }
  const parentDir = posixDirname(parentSourceFilename)
  if (kind === 'container') return `${parentDir}/containers/${id}/container.md`
  return `${parentDir}/components/${id}.md`
}

export function draftRecordPath(root: string, id: string): string {
  return `${root}/drafts/${id}.md`
}

/** The path below the selected Groma directory (default `groma/` or `.groma/`), whatever its depth. */
export function relativeToGromaRoot(sourceFilename: string, gromaRoot?: string): string {
  if (gromaRoot === undefined) return sourceFilename.split('/').slice(1).join('/')
  const prefix = `${gromaRoot}/`
  return sourceFilename.startsWith(prefix) ? sourceFilename.slice(prefix.length) : sourceFilename
}

/** A system stored under externals/ is outside the architecture boundary. */
export function isExternalPath(sourceFilename: string, gromaRoot?: string): boolean {
  return relativeToGromaRoot(sourceFilename, gromaRoot).split('/')[0] === 'externals'
}

/** Names no element may take, since Markdown tooling reserves them. */
export function isReservedDocument(filename: string): boolean {
  const basename = filename.slice(filename.lastIndexOf('/') + 1)
  return basename === 'index.md' || basename === 'log.md' || basename === 'project.md'
}
