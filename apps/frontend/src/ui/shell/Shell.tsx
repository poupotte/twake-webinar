import { Gear, Home, Icon, Plus, Sharings, Videos } from '@linagora/twake-icons'
import {
  Alert,
  CircularProgress,
  Content,
  ExtendableFab,
  Layout,
  Main,
  Nav,
  NavIcon,
  NavItem,
  NavLink,
  NavText,
  Sidebar,
  useMediaQuery,
  useTheme
} from '@linagora/twake-mui'
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactElement
} from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router'

import {
  AppFrame,
  DesktopOnly,
  FabSlot,
  ViewRoot
} from '@/ds/AppFrame/AppFrame'
import { PanelHost, PanelHostContext } from '@/ds/SidePanel/SidePanel'
import { SidebarButton } from '@/ds/SidebarButton/SidebarButton'
import { ADMIN_SECTIONS } from '@/ui/admin/sections'
import { useT } from '@/ui/i18n/useI18n'
import { useMe } from '@/ui/queries/account'
import { NewRoomDialog } from '@/ui/rooms/NewRoomDialog'
import { Banner } from '@/ui/shell/Banner'
import { PlatformBar } from '@/ui/shell/PlatformBar'
import { AppFeedback } from '@/ui/shell/AppFeedback'

const NewRoomContext = createContext<() => void>(() => undefined)
/** Opens the dialog that creates a room. */
export const useNewRoom = () => useContext(NewRoomContext)

interface Entry {
  to: string
  key: string
  icon: typeof Home
  match: (path: string) => boolean
  admin?: boolean
}

const ENTRIES: Entry[] = [
  {
    to: '/',
    key: 'nav.rooms',
    icon: Home,
    match: path => path === '/' || path.startsWith('/rooms/')
  },
  {
    to: '/shared',
    key: 'nav.shared',
    icon: Sharings,
    match: path => path.startsWith('/shared')
  },
  {
    to: '/recordings',
    key: 'nav.recordings',
    icon: Videos,
    match: path => path.startsWith('/recordings')
  },
  {
    to: '/admin/rooms',
    key: 'nav.admin',
    icon: Gear,
    match: path => path.startsWith('/admin'),
    admin: true
  }
]

function NavEntry({
  to,
  selected,
  icon,
  label,
  variant = 'primary'
}: {
  to: string
  selected: boolean
  icon?: Entry['icon']
  label: string
  variant?: 'primary' | 'secondary'
}): ReactElement {
  const navigate = useNavigate()
  return (
    <NavItem variant={variant} selected={selected}>
      <NavLink
        role="link"
        selected={selected}
        aria-current={selected ? 'page' : undefined}
        data-href={to}
        onClick={() => void navigate(to)}
      >
        {icon && <NavIcon icon={icon} />}
        <NavText>{label}</NavText>
      </NavLink>
    </NavItem>
  )
}

export function Shell(): ReactElement {
  const t = useT()
  const me = useMe()
  const theme = useTheme()
  const mobile = useMediaQuery(theme.breakpoints.down('lg'))
  const { pathname } = useLocation()
  const [creating, setCreating] = useState(false)
  const [panelHost, setPanelHost] = useState<HTMLDivElement | null>(null)
  const content = useRef<HTMLDivElement>(null)
  const firstPath = useRef(pathname)

  // A new view takes the focus, so that a screen reader starts reading it.
  // A dialog the view opens keeps it, and so does the row it gives it back to.
  useEffect(() => {
    if (pathname === firstPath.current) return
    firstPath.current = ''
    const focused = document.activeElement
    const kept =
      focused !== null &&
      focused !== content.current &&
      (content.current?.parentElement?.contains(focused) === true ||
        focused.closest('[role="dialog"]') !== null)
    if (!kept) content.current?.focus()
  }, [pathname])

  const entries = ENTRIES.filter(entry => !entry.admin || me.data?.isAdmin)
  const openNewRoom = () => {
    setCreating(true)
  }
  return (
    <NewRoomContext.Provider value={openNewRoom}>
      <AppFrame
        top={
          <>
            <PlatformBar />
            <Banner message={me.data?.maintenanceBanner} />
          </>
        }
      >
        <Layout withTopBar={false}>
          <Sidebar aria-label={t('nav.label')}>
            <DesktopOnly className="u-ph-1 u-pt-1">
              <SidebarButton
                fullWidth
                startIcon={<Icon icon={Plus} size={12} />}
                onClick={openNewRoom}
              >
                {t('rooms.new')}
              </SidebarButton>
            </DesktopOnly>
            <Nav>
              {entries.map(entry => (
                <NavEntry
                  key={entry.to}
                  to={entry.to}
                  selected={entry.match(pathname)}
                  icon={entry.icon}
                  label={t(entry.key)}
                />
              ))}
              {!mobile &&
                pathname.startsWith('/admin') &&
                ADMIN_SECTIONS.map(section => (
                  <NavEntry
                    key={section}
                    variant="secondary"
                    to={`/admin/${section}`}
                    selected={pathname.startsWith(`/admin/${section}`)}
                    label={t(`admin.tabs.${section}`)}
                  />
                ))}
            </Nav>
          </Sidebar>
          <Main>
            <Content role={undefined}>
              <ViewRoot ref={content} tabIndex={-1}>
                {me.isPending ? (
                  <CircularProgress
                    className="u-m-auto"
                    aria-label={t('app.loading')}
                  />
                ) : me.isError ? (
                  <Alert severity="error" className="u-m-2">
                    {t('app.error')}
                  </Alert>
                ) : (
                  <PanelHostContext value={panelHost}>
                    <Outlet />
                  </PanelHostContext>
                )}
              </ViewRoot>
              <PanelHost ref={setPanelHost} />
            </Content>
          </Main>
        </Layout>
      </AppFrame>
      {!pathname.startsWith('/admin') && (
        <FabSlot>
          <ExtendableFab
            color="primary"
            label={t('rooms.new')}
            icon={Plus}
            onClick={openNewRoom}
          />
        </FabSlot>
      )}
      <NewRoomDialog
        open={creating}
        onClose={() => {
          setCreating(false)
        }}
      />
      <AppFeedback />
    </NewRoomContext.Provider>
  )
}
