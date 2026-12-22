import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

// Pin official skill installs to the full build commit so installed and bundled skills agree on every channel.
export function resolveBuildSourceCommit(root = process.cwd()) {
  // The reviewed Yang Office source ZIP embeds its tag commit. A checkout always uses Git.
  if (!existsSync(join(root, '.git'))) {
    const marker = join(root, '.yang-source-commit')
    if (!existsSync(marker)) {
      throw new Error('Use a Git checkout or the verified Yang Office source ZIP.')
    }
    const sha = readFileSync(marker, 'utf8').trim()
    if (!/^[0-9a-f]{40}$/.test(sha)) {
      throw new Error('Invalid source archive commit.')
    }
    return sha
  }
  let commit = ''
  try {
    commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim()
  } catch (error) {
    throw new Error(
      `Could not read the source commit with \`git rev-parse HEAD\`: ${
        error instanceof Error ? error.message : String(error)
      }. Orca builds must run from a git checkout so official skills can pin to it.`
    )
  }
  if (!/^[0-9a-f]{40}$/.test(commit)) {
    throw new Error(`\`git rev-parse HEAD\` returned "${commit}", not a full commit hash.`)
  }
  return commit
}
