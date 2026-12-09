import type { Logger } from 'pino'
import { z } from 'zod'

export interface Contact {
  email: string
  name: string | null
}

export interface ContactSearch {
  search(user: string, query: string): Promise<Contact[]>
}

const results = z.array(
  z.object({
    names: z.array(z.object({ displayName: z.string() })).default([]),
    emailAddresses: z.array(z.object({ value: z.string() })).default([])
  })
)

/** The people search of common contacts (ADR 043, ADR 058). */
export function contactSearchClient(deps: {
  url: string
  secret: string
  logger: Logger
}): ContactSearch {
  const endpoint = new URL(`${deps.url.replace(/\/+$/, '')}/api/people/search`)
  return {
    async search(user, query) {
      try {
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: {
            authorization: `Bearer ${deps.secret}`,
            'content-type': 'application/json'
          },
          body: JSON.stringify({
            user,
            q: query,
            objectTypes: ['contact'],
            hasFields: ['emailAddresses'],
            limit: 20,
            offset: 0
          }),
          signal: AbortSignal.timeout(1000)
        })
        if (!response.ok) throw new Error(`answered ${String(response.status)}`)
        const found = new Map<string, Contact>()
        for (const contact of results.parse(await response.json())) {
          const email = contact.emailAddresses[0]?.value.trim().toLowerCase()
          if (!email || found.has(email)) continue
          found.set(email, {
            email,
            name: contact.names[0]?.displayName.trim() || null
          })
        }
        return [...found.values()]
      } catch (error) {
        deps.logger.warn({ err: error }, 'contacts search failed')
        return []
      }
    }
  }
}
