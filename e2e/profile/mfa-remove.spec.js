import { test, expect, action } from '../fixtures.js'
import { establishedState, totp, webauthn, backupCodes } from '../mocks/data.js'

const LAST_ONE = 'Please add another 2-step verification method before removing this one.'

const withMfa = (...mfa) => ({ ...establishedState(), mfa })

const deletes = (api) => api.calls.filter((c) => c.method === 'DELETE')

test.describe('removing the last 2SV method', () => {
  for (const [name, method] of [
    ['authenticator app', totp()],
    ['security key', webauthn()],
    ['backup codes', backupCodes()],
  ]) {
    test(`blocks removing the only method: ${name}`, async ({ page, api }) => {
      api.use(withMfa(method))
      await page.goto('/#/profile')

      let dialogs = 0
      page.on('dialog', (dialog) => {
        dialogs++
        return dialog.dismiss()
      })

      const removeButton = page.getByRole('button', { name: 'Remove' })
      await expect(removeButton).toHaveCount(1)
      await expect(removeButton).toBeDisabled()
      await expect(removeButton).toHaveCSS('opacity', '0.26')

      await removeButton.hover()
      await expect(page.getByText(LAST_ONE)).toBeVisible()

      await removeButton.click({ force: true })
      expect(dialogs).toBe(0)
      expect(deletes(api)).toHaveLength(0)
    })
  }

  test('hides "lost or new" when the authenticator app is the only method', async ({ page, api }) => {
    api.use(withMfa(totp()))
    await page.goto('/#/profile')

    await expect(page.getByText('My phone', { exact: true })).toBeVisible()
    await expect(action(page, 'lost or new')).toHaveCount(0)
  })

  test('shows "lost or new" when there is another method', async ({ page, api }) => {
    api.use(withMfa(totp(), backupCodes()))
    await page.goto('/#/profile')

    await expect(action(page, 'lost or new')).toBeVisible()
  })

  test('sends a direct visit to change the only method back to the profile', async ({ page, api }) => {
    api.use(withMfa(totp()))
    await page.goto('/#/2sv/change/101')

    await expect(page).toHaveURL(/#\/profile$/)
    expect(deletes(api)).toHaveLength(0)
  })

  test('allows changing the authenticator app when there is another method', async ({ page, api }) => {
    api.use(withMfa(totp(), backupCodes()))
    await page.goto('/#/2sv/change/101')

    await expect(page).toHaveURL(/#\/2sv\/change\/101$/)
    await action(page, 'Yes').click()

    await expect(page).toHaveURL(/#\/2sv\/removed$/)
    expect(api.callsTo('DELETE', 'mfa/101')).toHaveLength(1)
  })

  test('removes one of two methods, then blocks the other', async ({ page, api }) => {
    api.use(withMfa(totp(), backupCodes()))
    await page.goto('/#/profile')

    let confirmation = ''
    page.once('dialog', (dialog) => {
      confirmation = dialog.message()
      return dialog.accept()
    })
    const removeButtons = page.getByRole('button', { name: 'Remove' })
    await expect(removeButtons).toHaveCount(2)
    await expect(removeButtons.first()).toBeEnabled()
    await expect(removeButtons.first()).toHaveCSS('opacity', '1')
    await removeButtons.first().click()

    await expect.poll(() => api.callsTo('DELETE', 'mfa/101')).toHaveLength(1)
    expect(confirmation).toBe('Are you sure?')

    // the page reloads after a removal
    await expect(removeButtons).toHaveCount(1)
    await expect(removeButtons).toBeDisabled()
  })
})
