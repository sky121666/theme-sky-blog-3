// @ts-check
/**
 * schedule-calendar@3.6.0 桌面日历小组件数据加载器（仅在日历懒加载 chunk 内运行）
 * 5 分钟内存缓存 + 并发去重 + 超时静默降级，不进入 shell-core 静态闭包。
 */

export const SCHEDULE_CALENDAR_WEEKS_API = '/apis/api.schedule.calendar.sunny.dev/v1alpha1/weeks';
const CACHE_TTL_MS = 5 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 8000;
const SAFE_COLOR_RE = /^(?:#[0-9a-fA-F]{3,8}|rgba?\([0-9.,%\s]+\))$/;

/** @type {{ data: ReturnType<typeof normalizeScheduleWeekData> | null, expiresAt: number }} */
let cacheEntry = { data: null, expiresAt: 0 };
/** @type {Promise<ReturnType<typeof normalizeScheduleWeekData> | null> | null} */
let inflightPromise = null;

/**
 * @param {unknown} raw
 * @returns {string}
 */
function sanitizeScheduleColor(raw) {
  const value = String(raw || '').trim();
  return SAFE_COLOR_RE.test(value) ? value : '';
}

/**
 * 规范化 `GET /apis/api.schedule.calendar.sunny.dev/v1alpha1/weeks` 响应。
 * @param {any} raw
 */
export function normalizeScheduleWeekData(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const current = raw.summary?.current || raw.current;
  const hasDays = Array.isArray(raw.days);
  if (!current && !hasDays) return null;

  const busy = current?.busy === true;
  const titles = Array.isArray(current?.titles)
    ? current.titles.map((/** @type {unknown} */ item) => String(item || '').trim()).filter(Boolean)
    : [];
  const text = String(current?.text || '').trim() || (busy ? '日程进行中' : '当前空闲');
  const pillLabel = busy ? (titles[0] || text) : text;

  /** @type {Record<string, { count: number, color: string }>} */
  const occupiedDates = {};
  if (hasDays) {
    for (const day of raw.days) {
      const date = typeof day?.date === 'string' ? day.date.trim() : '';
      const occupied = Array.isArray(day?.occupied) ? day.occupied : [];
      if (!date || occupied.length === 0) continue;
      occupiedDates[date] = {
        count: occupied.length,
        color: sanitizeScheduleColor(occupied[0]?.color)
      };
    }
  }

  return {
    busy,
    text,
    titles,
    pillLabel,
    occupiedDates
  };
}

/**
 * 读取当前有效期内的内存缓存（不触发网络请求）。
 */
export function getCachedScheduleWeekData() {
  if (cacheEntry.data && Date.now() < cacheEntry.expiresAt) {
    return cacheEntry.data;
  }
  return null;
}

/**
 * 异步拉取本周日程摘要与占用日期（并发去重 + 超时静默降级）。
 * @param {{ fetchImpl?: typeof fetch, force?: boolean }} [options]
 */
export async function fetchScheduleWeekData(options = {}) {
  const { fetchImpl = globalThis.fetch, force = false } = options;
  if (!force) {
    const cached = getCachedScheduleWeekData();
    if (cached) return cached;
  }
  if (inflightPromise) return inflightPromise;
  if (typeof fetchImpl !== 'function') return null;

  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = globalThis.setTimeout(() => controller?.abort(), REQUEST_TIMEOUT_MS);

  inflightPromise = Promise.resolve()
    .then(() => fetchImpl(SCHEDULE_CALENDAR_WEEKS_API, {
      headers: { Accept: 'application/json' },
      signal: controller?.signal
    }))
    .then((response) => {
      if (!response?.ok) return null;
      return response.json();
    })
    .then((payload) => {
      const normalized = normalizeScheduleWeekData(payload);
      if (normalized) {
        cacheEntry = { data: normalized, expiresAt: Date.now() + CACHE_TTL_MS };
      }
      return normalized;
    })
    .catch(() => null)
    .finally(() => {
      globalThis.clearTimeout(timer);
      inflightPromise = null;
    });

  return inflightPromise;
}

/** 仅供测试重置缓存。 */
export function resetScheduleWeekCache() {
  cacheEntry = { data: null, expiresAt: 0 };
  inflightPromise = null;
}
