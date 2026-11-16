/**
 * `new Worker` rejects a cross-origin URL. Same-origin URLs pass through.
 * Anything else is fetched and turned into a blob URL. The jupyterlite
 * worker bundles are self-contained, so the blob does not need imports
 * resolved against the original host.
 */
export async function sameOriginWorkerUrl(remoteUrl: string): Promise<string> {
  let pageOrigin = "";
  try {
    pageOrigin = globalThis.location?.origin ?? "";
  } catch {
    /* non-browser */
  }
  try {
    if (pageOrigin && new URL(remoteUrl, pageOrigin).origin === pageOrigin) {
      return remoteUrl;
    }
  } catch {
    /* relative or unparsable */
  }

  const response = await fetch(remoteUrl, { mode: "cors", credentials: "omit" });
  if (!response.ok) {
    throw new Error(`Kernel worker missing at ${remoteUrl} (HTTP ${response.status}).`);
  }
  const source = await response.text();
  return URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
}
