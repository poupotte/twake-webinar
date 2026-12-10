import { expect, test } from '@playwright/test'

import {
  BBB_SERVER,
  closeAll,
  closeRoom,
  createRoom,
  expectInMeeting,
  expectNoA11yViolations,
  guestPage,
  joinAudio,
  moreAction,
  roomRecordings,
  settingSwitch,
  signedIn,
  startButton,
  uniqueName
} from './helpers'
import { bbbRoom, makeRecordingsReady } from './standIns'
import { DOMAIN, literally } from './target'

test.afterEach(closeAll)

test(
  'a recorded meeting comes back as a recording, made public for the link',
  { tag: '@workplace' },
  async ({ browser }) => {
    // BBB processes a recording in a few minutes after the meeting ends
    test.setTimeout(15 * 60_000)
    const { page } = await signedIn(browser, 'user1')
    const name = uniqueName('Recorded')
    const friendlyId = await createRoom(page, name)
    const record = settingSwitch(page, 'Allow room to be recorded')
    await record.click()
    await expect(record).toBeChecked()

    // A guest must accept the recording to come in
    const guest = await guestPage(browser)
    await guest.goto(`/rooms/${friendlyId}/join`)
    await guest.getByLabel('Your name').fill('Rec Guest')
    await guest.getByRole('button', { name: 'Join meeting' }).click()
    await expect(
      guest.getByText('Accept the recording to join this meeting.')
    ).toBeVisible()
    await guest.getByRole('checkbox', { name: /may be recorded/ }).check()

    await closeRoom(page)
    await startButton(page, name).click()
    await expectInMeeting(page)
    await joinAudio(page)
    await guest.getByRole('button', { name: 'Join meeting' }).click()
    await expectInMeeting(guest)

    await page.locator('[data-test="recordingIndicator"]').click()
    await page.locator('[data-test="confirmRecordingButton"]').click()
    await expect(
      page.locator('[data-test="recordingIndicator"]')
    ).toContainText(/\d\d:\d\d/, { timeout: 30_000 })
    await page.waitForTimeout(20_000)

    await page.locator('[data-test="leaveMeetingDropdown"]').click()
    await page.getByText('End session for all').click()
    // BBB asks once more, in a dialog whose button says what it does
    const confirm = page
      .locator('[data-test="confirmEndMeeting"]')
      .or(page.getByRole('dialog').getByRole('button', { name: /^(Yes|End)/ }))
    if (
      await confirm
        .first()
        .isVisible({ timeout: 5_000 })
        .catch(() => false)
    )
      await confirm.first().click()

    // meeting_ended reached the app: the recording is on its way
    // (BBB may be done with a short recording a few seconds later, so the
    // recording itself counts too)
    await roomRecordings(page, name)
    await expect(async () => {
      await page.reload()
      await expect(
        page
          .getByText(/1 recording processing/)
          .or(page.getByTestId('recording-row'))
      ).toBeVisible({
        timeout: 5_000
      })
    }).toPass({ timeout: 90_000, intervals: [5_000] })

    // recording_ready, signed with the BBB secret, brings it in
    await expect(async () => {
      await page.reload()
      await expect(page.getByTestId('recording-row')).toHaveCount(1, {
        timeout: 5_000
      })
    }).toPass({ timeout: 12 * 60_000, intervals: [15_000] })
    const row = page.getByTestId('recording-row')
    await expect(row).toContainText(name)
    await expect(page.getByText(/recording processing/)).toHaveCount(0)

    // BBB makes the mp4 of its "video" format after the playback: Drive stores
    // it from its URL (UPLOAD intent), in the folder of the meeting recordings
    await expect(async () => {
      await page.reload()
      await expect(
        row.getByRole('link', { name: 'Watch the video' })
      ).toBeVisible({
        timeout: 5_000
      })
    }).toPass({ timeout: 5 * 60_000, intervals: [10_000] })
    await moreAction(row, 'Save to Drive')
    const saved = page
      .getByRole('alert')
      .filter({ hasText: 'is saved in Drive' })
    await expect(saved).toContainText(`"${name} `, { timeout: 120_000 })
    const fileName = /"(.+\.mp4)"/.exec(await saved.innerText())?.[1] ?? ''
    const driveLink = saved.getByRole('link', { name: 'See in Drive' })
    await expect(driveLink).toHaveAttribute(
      'href',
      new RegExp(`^https://user1-drive\\.${literally(DOMAIN)}/#/file/`)
    )
    // The alert hides after a while: keep the link
    const driveUrl = (await driveLink.getAttribute('href')) ?? ''
    // Once the alert has faded in: axe reads the colors of each step of it
    await expect(saved).toHaveCSS('opacity', '1')
    await expectNoA11yViolations(page)
    await row.getByRole('button', { name: /^More actions for/ }).click()
    await expect(
      page.getByRole('menuitem', { name: 'Saved to Drive' })
    ).toBeDisabled()
    await page.keyboard.press('Escape')
    const drive = await page.context().newPage()
    await drive.goto(driveUrl)
    await expect(drive.getByText(fileName).first()).toBeVisible({
      timeout: 60_000
    })
    await drive.screenshot({ path: 'results/drive-recording.png' })
    await drive.close()

    // The organization's default visibility applies, then the owner opens it to anyone
    await row.getByLabel('Visibility').click()
    await page.getByRole('option', { name: 'Public', exact: true }).click()
    await expect(row.getByLabel('Visibility')).toHaveText('Public')

    const anonymous = await guestPage(browser)
    await anonymous.goto(`/rooms/${friendlyId}/public_recordings`)
    const publicRow = anonymous.getByTestId('recording-row')
    await expect(publicRow).toHaveCount(1)
    const playback = publicRow.getByRole('link', {
      name: 'View the presentation'
    })
    const href = await playback.getAttribute('href')
    expect(href).toContain(`${BBB_SERVER}/playback/presentation/`)
    await anonymous.goto(href ?? '')
    await expect(
      anonymous.locator('video, .video-js, #player, [class*=player]').first()
    ).toBeVisible({ timeout: 60_000 })
    await anonymous.screenshot({ path: 'results/playback.png' })

    // Back to unpublished: the link shows nothing
    await row.getByLabel('Visibility').click()
    await page.getByRole('option', { name: 'Unpublished', exact: true }).click()
    await anonymous.goto(`/rooms/${friendlyId}/public_recordings`)
    await expect(
      anonymous.getByText('This room has no public recording.')
    ).toBeVisible()

    // The recordings page lists it; delete removes it from BBB too
    await page.goto('/recordings')
    const listed = page.getByTestId('recording-row').filter({ hasText: name })
    await expect(listed).toHaveCount(1)
    await moreAction(listed, 'Delete')
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Delete' })
      .click()
    await expect(listed).toHaveCount(0)
  }
)

test(
  'a recorded meeting comes back as a recording through recording_ready, made public for the link',
  { tag: '@stack' },
  async ({ browser }) => {
    const { page } = await signedIn(browser, 'user1')
    const name = uniqueName('Recorded')
    const friendlyId = await createRoom(page, name)
    const record = settingSwitch(page, 'Allow room to be recorded')
    await record.click()
    await expect(record).toBeChecked()

    // A guest must accept the recording to come in
    const guest = await guestPage(browser)
    await guest.goto(`/rooms/${friendlyId}/join`)
    await guest.getByLabel('Your name').fill('Rec Guest')
    await guest.getByRole('button', { name: 'Join meeting' }).click()
    await expect(
      guest.getByText('Accept the recording to join this meeting.')
    ).toBeVisible()
    await guest.getByRole('checkbox', { name: /may be recorded/ }).check()

    await closeRoom(page)
    await startButton(page, name).click()
    await expectInMeeting(page)
    await guest.getByRole('button', { name: 'Join meeting' }).click()
    await expectInMeeting(guest)

    await page.getByRole('button', { name: 'Start recording' }).click()
    await expect(page.getByTestId('bbb-recording')).toHaveText('Recording')
    await page.getByRole('button', { name: 'End meeting' }).click()

    // meeting_ended reached the app: the recording is on its way
    await roomRecordings(page, name)
    await expect(page.getByText('1 recording processing')).toBeVisible()
    await expect(page.getByTestId('recording-row')).toHaveCount(0)

    // recording_ready, signed with the BBB secret, brings it in
    expect(await makeRecordingsReady(friendlyId)).toEqual([200])
    await page.reload()
    const row = page.getByTestId('recording-row')
    await expect(row).toHaveCount(1)
    await expect(row).toContainText(name)
    await expect(page.getByText(/recording processing/)).toHaveCount(0)
    await expectNoA11yViolations(page)

    // The owner opens it to anyone: BBB publishes it and lists it
    await row.getByLabel('Visibility').click()
    await page.getByRole('option', { name: 'Public', exact: true }).click()
    await expect(row.getByLabel('Visibility')).toHaveText('Public')
    await expect
      .poll(async () => (await bbbRoom(friendlyId)).recordings)
      .toEqual([
        expect.objectContaining({
          published: true,
          protected: false,
          listed: true
        })
      ])

    const anonymous = await guestPage(browser)
    await anonymous.goto(`/rooms/${friendlyId}/public_recordings`)
    const publicRow = anonymous.getByTestId('recording-row')
    await expect(publicRow).toHaveCount(1)
    const playback = publicRow.getByRole('link', {
      name: 'View the presentation'
    })
    const href = (await playback.getAttribute('href')) ?? ''
    expect(href).toContain(`${BBB_SERVER}/playback/presentation/`)
    await anonymous.goto(href)
    await expect(anonymous.getByTestId('bbb-playback')).toBeVisible()

    // Back to unpublished: the link shows nothing, BBB serves no playback
    await row.getByLabel('Visibility').click()
    await page.getByRole('option', { name: 'Unpublished', exact: true }).click()
    await expect(row.getByLabel('Visibility')).toHaveText('Unpublished')
    await anonymous.goto(`/rooms/${friendlyId}/public_recordings`)
    await expect(
      anonymous.getByText('This room has no public recording.')
    ).toBeVisible()
    await anonymous.goto(href)
    await expect(
      anonymous.getByText('This recording does not exist')
    ).toBeVisible()

    // The recordings page lists it; delete removes it from BBB too
    await page.goto('/recordings')
    const listed = page.getByTestId('recording-row').filter({ hasText: name })
    await expect(listed).toHaveCount(1)
    await moreAction(listed, 'Delete')
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Delete' })
      .click()
    await expect(listed).toHaveCount(0)
    expect((await bbbRoom(friendlyId)).recordings).toEqual([])
  }
)

test('the recordings page filters on a room chosen in its filter', async ({
  browser
}) => {
  const { page } = await signedIn(browser, 'user1')
  const name = uniqueName('Filtered')
  const friendlyId = await createRoom(page, name)
  await closeRoom(page)

  await page.goto('/recordings')
  await page.getByRole('button', { name: 'Room', exact: true }).click()
  const search = page.getByRole('combobox', { name: 'Search rooms' })
  await expect(search).toBeFocused()
  await expectNoA11yViolations(page)
  await search.fill(name)
  await page.getByRole('option', { name }).click()

  await expect(page).toHaveURL(new RegExp(`/recordings\\?room=${friendlyId}$`))
  await expect(
    page.getByRole('button', { name: `Room: ${name}` })
  ).toBeFocused()
  await expect(
    page.getByText(
      'Recordings of this room show here once BBB has processed them.'
    )
  ).toBeVisible()
  await expectNoA11yViolations(page)

  await page
    .getByRole('button', { name: `Remove the filter on ${name}` })
    .click()
  await expect(page).toHaveURL(/\/recordings$/)
  await expect(
    page.getByRole('button', { name: 'Room', exact: true })
  ).toBeFocused()
})
