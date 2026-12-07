import { expect, test } from '@playwright/test'

import { BBB_SERVER, closeAll, createRoom, expectInMeeting, guestPage, joinAudio, signedIn, uniqueName } from './helpers'

test.afterEach(closeAll)

// BBB processes a recording in a few minutes after the meeting ends
test.setTimeout(15 * 60_000)

test('a recorded meeting comes back as a recording, made public for the link', async ({ browser }) => {
  const { page } = await signedIn(browser, 'user1')
  const name = uniqueName('Recorded')
  const friendlyId = await createRoom(page, name)
  await page.getByRole('tab', { name: 'Settings' }).click()
  const record = page.getByRole('switch', { name: 'Allow room to be recorded' }).or(page.getByRole('checkbox', { name: 'Allow room to be recorded' }))
  await record.click()
  await expect(record).toBeChecked()

  // A guest must accept the recording to come in
  const guest = await guestPage(browser)
  await guest.goto(`/rooms/${friendlyId}/join`)
  await guest.getByLabel('Your name').fill('Rec Guest')
  await guest.getByRole('button', { name: 'Join meeting' }).click()
  await expect(guest.getByText('Accept the recording to join this meeting.')).toBeVisible()
  await guest.getByRole('checkbox', { name: /may be recorded/ }).check()

  await page.getByTestId('start-meeting').click()
  await expectInMeeting(page)
  await joinAudio(page)
  await guest.getByRole('button', { name: 'Join meeting' }).click()
  await expectInMeeting(guest)

  await page.locator('[data-test="recordingIndicator"]').click()
  await page.locator('[data-test="confirmRecordingButton"]').click()
  await expect(page.locator('[data-test="recordingIndicator"]')).toContainText(/\d\d:\d\d/, { timeout: 30_000 })
  await page.waitForTimeout(20_000)

  await page.locator('[data-test="leaveMeetingDropdown"]').click()
  await page.getByText('End session for all').click()
  // BBB asks once more, in a dialog whose button says what it does
  const confirm = page.locator('[data-test="confirmEndMeeting"]').or(page.getByRole('dialog').getByRole('button', { name: /^(Yes|End)/ }))
  if (await confirm.first().isVisible({ timeout: 5_000 }).catch(() => false)) await confirm.first().click()

  // meeting_ended reached the app: the recording is on its way
  await page.goto(`/rooms/${friendlyId}`)
  await expect(page.getByText(/1 recording processing/)).toBeVisible({ timeout: 90_000 })

  // recording_ready, signed with the BBB secret, brings it in
  await expect(async () => {
    await page.reload()
    await expect(page.getByTestId('recording-row')).toHaveCount(1, { timeout: 5_000 })
  }).toPass({ timeout: 12 * 60_000, intervals: [15_000] })
  const row = page.getByTestId('recording-row')
  await expect(row).toContainText(name)
  await expect(page.getByText(/recording processing/)).toHaveCount(0)

  // The organization's default visibility applies, then the owner opens it to anyone
  await row.getByLabel('Visibility').click()
  await page.getByRole('option', { name: 'Public', exact: true }).click()
  await expect(row.getByLabel('Visibility')).toHaveText('Public')

  const anonymous = await guestPage(browser)
  await anonymous.goto(`/rooms/${friendlyId}/public_recordings`)
  const publicRow = anonymous.getByTestId('recording-row')
  await expect(publicRow).toHaveCount(1)
  const playback = publicRow.getByRole('link', { name: 'presentation' })
  const href = await playback.getAttribute('href')
  expect(href).toContain(`${BBB_SERVER}/playback/presentation/`)
  await anonymous.goto(href ?? '')
  await expect(anonymous.locator('video, .video-js, #player, [class*=player]').first()).toBeVisible({ timeout: 60_000 })
  await anonymous.screenshot({ path: 'results/playback.png' })

  // Back to unpublished: the link shows nothing
  await row.getByLabel('Visibility').click()
  await page.getByRole('option', { name: 'Unpublished', exact: true }).click()
  await anonymous.goto(`/rooms/${friendlyId}/public_recordings`)
  await expect(anonymous.getByText('This room has no public recording.')).toBeVisible()

  // The recordings page lists it; delete removes it from BBB too
  await page.goto('/recordings')
  const listed = page.getByTestId('recording-row').filter({ hasText: name })
  await expect(listed).toHaveCount(1)
  page.once('dialog', dialog => void dialog.accept())
  await listed.getByRole('button', { name: 'Delete' }).click()
  await expect(listed).toHaveCount(0)
})
