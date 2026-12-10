import AxeBuilder from '@axe-core/playwright'
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page
} from '@playwright/test'

import { AUTH, BBB_SERVER, ON_WORKPLACE } from './target'

/** Signs in on LemonLDAP from wherever the app sent the browser. */
export async function signInOnPortal(
  page: Page,
  user: string,
  password = user
): Promise<void> {
  await page.waitForURL(url => url.origin === AUTH)
  await page.locator('input[name=user]').fill(user)
  await page.locator('input[name=password]').fill(password)
  await page.locator('button[type=submit]').first().click()
}

const opened: BrowserContext[] = []

/** Closes the contexts the test opened: a meeting left open keeps its media running. */
export async function closeAll(): Promise<void> {
  await Promise.all(
    opened.splice(0).map(context => context.close().catch(() => undefined))
  )
}

/** A fresh browser, without any session: a guest. */
export async function guestPage(browser: Browser): Promise<Page> {
  const context = await browser.newContext()
  opened.push(context)
  return context.newPage()
}

/** A browser context signed in as the user, on the rooms page. */
export async function signedIn(
  browser: Browser,
  user: string
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext()
  opened.push(context)
  const page = await context.newPage()
  await page.goto('/')
  await signInOnPortal(page, user)
  await expect(
    page.getByRole('heading', { name: 'My rooms', level: 1 })
  ).toBeVisible()
  return { context, page }
}

export const uniqueName = (prefix: string) =>
  `${prefix} ${Date.now().toString(36)}`

/** Creates a room from the rooms page; its page opens. */
export async function createRoom(page: Page, name: string): Promise<string> {
  await page.goto('/')
  await page.getByRole('button', { name: 'New room' }).first().click()
  await page.getByRole('dialog').getByLabel('Room name').fill(name)
  await page.getByRole('dialog').getByRole('button', { name: 'Create' }).click()
  await page.waitForURL(
    /\/rooms\/[a-z0-9]{3}-[a-z0-9]{3}-[a-z0-9]{3}-[a-z0-9]{3}$/
  )
  await expect(page.getByTestId('room-title')).toHaveText(name)
  return new URL(page.url()).pathname.split('/')[2] ?? ''
}

/** The row of a room in the rooms list. */
export const roomRow = (page: Page, name: string): Locator =>
  page.getByTestId('room-row').filter({ hasText: name })

/**
 * The button of a room row that starts its meeting, or joins it. It shows
 * on hover only: hover the row first (startMeeting does).
 */
export const startButton = (page: Page, name: string): Locator =>
  roomRow(page, name).getByTestId('start-meeting')

/** Starts the meeting of a room from its row, or joins it. */
export async function startMeeting(page: Page, name: string): Promise<void> {
  await roomRow(page, name).hover()
  await startButton(page, name).click()
}

/** Leaves the page of a room, back to the list. */
export async function closeRoom(page: Page): Promise<void> {
  await page.getByRole('button', { name: /^Back to/ }).click()
  await expect(page.getByTestId('room-detail')).toHaveCount(0)
}

/** A switch of the room settings (or of the administration), by its label. */
export function settingSwitch(page: Page, label: string): Locator {
  return page
    .getByRole('switch', { name: label })
    .or(page.getByRole('checkbox', { name: label }))
}

/** Picks an action in the "more actions" menu of an element. */
export async function moreAction(
  scope: Locator | Page,
  action: string
): Promise<void> {
  await scope
    .getByRole('button', { name: /^More actions for/ })
    .first()
    .click()
  const page = 'page' in scope ? scope.page() : scope
  await page.getByRole('menuitem', { name: action }).click()
}

/** Opens the settings of a room from the menu of its row, on their tab. */
export async function editRoom(page: Page, name: string): Promise<void> {
  await moreAction(roomRow(page, name), 'Settings')
  await expect(page.getByTestId('room-title')).toHaveText(name)
  await expect(page.getByTestId('room-settings')).toBeVisible()
}

/** Shows a tab of the room page on screen: General, Settings, Recordings. */
export async function openRoomTab(page: Page, tab: string): Promise<void> {
  await page.getByRole('tab', { name: tab }).click()
  await expect(page.getByRole('tab', { name: tab })).toHaveAttribute(
    'aria-selected',
    'true'
  )
}

/** Opens the recordings tab of the room, from the menu of its row */
export async function roomRecordings(page: Page, name: string): Promise<void> {
  await page.goto('/')
  await moreAction(roomRow(page, name), 'Recordings')
  await expect(page.getByTestId('room-title')).toHaveText(name)
  await expect(page.getByTestId('room-panel-recordings')).toBeVisible()
}

// Known violations of the Twake libraries, listed in docs/twake-mui-gaps.md:
// the twake-mui palette is under 4.5:1 for its primary blue and its secondary
// text. They are reported on each run as annotations, not hidden.
const UPSTREAM_CONTRAST = [
  ['#ffffff', '#0a84ff'],
  ['#0a84ff', '#ffffff'],
  ['#0a84ff', '#e5e8eb'],
  ['#0a84ff', '#e6e8eb'],
  ['#0a84ff', '#f0f0f0'],
  ['#006bd8', '#d2e9ff'],
  ['#868687', '#ffffff'],
  ['#838384', '#f6f6f6'],
  ['#818182', '#f0f0f0'],
  ['#848486', '#fafafa'],
  ['#ffffff', '#00c853']
]
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']

/**
 * No WCAG 2.1 A or AA violation on the page as it is now, but the known ones
 * of the Twake libraries. The Twake bar (twake-bar) is checked apart: its
 * violations are reported, they belong to that library.
 */
export async function expectNoA11yViolations(page: Page): Promise<void> {
  // Axe reads the colors of the moment: a button or a navigation entry still
  // fading in has some in between. The endless ones (spinners) never end. A
  // tooltip starts fading in only after its delay: wait until nothing has
  // started for a while.
  await page.evaluate(async () => {
    const running = () =>
      document
        .getAnimations()
        .filter(
          animation =>
            animation.effect?.getComputedTiming().endTime !== Infinity
        )
    for (let round = 0; round < 10; round++) {
      await Promise.all(
        running().map(animation => animation.finished.catch(() => undefined))
      )
      await new Promise(resolve => setTimeout(resolve, 300))
      if (running().length === 0) return
    }
  })
  const results = await new AxeBuilder({ page })
    .withTags(WCAG)
    .exclude('#twake-bar')
    .analyze()
  const upstream = new Set<string>()
  const summary: string[] = []
  for (const violation of results.violations) {
    for (const node of violation.nodes) {
      const data = node.any[0]?.data as
        { fgColor?: string; bgColor?: string } | undefined
      const known =
        violation.id === 'color-contrast' &&
        UPSTREAM_CONTRAST.some(
          ([fg, bg]) => data?.fgColor === fg && data?.bgColor === bg
        )
      if (known)
        upstream.add(
          `twake-mui color-contrast ${String(data?.fgColor)} on ${String(data?.bgColor)}`
        )
      else {
        const colors = data?.fgColor
          ? ` ${data.fgColor} on ${String(data.bgColor)}`
          : ''
        summary.push(
          `${violation.id} (${String(violation.impact)}): ${node.target.join(' ')}${colors}`
        )
      }
    }
  }
  const bar = await new AxeBuilder({ page })
    .withTags(WCAG)
    .include('#twake-bar')
    .analyze()
  for (const violation of bar.violations)
    upstream.add(`twake-bar ${violation.id} (${String(violation.impact)})`)
  if (upstream.size > 0) {
    test.info().annotations.push({
      type: 'upstream a11y',
      description: [...upstream].join('; ')
    })
    console.log(
      `upstream a11y on ${new URL(page.url()).pathname}: ${[...upstream].join('; ')}`
    )
  }
  expect(summary, 'accessibility violations').toEqual([])
}

export { BBB_SERVER }

/** Waits until the BBB client (or the page of the stand-in) shows the meeting to the user. */
export async function expectInMeeting(page: Page): Promise<void> {
  await page.waitForURL(url => url.origin === BBB_SERVER, { timeout: 30_000 })
  if (!ON_WORKPLACE) {
    await expect(page.getByTestId('bbb-meeting')).toBeVisible()
    return
  }
  // The audio dialog, then the meeting itself
  await expect(
    page
      .locator(
        '[data-test="listenOnlyBtn"], [data-test="microphoneBtn"], [data-test="joinAudio"]'
      )
      .first()
  ).toBeVisible({ timeout: 60_000 })
}

/** Joins the audio of the meeting: the microphone button shows once LiveKit carries it. */
export async function joinAudio(page: Page): Promise<void> {
  const microphone = page
    .locator('[data-test="muteMicButton"], [data-test="unmuteMicButton"]')
    .first()
  // The dialog may take the click before it is ready: click again until audio is on
  await expect(async () => {
    const join = page.getByRole('button', { name: 'Join audio' })
    if (await join.isVisible()) await join.click()
    await expect(microphone).toBeVisible({ timeout: 15_000 })
  }).toPass({ timeout: 60_000 })
}

/** Changes who may watch a recording, from the menu of its row. */
export async function setVisibility(
  row: Locator,
  visibility: string
): Promise<void> {
  await moreAction(row, 'Change visibility')
  const dialog = row.page().getByRole('dialog', { name: 'Visibility' })
  await dialog.getByLabel(visibility, { exact: true }).check()
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(dialog).toHaveCount(0)
}
