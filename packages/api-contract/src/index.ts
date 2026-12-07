import { z } from 'zod'

// The room settings of Greenlight 3.9, with the same names and meaning, so
// that a room moves between Greenlight and the app unchanged.
export const roomSettingNames = [
  'record',
  'muteOnStart',
  'guestPolicy',
  'glAnyoneCanStart',
  'glAnyoneJoinAsModerator',
  'glRequireAuthentication',
  'glViewerAccessCode',
  'glModeratorAccessCode'
] as const
export type RoomSettingName = (typeof roomSettingNames)[number]
export const roomSettingName = z.enum(roomSettingNames)

export const booleanSettings = [
  'record',
  'muteOnStart',
  'glAnyoneCanStart',
  'glAnyoneJoinAsModerator',
  'glRequireAuthentication'
] as const satisfies readonly RoomSettingName[]

export const guestPolicies = ['ALWAYS_ACCEPT', 'ASK_MODERATOR'] as const
export type GuestPolicy = (typeof guestPolicies)[number]

export type RoomSettings = Record<RoomSettingName, string>

// How an organization configures each room setting, as Greenlight's
// rooms_configurations: forced on, forced off, left to the owner, or left to
// the owner and on by default.
export const configurationValues = [
  'true',
  'false',
  'optional',
  'default_enabled'
] as const
export type ConfigurationValue = (typeof configurationValues)[number]
export const configurationValue = z.enum(configurationValues)
export type RoomConfiguration = Record<RoomSettingName, ConfigurationValue>

// The five visibility states of Greenlight, stored in BBB: `publish`,
// `protect` and the metadata `gl-listed`.
export const visibilities = [
  'Published',
  'Unpublished',
  'Protected',
  'Public',
  'Public/Protected'
] as const
export type Visibility = (typeof visibilities)[number]
export const visibility = z.enum(visibilities)

export const organizationRoles = [
  'owner',
  'admin',
  'moderator',
  'member'
] as const
export type OrganizationRole = (typeof organizationRoles)[number]

export interface Branding {
  primaryColor: string | null
  logoUrl: string | null
  maintenanceBanner: string | null
  helpUrl: string | null
  termsUrl: string | null
  privacyUrl: string | null
}

export const brandingSchema = z.object({
  primaryColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .nullable(),
  logoUrl: z.url({ protocol: /^https$/ }).max(2000).nullable(),
  maintenanceBanner: z.string().max(500).nullable(),
  helpUrl: z.url({ protocol: /^https?$/ }).max(2000).nullable(),
  termsUrl: z.url({ protocol: /^https?$/ }).max(2000).nullable(),
  privacyUrl: z.url({ protocol: /^https?$/ }).max(2000).nullable()
})

export const organizationSettingsSchema = brandingSchema.extend({
  shareRooms: z.boolean(),
  presentationUpload: z.boolean(),
  defaultVisibility: visibility,
  // The limits Greenlight sets per role, for the whole organization.
  roomLimit: z.int().min(1).max(10000).nullable(),
  canRecord: z.boolean(),
  allowedVisibilities: z.array(visibility).min(1)
})
export type OrganizationSettings = z.infer<typeof organizationSettingsSchema>

export interface Me {
  userId: string
  email: string
  name: string
  organizationId: string | null
  role: OrganizationRole | null
  isAdmin: boolean
  language: string | null
  avatarUrl: string | null
  theme: string | null
  limits: {
    roomLimit: number | null
    canRecord: boolean
    shareRooms: boolean
    presentationUpload: boolean
    allowedVisibilities: Visibility[]
  }
  branding: Branding | null
  configuration: RoomConfiguration
}

export interface Person {
  userId: string | null
  email: string
  name: string | null
}

export interface Room {
  id: string
  friendlyId: string
  name: string
  owner: Person
  // What the caller may do here.
  access: 'owner' | 'shared' | 'admin'
  online: boolean
  participants: number | null
  lastSession: string | null
  createdAt: string
  recordingsProcessing: number
  presentation: { filename: string } | null
}

export interface RoomDetails extends Room {
  settings: RoomSettings
  members: Person[]
  invites: string[]
}

export interface PublicRoom {
  friendlyId: string
  name: string
  ownerName: string | null
  online: boolean
  requireAuthentication: boolean
  viewerAccessCode: boolean
  moderatorAccessCode: boolean
  record: boolean
  anyoneCanStart: boolean
  branding: Branding | null
  // Set when the caller is signed in and may manage the room.
  canStart: boolean
}

export interface RecordingFormat {
  type: string
  url: string
}

export interface Recording {
  recordId: string
  name: string
  visibility: Visibility
  lengthMinutes: number
  participants: number
  recordedAt: string
  formats: RecordingFormat[]
  room: { friendlyId: string; name: string }
}

export const createRoomBody = z.object({
  name: z.string().trim().min(1).max(255)
})

export const renameBody = z.object({
  name: z.string().trim().min(1).max(255)
})

export const updateSettingBody = z.object({
  name: roomSettingName,
  value: z.string().max(255)
})

export const shareBody = z.object({
  emails: z.array(z.email().max(320)).min(1).max(50)
})

export const joinBody = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  accessCode: z.string().trim().max(32).optional(),
  recordingConsent: z.boolean().optional()
})

export type JoinOutcome =
  | { status: 'joined'; url: string }
  | { status: 'waiting' }
  | {
      status: 'refused'
      reason:
        | 'authentication_required'
        | 'access_code'
        | 'recording_consent'
        | 'name_required'
        | 'organization_blocked'
    }

export const recordingUpdateBody = z.object({
  name: z.string().trim().min(1).max(255).optional(),
  visibility: visibility.optional()
})

export const roomConfigurationBody = z.object({
  name: roomSettingName,
  value: configurationValue
})

export const errorBody = z.object({ error: z.string() })
