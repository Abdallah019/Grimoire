const { execSync } = require('node:child_process')
const path = require('node:path')

/**
 * The fuses step modifies the Electron binary AFTER its ad-hoc signature was
 * made, invalidating it — and Apple Silicon SIGKILLs any app with an invalid
 * signature. With no Developer ID on this machine, electron-builder skips
 * signing entirely, so we ad-hoc re-sign the bundle ourselves post-fuses.
 */
exports.default = async function afterSign(context) {
  if (context.electronPlatformName !== 'darwin') return
  const appName = `${context.packager.appInfo.productFilename}.app`
  const appPath = path.join(context.appOutDir, appName)
  execSync(`codesign --force --deep --sign - "${appPath}"`, { stdio: 'inherit' })
  execSync(`codesign --verify --deep --strict "${appPath}"`, { stdio: 'inherit' })
}
