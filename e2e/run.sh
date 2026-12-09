#!/bin/sh
# Runs the end-to-end tests in the Playwright image, against a Workplace where
# the app is deployed: E2E_DOMAIN=example.com ./run.sh [playwright args]
# Without E2E_DOMAIN, against the stack of ./stack.sh up.
cd "$(dirname "$0")/.." || exit 1
exec docker run --rm --network host --ipc=host \
  -e HOME=/tmp -e E2E_DOMAIN -e BASE_URL -e AUTH_URL -e BBB_SERVER_URL \
  -e DEBUG_URL -e DEBUG_USER -e ANON -v "$PWD":/src -w /src/e2e \
  mcr.microsoft.com/playwright:v1.63.0-noble npx playwright test "$@"
