import { DOMAIN } from './tests/workplace'

export default function globalSetup(): void {
  if (DOMAIN === '')
    throw new Error('E2E_DOMAIN is required, e.g. E2E_DOMAIN=example.com')
}
