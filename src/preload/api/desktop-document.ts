// Opaque documents and Chromium error pages do not pass through the main-frame request gate.
export function assertDesktopDocument(): void {
  if (
    process.isMainFrame === false ||
    (window.location && !['file:', 'http:', 'https:'].includes(window.location.protocol))
  ) {
    throw new Error('Refusing desktop access for this document.')
  }
}
