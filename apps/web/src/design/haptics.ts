/**
 * A short buzz under the finger when a timer starts or stops, so it is felt without looking. Only
 * where the browser can: Android phones and tablets. Safari on an iPhone or iPad has no way for a
 * web page to buzz, so there it does nothing.
 */
export function buzz(): void {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function')
    navigator.vibrate(12)
}
