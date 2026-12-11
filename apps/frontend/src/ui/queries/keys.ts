// Every query key of the app. Invalidating a key also invalidates every key
// it is a prefix of: `recordings()` covers each list of recordings, `admin()`
// each view of the administration.
const rooms = () => ['rooms'] as const
const roomDetails = () => ['room'] as const
const recordings = () => ['recordings'] as const
const admin = () => ['admin'] as const

export const keys = {
  me: () => ['me'] as const,
  people: (query: string) => ['people', query] as const,
  rooms,
  roomDetails,
  room: (friendlyId: string | undefined) =>
    [...roomDetails(), friendlyId] as const,
  presentation: (friendlyId: string, uploadedAt: string) =>
    [...roomDetails(), friendlyId, 'presentation', uploadedAt] as const,
  publicRoom: (friendlyId: string) => ['public-room', friendlyId] as const,
  recordings,
  myRecordings: (query: string) => [...recordings(), 'mine', query] as const,
  roomRecordings: (friendlyId: string) =>
    [...recordings(), friendlyId] as const,
  publicRecordings: (friendlyId: string) =>
    [...recordings(), 'public', friendlyId] as const,
  adminRecordings: (query: string) =>
    [...recordings(), 'admin', query] as const,
  admin,
  adminRooms: (query: string) => [...admin(), 'rooms', query] as const,
  organizationSettings: () => [...admin(), 'settings'] as const,
  roomConfiguration: () => [...admin(), 'configuration'] as const,
  uploadApp: () => ['workplace', 'uploadApp'] as const,
  pickApp: () => ['workplace', 'pickApp'] as const
}
