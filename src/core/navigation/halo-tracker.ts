export interface HaloTrackerConfig {
  group: string;
  plural: string;
  name: string;
  hostUrl: string;
  autoTrack: boolean;
  doNotTrack: boolean;
  domains: string[];
  src: string;
}

export interface SendHaloTrackerOptions {
  url?: string;
  referrer?: string;
  win?: any;
  fetchImpl?: typeof fetch;
}

const TRACKER_SCRIPT_SELECTOR = 'script[src*="/halo-tracker.js"]';
const TRACKER_COUNTER_PATH = '/apis/api.halo.run/v1alpha1/trackers/counter';

export function readHaloTrackerConfig(doc: Document | null | undefined): HaloTrackerConfig | null {
  const script = doc?.querySelector?.<HTMLScriptElement>(TRACKER_SCRIPT_SELECTOR);
  if (!script) return null;
  const plural = (script.getAttribute('data-plural') || '').trim();
  const name = (script.getAttribute('data-name') || '').trim();
  if (!plural || !name) return null;
  const rawDomains = (script.getAttribute('data-domains') || '').trim();
  return {
    group: (script.getAttribute('data-group') || '').trim(),
    plural,
    name,
    hostUrl: (script.getAttribute('data-host-url') || '').trim(),
    autoTrack: (script.getAttribute('data-auto-track') || '').trim().toLowerCase() !== 'false',
    doNotTrack: (script.getAttribute('data-do-not-track') || '').trim().toLowerCase() === 'true',
    domains: rawDomains ? rawDomains.split(',').map((d) => d.trim().toLowerCase()).filter(Boolean) : [],
    src: (script.getAttribute('src') || '').trim(),
  };
}

export function disarmHaloTrackerHistoryHijack(win: any = typeof window !== 'undefined' ? window : undefined): boolean {
  if (!win?.haloTracker || !win.history) return false;
  let disarmed = false;
  for (const method of ['pushState', 'replaceState'] as const) {
    if (Object.prototype.hasOwnProperty.call(win.history, method)) {
      try {
        delete win.history[method];
        disarmed = true;
      } catch { /* ignore non-configurable host history */ }
    }
  }
  return disarmed;
}

function isTrackerDisabledByStorage(win: any): boolean {
  try {
    const val = win?.localStorage?.getItem?.('haloTracker.disabled');
    return val === '1' || val === 'true';
  } catch {
    return false;
  }
}

function isDoNotTrackEnabled(win: any): boolean {
  const nav = win?.navigator;
  const flag = win?.doNotTrack ?? nav?.doNotTrack ?? nav?.msDoNotTrack;
  return flag === '1' || flag === 1 || flag === 'yes';
}

function resolveTrackerBaseUrl(config: HaloTrackerConfig): string {
  if (config.hostUrl) return config.hostUrl.replace(/\/+$/, '');
  if (/^https?:\/\//i.test(config.src)) {
    try {
      return new URL(config.src).origin;
    } catch { /* fallback to relative */ }
  }
  return '';
}

export function sendHaloTrackerCounter(
  config: HaloTrackerConfig | null | undefined,
  options: SendHaloTrackerOptions = {}
): boolean {
  if (!config || !config.plural || !config.name || !config.autoTrack) return false;
  const win = options.win ?? (typeof window !== 'undefined' ? window : undefined);
  if (isTrackerDisabledByStorage(win)) return false;
  if (config.doNotTrack && isDoNotTrackEnabled(win)) return false;

  const hostname = String(win?.location?.hostname || '').toLowerCase();
  if (config.domains.length > 0 && (!hostname || !config.domains.includes(hostname))) return false;

  const fetchFn = options.fetchImpl ?? (typeof win?.fetch === 'function' ? win.fetch.bind(win) : undefined);
  if (typeof fetchFn !== 'function') return false;

  const url = options.url ?? `${win?.location?.pathname || '/'}${win?.location?.search || ''}`;
  const payload = {
    group: config.group,
    plural: config.plural,
    name: config.name,
    hostname: win?.location?.hostname || '',
    screen: win?.screen ? `${win.screen.width}x${win.screen.height}` : '',
    language: win?.navigator?.language || '',
    url,
    referrer: options.referrer ?? '',
  };

  try {
    const req = fetchFn(`${resolveTrackerBaseUrl(config)}${TRACKER_COUNTER_PATH}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    });
    if (req && typeof req.catch === 'function') req.catch(() => {});
    return true;
  } catch {
    return false;
  }
}

export function bootstrapInitialHaloTracker(
  doc: Document | null | undefined = typeof document !== 'undefined' ? document : undefined,
  win: any = typeof window !== 'undefined' ? window : undefined,
  fetchImpl?: typeof fetch
): { sent: boolean; disarmed: boolean } {
  if (win?.haloTracker) {
    return { sent: false, disarmed: disarmHaloTrackerHistoryHijack(win) };
  }
  const script = doc?.querySelector?.<HTMLScriptElement>(TRACKER_SCRIPT_SELECTOR);
  if (!script) return { sent: false, disarmed: false };

  const config = readHaloTrackerConfig(doc);
  script.setAttribute('data-auto-track', 'false');
  if (!config) return { sent: false, disarmed: false };

  const sent = sendHaloTrackerCounter(config, {
    url: `${win?.location?.pathname || '/'}${win?.location?.search || ''}`,
    referrer: doc?.referrer || '',
    win,
    fetchImpl,
  });
  return { sent, disarmed: false };
}
