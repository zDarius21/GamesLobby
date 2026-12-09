/** Confronto tra la versione dell'app e quella delle release su GitHub. */

export const RELEASES_REPO = 'zDarius21/GamesLobby';
export const LATEST_RELEASE_API = `https://api.github.com/repos/${RELEASES_REPO}/releases/latest`;

/** "v9.1" → [9, 1], "9.0.0" → [9, 0, 0], "v10.2-beta" → [10, 2]. Restituisce null se non è una versione. */
export function parseVersion(v: string): number[] | null {
  const m = v.trim().replace(/^v/i, '').match(/^\d+(\.\d+)*/);
  return m ? m[0].split('.').map(Number) : null;
}

/** >0 se a è più recente di b, <0 se più vecchia, 0 se uguale. Le parti mancanti valgono 0 ("9.0" = "9.0.0"). */
export function compareVersions(a: string, b: string): number {
  const pa = parseVersion(a) ?? [];
  const pb = parseVersion(b) ?? [];
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

export interface ReleaseInfo {
  tag: string;
  name: string;
  /** Pagina della release su GitHub. */
  pageUrl: string;
  /** Link diretto all'APK, se allegato alla release. */
  apkUrl: string | null;
  /** Dimensione dell'APK in byte (0 se non nota). */
  apkSize: number;
  notes: string;
}

/** Ogni quanto si può richiedere l'ultima release (l'API di GitHub senza login concede 60 richieste l'ora per IP). */
export const CHECK_EVERY_MS = 30 * 60 * 1000;

/** Va richiesta di nuovo l'ultima release? Sì se non c'è una risposta o se è più vecchia di `CHECK_EVERY_MS`. */
export function needsCheck(lastCheckAt: number | null, now: number): boolean {
  return lastCheckAt === null || now - lastCheckAt >= CHECK_EVERY_MS;
}

/** Estrae i campi utili dalla risposta di GitHub (`/releases/latest`). */
export function parseRelease(json: unknown): ReleaseInfo | null {
  if (!json || typeof json !== 'object') return null;
  const r = json as {
    tag_name?: unknown;
    name?: unknown;
    html_url?: unknown;
    body?: unknown;
    assets?: { name?: unknown; browser_download_url?: unknown; size?: unknown }[];
  };
  if (typeof r.tag_name !== 'string' || typeof r.html_url !== 'string' || !parseVersion(r.tag_name)) return null;
  const apk = Array.isArray(r.assets)
    ? r.assets.find((a) => typeof a.name === 'string' && a.name.toLowerCase().endsWith('.apk'))
    : undefined;
  return {
    tag: r.tag_name,
    name: typeof r.name === 'string' && r.name.trim() ? r.name.trim() : r.tag_name,
    pageUrl: r.html_url,
    apkUrl: typeof apk?.browser_download_url === 'string' ? apk.browser_download_url : null,
    apkSize: typeof apk?.size === 'number' ? apk.size : 0,
    notes: typeof r.body === 'string' ? r.body.trim() : '',
  };
}
