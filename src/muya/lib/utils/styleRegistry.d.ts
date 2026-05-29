export interface StyleProvider {
  get(name: string): string
}

export interface StyleRegistryApi {
  getRequiredStyleNames(): string[]
  getPreviewStyleNames(): string[]
  getExportStyleNames(): string[]
  setStyleProvider(provider: StyleProvider): void
  getStyleProvider(): StyleProvider | null
  get(name: string): string
  injectPreviewStyles(): void
  getKatexCss(): string
  getPrismCss(): string
  getThemeCss(themeName: string): string
  getExportCss(): string
  getGithubMarkdownCss(): string
  getFooterHeaderCss(): string
}

declare const StyleRegistry: StyleRegistryApi

export declare const MUYA_REQUIRED_STYLES: readonly string[]
export declare const MUYA_PREVIEW_STYLES: readonly string[]
export declare const MUYA_EXPORT_STYLES: readonly string[]

export declare function injectStyleElement(
  id: string,
  cssText: string,
  media?: string
): HTMLStyleElement | null

export default StyleRegistry
