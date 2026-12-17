import { addEventProcessor, replayIntegration } from '@sentry/vue'
import scrubSecrets from '@/plugins/scrubSecrets'

const hasSecret = (url) => scrubSecrets(url) !== url

/**
 * Sentry options for Session Replay. It is off unless the app is built with VITE_SENTRY_REPLAY=true, because this app
 * handles passwords, 2SV secrets and login links. Replay masks text and inputs, but NOT link targets (`href`), so check
 * that no page puts a secret in one before turning it on.
 */
export default function replayOptions(router) {
  // Recordings include the page URL, and Sentry has no hook to scrub it, so never record a page opened with a secret.
  if (import.meta.env.VITE_SENTRY_REPLAY !== 'true' || hasSecret(location.href)) {
    return { integrations: [] }
  }

  const replay = replayIntegration({ beforeAddRecordingEvent: scrubSecrets })

  // Covers the list of visited URLs sent with each replay.
  addEventProcessor((event) => (event.type === 'replay_event' ? scrubSecrets(event) : event))

  router.beforeEach((to) => {
    if (hasSecret(to.fullPath)) {
      replay.stop()
    }
  })

  return {
    integrations: [replay],
    replaysSessionSampleRate: 0.1, // 10% of all sessions
    replaysOnErrorSampleRate: 1.0, // plus every session with an error
  }
}
