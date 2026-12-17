const REDACTED = '[redacted]'

// Secrets in page and API URLs. A URL inside a ReturnTo parameter is URL-encoded (`/` is `%2F`, `=` is `%3D`), and once
// more (`%252F`) each time it is nested in another one. Each secret is removed up to the next unencoded delimiter, since
// `%` can be part of it. In an encoded URL that may also remove what follows the secret.
const SLASH = '(?:/|%(?:25)*2F)'
const EQUALS = '(?:=|%(?:25)*3D)'
const VALUE = '[^/?&#\\s"\']+'

const URL_SECRETS = [
  [new RegExp(`(invite${EQUALS})[^&#\\s"']+`, 'gi'), `$1${REDACTED}`],
  // /password/reset/:id/verify/:code, /reset/:id/verify/:code and the API's reset/:id/validate
  [
    new RegExp(`(reset${SLASH})${VALUE}?(${SLASH}(?:verify|validate)\\b)(?:${SLASH}${VALUE})?`, 'gi'),
    `$1${REDACTED}$2`,
  ],
  // /password/recovery/:id/verify/:code
  [new RegExp(`(recovery${SLASH}${VALUE}?${SLASH}verify${SLASH})${VALUE}`, 'gi'), `$1${REDACTED}`],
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
