import { createHash } from 'node:crypto'
import { createRemoteJWKSet, jwtVerify } from 'jose'
import * as client from 'openid-client'
import { z } from 'zod'
import {
  organizationRoles,
  type OrganizationRole
} from '@twake-webinar/api-contract'

export interface Identity {
  subject: string
  // The LDAP entryUUID: people are keyed by it, never by email.
  userId: string
  email: string
  name: string | null
  sessionId: string
  expiresAt: Date
  organizationId: string | null
  organizationRole: OrganizationRole | null
}

export interface IdentityProvider {
  identify(accessToken: string): Promise<Identity | null>
  verifyLogoutToken(logoutToken: string): Promise<string>
}

const userinfoSchema = z.object({
  sub: z.string().min(1),
  sid: z.string().min(1),
  uuid: z.uuid(),
  email: z.email(),
  name: z.string().nullish().catch(null),
  given_name: z.string().nullish().catch(null),
  family_name: z.string().nullish().catch(null),
  org_id: z.string().min(1).nullish().catch(null),
  org_role: z.enum(organizationRoles).nullish().catch(null)
})

function nameOf(claims: z.infer<typeof userinfoSchema>): string | null {
  const given = claims.given_name?.trim() ?? ''
  const family = claims.family_name?.trim() ?? ''
  // LemonLDAP may put the family name in the given name too.
  const full =
    given && family && !given.endsWith(family)
      ? `${given} ${family}`
      : given || family
  return full || claims.name?.trim() || null
}

// openid-client URL-encodes Basic credentials, which LemonLDAP only decodes
// from 2.23: raw ones work everywhere while the id and secret hold no ":".
function rawClientSecretBasic(clientSecret: string): client.ClientAuth {
  return (_server, { client_id }, _body, headers) => {
    headers.set(
      'authorization',
      `Basic ${btoa(`${client_id}:${clientSecret}`)}`
    )
  }
}

const hasAudience = (aud: string | string[] | undefined, audience: string) =>
  Array.isArray(aud) ? aud.includes(audience) : aud === audience

const BACKCHANNEL_LOGOUT_EVENT =
  'http://schemas.openid.net/event/backchannel-logout'

export async function discoverIdentityProvider(options: {
  issuer: URL
  clientId: string
  clientSecret: string
  audience: string
}): Promise<IdentityProvider> {
  const config = await client.discovery(
    options.issuer,
    options.clientId,
    undefined,
    rawClientSecretBasic(options.clientSecret),
    { timeout: 5 }
  )
  const metadata = config.serverMetadata()
  if (!metadata.jwks_uri) throw new Error('the SSO publishes no jwks_uri')
  const jwks = createRemoteJWKSet(new URL(metadata.jwks_uri))

  return {
    async identify(accessToken) {
      const token = await client.tokenIntrospection(config, accessToken)
      if (
        !token.active ||
        token.exp === undefined ||
        token.exp * 1000 <= Date.now()
      ) {
        return null
      }
      // A token of another app is refused: it was not meant for this one.
      if (!hasAudience(token.aud, options.audience)) return null
      const userinfo = await client.fetchUserInfo(
        config,
        accessToken,
        // eslint-disable-next-line @typescript-eslint/no-deprecated -- the subjects are compared below, refusing the token instead of throwing
        client.skipSubjectCheck
      )
      const parsed = userinfoSchema.safeParse(userinfo)
      if (!parsed.success) return null
      const claims = parsed.data
      if (token.sub !== undefined && token.sub !== claims.sub) return null
      return {
        subject: claims.sub,
        userId: claims.uuid,
        email: claims.email.toLowerCase(),
        name: nameOf(claims),
        sessionId: claims.sid,
        expiresAt: new Date(token.exp * 1000),
        organizationId: claims.org_id ?? null,
        organizationRole: claims.org_role ?? null
      }
    },
    async verifyLogoutToken(logoutToken) {
      const { payload } = await jwtVerify(logoutToken, jwks, {
        issuer: metadata.issuer,
        audience: options.audience,
        requiredClaims: ['iat', 'sid', 'events']
      })
      const events = payload.events as Record<string, unknown> | undefined
      if (
        typeof events?.[BACKCHANNEL_LOGOUT_EVENT] !== 'object' ||
        'nonce' in payload ||
        typeof payload.sid !== 'string'
      ) {
        throw new Error('not a back-channel logout token')
      }
      return payload.sid
    }
  }
}

const CACHE_TTL_MS = 60_000

/** Checks tokens, at most once per minute each, and drops ended sessions. */
export function createAuthenticator(deps: {
  provider: IdentityProvider
  isRevoked: (sessionId: string) => Promise<boolean>
  now?: () => number
}) {
  const now = deps.now ?? Date.now
  const cache = new Map<string, { identity: Identity | null; until: number }>()
  const inFlight = new Map<string, Promise<Identity | null>>()
  return async (accessToken: string): Promise<Identity | null> => {
    const key = createHash('sha256').update(accessToken).digest('base64url')
    const at = now()
    const cached = cache.get(key)
    let identity: Identity | null
    if (cached && cached.until > at) {
      identity = cached.identity
    } else {
      let pending = inFlight.get(key)
      if (!pending) {
        pending = deps.provider
          .identify(accessToken)
          .finally(() => inFlight.delete(key))
        inFlight.set(key, pending)
      }
      identity = await pending
      if (cache.size > 10_000) cache.clear()
      cache.set(key, {
        identity,
        until: identity
          ? Math.min(identity.expiresAt.getTime(), at + CACHE_TTL_MS)
          : at + CACHE_TTL_MS
      })
    }
    if (!identity || (await deps.isRevoked(identity.sessionId))) return null
    return identity
  }
}

export type Authenticate = ReturnType<typeof createAuthenticator>
