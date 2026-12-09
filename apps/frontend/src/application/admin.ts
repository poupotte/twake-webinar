import type { Recording, Visibility } from '@/domain/recording'
import type {
  ConfigurationValue,
  Room,
  RoomConfiguration,
  RoomSettingName
} from '@/domain/room'

export interface OrganizationSettings {
  /** Shown to the members and on the join page */
  maintenanceBanner: string | null
  shareRooms: boolean
  presentationUpload: boolean
  defaultVisibility: Visibility
  /** The limits Greenlight sets per role, for the whole organization */
  roomLimit: number | null
  canRecord: boolean
  allowedVisibilities: Visibility[]
}

/**
 * The administration of the person's organization. Rejects with an ApiError
 * when the backend refuses the request.
 */
export interface AdminApi {
  /** The rooms of the organization whose name, owner or link holds the query */
  adminRooms: (query: string) => Promise<Room[]>
  adminRecordings: (query: string) => Promise<Recording[]>
  organizationSettings: () => Promise<OrganizationSettings>
  saveOrganizationSettings: (settings: OrganizationSettings) => Promise<void>
  roomConfiguration: () => Promise<RoomConfiguration>
  configureRoomSetting: (
    name: RoomSettingName,
    value: ConfigurationValue
  ) => Promise<void>
}
