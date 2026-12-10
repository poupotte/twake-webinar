import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'

import type { PickOptions } from '@/application/drive'
import { useDrive } from '@/ui/drive/DriveProvider'
import { keys } from '@/ui/queries/keys'

/** Time the picker has to say it is ready: a cross-origin frame tells no load error */
const READY_TIMEOUT_MS = 20_000

export type DrivePickerState =
  | { status: 'closed' }
  | { status: 'open'; isReady: boolean }
  | { status: 'failed' }

export interface DrivePicker {
  /** The Workplace has an app that picks files (Drive) */
  isAvailable: boolean
  state: DrivePickerState
  /** The picked file is being downloaded from Drive */
  downloading: boolean
  /** Gets the box the frame of the picker goes in */
  frameContainerRef: (element: HTMLElement | null) => void
  open: () => void
  close: () => void
}

/**
 * The Drive picker, as Twake Mail attaches a file from Drive: the person
 * picks one file, the browser downloads it from the temporary link Drive
 * gives, and `onFile` gets it as if picked on the computer.
 */
export function useDrivePicker({
  options,
  frameTitle,
  onFile,
  onError
}: {
  options: PickOptions
  frameTitle: string
  onFile: (file: File) => void
  /** The download failed */
  onError: () => void
}): DrivePicker {
  const drive = useDrive()
  // eslint-disable-next-line @tanstack/query/exhaustive-deps -- one Drive per session, whose token stays out of the key
  const pickApp = useQuery({
    queryKey: keys.pickApp(),
    queryFn: () => (drive ? drive.findPickApp() : Promise.resolve(null)),
    enabled: drive !== null,
    staleTime: 5 * 60_000
  })
  const [state, setState] = useState<DrivePickerState>({ status: 'closed' })
  const [downloading, setDownloading] = useState(false)
  const [container, setContainer] = useState<HTMLElement | null>(null)
  // The latest options and callbacks, read when the picker opens and answers
  const latest = useRef({ options, frameTitle, onFile, onError })
  useEffect(() => {
    latest.current = { options, frameTitle, onFile, onError }
  })

  const isOpen = state.status === 'open'
  useEffect(() => {
    if (!isOpen || drive === null || container === null) return undefined
    let isCurrent = true
    const picking = drive.pick(latest.current.options, container, {
      title: latest.current.frameTitle,
      onReadyToUse: () => {
        if (!isCurrent) return
        setState(current =>
          current.status === 'open'
            ? { status: 'open', isReady: true }
            : current
        )
      }
    })
    picking.file.then(
      async picked => {
        if (!isCurrent) return
        setState({ status: 'closed' })
        if (picked === null) return
        setDownloading(true)
        try {
          latest.current.onFile(await drive.download(picked))
        } catch {
          latest.current.onError()
        } finally {
          setDownloading(false)
        }
      },
      () => {
        if (isCurrent) setState({ status: 'failed' })
      }
    )
    return () => {
      isCurrent = false
      picking.stop()
    }
  }, [isOpen, drive, container])

  const isLoading = state.status === 'open' && !state.isReady
  useEffect(() => {
    if (!isLoading) return undefined
    const timer = setTimeout(() => {
      setState({ status: 'failed' })
    }, READY_TIMEOUT_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [isLoading])

  return {
    isAvailable: drive !== null && (pickApp.data ?? null) !== null,
    state,
    downloading,
    frameContainerRef: setContainer,
    open: () => {
      setState({ status: 'open', isReady: false })
    },
    close: () => {
      setState({ status: 'closed' })
    }
  }
}
