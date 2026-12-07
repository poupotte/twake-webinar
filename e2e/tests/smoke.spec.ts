import { expect, test } from '@playwright/test'

import { closeAll, signedIn } from './helpers'

test.afterEach(closeAll)

test('user1 sees the rooms page under the Twake bar, with the app in its grid', async ({ browser }) => {
  const { page } = await signedIn(browser, 'user1')
  await page.screenshot({ path: 'results/rooms.png', fullPage: true })
  // The bar got a token of the workplace (app_token_exchange for twake-bbb)
  await page.getByRole('banner').getByRole('button', { name: 'Applications' }).click()
  const tile = page.getByRole('link', { name: 'Webinar', exact: true })
  await expect(tile).toBeVisible()
  await expect(tile).toHaveAttribute('href', /^https:\/\/bbb\.example\.com/)
})
