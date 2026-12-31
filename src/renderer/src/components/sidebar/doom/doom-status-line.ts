import type { Translate } from '@/i18n/use-translate'
import type { AgentStatusEntry } from '#shared/agent-status/contracts/agent-status-types'
import { agentTurnHitUsageLimit } from '#shared/agent-status/lifecycle/agent-turn-usage-limit'
import { formatAgentTypeLabel } from '#shared/agent-status/presentation/agent-type-label'
import { unlistedModelLabel } from '#shared/agent-session/options/model-catalog/model-id-label'
import { botRowMessagePreview } from '#shared/bots/chats/bot-chat-preview-text'
import { parseInteractivePrompt } from '#shared/native-chat/input/native-chat-interactive-prompt'

type Entry = AgentStatusEntry | null | undefined

/** What an agent waits on, in its own words. */
export function askLine(entry: Entry): string | undefined {
  if (!entry) {
    return undefined
  }
  const card = parseInteractivePrompt(entry.interactivePrompt, entry.toolName, entry.agentType)
  if (card?.kind === 'approval') {
    return [card.approval.title, card.approval.detail].filter(Boolean).join(' ')
  }
  return (
    card?.prompt.questions[0]?.question ||
    (entry.lastAssistantMessage && !entry.lastAssistantMessageIsToolOutput
      ? botRowMessagePreview(entry.lastAssistantMessage)
      : undefined)
  )
}

/** Why an agent stopped. */
export function failLine(entry: Entry, t: Translate): string | undefined {
  const failure = entry?.mainAgent?.failure
  return agentTurnHitUsageLimit(failure)
    ? t('doom.sidebar.limited', 'Out of usage until it resets')
    : (failure?.message ?? askLine(entry))
}

/** "Claude · Opus 5.6", as far as it is known. */
export function modelLine(agent: string | undefined, entry: Entry): string | undefined {
  const type = agent ?? entry?.agentType
  return type
    ? [formatAgentTypeLabel(type), entry?.model && unlistedModelLabel(type, entry.model)]
        .filter(Boolean)
        .join(' · ')
    : undefined
}
