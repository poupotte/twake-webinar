import type { Visibility } from '@/domain/recording'
import type { Person, RoomConfiguration } from '@/domain/room'

export type OrganizationRole = 'owner' | 'admin' | 'moderator' | 'member'

/** What the organization lets its members do */
export interface Limits {
  roomLimit: number | null
  canRecord: boolean
  shareRooms: boolean
  presentationUpload: boolean
  allowedVisibilities: Visibility[]
}

/** The signed-in person as the backend knows them, with their settings */
export interface Me {
  userId: string
  email: string
  name: string
  /** Null for a person outside any organization (B2C) */
  organizationId: string | null
  role: OrganizationRole | null
  isAdmin: boolean
  language: string | null
  avatarUrl: string | null
  theme: string | null
  limits: Limits
  maintenanceBanner: string | null
  configuration: RoomConfiguration
}

/** Rejects with an ApiError when the backend refuses the request. */
export interface AccountApi {
  me: () => Promise<Me>
  /** The people of the organization whose name or address holds the query */
  searchPeople: (query: string) => Promise<Person[]>
}
