import { expect, test } from '@playwright/test'

import { closeAll, guestPage, signedIn } from './helpers'

test.afterEach(closeAll)

// e2e/fixtures/greenlight-fake.sql imported by src/tools/importGreenlight.ts:
// one room of user3, shared with user2, with a viewer code and mute on start.
const FRIENDLY_ID = 'glx-imp-ort-001'

test('a room imported from Greenlight goes to its owner at sign-in, link unchanged', async ({ browser }) => {
  const { page } = await signedIn(browser, 'user3')
  const card = page.getByTestId('room-card').filter({ hasText: 'Greenlight weekly' })
  await expect(card).toBeVisible()
  await card.getByRole('link', { name: 'Greenlight weekly' }).click()
  await expect(page).toHaveURL(new RegExp(`/rooms/${FRIENDLY_ID}$`))
  await page.getByRole('tab', { name: 'Settings' }).click()
  await expect(page.getByTestId('code-glViewerAccessCode')).toHaveText('abc123')
  await expect(
    page.getByRole('switch', { name: 'Mute users when they join' }).or(page.getByRole('checkbox', { name: 'Mute users when they join' }))
  ).toBeChecked()

  // Shared in Greenlight: shared here once user2 signs in
  const colleague = await signedIn(browser, 'user2')
  await expect(colleague.page.getByTestId('room-card').filter({ hasText: 'Greenlight weekly' })).toContainText('Shared with you')

  // The old link still opens the room
  const guest = await guestPage(browser)
  await guest.goto(`/rooms/${FRIENDLY_ID}/join`)
  await expect(guest.getByTestId('room-name')).toHaveText('Greenlight weekly')
})
