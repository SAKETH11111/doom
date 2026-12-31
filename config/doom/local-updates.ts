// No provider, schedules, downloads, release catalog or native installer in a local Doom build.
export const setupAutoUpdater = () => {}
export const resolveUpdateInstallMode = () => 'interactive'
export const getUpdateStatus = () => ({ state: 'idle' })
export const getInstallReadiness = () => ({ ok: false, reason: 'unsupported-install' })
export const quitAndInstall = () => ({ accepted: false, reason: 'unsupported-install' })
export const listAvailableReleaseBuilds = async () => []
export const getRemoteServerUpdateSupport = () => ({
  installMode: 'interactive',
  automatic: false,
  reason: 'updater-unavailable'
})
export const isQuittingForUpdate = () => false
export const isNativeUpdateInstallUnderWay = () => false
export const dismissNudge = setupAutoUpdater
export const dismissAvailableUpdate = setupAutoUpdater
export const applyTeamPolicyBeforeQuit = setupAutoUpdater
export const applyAutomaticUpdatesSetting = setupAutoUpdater
export const snoozeRequiredUpdate = setupAutoUpdater
function unavailable(): never {
  throw new Error('Doom is a local build. Updates are disabled.')
}
export const checkForUpdates = unavailable
export const checkForUpdatesFromMenu = unavailable
export const downloadUpdate = unavailable
export const showLinuxPackage = unavailable
export const getLinuxPackageInstallInstructions = unavailable
export const getRemoteServerUpdaterSnapshot = (runtimeId: string) => ({
  appVersion: process.env.ORCA_APP_VERSION,
  runtimeId,
  support: getRemoteServerUpdateSupport(),
  status: getUpdateStatus()
})
export const checkForRemoteServerUpdate = unavailable
export const downloadRemoteServerUpdate = unavailable
export const installRemoteServerUpdate = unavailable
