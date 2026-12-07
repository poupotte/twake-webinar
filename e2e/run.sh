#!/bin/sh
# Runs the end-to-end tests against a Twake Workplace: ./run.sh [playwright args]
cd "$(dirname "$0")/.." || exit 1
exec docker run --rm --network host --ipc=host \
  -e HOME=/tmp -e BASE_URL -e DEBUG_URL -e DEBUG_USER -e ANON -v "$PWD":/src -w /src/e2e \
  mcr.microsoft.com/playwright:v1.63.0-noble npx playwright test "$@"
