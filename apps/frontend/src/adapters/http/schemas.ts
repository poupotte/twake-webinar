import * as wire from '@twake-webinar/api-contract'
import { z } from 'zod'

// What the backend answers. The contract gives the types of the answers, not
// their schemas: each schema here satisfies its type, so tsc fails when one
// drifts from the other.

const person = z.object({
  userId: z.string().nullable(),
  email: z.string(),
  name: z.string().nullable()
}) satisfies z.ZodType<wire.Person>

const roomSettings = z.record(
  wire.roomSettingName,
  z.string()
) satisfies z.ZodType<wire.RoomSettings>

export const roomConfiguration = z.record(
  wire.roomSettingName,
  wire.configurationValue
) satisfies z.ZodType<wire.RoomConfiguration>

export const room = z.object({
  id: z.string(),
  friendlyId: z.string(),
  name: z.string(),
  owner: person,
  access: z.enum(['owner', 'shared', 'admin']),
  online: z.boolean(),
  participants: z.number().nullable(),
  lastSession: z.string().nullable(),
  createdAt: z.string(),
  recordingsProcessing: z.number(),
  presentation: z.object({ filename: z.string() }).nullable()
}) satisfies z.ZodType<wire.Room>

export const roomDetails = room.extend({
  presentation: z
    .object({ filename: z.string(), bytes: z.number(), uploadedAt: z.string() })
    .nullable(),
  settings: roomSettings,
  members: z.array(person),
  invites: z.array(z.string())
}) satisfies z.ZodType<wire.RoomDetails>

export const rooms = z.object({ rooms: z.array(room) })

export const publicRoom = z.object({
  friendlyId: z.string(),
  name: z.string(),
  ownerName: z.string().nullable(),
  online: z.boolean(),
  requireAuthentication: z.boolean(),
  viewerAccessCode: z.boolean(),
  moderatorAccessCode: z.boolean(),
  record: z.boolean(),
  anyoneCanStart: z.boolean(),
  canStart: z.boolean()
}) satisfies z.ZodType<wire.PublicRoom>

export const joinOutcome = z.discriminatedUnion('status', [
  z.object({ status: z.literal('joined'), url: z.string() }),
  z.object({ status: z.literal('waiting') }),
  z.object({
    status: z.literal('refused'),
    reason: z.enum([
      'authentication_required',
      'access_code',
      'recording_consent',
      'name_required',
      'organization_blocked'
    ])
  })
]) satisfies z.ZodType<wire.JoinOutcome>

/** The `status` event of the stream of a room */
export const roomStatus = z.object({ online: z.boolean() })

export const people = z.object({ people: z.array(person) })

export const me = z.object({
  userId: z.string(),
  email: z.string(),
  name: z.string(),
  organizationId: z.string().nullable(),
  role: z.enum(wire.organizationRoles).nullable(),
  isAdmin: z.boolean(),
  language: z.string().nullable(),
  avatarUrl: z.string().nullable(),
  theme: z.string().nullable(),
  limits: z.object({
    roomLimit: z.number().nullable(),
    canRecord: z.boolean(),
    shareRooms: z.boolean(),
    presentationUpload: z.boolean(),
    allowedVisibilities: z.array(wire.visibility)
  }),
  configuration: roomConfiguration
}) satisfies z.ZodType<wire.Me>

const recording = z.object({
  recordId: z.string(),
  name: z.string(),
  visibility: wire.visibility,
  lengthMinutes: z.number(),
  participants: z.number(),
  recordedAt: z.string(),
  formats: z.array(z.object({ type: z.string(), url: z.string() })),
  room: z.object({ friendlyId: z.string(), name: z.string() })
}) satisfies z.ZodType<wire.Recording>

export const recordings = z.object({ recordings: z.array(recording) })

export const recordingFile = z.object({
  url: z.string(),
  size: z.number()
}) satisfies z.ZodType<wire.RecordingFile>

export const organizationSettings = wire.organizationSettingsSchema
