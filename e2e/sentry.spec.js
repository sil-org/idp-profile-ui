import { test, expect } from './fixtures.js'
import { anonymousState } from './mocks/data.js'

const SECRET = 'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa'
// Not a plain number, which could also turn up in a timestamp.
const CODE = 'code-Zq9x7'

/** Collects what the app sends to Sentry (the DSN is set in playwright.config.js). */
async function captureSentry(page) {
  const envelopes = []
  await page.route('https://sentry.invalid/**', (route) => {
    envelopes.push(route.request().postData() ?? '')
    return route.fulfill({ json: {} })
  })
  return {
    sent: () => envelopes.join('\n'),
    waitFor: (text) => expect.poll(() => envelopes.join('\n'), { timeout: 15_000 }).toContain(text),
  }
}

const throwError = (page) =>
  page.evaluate(() => {
    setTimeout(() => {
      throw new Error('test error')
    })
  })

test.describe('secrets in URLs are not sent to Sentry', () => {
  test('password reset ID', async ({ page }) => {
    const sentry = await captureSentry(page)
    await page.goto(`/#/password/reset/${SECRET}/verify/0`)

    await sentry.waitFor('"type":"transaction"')
    await throwError(page)
    await sentry.waitFor('test error')

    expect(sentry.sent()).toContain('/password/reset/[redacted]/verify')
    expect(sentry.sent()).not.toContain(SECRET)
  })

  test('recovery email verification code', async ({ page }) => {
    const sentry = await captureSentry(page)
    await page.goto(`/#/password/recovery/abc/verify/${CODE}`)

    await sentry.waitFor('"type":"transaction"')
    await throwError(page)
    await sentry.waitFor('test error')

    expect(sentry.sent()).toContain('/password/recovery/abc/verify/[redacted]')
    expect(sentry.sent()).not.toContain(CODE)
  })

  test('navigating to a link within the app', async ({ page }) => {
    const sentry = await captureSentry(page)
    await page.goto('/#/password/forgot')
    await sentry.waitFor('"type":"transaction"')

    await page.evaluate((hash) => (location.hash = hash), `#/password/reset/${SECRET}/verify/${CODE}`)
    await sentry.waitFor('"op":"navigation"')
    await throwError(page)
    await sentry.waitFor('test error')

    expect(sentry.sent()).not.toContain(SECRET)
    expect(sentry.sent()).not.toContain(CODE)
  })

  test('invite code, when the login redirect is slow', async ({ page, api }) => {
    api.use(anonymousState())
    const sentry = await captureSentry(page)
    // Never answered, so the page stays open long enough for Sentry to report the visit.
    await page.route('**/api/auth/login?**', () => {})
    await page.goto(`/#/profile/intro?invite=${SECRET}`, { waitUntil: 'commit' })

    await sentry.waitFor('"type":"transaction"')

    expect(sentry.sent()).toContain('invite=[redacted]')
    expect(sentry.sent()).not.toContain(SECRET)
  })

  test('password reset ID, when the reset page redirects to login', async ({ page, api }) => {
    api.fail('PUT', `reset/${SECRET}/validate`, { status: 401 })
    const sentry = await captureSentry(page)
    // Never answered, so the page stays open long enough for Sentry to report the visit.
    await page.route('**/api/auth/login?**', () => {})
    const login = page.waitForRequest('**/api/auth/login?**')
    await page.goto(`/#/password/reset/${SECRET}/verify/${CODE}`, { waitUntil: 'commit' })

    expect((await login).url()).toContain(`reset%2F${SECRET}%2Fverify%2F${CODE}`)
    await sentry.waitFor('"type":"transaction"')

    expect(sentry.sent()).not.toContain(SECRET)
    expect(sentry.sent()).not.toContain(CODE)
  })

  const encodedLinks = [
    { name: 'password reset', hash: `#/password/reset/${SECRET}/verify/${CODE}` },
    { name: 'password recovery', hash: `#/password/recovery/abc/verify/${CODE}` },
    { name: 'invite', hash: `#/profile/intro?invite=${SECRET}` },
    { name: 'invite after another parameter', hash: `#/profile/intro?a=1&invite=${SECRET}` },
    { name: 'invite with encoded characters', hash: `#/profile/intro?invite=x%2B${SECRET}` },
  ]

  for (const { name, hash } of encodedLinks) {
    test(`encoded in a ReturnTo parameter: ${name}`, async ({ page }) => {
      const sentry = await captureSentry(page)
      await page.goto('/#/password/forgot')
      await sentry.waitFor('"type":"transaction"')

      // Sentry adds every request to the next error it reports.
      await page.evaluate((returnTo) => fetch(`/api/auth/login?${new URLSearchParams({ ReturnTo: returnTo })}`), hash)
      await throwError(page)
      await sentry.waitFor('test error')

      expect(sentry.sent()).toContain('/api/auth/login?ReturnTo=')
      expect(sentry.sent()).toContain('[redacted]')
      expect(sentry.sent()).not.toContain(SECRET)
      expect(sentry.sent()).not.toContain(CODE)
    })
  }

  test('invite code with encoded characters', async ({ page }) => {
    const sentry = await captureSentry(page)
    await page.goto(`/#/password/forgot?invite=x%2B${SECRET}`)

    await sentry.waitFor('"type":"transaction"')
    await throwError(page)
    await sentry.waitFor('test error')

    expect(sentry.sent()).toContain('invite=[redacted]')
    expect(sentry.sent()).not.toContain(SECRET)
  })
})
