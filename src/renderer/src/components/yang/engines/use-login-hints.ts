import { useEffect, useState } from 'react'
import { fetchProviderAccountsSnapshot } from '@/runtime/provider-accounts/observations/runtime-provider-accounts-client'
import { callAntigravityAccounts } from '@/runtime/provider-accounts/sign-in/runtime-antigravity-accounts-client'
import type { BotAgent } from '../../../../../shared/bot-types'

type LoginHints = Partial<Record<BotAgent, string>>
const owner = { kind: 'local' } as const

async function googleLogin(): Promise<LoginHints> {
  const state = await callAntigravityAccounts(owner, { runtime: 'host' }, 'List', undefined, {
    timeoutMs: 10000
  })
  if (state.agyInstalled === false) {
    return { antigravity: '未找到 agy' }
  }
  if (state.chatKeyOnAgy || state.agyAdcAuth || state.chatGoogleSignInInUse === 'orca') {
    return { antigravity: '使用其他认证方式' }
  }
  if (state.chatAgySignedOut) {
    return { antigravity: 'CLI 未登录' }
  }
  const login = state.currentAccount
  if (login?.expiredAt && login.cannotRefresh) {
    return { antigravity: '需重新登录' }
  }
  if (state.chatUsesAgy || login) {
    return { antigravity: login?.expiredAt ? '登录待刷新' : '已检测到 CLI 登录' }
  }
  return { antigravity: '登录状态未知' }
}

async function providerLogins(): Promise<LoginHints> {
  const { codex, claude, failedProviders } = await fetchProviderAccountsSnapshot(owner)
  const hints: LoginHints = {}
  if (failedProviders?.includes('codex')) {
    hints.codex = '登录检测失败'
  } else if (codex.activeAccountId) {
    hints.codex = '已选择账号'
  } else if (codex.systemDefault?.authKind === 'api-key') {
    hints.codex = '已配置 API 认证'
  } else if (codex.systemDefault?.authKind === 'oauth') {
    hints.codex = '已检测到登录'
  } else {
    hints.codex = '未确认登录'
  }
  const active = claude.accounts.find((item) => item.id === claude.activeAccountId)
  if (failedProviders?.includes('claude')) {
    hints.claude = '登录检测失败'
  } else if (active && !active.runsOnSystemDefault) {
    hints.claude = active.needsSignIn ? '需登录' : '已选择账号'
  } else if (claude.systemDefaultNeedsSignIn) {
    hints.claude = '需登录'
  } else {
    hints.claude = claude.systemDefaultEmail ? '已检测到登录' : '未确认登录'
  }
  return hints
}

export function useLoginHints(checkGoogle: boolean, checkProviders: boolean) {
  const [revision, setRevision] = useState(0)
  const [hints, setHints] = useState<LoginHints>({})
  useEffect(() => {
    let live = true
    const publish = (values: LoginHints) => {
      if (live) {
        setHints((current) => ({ ...current, ...values }))
      }
    }
    setHints({
      ...(checkGoogle ? { antigravity: '正在检测登录' } : {}),
      ...(checkProviders ? { codex: '正在检测登录', claude: '正在检测登录' } : {})
    })
    if (checkGoogle) {
      void googleLogin().then(publish, () => publish({ antigravity: '登录检测失败' }))
    }
    if (checkProviders) {
      void providerLogins().then(publish, () =>
        publish({ codex: '登录检测失败', claude: '登录检测失败' })
      )
    }
    return () => {
      live = false
    }
  }, [checkGoogle, checkProviders, revision])
  return { hints, refreshLogin: () => setRevision((value) => value + 1) }
}
