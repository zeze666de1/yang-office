import { expect, it } from 'vitest'
import { getDefaultSettings } from '../../../../shared/orca-profiles/constants'
import { getDefaultOnboardingState } from '../../../../shared/onboarding/onboarding-defaults'
import { getFeatureTipsAppOpenDecision } from './feature-tip-startup-gate'

function decide(overrides: Partial<Parameters<typeof getFeatureTipsAppOpenDecision>[0]>) {
  return getFeatureTipsAppOpenDecision({
    activeModal: 'none',
    onLanding: false,
    workspaceSessionReady: true,
    onboardingSettled: true,
    contextualTourActive: false,
    cliInstalled: false,
    hasBot: true,
    featureTipsSeenIds: [],
    featureInteractions: {},
    chatUiLaunchTipVariant: 'none',
    onboarding: { ...getDefaultOnboardingState(), closedAt: 1, outcome: 'completed' },
    persistedUIReady: true,
    promptedThisSession: false,
    settings: getDefaultSettings('/home'),
    suppressedByOnboardingThisSession: false,
    webClient: false,
    ...overrides
  })
}

it('waits for onboarding to settle and for any contextual tour to end', () => {
  expect(decide({ onboardingSettled: false, contextualTourActive: false })).toEqual({
    kind: 'skip'
  })
  expect(decide({ onboardingSettled: true, contextualTourActive: true })).toEqual({ kind: 'skip' })
  expect(decide({ onboardingSettled: true, contextualTourActive: false })).toEqual({
    kind: 'open',
    tipId: 'agent-session-search'
  })
})

it('waits for a restored workspace before deferring a desktop landing tip', () => {
  expect(decide({ onLanding: true, workspaceSessionReady: false })).toEqual({ kind: 'skip' })
  expect(decide({ onLanding: true })).toEqual({ kind: 'defer-on-landing' })
  expect(decide({ onLanding: false, promptedThisSession: true })).toEqual({ kind: 'skip' })
  expect(decide({ onLanding: false })).toEqual({ kind: 'open', tipId: 'agent-session-search' })
})

it('defers both CLI and shortcut dialogs without consuming either tip', () => {
  const options = { featureTipsSeenIds: ['agent-session-search'] as const }
  expect(decide({ ...options, onLanding: true })).toEqual({ kind: 'defer-on-landing' })
  expect(
    decide({
      settings: {},
      featureTipsSeenIds: ['agent-session-search', 'cmd-j-palette'],
      cliInstalled: true,
      onLanding: true
    })
  ).toEqual({ kind: 'defer-on-landing' })
  expect(decide(options)).toEqual({ kind: 'open', tipId: 'orca-cli' })
  expect(decide({ ...options, onLanding: true, cliInstalled: true })).toEqual({
    kind: 'defer-on-landing'
  })
  expect(decide({ ...options, cliInstalled: true })).toEqual({
    kind: 'open',
    tipId: 'cmd-j-palette'
  })
})

it('preserves the nonblocking card, web behavior and other active modals', () => {
  expect(decide({ onLanding: true, chatUiLaunchTipVariant: 'chat-ui-off' })).toEqual({
    kind: 'open',
    tipId: 'chat-ui-here'
  })
  expect(decide({ onLanding: true, webClient: true })).toEqual(decide({ webClient: true }))
  expect(decide({ onLanding: true, activeModal: 'settings' })).toEqual({ kind: 'skip' })
})
