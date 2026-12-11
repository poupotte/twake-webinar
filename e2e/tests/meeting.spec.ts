import { expect, test, type Browser, type Page } from '@playwright/test'

import {
  closeAll,
  closeRoom,
  createRoom,
  expectInMeeting,
  guestPage,
  joinAudio,
  moreAction,
  roomRow,
  signedIn,
  startButton,
  startMeeting,
  uniqueName
} from './helpers'
import { bbbRoom } from './standIns'
import { MAIL_DOMAIN } from './target'

test.afterEach(closeAll)

/**
 * A guest who comes before the meeting waits for it, then joins on their
 * own once the owner starts it.
 */
async function startWithWaitingGuest(browser: Browser) {
  const { context, page } = await signedIn(browser, 'user1')
  const name = uniqueName('Standup')
  const friendlyId = await createRoom(page, name)

  const guest = await guestPage(browser)
  await guest.goto(`/rooms/${friendlyId}/join`)
  await expect(guest.getByTestId('room-name')).toHaveText(name)
  await guest.getByLabel('Your name').fill('Ada Guest')
  await guest.getByRole('button', { name: 'Join meeting' }).click()
  await expect(guest.getByTestId('waiting')).toBeVisible()

  await closeRoom(page)
  await startMeeting(page, name)
  await expectInMeeting(page)
  await page.screenshot({ path: 'results/meeting-owner.png' })

  // The guest joins on their own once the meeting runs
  await expectInMeeting(guest)
  return { context, page, guest, friendlyId, name }
}

test(
  'the owner starts a meeting and a guest joins it from the link',
  { tag: '@workplace' },
  async ({ browser }) => {
    const { page, guest } = await startWithWaitingGuest(browser)
    // Audio goes through LiveKit
    await joinAudio(page)
    await joinAudio(guest)
    for (const who of [page, guest]) {
      await expect(who.getByText('Ada Guest').first()).toBeVisible()
      await expect(who.getByText('User One').first()).toBeVisible()
    }
    await guest.screenshot({ path: 'results/meeting-guest.png' })
  }
)

/** The banner of a room in progress, above every view. */
const liveRoom = (page: Page, name: string) =>
  page.getByTestId('live-room').filter({ hasText: name })

/** The participants BBB shows, in any order: the guest may come in first. */
async function expectParticipants(page: Page, names: string[]) {
  const items = page.getByTestId('bbb-participants').getByRole('listitem')
  await expect
    .poll(async () => (await items.allTextContents()).sort())
    .toEqual([...names].sort())
}

test(
  'the owner starts a meeting, a guest joins it from the link, the end reaches the app',
  { tag: '@stack' },
  async ({ browser }) => {
    const { context, page, guest, friendlyId, name } =
      await startWithWaitingGuest(browser)
    // BBB has them both, the owner as moderator, under the names the app gave
    await expect(page.getByTestId('bbb-user')).toHaveText('User One, moderator')
    await expect(guest.getByTestId('bbb-user')).toHaveText('Ada Guest, viewer')
    for (const who of [page, guest])
      await expectParticipants(who, ['User One (moderator)', 'Ada Guest'])

    // The app shows the meeting as running, and its banner the participants
    // BBB counts
    const room = await context.newPage()
    await room.goto('/')
    await expect(roomRow(room, name)).toContainText('In progress')
    await expect(liveRoom(room, name)).toContainText(
      `${name} is in progress · 2 participants`
    )
    await roomRow(room, name).hover()
    await expect(startButton(room, name)).toHaveAccessibleName(`Join ${name}`)

    // Ending it calls meeting_ended: BBB sends everyone back to the app
    await page.getByRole('button', { name: 'End meeting' }).click()
    for (const who of [page, guest])
      await expect(who).toHaveURL(new RegExp(`/rooms/${friendlyId}/join$`))
    expect((await bbbRoom(friendlyId)).meetings).toEqual([])
    await room.reload()
    await roomRow(room, name).hover()
    await expect(startButton(room, name)).toHaveAccessibleName(`Start ${name}`)
    await expect(liveRoom(room, name)).toHaveCount(0)
  }
)

test('a colleague joins a shared room in progress from the banner', async ({
  browser
}) => {
  const { page } = await signedIn(browser, 'user1')
  const name = uniqueName('Committee')
  await createRoom(page, name)
  await closeRoom(page)
  await moreAction(roomRow(page, name), 'Share')
  const dialog = page.getByRole('dialog')
  const search = dialog.getByRole('combobox', { name: 'Add people' })
  await search.fill(`user2@${MAIL_DOMAIN}`)
  await search.press('Enter')
  await dialog.getByRole('button', { name: 'Send', exact: true }).click()
  await dialog.getByRole('button', { name: 'Close' }).click()
  await startMeeting(page, name)
  await expectInMeeting(page)

  // The banner shows it on every view, the recordings too
  const colleague = await signedIn(browser, 'user2')
  await colleague.page.getByRole('link', { name: 'Recordings' }).click()
  const banner = liveRoom(colleague.page, name)
  await expect(banner).toContainText(`${name} is in progress`)
  await banner.getByRole('button', { name: `Join ${name}` }).click()
  await expectInMeeting(colleague.page)
})
