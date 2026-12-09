import { expect, test } from '@playwright/test'

import { closeAll, createRoom, roomRow, signedIn, uniqueName } from './helpers'
import { APP_URL, literally } from './target'

test.afterEach(closeAll)

test('user1 sees the rooms page, where a room opens in a panel next to the list', async ({
  browser
}) => {
  const { page } = await signedIn(browser, 'user1')
  const name = uniqueName('Smoke')
  await createRoom(page, name)
  await page.goto('/')
  await page.screenshot({ path: 'results/rooms.png', fullPage: true })
  await roomRow(page, name).getByRole('link').click()
  await expect(page.getByTestId('room-detail')).toBeVisible()
  await expect(page.getByTestId('room-title')).toHaveText(name)
  await page.screenshot({ path: 'results/room.png' })
})

test(
  'the Twake bar of the Workplace has the app in its grid',
  { tag: '@workplace' },
  async ({ browser }) => {
    const { page } = await signedIn(browser, 'user1')
    // The bar got a token of the workplace (app_token_exchange for twake-webinar)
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
  }
)

test(
  'without a Workplace, the Twake bar has no apps grid and the app works',
  { tag: '@stack' },
  async ({ browser }) => {
    // The SSO gives no workplaceFqdn: no platform client, the bar falls back
    const { page } = await signedIn(browser, 'user1')
    await expect(page.getByRole('banner')).toBeVisible()
    await expect(
      page.getByRole('banner').getByRole('button', { name: 'Applications' })
    ).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'Recordings' })).toBeVisible()
    const name = uniqueName('Standalone')
    await createRoom(page, name)
    await expect(roomRow(page, name)).toBeVisible()
  }
)
