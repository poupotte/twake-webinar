import { APP_URL, ON_WORKPLACE } from './tests/target'

export default async function globalSetup(): Promise<void> {
  if (ON_WORKPLACE) return
  const up = await fetch(new URL('/healthz', APP_URL)).then(
    response => response.ok,
    () => false
  )
  if (!up)
    throw new Error(
      `nothing answers on ${APP_URL}: start the stack with e2e/stack.sh up, or set E2E_DOMAIN to run against a Workplace`
    )
}
