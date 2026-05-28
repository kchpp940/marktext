import path from 'path'
import log from 'electron-log'
import type { CliArgs, PathInfo } from './types'
import { normalizeMarkdownPath } from '../filesystem/markdown'

export class CliPathResolver {
  static resolveFromArgs(args: CliArgs, workingDirectory?: string): PathInfo[] {
    const paths: PathInfo[] = []

    for (const pathname of args._) {
      if (pathname.startsWith('--')) {
        continue
      }

      const resolvedPath = workingDirectory
        ? path.resolve(workingDirectory, pathname)
        : pathname

      const info = normalizeMarkdownPath(resolvedPath)
      if (info) {
        paths.push(info as PathInfo)
        log.debug(`[CliPathResolver] Resolved path: ${info.path} (dir: ${info.isDir})`)
      } else {
        log.debug(`[CliPathResolver] Skipped invalid path: ${resolvedPath}`)
      }
    }

    return paths
  }

  static shouldOpenInNewWindow(args: CliArgs): boolean {
    return args['--new-window'] === true
  }
}

export const resolveCliPaths = (args: CliArgs, workingDirectory?: string): PathInfo[] => {
  return CliPathResolver.resolveFromArgs(args, workingDirectory)
}

export default CliPathResolver
