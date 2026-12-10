import { expect, test } from '@playwright/test'

import {
  closeAll,
  closeRoom,
  createRoom,
  expectNoA11yViolations,
  guestPage,
  moreAction,
  roomRow,
  signedIn,
  uniqueName
} from './helpers'

test.afterEach(closeAll)

test('every screen passes the WCAG 2.1 AA checks of axe', async ({
  browser
}) => {
  const { page } = await signedIn(browser, 'user1')
  await expectNoA11yViolations(page)

  const name = uniqueName('Checked')
  const friendlyId = await createRoom(page, name)
  await expectNoA11yViolations(page)
  await expect(page).toHaveTitle(`${name} - Twake Webinar`)

  await closeRoom(page)
  await moreAction(roomRow(page, name), 'Share')
  await expect(page.getByRole('dialog')).toBeVisible()
  // Checked once the fade in is over and no tooltip shows
  await page.mouse.move(0, 0)
  await expect(page.locator('.MuiDialog-container')).toHaveCSS('opacity', '1')
  await expect(page.getByRole('tooltip')).toHaveCount(0)
  await expectNoA11yViolations(page)
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()

  for (const path of [
    '/shared',
    '/recordings',
    '/admin/rooms',
    '/admin/recordings',
    '/admin/settings',
    '/admin/configuration'
  ]) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expectNoA11yViolations(page)
  }

  const guest = await guestPage(browser)
  await guest.goto(`/rooms/${friendlyId}/join`)
  await expect(guest.getByTestId('room-name')).toHaveText(name)
  await expectNoA11yViolations(guest)
  await guest.goto(`/rooms/${friendlyId}/public_recordings`)
  await expect(guest.getByRole('heading', { level: 1 })).toBeVisible()
  await expectNoA11yViolations(guest)
})

test('a room is created and opened with the keyboard only', async ({
  browser
}) => {
  const { page } = await signedIn(browser, 'user1')
  const name = uniqueName('Keyboard')
  const newRoom = page.getByRole('button', { name: 'New room' }).first()
  // From the top of the page, Tab reaches the button
  for (
    let step = 0;
    step < 30 &&
    !(await newRoom.evaluate(element => element === document.activeElement));
    step += 1
  ) {
    await page.keyboard.press('Tab')
  }
  await expect(newRoom).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog').getByLabel('Room name')).toBeFocused()
  await page.keyboard.type(name)
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('room-title')).toHaveText(name)

  // Its back button leads back to the list, where the room has its row
  await page.getByRole('button', { name: /^Back to/ }).focus()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/$/)
  const row = roomRow(page, name)
  await expect(row).toBeVisible()

  // The menu of the row opens with the keyboard on its first action, the
  // arrows reach the Settings tab past the meeting section and the General
  // tab, which opens the room again
  const menu = row.getByTestId('room-menu')
  await menu.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('menuitem', { name: 'Start' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(menu).toBeFocused()
  await page.keyboard.press('Enter')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('menuitem', { name: 'Settings' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('room-title')).toHaveText(name)
})

test('the rooms page fits a phone screen, the navigation at the bottom', async ({
  browser
}) => {
  const { page } = await signedIn(browser, 'user1')
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.getByRole('link', { name: 'Recordings' })).toBeVisible()
  // The sidebar button gives way to the floating one
  await expect(page.getByRole('button', { name: 'New room' })).toHaveCount(1)
  const width = await page.evaluate(() => document.documentElement.scrollWidth)
  expect(width).toBeLessThanOrEqual(390)
  await expectNoA11yViolations(page)
  await page.screenshot({ path: 'results/phone.png' })
})
