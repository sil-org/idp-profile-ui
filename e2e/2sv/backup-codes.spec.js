import { readFile } from 'node:fs/promises'
import { test, expect, action } from '../fixtures.js'
import { backupCodes, generatedCodes, totp, webauthn } from '../mocks/data.js'

/**
 * Collects every attribute value on the page from now on, including those of elements that are added and then removed.
 * Returns a function that gives the values collected so far, as one string.
 */
async function watchAttributes(page) {
  await page.evaluate(() => {
    const values = (window.attributeValues = new Set())
    const collect = (root) => {
      for (const el of [root, ...(root.querySelectorAll?.('*') ?? [])]) {
        for (const attr of el.attributes ?? []) {
          values.add(attr.value)
        }
      }
    }

    collect(document.documentElement)
    new MutationObserver((mutations) => {
      for (const { target, addedNodes, oldValue } of mutations) {
        values.add(oldValue)
        collect(target)
        addedNodes.forEach(collect)
      }
    }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeOldValue: true })
  })

  return () => page.evaluate(() => [...window.attributeValues].join('\n'))
}

test.describe('printable backup codes', () => {
  test.beforeEach(({ api }) => {
    api.state.mfa = [totp(), webauthn()]
  })

  test('generates codes, requires keeping a copy, then finishes the wizard', async ({ page, api }) => {
    await page.goto('/#/2sv/printable-backup-codes/intro')
    await expect(page.getByText('There may be times when you do not have your authenticator app')).toBeVisible()

    await action(page, 'Create new codes').click()

    for (const code of generatedCodes) {
      await expect(page.getByText(code, { exact: true })).toBeVisible()
    }
    expect(api.callsTo('POST', 'mfa')[0].body).toEqual({ type: 'backupcode' })

    const attributeValues = await watchAttributes(page)

    const finish = action(page, 'Finish')
    await expect(finish).toBeDisabled()

    const downloadPromise = page.waitForEvent('download')
    await action(page, 'Download', { exact: false }).click()
    const download = await downloadPromise
    expect(download.suggestedFilename()).toBe('Acme--printable-codes.txt')
    expect(await readFile(await download.path(), 'utf8')).toBe(['Acme', ...generatedCodes].join('\r\n'))

    // Session Replay masks text but not attributes such as href, so the codes must only appear as text.
    const attributes = await attributeValues()
    for (const code of generatedCodes) {
      expect(attributes).not.toContain(code)
    }

    await expect(finish).toBeEnabled()
    await finish.click()

    await expect(page).toHaveURL(/#\/profile\/complete$/)
    await expect(page.getByText("That's it!")).toBeVisible()
  })

  test('replacing codes from the profile goes straight to new codes', async ({ page, api }) => {
    api.state.mfa.push(backupCodes())
    await page.goto('/#/profile')

    await action(page, 'Replace').click()

    await expect(page).toHaveURL(/#\/2sv\/printable-backup-codes\/new$/)
  })
})
