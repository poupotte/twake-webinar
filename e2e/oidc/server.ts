// A stand-in for LemonLDAP: just enough OpenID Connect for the suite to sign
// people in through a login form and for the backend to check their tokens.
import {
  createHash,
  createSign,
  generateKeyPairSync,
  randomBytes,
  randomUUID
} from 'node:crypto'
import { readFileSync } from 'node:fs'
import type { ServerResponse } from 'node:http'
import { createServer } from 'node:https'

const ISSUER = process.env.ISSUER ?? 'https://oidc:8444'
const BACKEND = { id: 'twake-webinar-backend', secret: 'e2e-backend-secret' }
// The public client of the frontend: its tokens carry it as audience
const AUDIENCE = 'twake-webinar'
const TOKEN_TTL_S = 3600
const FRAME_ANCESTORS = process.env.FRAME_ANCESTORS ?? "'self'"
const BACKCHANNEL_LOGOUT_URI = 'http://backend:8080/api/auth/backchannel-logout'

// The domain of the email addresses, the suite's MAIL_DOMAIN
const DOMAIN = 'e2e.test'
const ORG = 'org-e2e'

interface Person {
  uuid: string
  given: string
  family: string
  org_role: 'admin' | 'member'
}

// The people of the Workplace the suite expects: user1 administers the
// organization, all three belong to it. Each one's password is their name.
const PEOPLE = new Map<string, Person>([
  [
    'user1',
    {
      uuid: '0a000000-0000-4000-8000-000000000001',
      given: 'User',
      family: 'One',
      org_role: 'admin'
    }
  ],
  [
    'user2',
    {
      uuid: '0a000000-0000-4000-8000-000000000002',
      given: 'User',
      family: 'Two',
      org_role: 'member'
    }
  ],
  [
    'user3',
    {
      uuid: '0a000000-0000-4000-8000-000000000003',
      given: 'User',
      family: 'Three',
      org_role: 'member'
    }
  ]
])
type Username = string

function personOf(username: Username) {
  const person = PEOPLE.get(username)
  if (!person) throw new Error(`unknown person ${username}`)
  return person
}

const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048
})
const KID = randomUUID()

interface Grant {
  username: Username
  sid: string
  clientId: string
  redirectUri: string
  challenge: string
  nonce: string | null
}
const codes = new Map<string, Grant>()
const accessTokens = new Map<string, Grant & { exp: number }>()
const sessions = new Map<string, Username>()

const b64url = (data: Buffer | string) =>
  Buffer.from(data).toString('base64url')

function jwt(claims: Record<string, unknown>) {
  const header = b64url(JSON.stringify({ alg: 'RS256', kid: KID, typ: 'JWT' }))
  const body = b64url(JSON.stringify(claims))
  const signature = createSign('RSA-SHA256')
    .update(`${header}.${body}`)
    .sign(privateKey)
  return `${header}.${body}.${b64url(signature)}`
}

const emailOf = (username: Username) => `${username}@${DOMAIN}`

// No workplaceFqdn: there is no Workplace here, the app runs on its own
function userinfo(grant: Grant) {
  const person = personOf(grant.username)
  return {
    sub: grant.username,
    sid: grant.sid,
    uuid: person.uuid,
    email: emailOf(grant.username),
    name: `${person.given} ${person.family}`,
    given_name: person.given,
    family_name: person.family,
    org_id: ORG,
    org_role: person.org_role
  }
}

// LemonLDAP tells the backend a session ended, so the backend refuses its
// tokens at once rather than when its identity cache expires.
async function backchannelLogout(sid: string, username: Username) {
  const response = await fetch(BACKCHANNEL_LOGOUT_URI, {
    signal: AbortSignal.timeout(5000),
    method: 'POST',
    body: new URLSearchParams({
      logout_token: jwt({
        iss: ISSUER,
        aud: AUDIENCE,
        sub: username,
        sid,
        iat: Math.floor(Date.now() / 1000),
        jti: randomUUID(),
        events: { 'http://schemas.openid.net/event/backchannel-logout': {} }
      })
    })
  }).catch((error: unknown) => {
    console.error('back-channel logout failed', error)
    return undefined
  })
  if (response && !response.ok) {
    console.error('back-channel logout answered', response.status)
  }
}

function json(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, {
    'content-type': 'application/json',
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'authorization, content-type'
  })
  return res.end(JSON.stringify(body))
}

function redirect(
  res: ServerResponse,
  to: URL,
  headers: Record<string, string> = {}
) {
  res.writeHead(302, { location: to.href, ...headers })
  return res.end()
}

// LemonLDAP answers /authorize with a page, which the browser shows only in
// the frames its frame-ancestors lists; a bare 302 would never be checked.
function portalRedirect(
  res: ServerResponse,
  to: URL,
  headers: Record<string, string> = {}
) {
  res.writeHead(200, {
    'content-type': 'text/html',
    'content-security-policy': `frame-ancestors ${FRAME_ANCESTORS}`,
    ...headers
  })
  const target = to.href.replace(/"/g, '&quot;')
  return res.end(
    `<!doctype html><meta http-equiv="refresh" content="0;url=${target}">`
  )
}

function cookieSession(header: string | undefined) {
  const sid = /(?:^|;\s*)e2e_sid=([^;]+)/.exec(header ?? '')?.[1]
  const username = sid ? sessions.get(sid) : undefined
  return sid && username ? { sid, username } : null
}

function issueCode(
  res: ServerResponse,
  query: URLSearchParams,
  sid: string,
  username: Username
) {
  const code = b64url(randomBytes(24))
  const redirectUri = query.get('redirect_uri') ?? ''
  codes.set(code, {
    username,
    sid,
    clientId: query.get('client_id') ?? '',
    redirectUri,
    challenge: query.get('code_challenge') ?? '',
    nonce: query.get('nonce')
  })
  const back = new URL(redirectUri)
  back.searchParams.set('code', code)
  const state = query.get('state')
  if (state) back.searchParams.set('state', state)
  back.searchParams.set('iss', ISSUER)
  return portalRedirect(res, back, {
    'set-cookie': `e2e_sid=${sid}; Path=/; Secure; HttpOnly; SameSite=None`
  })
}

const escape = (text: string) =>
  text.replace(
    /[&<>"']/g,
    c =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ] ?? c
  )

// The fields of LemonLDAP's login form, which the suite fills in
function loginPage(query: URLSearchParams, failed: boolean) {
  const hidden = [...query]
    .filter(([k]) => k !== 'user' && k !== 'password')
    .map(
      ([k, v]) =>
        `<input type="hidden" name="${escape(k)}" value="${escape(v)}">`
    )
    .join('')
  const error = failed ? '<p role="alert">Wrong login or password</p>' : ''
  return `<!doctype html><html lang="en"><title>Sign in</title><main><h1>Sign in</h1>${error}<form method="post" action="/authorize">${hidden}<label>Login <input name="user" autocomplete="username"></label><label>Password <input name="password" type="password" autocomplete="current-password"></label><button type="submit">Sign in</button></form></main></html>`
}

async function readForm(req: NodeJS.ReadableStream) {
  let body = ''
  for await (const chunk of req) body += String(chunk)
  return new URLSearchParams(body)
}

function basicAuth(header: string | undefined) {
  const [id, secret] = Buffer.from(
    (header ?? '').replace(/^Basic /, ''),
    'base64'
  )
    .toString()
    .split(':')
  return { id, secret }
}

const server = createServer(
  {
    key: readFileSync(process.env.TLS_KEY ?? '/certs/oidc.key'),
    cert: readFileSync(process.env.TLS_CERT ?? '/certs/oidc.crt')
  },
  (req, res) => {
    void (async () => {
      const url = new URL(req.url ?? '/', ISSUER)
      if (req.method === 'OPTIONS') {
        json(res, 204, null)
        return
      }

      switch (url.pathname) {
        case '/.well-known/openid-configuration': {
          json(res, 200, {
            issuer: ISSUER,
            authorization_endpoint: `${ISSUER}/authorize`,
            token_endpoint: `${ISSUER}/token`,
            userinfo_endpoint: `${ISSUER}/userinfo`,
            introspection_endpoint: `${ISSUER}/introspect`,
            end_session_endpoint: `${ISSUER}/logout`,
            jwks_uri: `${ISSUER}/jwks`,
            response_types_supported: ['code'],
            subject_types_supported: ['public'],
            id_token_signing_alg_values_supported: ['RS256'],
            code_challenge_methods_supported: ['S256'],
            token_endpoint_auth_methods_supported: [
              'none',
              'client_secret_basic'
            ]
          })
          return
        }

        case '/jwks': {
          json(res, 200, {
            keys: [
              {
                ...publicKey.export({ format: 'jwk' }),
                kid: KID,
                alg: 'RS256',
                use: 'sig'
              }
            ]
          })
          return
        }

        case '/authorize': {
          const query =
            req.method === 'POST' ? await readForm(req) : url.searchParams
          const username = query.get('user')
          if (username !== null) {
            const password = query.get('password')
            query.delete('user')
            query.delete('password')
            if (!PEOPLE.has(username) || password !== username) {
              res.writeHead(200, { 'content-type': 'text/html' })
              return res.end(loginPage(query, true))
            }
            const sid = randomUUID()
            sessions.set(sid, username)
            issueCode(res, query, sid, username)
            return
          }
          const session = cookieSession(req.headers.cookie)
          if (session) {
            issueCode(res, query, session.sid, session.username)
            return
          }
          if (query.get('prompt') === 'none') {
            const back = new URL(query.get('redirect_uri') ?? '')
            back.searchParams.set('error', 'login_required')
            const state = query.get('state')
            if (state) back.searchParams.set('state', state)
            portalRedirect(res, back)
            return
          }
          res.writeHead(200, {
            'content-type': 'text/html',
            'content-security-policy': `frame-ancestors ${FRAME_ANCESTORS}`
          })
          return res.end(loginPage(query, false))
        }

        case '/token': {
          const form = await readForm(req)
          const grant = codes.get(form.get('code') ?? '')
          codes.delete(form.get('code') ?? '')
          const verifier = form.get('code_verifier') ?? ''
          if (
            !grant ||
            grant.redirectUri !== form.get('redirect_uri') ||
            b64url(createHash('sha256').update(verifier).digest()) !==
              grant.challenge
          ) {
            json(res, 400, { error: 'invalid_grant' })
            return
          }
          const now = Math.floor(Date.now() / 1000)
          const accessToken = b64url(randomBytes(32))
          accessTokens.set(accessToken, { ...grant, exp: now + TOKEN_TTL_S })
          const info = userinfo(grant)
          json(res, 200, {
            access_token: accessToken,
            token_type: 'Bearer',
            expires_in: TOKEN_TTL_S,
            id_token: jwt({
              iss: ISSUER,
              aud: grant.clientId,
              sub: info.sub,
              sid: grant.sid,
              iat: now,
              exp: now + TOKEN_TTL_S,
              ...(grant.nonce ? { nonce: grant.nonce } : {})
            })
          })
          return
        }

        case '/userinfo': {
          const token = accessTokens.get(
            (req.headers.authorization ?? '').replace(/^Bearer /, '')
          )
          if (!token || !sessions.has(token.sid)) {
            json(res, 401, { error: 'invalid_token' })
            return
          }
          json(res, 200, userinfo(token))
          return
        }

        case '/introspect': {
          const client = basicAuth(req.headers.authorization)
          if (client.id !== BACKEND.id || client.secret !== BACKEND.secret) {
            json(res, 401, { error: 'invalid_client' })
            return
          }
          const form = await readForm(req)
          const token = accessTokens.get(form.get('token') ?? '')
          if (!token || !sessions.has(token.sid)) {
            json(res, 200, { active: false })
            return
          }
          json(res, 200, {
            active: true,
            sub: token.username,
            aud: AUDIENCE,
            client_id: token.clientId,
            exp: token.exp
          })
          return
        }

        case '/logout': {
          const session = cookieSession(req.headers.cookie)
          if (session) {
            sessions.delete(session.sid)
            await backchannelLogout(session.sid, session.username)
          }
          const back = url.searchParams.get('post_logout_redirect_uri')
          if (back) {
            redirect(res, new URL(back), {
              'set-cookie': 'e2e_sid=; Path=/; Max-Age=0'
            })
            return
          }
          res.writeHead(200)
          return res.end('Signed out')
        }

        default: {
          json(res, 404, { error: 'not_found' })
          return
        }
      }
    })().catch((error: unknown) => {
      console.error(error)
      json(res, 500, { error: 'server_error' })
    })
  }
)

server.listen(Number(process.env.PORT ?? 8444), () => {
  console.log(`mock OIDC provider at ${ISSUER}`)
})
