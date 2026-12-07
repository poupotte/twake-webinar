import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test'

export const AUTH = process.env.AUTH_URL ?? 'https://auth.example.com'

/** Signs in on LemonLDAP from wherever the app sent the browser. */
export async function signInOnPortal(page: Page, user: string, password = user): Promise<void> {
  await page.waitForURL(url => url.origin === AUTH)
  await page.locator('input[name=user]').fill(user)
  await page.locator('input[name=password]').fill(password)
  await page.locator('button[type=submit]').first().click()
}

const opened: BrowserContext[] = []

/** Closes the contexts the test opened: a meeting left open keeps its media running. */
export async function closeAll(): Promise<void> {
  await Promise.all(opened.splice(0).map(context => context.close().catch(() => undefined)))
}

/** A fresh browser, without any session: a guest. */
export async function guestPage(browser: Browser): Promise<Page> {
  const context = await browser.newContext()
  opened.push(context)
  return context.newPage()
}

/** A browser context signed in as the user, on the rooms page. */
export async function signedIn(browser: Browser, user: string): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext()
  opened.push(context)
  const page = await context.newPage()
  await page.goto('/')
  await signInOnPortal(page, user)
  await expect(page.getByRole('heading', { name: /rooms/i, level: 1 })).toBeVisible()
  return { context, page }
}

export const uniqueName = (prefix: string) => `${prefix} ${Date.now().toString(36)}`

/** Creates a room from the rooms page and lands on its page. */
export async function createRoom(page: Page, name: string): Promise<string> {
  await page.goto('/')
  await page.getByRole('button', { name: 'New room' }).click()
  await page.getByRole('dialog').getByLabel('Room name').fill(name)
  await page.getByRole('dialog').getByRole('button', { name: 'Create' }).click()
  await page.waitForURL(/\/rooms\/[a-z0-9]{3}-[a-z0-9]{3}-[a-z0-9]{3}-[a-z0-9]{3}$/)
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible()
  return new URL(page.url()).pathname.split('/')[2]
}

export const BBB_SERVER = 'https://bbb-server.example.com'

/** Waits until the BBB client shows the meeting to the user. */
export async function expectInMeeting(page: Page): Promise<void> {
  await page.waitForURL(url => url.origin === BBB_SERVER, { timeout: 30_000 })
  // The audio dialog, then the meeting itself
  await expect(page.locator('[data-test="listenOnlyBtn"], [data-test="microphoneBtn"], [data-test="joinAudio"]').first()).toBeVisible({ timeout: 60_000 })
}

/** Joins the audio of the meeting: the microphone button shows once LiveKit carries it. */
export async function joinAudio(page: Page): Promise<void> {
  const microphone = page.locator('[data-test="muteMicButton"], [data-test="unmuteMicButton"]').first()
  // The dialog may take the click before it is ready: click again until audio is on
  await expect(async () => {
    const join = page.getByRole('button', { name: 'Join audio' })
    if (await join.isVisible()) await join.click()
    await expect(microphone).toBeVisible({ timeout: 15_000 })
  }).toPass({ timeout: 60_000 })
}
