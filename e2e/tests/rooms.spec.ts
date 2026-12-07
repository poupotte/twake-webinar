import { readFileSync } from 'node:fs'

import { expect, test, type Page } from '@playwright/test'

import { closeAll, createRoom, expectInMeeting, guestPage, joinAudio, signedIn, uniqueName } from './helpers'

test.afterEach(closeAll)

const DOMAIN = 'example.com'

async function openTab(page: Page, name: string) {
  await page.getByRole('tab', { name }).click()
}

async function toggle(page: Page, label: string, on: boolean) {
  const control = page.getByRole('switch', { name: label }).or(page.getByRole('checkbox', { name: label }))
  if ((await control.isChecked()) !== on) await control.click()
  await expect(control).toBeChecked({ checked: on })
}

test('a room shared before the first sign-in reaches the colleague', async ({ browser }) => {
  const { page } = await signedIn(browser, 'user1')
  const name = uniqueName('Shared')
  const friendlyId = await createRoom(page, name)
  await openTab(page, 'Access')
  const search = page.getByRole('combobox', { name: 'Search people in your organization' })
  await search.fill(`user2@${DOMAIN}`)
  await search.press('Enter')
  await page.getByRole('button', { name: 'Share', exact: true }).click()
  // user2 may never have signed in here: an invite until then
  await expect(page.getByRole('main')).toContainText(`user2@${DOMAIN}`)

  const colleague = await signedIn(browser, 'user2')
  const card = colleague.page.getByTestId('room-card').filter({ hasText: name })
  await expect(card).toContainText('Shared with you')
  await expect(card).toContainText('Shared by User One')
  await card.getByRole('link', { name }).click()
  // A shared user may start, not manage access
  await expect(colleague.page.getByTestId('start-meeting')).toBeVisible()
  await expect(colleague.page.getByRole('tab', { name: 'Access' })).toHaveCount(0)

  await page.reload()
  await openTab(page, 'Access')
  await expect(page.getByTestId('members')).toContainText(`user2@${DOMAIN}`)

  // Outside the share, a member of the same organization sees nothing
  const other = await signedIn(browser, 'user3')
  await expect(other.page.getByTestId('room-card').filter({ hasText: name })).toHaveCount(0)
  await other.page.goto(`/rooms/${friendlyId}`)
  await expect(other.page.getByTestId('start-meeting')).toHaveCount(0)
})

test('access codes and sign-in requirement guard the join page', async ({ browser }) => {
  const { page } = await signedIn(browser, 'user1')
  const name = uniqueName('Guarded')
  const friendlyId = await createRoom(page, name)
  await openTab(page, 'Settings')
  await page.getByText('Generate access code for viewers').locator('..').getByRole('button', { name: 'New code' }).click()
  const code = (await page.getByTestId('code-glViewerAccessCode').textContent())?.trim() ?? ''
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
  await expect(second.getByText('You must sign in to join this meeting.')).toBeVisible()
  await second.getByRole('main').getByRole('button', { name: 'Sign in' }).click()
  await second.locator('input[name=user]').fill('user3')
  await second.locator('input[name=password]').fill('user3')
  await second.locator('button[type=submit]').first().click()
  // Back on the join page, signed in
  await expect(second.getByText('Signed in as')).toBeVisible()
  await second.getByLabel('Access code').fill(code)
  await second.getByRole('button', { name: 'Join meeting' }).click()
  await expectInMeeting(second)
})

test('settings, presentation and rename reach BBB', async ({ browser }) => {
  const { page } = await signedIn(browser, 'user1')
  const name = uniqueName('Lecture')
  await createRoom(page, name)

  await openTab(page, 'Settings')
  await toggle(page, 'Mute users when they join', true)
  await page.reload()
  await openTab(page, 'Settings')
  await expect(page.getByRole('switch', { name: 'Mute users when they join' }).or(page.getByRole('checkbox', { name: 'Mute users when they join' }))).toBeChecked()

  await openTab(page, 'Presentation')
  await page.getByTestId('presentation-input').setInputFiles({
    name: 'slides.pdf',
    mimeType: 'application/pdf',
    buffer: readFileSync(new URL('./fixtures/slides.pdf', import.meta.url))
  })
  await expect(page.getByTestId('presentation-name')).toHaveText('slides.pdf')

  const renamed = `${name} renamed`
  await page.getByRole('button', { name: 'Rename' }).first().click()
  const field = page.getByRole('textbox').first()
  await field.fill(renamed)
  await field.press('Enter')
  await expect(page.getByRole('heading', { name: renamed, level: 1 })).toBeVisible()

  await page.getByTestId('start-meeting').click()
  await expectInMeeting(page)
  await expect(page.getByText(renamed).first()).toBeVisible()
  await joinAudio(page)
  // Muted on join, as the room says
  await expect(page.locator('[data-test="unmuteMicButton"]')).toBeVisible()
  // BBB fetched the upload from its signed link and shows it instead of its default slide
  await expect(page.getByText('Welcome To BigBlueButton')).toHaveCount(0)
  await page.waitForTimeout(5_000)
  await page.screenshot({ path: 'results/presentation.png' })
})
