#!/bin/sh
# Writes /.env.js, the upstream of the API and the security headers from the
# environment, at each start of the container.
set -eu
OUT=/tmp/nginx
mkdir -p "$OUT"

: >"$OUT/env.js"
for key in SSO_BASE_URL SSO_CLIENT_ID SSO_SCOPE SSO_REDIRECT_URI SSO_POST_LOGOUT_REDIRECT SENTRY_DSN SENTRY_ENVIRONMENT SENTRY_FEEDBACK_ENABLED; do
  value=$(printenv "$key" || true)
  [ -n "$value" ] || continue
  case "$value" in *'"'*|*'\'*) echo "$key holds a quote or a backslash" >&2; exit 1 ;; esac
  printf 'var %s = "%s"\n' "$key" "$value" >>"$OUT/env.js"
done

# A variable, so nginx resolves the backend at request time and starts first.
echo "set \$api_upstream ${API_UPSTREAM:-http://backend:8080};" >"$OUT/upstream.conf"
echo "resolver ${RESOLVER:-127.0.0.11} valid=10s ipv6=off;" >>"$OUT/upstream.conf"

origin() { printf '%s' "$1" | sed -E 's#^(https?://[^/]+).*$#\1#'; }
sso=$(origin "${SSO_BASE_URL:-}")
# Sentry gets the events at the origin of its DSN, without its key.
sentry=$(origin "${SENTRY_DSN:-}" | sed -E 's#//[^@/]*@#//#')
connect="'self' $sso $sentry ${CSP_CONNECT_SRC:-}"
frame="'self' $sso ${CSP_FRAME_SRC:-}"
img="'self' data: blob: https:"
cat >"$OUT/security-headers.conf" <<CONF
add_header Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src $img; font-src 'self' data:; connect-src $connect; frame-src $frame; frame-ancestors 'self'; base-uri 'self'; form-action 'self' $sso" always;
add_header X-Content-Type-Options "nosniff" always;
add_header Referrer-Policy "strict-origin-when-cross-origin" always;
CONF
