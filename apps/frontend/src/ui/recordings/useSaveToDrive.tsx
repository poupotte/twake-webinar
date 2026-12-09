import { Button, useAlert } from '@linagora/twake-mui'
import { useQuery } from '@tanstack/react-query'
import { useCallback, useState, type ReactElement } from 'react'

import { ApiError } from '@/application/api'
import { recordingFileName, type Recording } from '@/domain/recording'
import { useWebinarApi } from '@/ui/api/WebinarApiProvider'
import { useDrive } from '@/ui/drive/DriveProvider'
import { useT } from '@/ui/i18n/useI18n'
import { keys } from '@/ui/queries/keys'

export type DriveSaveStatus = 'idle' | 'saving' | 'saved'

export interface SaveToDrive {
  /** The Workplace has an app that stores files from a URL (Drive) */
  isAvailable: boolean
  statusOf: (recordId: string) => DriveSaveStatus
  save: (recording: Recording) => void
  /** The hidden box the frames of the uploads go in, to render once */
  frames: ReactElement
}

/**
 * "Save to Drive" for recordings, as Twake Mail saves attachments: the
 * backend gives the URL of the mp4 BBB made (its "video" format), then the
 * UPLOAD intent of Drive stores it from that URL in the meetings folder, so
 * the bytes go from server to server. An alert tells the outcome, with a
 * link to the file in Drive.
 */
export function useSaveToDrive(isEnabled: boolean): SaveToDrive {
  const t = useT()
  const { showAlert } = useAlert()
  const api = useWebinarApi()
  const drive = useDrive()
  // eslint-disable-next-line @tanstack/query/exhaustive-deps -- one Drive per session, whose token stays out of the key
  const uploadApp = useQuery({
    queryKey: keys.uploadApp(),
    queryFn: () => (drive ? drive.findUploadApp() : Promise.resolve(null)),
    enabled: isEnabled && drive !== null,
    staleTime: 5 * 60_000
  })
  const appSlug = uploadApp.data ?? null
  const [statuses, setStatuses] = useState<
    ReadonlyMap<string, DriveSaveStatus>
  >(new Map())
  const [container, setContainer] = useState<HTMLElement | null>(null)

  const setStatus = useCallback((recordId: string, status: DriveSaveStatus) => {
    setStatuses(previous => new Map(previous).set(recordId, status))
  }, [])

  const save = useCallback(
    (recording: Recording): void => {
      if (drive === null || container === null || appSlug === null) return
      const { recordId } = recording
      setStatus(recordId, 'saving')
      void (async () => {
        try {
          const file = await api.recordingFile(recordId)
          const saved = await drive.saveUrl(
            {
              ...file,
              name: recordingFileName(recording.name, recording.recordedAt)
            },
            container,
            t('recordings.drive.frameTitle')
          )
          if (saved === null)
            throw new Error('Drive stored no file of the expected size')
          setStatus(recordId, 'saved')
          const href = await drive.fileUrl(appSlug, saved.id)
          showAlert({
            message: t('recordings.drive.stored', { name: saved.name }),
            severity: 'success',
            action: href ? (
              <Button
                variant="text"
                color="inherit"
                size="small"
                component="a"
                href={href}
                target="_blank"
                rel="noreferrer"
              >
                {t('recordings.drive.open')}
              </Button>
            ) : undefined
          })
        } catch (error) {
          setStatus(recordId, 'idle')
          console.warn('[drive] The recording was not saved', error)
          const noFile = error instanceof ApiError && error.status === 409
          showAlert({
            message: t(
              noFile ? 'recordings.drive.noFile' : 'recordings.drive.failed'
            ),
            severity: 'error'
          })
        }
      })()
    },
    [api, drive, container, appSlug, setStatus, showAlert, t]
  )

  return {
    isAvailable: isEnabled && appSlug !== null,
    statusOf: recordId => statuses.get(recordId) ?? 'idle',
    save,
    frames: <div ref={setContainer} hidden data-testid="drive-frames" />
  }
}
