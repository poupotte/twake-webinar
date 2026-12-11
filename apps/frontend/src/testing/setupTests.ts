import '@testing-library/jest-dom/vitest'

import { cleanup, configure } from '@testing-library/react'
import { afterEach } from 'vitest'

// The first render of a file loads the whole app, which takes over the default
// second on a busy machine.
configure({ reactStrictMode: true, asyncUtilTimeout: 3000 })

// jsdom has no object URLs: each file gets a URL of its own, as in a browser.
let objectUrls = 0
URL.createObjectURL = () => `blob:test/${String((objectUrls += 1))}`
URL.revokeObjectURL = () => undefined

afterEach(() => {
  cleanup()
  localStorage.clear()
  sessionStorage.clear()
})
