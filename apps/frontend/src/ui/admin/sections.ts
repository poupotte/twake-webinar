/** The sections of the administration, each under its own path */
export const ADMIN_SECTIONS = [
  'rooms',
  'recordings',
  'settings',
  'configuration'
] as const

export type AdminSection = (typeof ADMIN_SECTIONS)[number]
