const REDACTED = '[redacted]'

// Secrets in page and API URLs. `invite` may be URL-encoded when it is part of a ReturnTo parameter.
const URL_SECRETS = [
  [/(\binvite(?:=|%3D))[^&#%\s"']+/gi, `$1${REDACTED}`],
  // /password/reset/:id/verify/:code, /reset/:id/verify/:code and the API's reset/:id/validate
  [/(\breset\/)[^/?#\s"']+(\/(?:verify|validate)\b)(\/[^/?#\s"']+)?/gi, `$1${REDACTED}$2`],
  // /password/recovery/:id/verify/:code
  [/(\brecovery\/[^/?#\s"']+\/verify\/)[^/?#\s"']+/gi, `$1${REDACTED}`],
]

// Sentry's router integration also records each route parameter and query value by name.
const SECRET_KEYS = /^(?:(?:params|url\.path\.parameter)\.(?:id|code)|query\.invite)$/

const isPlainObject = (value) => Object.prototype.toString.call(value) === '[object Object]'

const scrubString = (text) =>
  URL_SECRETS.reduce((result, [pattern, replacement]) => result.replace(pattern, replacement), text)

/**
 * Returns a copy of a Sentry event or span without invite codes, password reset IDs and recovery codes. Anyone holding
 * an invite code or reset ID can use it to get into the account, so they must not be sent to Sentry.
 */
export default function scrubSecrets(value) {
  if (typeof value === 'string') {
    return scrubString(value)
  }
  if (Array.isArray(value)) {
    return value.map(scrubSecrets)
  }
  if (isPlainObject(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => {
        // Used only inside the SDK and never sent. It holds live objects that must not be copied.
        if (key === 'sdkProcessingMetadata') {
          return [key, item]
        }
        return [key, SECRET_KEYS.test(key) ? REDACTED : scrubSecrets(item)]
      }),
    )
  }
  return value
}
