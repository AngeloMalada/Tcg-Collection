import 'server-only'
import { LATEST_RELEASE } from './android'

type Release = { tag_name: string; assets: { name: string; size: number; browser_download_url: string }[] }

/** The newest Android app. When GitHub cannot be reached, the link leads to its page about it instead. */
export async function latestApk(): Promise<{ url: string; version?: string; megabytes?: number }> {
  try {
    const res = await fetch('https://api.github.com/repos/AngeloMalada/Tcg-Collection/releases/latest', {
      headers: { Accept: 'application/vnd.github+json' },
      signal: AbortSignal.timeout(3000),
      next: { revalidate: 600 }, // GitHub allows 60 requests an hour
    })
    if (!res.ok) throw new Error(`GitHub answered ${res.status}`)
    const release = (await res.json()) as Release
    const apk = release.assets.find(({ name }) => name.endsWith('.apk'))
    if (!apk) throw new Error(`${release.tag_name} has no APK`)
    return {
      url: apk.browser_download_url,
      version: release.tag_name.replace(/^v/, ''),
      megabytes: Math.round(apk.size / 1e6),
    }
  } catch (err) {
    console.error(err)
    return latestApkByAddress().catch(() => ({ url: LATEST_RELEASE }))
  }
}

/** That limit is per IP address, and Vercel's are shared. This has none, but relies on how the release workflow names the APK. */
async function latestApkByAddress() {
  const res = await fetch(LATEST_RELEASE, { method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(3000) })
  const [, tag] = res.headers.get('location')?.match(/\/releases\/tag\/(v[\d.]+)$/) ?? []
  if (!tag) throw new Error('GitHub did not name the latest release')
  return {
    url: LATEST_RELEASE.replace('/latest', `/download/${tag}/TCG-Collection-Tracker-${tag}.apk`),
    version: tag.slice(1),
  }
}
