/** A file Drive stored */
export interface SavedFile {
  id: string
  name: string
  dirId: string
}

/** A file for Drive to download, and the name to give it */
export interface FileToSave {
  url: string
  name: string
  size: number
}

/** Twake Drive on the person's Workplace, which stores files from a URL */
export interface Drive {
  /**
   * The slug of the installed app that stores files from a URL (Drive), null
   * when the Workplace has none.
   */
  findUploadApp: () => Promise<string | null>
  /**
   * Stores the file in the meetings folder of Drive: the Workplace downloads
   * it, the browser never sees its bytes. The frame of the intent has no
   * interface and goes in `container`, hidden. Resolves with what Drive
   * stored, null when it took too long or stored something else; rejects
   * when Drive answers an error.
   */
  saveUrl: (
    file: FileToSave,
    container: HTMLElement,
    frameTitle: string
  ) => Promise<SavedFile | null>
  /** The address of the file in the app, null when the Workplace gives none */
  fileUrl: (appSlug: string, fileId: string) => Promise<string | null>
}
