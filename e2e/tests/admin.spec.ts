import { expect, test, type Page } from '@playwright/test'

import {
  closeAll,
  createRoom,
  guestPage,
  settingSwitch,
  signedIn,
  uniqueName
} from './helpers'

test.afterEach(closeAll)

async function configure(page: Page, setting: string, value: string) {
  await page.goto('/admin/configuration')
  const select = page
    .getByTestId('room-configuration')
    .getByRole('combobox', { name: setting })
  await select.click()
  await page.getByRole('option', { name: value, exact: true }).click()
  await expect(select).toHaveText(value)
}

test('an organization admin sees its rooms and sets what members may change', async ({
  browser
}) => {
  const member = await signedIn(browser, 'user3')
  // A member has no administration
  await expect(
    member.page.getByRole('link', { name: 'Administration' })
  ).toHaveCount(0)
  await member.page.goto('/admin/settings')
  await expect(member.page).toHaveURL(/\/$/)
  const name = uniqueName('Member room')
  const friendlyId = await createRoom(member.page, name)

  const { page } = await signedIn(browser, 'user1')
  await page.getByRole('link', { name: 'Administration' }).click()
  await expect(
    page.getByRole('heading', { name: 'Rooms', level: 1 })
  ).toBeVisible()
  const rooms = page.getByTestId('admin-rooms')
  await page.getByLabel('Search rooms').fill(name)
  const row = rooms.getByTestId('admin-room-row').filter({ hasText: name })
  await expect(row).toContainText('User Three')
  // The admin manages any room of the organization
  await row.getByRole('link').click()
  await expect(page).toHaveURL(new RegExp(`/rooms/${friendlyId}$`))
  await expect(page.getByTestId('room-title')).toHaveText(name)

  try {
    // Forced: members see it on, and cannot change it
    await configure(page, 'Mute users when they join', 'Always enabled')
    // Off: members do not see it at all
    await configure(page, 'Allow room to be recorded', 'Disabled')
    await member.page.goto(`/rooms/${friendlyId}`)
    const mute = settingSwitch(member.page, 'Mute users when they join')
    await expect(mute).toBeChecked()
    await expect(mute).toBeDisabled()
    await expect(
      member.page.getByText('Set by your organization')
    ).toBeVisible()
    await expect(
      member.page.getByText('Allow room to be recorded')
    ).toHaveCount(0)

    // Branding and the maintenance banner reach the members, the join page too
    await page.goto('/admin/settings')
    await page
      .getByLabel('Maintenance banner')
      .fill('Maintenance tonight at 22:00')
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByText('Saved')).toBeVisible()
    await member.page.reload()
    await expect(member.page.getByTestId('maintenance-banner')).toHaveText(
      'Maintenance tonight at 22:00'
    )
    const guest = await guestPage(browser)
    await guest.goto(`/rooms/${friendlyId}/join`)
    await expect(guest.getByTestId('maintenance-banner')).toHaveText(
      'Maintenance tonight at 22:00'
    )
  } finally {
    await configure(page, 'Mute users when they join', 'Optional')
    await configure(page, 'Allow room to be recorded', 'Optional')
    await page.goto('/admin/settings')
    await page.getByLabel('Maintenance banner').fill('')
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByText('Saved')).toBeVisible()
  }
})
