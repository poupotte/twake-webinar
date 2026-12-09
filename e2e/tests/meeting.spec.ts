import { expect, test } from '@playwright/test'

import {
  closeAll,
  createRoom,
  expectInMeeting,
  guestPage,
  joinAudio,
  signedIn,
  uniqueName
} from './helpers'

test.afterEach(closeAll)

test('the owner starts a meeting and a guest joins it from the link', async ({
  browser
}) => {
  const { page } = await signedIn(browser, 'user1')
  const name = uniqueName('Standup')
  const friendlyId = await createRoom(page, name)

  // A guest who comes before the meeting waits for it
  const guest = await guestPage(browser)
  await guest.goto(`/rooms/${friendlyId}/join`)
  await expect(guest.getByTestId('room-name')).toHaveText(name)
  await guest.getByLabel('Your name').fill('Ada Guest')
  await guest.getByRole('button', { name: 'Join meeting' }).click()
  await expect(guest.getByTestId('waiting')).toBeVisible()

  await page.getByTestId('start-meeting').click()
  await expectInMeeting(page)
  await page.screenshot({ path: 'results/meeting-owner.png' })

  // The guest joins on its own once the meeting runs
  await expectInMeeting(guest)

  // Audio goes through LiveKit, on its own address
  await joinAudio(page)
  await joinAudio(guest)
  for (const who of [page, guest]) {
    await expect(who.getByText('Ada Guest').first()).toBeVisible()
    await expect(who.getByText('User One').first()).toBeVisible()
  }
  await guest.screenshot({ path: 'results/meeting-guest.png' })
})
