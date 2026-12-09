import { expect, test } from '@playwright/test'

import { closeAll, signedIn } from './helpers'
import { APP_URL, literally } from './workplace'

test.afterEach(closeAll)

test('user1 sees the rooms page under the Twake bar, with the app in its grid', async ({
  browser
}) => {
  const { page } = await signedIn(browser, 'user1')
  await page.screenshot({ path: 'results/rooms.png', fullPage: true })
  // The bar got a token of the workplace (app_token_exchange for twake-bbb)
  await page
    .getByRole('banner')
    .getByRole('button', { name: 'Applications' })
    .click()
  const tile = page.getByRole('link', { name: 'Webinar', exact: true })
  await expect(tile).toBeVisible()
  await expect(tile).toHaveAttribute(
    'href',
    new RegExp(`^${literally(APP_URL)}`)
  )
  // A room opens in a panel next to the list
  await page.goto('/')
  await page.getByTestId('room-row').first().getByRole('link').click()
  await expect(page.getByTestId('room-detail')).toBeVisible()
  await page.screenshot({ path: 'results/room.png' })
})
