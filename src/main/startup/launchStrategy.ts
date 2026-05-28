import log from 'electron-log'
import type { PathInfo, StartupPreferences, LaunchDecision, RestoreResult, SessionRestoreSource, SessionSource } from './types'
import { normalizeMarkdownPath } from '../filesystem/markdown'
import { SessionRestoreManager } from './sessionRestoreManager'

export type LaunchType = 'cli' | 'restore' | 'folder' | 'lastFolder' | 'blank'

export class LaunchStrategy {
  static async decide(
    cliPaths: PathInfo[],
    preferences: StartupPreferences,
    bufferStore?: SessionRestoreSource,
    sessionService?: SessionSource
  ): Promise<LaunchDecision> {
    if (cliPaths.length > 0) {
      log.info('[LaunchStrategy] Using CLI paths for launch')
      return {
        type: 'cli',
        paths: cliPaths,
        isRestorePathway: false
      }
    }

    const { startUpAction, defaultDirectoryToOpen, lastOpenedFolder } = preferences

    switch (startUpAction) {
      case 'restoreAll':
        log.info('[LaunchStrategy] Will restore previous session')
        const restorePlan = await LaunchStrategy.prepareRestore(bufferStore, sessionService)
        return {
          type: 'restore',
          paths: [],
          isRestorePathway: true,
          restorePlan
        }

      case 'folder':
        if (defaultDirectoryToOpen) {
          const folderInfo = normalizeMarkdownPath(defaultDirectoryToOpen)
          if (folderInfo) {
            log.info(`[LaunchStrategy] Opening default folder: ${defaultDirectoryToOpen}`)
            return {
              type: 'folder',
              paths: [folderInfo as PathInfo],
              isRestorePathway: false
            }
          }
          log.warn(`[LaunchStrategy] Default folder not accessible: ${defaultDirectoryToOpen}`)
        }
        break

      case 'openLastFolder':
        if (lastOpenedFolder) {
          const folderInfo = normalizeMarkdownPath(lastOpenedFolder)
          if (folderInfo) {
            log.info(`[LaunchStrategy] Opening last folder: ${lastOpenedFolder}`)
            return {
              type: 'lastFolder',
              paths: [folderInfo as PathInfo],
              isRestorePathway: false
            }
          }
          log.warn(`[LaunchStrategy] Last folder not accessible: ${lastOpenedFolder}`)
        }
        break

      case 'blank':
      default:
        break
    }

    log.info('[LaunchStrategy] Opening blank window')
    return {
      type: 'blank',
      paths: [],
      isRestorePathway: false
    }
  }

  private static async prepareRestore(
    bufferStore?: SessionRestoreSource,
    sessionService?: SessionSource
  ): Promise<RestoreResult | undefined> {
    if (!bufferStore || !sessionService) {
      log.warn('[LaunchStrategy] Missing restore sources, skipping restore preparation')
      return undefined
    }

    const restoreManager = new SessionRestoreManager(bufferStore, sessionService)
    return restoreManager.prepareRestore()
  }

  static shouldClearBuffers(decision: LaunchDecision): boolean {
    if (decision.isRestorePathway) {
      return decision.restorePlan?.shouldClearBuffers ?? false
    }
    return true
  }
}

export const decideLaunchType = (
  cliPaths: PathInfo[],
  preferences: StartupPreferences
): LaunchDecision => {
  return LaunchStrategy.decide(cliPaths, preferences)
}

export default LaunchStrategy
