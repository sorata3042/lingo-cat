/** Asks the service worker to store photos for offline use. Does nothing where no worker runs, such as in dev. */
export async function keepPhotosOffline(urls: readonly string[]): Promise<void> {
    const registration = await navigator.serviceWorker?.ready;
    registration?.active?.postMessage({ type: 'keep-photos', urls });
}
