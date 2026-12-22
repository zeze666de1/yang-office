const WINDOWS_ARM64_BUILD_ENV = 'ORCA_WINDOWS_ARM64_BUILD'

function isWindowsArm64Build(env = process.env) {
  return env[WINDOWS_ARM64_BUILD_ENV] === '1'
}

function validateWindowsPackageArchitecture(platform, architecture, env = process.env) {
  if (platform !== 'win32') {
    return
  }
  const expectsArm64 = architecture === 'arm64'
  if (isWindowsArm64Build(env) !== expectsArm64) {
    throw new Error(
      `${WINDOWS_ARM64_BUILD_ENV} must be ${expectsArm64 ? '1' : 'unset'} ` +
        `for a Windows ${architecture} package`
    )
  }
}

function getWindowsInstallerArtifactName(env = process.env) {
  return isWindowsArm64Build(env)
    ? 'yang-office-${version}-arm64-setup.${ext}'
    : 'yang-office-${version}-x64-setup.${ext}'
}

// Why: 7-Zip 24 auto-applies ARM64 to arm64 .exe/.dll/.so/.dylib files that nsis-resources 3.4.1's nsis7z skips; BCJ2 preserves x64 ratio.
function applyWindowsInstallerArchiveFilter(env = process.env) {
  if (!env.ELECTRON_BUILDER_7Z_FILTER) {
    env.ELECTRON_BUILDER_7Z_FILTER = 'BCJ2'
  }
}

module.exports = {
  WINDOWS_ARM64_BUILD_ENV,
  applyWindowsInstallerArchiveFilter,
  getWindowsInstallerArtifactName,
  isWindowsArm64Build,
  validateWindowsPackageArchitecture
}
