export type ImageCategory = 'local' | 'missing' | 'unused' | 'external' | 'data'

export interface ImageReference {
  id: string
  alt: string
  src: string
  originalSrc: string
  title: string
  absolutePath: string
  resolvedSrc?: string
  category: ImageCategory
  line: number
  column: number
  raw: string
  isAbsolute: boolean
}

export interface ScanResult {
  images: ImageReference[]
  localImages: ImageReference[]
  missingImages: ImageReference[]
  externalImages: ImageReference[]
  dataImages: ImageReference[]
  unusedImages: ImageReference[]
  usedImagePaths: string[]
  markdownPath: string | null
  baseDirectory: string | null
}
