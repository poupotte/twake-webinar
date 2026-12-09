import { readFileSync } from 'node:fs'

import { expect, test, type Page } from '@playwright/test'

import {
  closeAll,
  createRoom,
  expectInMeeting,
  guestPage,
  joinAudio,
  moreAction,
  roomRow,
  settingSwitch,
  signedIn,
  uniqueName
} from './helpers'
import { bbbRoom } from './standIns'
import { MAIL_DOMAIN } from './target'

test.afterEach(closeAll)

const SLIDES = readFileSync(new URL('./fixtures/slides.pdf', import.meta.url))

async function toggle(page: Page, label: string, on: boolean) {
  const control = settingSwitch(page, label)
  if ((await control.isChecked()) !== on) await control.click()
  await expect(control).toBeChecked({ checked: on })
}

test('a room shared before the first sign-in reaches the colleague', async ({
  browser
}) => {
  const { page } = await signedIn(browser, 'user1')
  const name = uniqueName('Shared')
  const friendlyId = await createRoom(page, name)
  await page.getByRole('button', { name: 'Share', exact: true }).click()
  const dialog = page.getByRole('dialog')
  const search = dialog.getByRole('combobox', { name: 'Add people' })
  await search.fill(`user2@${MAIL_DOMAIN}`)
  await search.press('Enter')
  await dialog.getByRole('button', { name: 'Send', exact: true }).click()
  // user2 may never have signed in here: an invite until then
  await expect(dialog.getByTestId('members')).toContainText(
    `user2@${MAIL_DOMAIN}`
  )
  await dialog.getByRole('button', { name: 'Close' }).click()

  const colleague = await signedIn(browser, 'user2')
  await colleague.page.getByRole('link', { name: 'Shared with me' }).click()
  await expect(
    colleague.page.getByRole('heading', { name: 'Shared with me', level: 1 })
  ).toBeVisible()
  const row = roomRow(colleague.page, name)
  await expect(row).toContainText('Shared by User One')
  await row.getByRole('link').click()
  await expect(colleague.page).toHaveURL(new RegExp(`/shared/${friendlyId}$`))
  // A shared user may start, not manage access or settings
  await expect(colleague.page.getByTestId('start-meeting')).toBeVisible()
  await expect(
    colleague.page.getByRole('button', { name: 'Share', exact: true })
  ).toHaveCount(0)
  await expect(
    colleague.page.getByRole('heading', { name: 'Settings' })
  ).toHaveCount(0)

  await page.reload()
  await page.getByRole('button', { name: 'Share', exact: true }).click()
  await expect(page.getByRole('dialog').getByTestId('members')).toContainText(
    `user2@${MAIL_DOMAIN}`
  )

  // Outside the share, a member of the same organization sees nothing
  const other = await signedIn(browser, 'user3')
  await expect(roomRow(other.page, name)).toHaveCount(0)
  await other.page.goto('/shared')
  await expect(roomRow(other.page, name)).toHaveCount(0)
  await other.page.goto(`/rooms/${friendlyId}`)
  await expect(other.page.getByText('This page does not exist.')).toBeVisible()
  await expect(other.page.getByTestId('start-meeting')).toHaveCount(0)
})

test('access codes and sign-in requirement guard the join page', async ({
  browser
}) => {
  const { page } = await signedIn(browser, 'user1')
  const name = uniqueName('Guarded')
  const friendlyId = await createRoom(page, name)
  const viewerCode = page
    .getByTestId('room-settings')
    .getByRole('listitem')
    .filter({ hasText: 'Generate access code for viewers' })
  await viewerCode.getByRole('button', { name: 'New code' }).click()
  const code =
    (await page.getByTestId('code-glViewerAccessCode').textContent())?.trim() ??
    ''
  expect(code).toMatch(/^[a-z0-9]{6}$/)
  await toggle(page, 'Allow any user to start this meeting', true)

  const guest = await guestPage(browser)
  await guest.goto(`/rooms/${friendlyId}/join`)
  await guest.getByLabel('Your name').fill('Grace Guest')
  await guest.getByLabel('Access code').fill('nope00')
  await guest.getByRole('button', { name: 'Join meeting' }).click()
  await expect(guest.getByText('This access code is not valid.')).toBeVisible()
  await guest.getByLabel('Access code').fill(code)
  await guest.getByRole('button', { name: 'Join meeting' }).click()
  // Anyone may start it: the guest creates the meeting and goes in
  await expectInMeeting(guest)

  await toggle(page, 'Require users to be signed in before joining', true)
  const second = await guestPage(browser)
  await second.goto(`/rooms/${friendlyId}/join`)
  await second.getByLabel('Your name').fill('Late Guest')
  await second.getByLabel('Access code').fill(code)
  await second.getByRole('button', { name: 'Join meeting' }).click()
  await expect(
    second.getByText('You must sign in to join this meeting.')
  ).toBeVisible()
  await second
    .getByRole('main')
    .getByRole('button', { name: 'Sign in' })
    .click()
  await second.locator('input[name=user]').fill('user3')
  await second.locator('input[name=password]').fill('user3')
  await second.locator('button[type=submit]').first().click()
  // Back on the join page, signed in
  await expect(second.getByText('Signed in as')).toBeVisible()
  await second.getByLabel('Access code').fill(code)
  await second.getByRole('button', { name: 'Join meeting' }).click()
  await expectInMeeting(second)
})

/** Mutes the room on join, gives it a presentation and renames it, then starts it. */
async function prepareLecture(
  page: Page
): Promise<{ friendlyId: string; renamed: string }> {
  const name = uniqueName('Lecture')
  const friendlyId = await createRoom(page, name)

  await toggle(page, 'Mute users when they join', true)
  await page.reload()
  await expect(settingSwitch(page, 'Mute users when they join')).toBeChecked()

  await page.getByTestId('presentation-input').setInputFiles({
    name: 'slides.pdf',
    mimeType: 'application/pdf',
    buffer: SLIDES
  })
  await expect(page.getByTestId('presentation-name')).toHaveText('slides.pdf')

  const renamed = `${name} renamed`
  await moreAction(page.getByTestId('room-detail'), 'Rename')
  const field = page.getByRole('dialog').getByLabel('Room name')
  await field.fill(renamed)
  await field.press('Enter')
  await expect(page.getByTestId('room-title')).toHaveText(renamed)
  await expect(roomRow(page, renamed)).toBeVisible()

  await page.getByTestId('start-meeting').click()
  await expectInMeeting(page)
  return { friendlyId, renamed }
}

test(
  'settings, presentation and rename reach BBB',
  { tag: '@workplace' },
  async ({ browser }) => {
    const { page } = await signedIn(browser, 'user1')
    const { renamed } = await prepareLecture(page)
    await expect(page.getByText(renamed).first()).toBeVisible()
    await joinAudio(page)
    // Muted on join, as the room says
    await expect(page.locator('[data-test="unmuteMicButton"]')).toBeVisible()
    // BBB fetched the upload from its signed link and shows it instead of its default slide
    await expect(page.getByText('Welcome To BigBlueButton')).toHaveCount(0)
    await page.waitForTimeout(5_000)
    await page.screenshot({ path: 'results/presentation.png' })
  }
)

test(
  'settings, presentation and rename reach the BBB stand-in',
  { tag: '@stack' },
  async ({ browser }) => {
    const { page } = await signedIn(browser, 'user1')
    const { friendlyId, renamed } = await prepareLecture(page)
    await expect(page.getByTestId('bbb-meeting-name')).toHaveText(renamed)
    await expect(page.getByTestId('bbb-microphone')).toHaveText('Muted on join')
    // BBB fetched the upload from its signed link
    await expect(page.getByTestId('bbb-presentation')).toHaveText(
      `Presentation: slides.pdf (${String(SLIDES.length)} bytes)`
    )
    const [meeting] = (await bbbRoom(friendlyId)).meetings
    expect(meeting?.participants).toEqual(['User One (moderator)'])
  }
)

test('a room opens beside the list as a task of Twake Project, or over it', async ({
  browser
}) => {
  const { page } = await signedIn(browser, 'user1')
  const other = uniqueName('Beside')
  await createRoom(page, other)
  const name = uniqueName('Peek')
  const friendlyId = await createRoom(page, name)
  const panel = page.getByRole('dialog', { name })
  await expect(panel).toBeFocused()

  // Over the whole content, from a link that keeps it so, then beside again
  await panel.getByRole('button', { name: 'Open as full page' }).click()
  await expect(page).toHaveURL(new RegExp(`/rooms/${friendlyId}\\?panel=full$`))
  await page.reload()
  await panel.getByRole('button', { name: 'Open in side peek' }).click()
  await expect(page).toHaveURL(new RegExp(`/rooms/${friendlyId}$`))

  // The list beside it stays in use: another room opens in its place
  await roomRow(page, other).getByText(other).click()
  await expect(page.getByRole('dialog', { name: other })).toBeVisible()
  // A click beside it closes it
  await page.getByRole('heading', { name: 'My rooms', level: 1 }).click()
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByTestId('room-detail')).toHaveCount(0)

  // Escape closes it too, and gives the focus back to its row
  const row = roomRow(page, name).getByRole('link')
  await row.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog', { name })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page).toHaveURL(/\/$/)
  await expect(row).toBeFocused()
})

test('a room is deleted from its panel, after a confirmation', async ({
  browser
}) => {
  const { page } = await signedIn(browser, 'user1')
  const name = uniqueName('Doomed')
  await createRoom(page, name)
  await moreAction(page.getByTestId('room-detail'), 'Delete room')
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText(name)
  await dialog.getByRole('button', { name: 'Delete' }).click()
  await expect(page).toHaveURL(/\/$/)
  await expect(roomRow(page, name)).toHaveCount(0)
})

test(
  'the share search suggests the common contacts of the platform',
  { tag: '@stack' },
  async ({ browser }) => {
    const { page } = await signedIn(browser, 'user1')
    await createRoom(page, uniqueName('Partners'))
    await page.getByRole('button', { name: 'Share', exact: true }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('combobox', { name: 'Add people' }).fill('grace')
    // From the contacts search of the platform (e2e/contacts/server.ts)
    await page
      .getByRole('option', { name: /Grace Hopper.*grace@partner\.e2e\.test/ })
      .click()
    await dialog.getByRole('button', { name: 'Send', exact: true }).click()
    await expect(dialog.getByTestId('members')).toContainText(
      'grace@partner.e2e.test'
    )
  }
)
