# twake-mui gaps

What the frontend builds in `apps/frontend/src/ds/` because twake-mui 14.4
does not offer it, and what twake-mui itself gets wrong. Everything here is
meant to move to twake-ui or disappear.

`ds/` is the one layer of the frontend that may use `@mui/*`, `@emotion/*`,
`styled` and `sx`, and it knows nothing of the other layers, the router,
i18n or queries: a component takes its labels and links as props, as a
twake-ui component would. The lint enforces both (see
[architecture](architecture.md#layers)).

| Component                                                    | Used for                                                                                                                                                                                   | Meanwhile                                                                                    | Where                                         | What twake-ui would need                                                                                                             |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `AppFrame`, `FabSlot`, `DesktopOnly`, `ViewRoot`, `ListPane` | The Twake bar in the page flow above the `Layout`; the floating action button above the mobile bottom navigation; a focus target for the view; a list view that scrolls inside the content | Styled wrappers                                                                              | Every screen                                  | `Main` reserves room for a cozy-bar top bar, not for `@linagora/twake-bar`; a slot for the mobile Fab                                |
| `RowMenu`                                                    | The "more actions" button of a row                                                                                                                                                         | IconButton, Dots, `ActionsMenuWrapper`, focus given back to the button                       | Room rows, recordings, admin rooms            | A trigger for `ActionsMenu`, with its label, `aria-expanded` and focus return; the menu unmounts on close so focus falls to the body |
| `ConfirmDialog`                                              | Confirming a deletion                                                                                                                                                                      | `Dialog` with two buttons                                                                    | Room and recording deletion                   | cozy-ui had one                                                                                                                      |
| `DataTable`, `DataTableRow`, `DataTableCell`, `MenuCell`     | A list in columns whose headers sort it, as in Twake Drive, with actions shown on hover in place of a cell, as in Twake Mail                                                               | MUI `Table` and `TableSortLabel`, a styled row hiding the actions until hover or focus       | Rooms, recordings, admin rooms                | A plain table: `VirtualizedTable` renders only the visible rows (none in jsdom), and no component shows actions on hover             |
| `SettingsOption`                                             | Settings in groups, as the Preferences of Twake Mail: a heading per group, one row per option with its icon tile, title, description and control                                           | twake-mui `Avatar`, `Switch`, `Typography`, reduced from Twake Mail's                        | Room page                                     | One settings row component shared by Mail and the other apps                                                                         |
| `SidebarButton`                                              | The New room button above the navigation                                                                                                                                                   | A styled `Button`                                                                            | Sidebar                                       | A sidebar variant of `Button`, as the Create button of Twake Drive                                                                   |
| `SearchBar`                                                  | The search at the top of the list views, as in Twake Contacts                                                                                                                              | twake-mui's `SearchBar` with a hidden magnifier and the theme's colours                      | Rooms, recordings, admin rooms and recordings | A `SearchBar` whose icon is hidden from screen readers and that follows the colour scheme                                            |
| `FilterSelect`                                               | A filter of a list, as the Type and Contact filters of Twake Drive: a button opening a list of options to search, and a button removing the filter                                         | A styled `Button`, a `Popover` holding an open `Autocomplete`                                | Recordings, by room                           | A filter component: Drive builds the same on cozy-ui                                                                                 |
| `LineBanner`                                                 | A banner of one line under the bar, as the notifications of Twake Drive                                                                                                                    | twake-mui's `ProgressionBanner` without its progress bar, padding and heading text           | Rooms in progress, on every view              | A plain `Banner` in twake-mui                                                                                                        |
| `FramedDialog`                                               | The picker of Twake Drive in a dialog: named, a progress indicator until the framed page is ready, an error with a retry, full screen on phones                                            | twake-mui `Dialog` around the box cozy-interapp puts the frame in, reduced from Twake Mail's | Presentation of a room                        | A dialog variant for framed apps: Mail, Calendar and Chat embed the Drive picker too                                                 |
| `PlayIcon`                                                   | A play triangle on the buttons and menu items that start a meeting, and on the setting that lets anyone start it                                                                           | An SVG drawn on the 16 × 16 grid of twake-icons, given to its `Icon`                         | Rooms list, room page, room settings          | A `Play` icon in twake-icons: it only has the triangle inside its `Videos` screen                                                    |
| `PdfPage` | A page of a PDF drawn with pdf.js, fitted to its box | A canvas drawn by pdf.js, loaded on first use | Presentation thumbnail and viewer | A file viewer able to draw PDFs, shared with Twake Drive |
| `DocumentThumbnail` | The first page of a document as a 16:9 card that opens it | A `ButtonBase` with a `PdfPage` or an image | Presentation of a room | A file card with thumbnail, as in Twake Drive |
| `SlideViewer` | A document full screen, one page at a time, with arrows and a counter | A `Modal` with a dark stage and a `PdfPage` | Presentation of a room | Twake Drive's viewer, as a component |

## Problems in twake-mui

- `NavLink` is a `div` with `role="button"`: a navigation entry should be a
  link. The app passes `role="link"` and `aria-current`, and navigates on
  click; there is no `href`, so a middle click does not open a new tab.
- `Main` renders `<main>` and `Content` adds `role="main"`: two main
  landmarks. The app passes `role={undefined}` to `Content`.
- `Chip` draws its delete icon as an `IconButton` without a name, inside a
  chip that is itself a button once clickable (axe `button-name`,
  `nested-interactive`). The app does not delete chips.
- `ActionsMenuWrapper` returns nothing when closed, so the focus is lost when
  the menu closes; `RowMenu` gives it back to its button.
- The palette is under the 4.5:1 contrast of WCAG 2.1 AA for normal text:
  the primary blue `#0a84ff` is 3.64:1 on white (white text on it too, and
  2.96:1 on the selected navigation background `#e5e8eb` or `#e6e8eb`,
  3.19:1 on the selected list row `#f0f0f0`), the
  secondary text `#868687` is 3.63:1 on white, the `ListSubheader` draws
  `#838384` on `#f6f6f6`, the secondary text of a selected list item
  `#818182` on `#f0f0f0`, the subtitle of the empty `MemberList`
  `#848486` on `#fafafa` (3.58:1), the success `Chip` and `Alert` white on `#00c853`
  (about 2:1),
  and the primary Fab `#006bd8` on `#d2e9ff`, all under 4.5:1. Every primary button, selected
  navigation entry, field label and secondary list text is concerned. The
  app keeps the Twake theme; the e2e accessibility check lists these pairs as
  known and reports them on each run (`upstream a11y` annotation).

## Problems in twake-bar

- The avatar of the user menu is an `img` without `alt` (axe `image-alt`,
  critical). The e2e check runs axe on the bar apart and reports what it
  finds there without failing.
