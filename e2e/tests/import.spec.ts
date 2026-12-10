import { expect, test } from '@playwright/test'

import {
  closeAll,
  guestPage,
  moreAction,
  roomRow,
  settingSwitch,
  signedIn
} from './helpers'

test.afterEach(closeAll)

// e2e/fixtures/greenlight-fake.sql imported by src/tools/importGreenlight.ts:
// one room of user3, shared with user2, with a viewer code and mute on start.
const FRIENDLY_ID = 'glx-imp-ort-001'

test('a room imported from Greenlight goes to its owner at sign-in, link unchanged', async ({
  browser
}) => {
  const { page } = await signedIn(browser, 'user3')
  const row = roomRow(page, 'Greenlight weekly')
  await expect(row).toBeVisible()
  await moreAction(row, 'Settings')
  await expect(page).toHaveURL(new RegExp(`/rooms/${FRIENDLY_ID}/settings$`))
  await expect(page.getByTestId('code-glViewerAccessCode')).toHaveText('abc123')
  await expect(settingSwitch(page, 'Mute users when they join')).toBeChecked()

  // Shared in Greenlight: shared here once user2 signs in
  const colleague = await signedIn(browser, 'user2')
  await colleague.page.goto('/shared')
  await expect(roomRow(colleague.page, 'Greenlight weekly')).toContainText(
    'Shared by'
  )

  // The old link still opens the room
  const guest = await guestPage(browser)
  await guest.goto(`/rooms/${FRIENDLY_ID}/join`)
  await expect(guest.getByTestId('room-name')).toHaveText('Greenlight weekly')
})
