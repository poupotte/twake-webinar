import type { FastifyReply, FastifyRequest } from 'fastify'
import type { Logger } from 'pino'
import type { OrganizationRole } from '@twake-webinar/api-contract'
import type { Authenticate, Identity, IdentityProvider } from './auth.ts'
import type { Config } from './config.ts'
import type { Bbb } from './infra/bbb.ts'
import { and, eq } from 'drizzle-orm'
import type { Db, Tenant, Tx } from './infra/db.ts'
import { inTenant } from './infra/db.ts'
import type { ContactSearch } from './infra/contacts.ts'
import type { Actor } from './domain/permissions.ts'
import { isAdminRole } from './domain/permissions.ts'
import { orgMembers } from './modules/session/schema.ts'
import type { StatusHub } from './status.ts'

export interface Deps {
  db: Db
  bbb: Bbb
  config: Config
  logger: Logger
  authenticate: Authenticate
  provider: IdentityProvider
  contacts: ContactSearch | null
  status: StatusHub
  isReady: () => Promise<boolean>
  /** False when the event consumer is stuck or disconnected for too long */
  isAlive: () => boolean
}

/** The signed-in person, as the app sees them for this request. */
export interface User {
  identity: Identity
  role: OrganizationRole | null
  actor: Actor
  tenant: Tenant
}

export const tenantOf = (identity: Identity): Tenant => ({
  organizationId: identity.organizationId,
  userId: identity.userId,
  email: identity.email
})

export function actorOf(user: User | null): Actor {
  return user ? user.actor : { kind: 'guest' }
}

export function bearer(request: FastifyRequest): string | null {
  const [scheme, token] = request.headers.authorization?.split(' ') ?? []
  return scheme?.toLowerCase() === 'bearer' && token ? token : null
}

const SYNC_EVERY_MS = 60_000

/**
 * Who calls, from their token. The first request of a person (and one per
 * minute after) records them as a member of their organization and claims
 * the shares and imported rooms waiting for their email.
 */
export function createUserResolver(
  deps: Pick<Deps, 'db' | 'authenticate' | 'logger' | 'config'>,
  onFirstSeen: (tx: Tx, identity: Identity, appUrl: string) => Promise<void>
) {
  const synced = new Map<string, number>()

  return async function resolve(
    request: FastifyRequest
  ): Promise<User | 'invalid' | null> {
    const token = bearer(request)
    if (!token) return null
    const identity = await deps.authenticate(token)
    if (!identity) return 'invalid'
    const tenant = tenantOf(identity)
    const now = Date.now()
    const key = `${identity.organizationId ?? ''}:${identity.userId}`
    const role = await inTenant(deps.db, tenant, async tx => {
      if ((synced.get(key) ?? 0) < now - SYNC_EVERY_MS) {
        await onFirstSeen(tx, identity, deps.config.APP_URL)
        synced.set(key, now)
      }
      if (!identity.organizationId) return { role: null, disabled: false }
      const [member] = await tx
        .select({
          role: orgMembers.role,
          disabled: orgMembers.disabled,
          roleFromEvent: orgMembers.roleFromEvent
        })
        .from(orgMembers)
        .where(
          and(
            eq(orgMembers.orgId, identity.organizationId),
            eq(orgMembers.userId, identity.userId)
          )
        )
      // The claim is filled at login and lags: a role an event brought wins.
      return {
        role: member?.roleFromEvent ? member.role : identity.organizationRole,
        disabled: member?.disabled ?? false
      }
    })
    if (role.disabled) return 'invalid'
    return {
      identity,
      role: role.role,
      tenant,
      actor: {
        kind: 'user',
        userId: identity.userId,
        organizationId: identity.organizationId,
        role: role.role
      }
    }
  }
}

export type ResolveUser = ReturnType<typeof createUserResolver>

export function unauthorized(reply: FastifyReply) {
  return reply
    .code(401)
    .header('www-authenticate', 'Bearer error="invalid_token"')
    .send({ error: 'unauthorized' })
}

export async function requireUser(
  resolve: ResolveUser,
  request: FastifyRequest,
  reply: FastifyReply
): Promise<User | null> {
  const user = await resolve(request)
  if (user === null || user === 'invalid') {
    await unauthorized(reply)
    return null
  }
  return user
}

/** A public route: a bad or missing token makes a guest. */
export async function optionalUser(
  resolve: ResolveUser,
  request: FastifyRequest
): Promise<User | null> {
  try {
    const user = await resolve(request)
    return user === 'invalid' ? null : user
  } catch {
    return null
  }
}

export const isAdmin = (user: User) =>
  user.identity.organizationId !== null && isAdminRole(user.role)
