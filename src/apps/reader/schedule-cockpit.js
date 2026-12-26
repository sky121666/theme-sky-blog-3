// @ts-check
/**
 * schedule-calendar Telemetry Cockpit × 24h Trace 时间轨道水合模块
 * 仅归属 reader App 按需 chunk，0 字节进入 shell-core 静态闭包。
 */

const MINUTES_PER_DAY = 1440;
const MIN_SPAN_WIDTH_PCT = 3.5;

/**
 * 解析 "HH:MM"（支持 "24:00" 与 "23:59"），非法返回 null。
 * @param {unknown} hhmm
 * @returns {number | null}
 */
export function parseClockMinutes(hhmm) {
  if (typeof hhmm !== 'string') return null;
  const match = hhmm.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return null;
  if (hours === 24 && minutes === 0) return MINUTES_PER_DAY;
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return hours * 60 + minutes;
}

/**
 * 按 [start, end] 计算 1440 分钟轨道上的横向百分比与防重叠泳道。
 * @param {Array<{ start?: string, end?: string }>} spans
 * @returns {Array<{ index: number, startMin: number, endMin: number, leftPct: number, widthPct: number, lane: number }>}
 */
export function computeSpanLayout(spans) {
  if (!Array.isArray(spans) || spans.length === 0) return [];

  /** @type {Array<{ index: number, startMin: number, endMin: number, leftPct: number, widthPct: number, visualEndPct: number }>} */
  const parsed = [];
  for (let index = 0; index < spans.length; index += 1) {
    const item = spans[index];
    const startMin = parseClockMinutes(item?.start);
    const rawEndMin = parseClockMinutes(item?.end);
    if (startMin === null) continue;
    const endMin = rawEndMin !== null && rawEndMin > startMin
      ? Math.min(MINUTES_PER_DAY, rawEndMin)
      : Math.min(MINUTES_PER_DAY, startMin + 30);

    const rawLeft = (startMin / MINUTES_PER_DAY) * 100;
    const rawWidth = ((endMin - startMin) / MINUTES_PER_DAY) * 100;
    const widthPct = Number(Math.min(100, Math.max(MIN_SPAN_WIDTH_PCT, rawWidth)).toFixed(3));
    const leftPct = Number(Math.max(0, Math.min(100 - widthPct, rawLeft)).toFixed(3));
    parsed.push({
      index,
      startMin,
      endMin,
      leftPct,
      widthPct,
      visualEndPct: leftPct + widthPct
    });
  }

  parsed.sort((a, b) => (a.startMin - b.startMin) || (b.endMin - a.endMin) || (a.index - b.index));

  /** @type {number[]} */
  const laneEnds = [];
  /** @type {Array<{ index: number, startMin: number, endMin: number, leftPct: number, widthPct: number, lane: number }>} */
  const positioned = [];

  for (const item of parsed) {
    let assignedLane = laneEnds.findIndex((endPct) => endPct <= item.leftPct + 0.05);
    if (assignedLane === -1) {
      assignedLane = laneEnds.length;
      laneEnds.push(item.visualEndPct);
    } else {
      laneEnds[assignedLane] = Math.max(laneEnds[assignedLane], item.visualEndPct);
    }
    positioned.push({
      index: item.index,
      startMin: item.startMin,
      endMin: item.endMin,
      leftPct: item.leftPct,
      widthPct: item.widthPct,
      lane: assignedLane
    });
  }

  positioned.sort((a, b) => a.index - b.index);
  return positioned;
}

/**
 * 合并单日区间并统计去重后的总占用分钟数。
 * @param {Array<{ start?: string, end?: string }>} spans
 * @returns {number}
 */
function sumMergedOccupiedMinutes(spans) {
  /** @type {Array<[number, number]>} */
  const intervals = [];
  for (const item of spans) {
    const startMin = parseClockMinutes(item?.start);
    const endMin = parseClockMinutes(item?.end);
    if (startMin === null || endMin === null || endMin <= startMin) continue;
    intervals.push([startMin, Math.min(MINUTES_PER_DAY, endMin)]);
  }
  if (intervals.length === 0) return 0;
  intervals.sort((a, b) => a[0] - b[0]);
  let total = 0;
  let [curStart, curEnd] = intervals[0];
  for (let i = 1; i < intervals.length; i += 1) {
    const [nextStart, nextEnd] = intervals[i];
    if (nextStart <= curEnd) {
      curEnd = Math.max(curEnd, nextEnd);
    } else {
      total += curEnd - curStart;
      curStart = nextStart;
      curEnd = nextEnd;
    }
  }
  total += curEnd - curStart;
  return Math.min(MINUTES_PER_DAY, total);
}

/**
 * 从 ISO 字符串（优先保持服务端墙钟时间）或当前时间解析 HH:MM 与轨道百分比。
 * @param {unknown} serverTime
 * @returns {{ nowPct: number, nowLabel: string }}
 */
function resolveNowCursor(serverTime) {
  if (typeof serverTime === 'string' && serverTime.trim()) {
    const match = serverTime.trim().match(/T(\d{2}):(\d{2})/);
    if (match) {
      const hours = Number(match[1]);
      const minutes = Number(match[2]);
      if (hours >= 0 && hours <= 23 && minutes >= 0 && minutes <= 59) {
        const total = hours * 60 + minutes;
        return {
          nowPct: Number(((total / MINUTES_PER_DAY) * 100).toFixed(3)),
          nowLabel: `${match[1]}:${match[2]}`
        };
      }
    }
  }
  const now = new Date();
  const hours = now.getHours();
  const minutes = now.getMinutes();
  const total = hours * 60 + minutes;
  return {
    nowPct: Number(((total / MINUTES_PER_DAY) * 100).toFixed(3)),
    nowLabel: `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
  };
}

/**
 * 汇总本周遥测指标：总日程数、总占用分钟、空闲可用率、每日密度与 NOW 游标。
 * @param {Array<Array<{ start?: string, end?: string }> | { occupied?: Array<{ start?: string, end?: string }>, spans?: Array<{ start?: string, end?: string }> }>} daysSpans
 * @param {string} [serverTime]
 */
export function computeCockpitMetrics(daysSpans, serverTime = '') {
  const list = Array.isArray(daysSpans) ? daysSpans : [];
  const dayCount = Math.max(1, list.length || 7);
  let eventCount = 0;
  let occupiedMinutes = 0;
  /** @type {number[]} */
  const dailyCounts = [];

  for (const entry of list) {
    const spans = Array.isArray(entry)
      ? entry
      : (Array.isArray(entry?.occupied) ? entry.occupied : (Array.isArray(entry?.spans) ? entry.spans : []));
    eventCount += spans.length;
    dailyCounts.push(spans.length);
    occupiedMinutes += sumMergedOccupiedMinutes(spans);
  }

  const totalMinutes = dayCount * MINUTES_PER_DAY;
  const freePct = Math.max(0, Math.min(100, Math.round(((totalMinutes - occupiedMinutes) / totalMinutes) * 100)));
  const { nowPct, nowLabel } = resolveNowCursor(serverTime);

  return {
    eventCount,
    occupiedMinutes,
    freePct,
    dailyCounts,
    nowPct,
    nowLabel
  };
}

/**
 * 水合日程遥测控制舱与 24h Trace 时间轨道（幂等，兼容首屏与 Swup 4 切周）。
 * @param {ParentNode | null} [root]
 */
export function hydrateScheduleCockpit(root = typeof document !== 'undefined' ? document : null) {
  if (!root || typeof root.querySelector !== 'function') return null;

  const rootEl = /** @type {Element} */ (root);
  const cockpit = /** @type {HTMLElement | null} */ (
    typeof rootEl.matches === 'function' && rootEl.matches('[data-schedule-cockpit]')
      ? rootEl
      : root.querySelector('[data-schedule-cockpit]')
  );
  if (!cockpit) return null;

  const scope = /** @type {ParentNode} */ (
    cockpit.closest?.('.schedule-page, .schedule-cockpit, [data-app-root]') || root
  );
  const rows = Array.from(cockpit.querySelectorAll('[data-sc-day-row]'));
  /** @type {Array<Array<{ start: string, end: string }>>} */
  const daysSpans = [];

  for (const row of rows) {
    const spanNodes = /** @type {HTMLElement[]} */ (Array.from(row.querySelectorAll('[data-sc-span]')));
    const rawSpans = spanNodes.map((node) => ({
      start: node.dataset?.start || node.getAttribute('data-start') || '',
      end: node.dataset?.end || node.getAttribute('data-end') || ''
    }));
    daysSpans.push(rawSpans);

    const layout = computeSpanLayout(rawSpans);
    let maxLane = 0;
    for (const item of layout) {
      const node = spanNodes[item.index];
      if (!node) continue;
      if (item.lane > maxLane) maxLane = item.lane;
      node.style.left = `${item.leftPct}%`;
      node.style.width = `${item.widthPct}%`;
      node.style.setProperty('--sc-lane', String(item.lane));
      node.dataset.scLane = String(item.lane);
      node.dataset.scPositioned = 'true';
    }

    const track = /** @type {HTMLElement | null} */ (row.querySelector('.sky-trace-track'));
    if (track) {
      track.style.setProperty('--sc-lanes', String(maxLane + 1));
    }
  }

  const metrics = computeCockpitMetrics(daysSpans, cockpit.dataset?.serverTime || cockpit.getAttribute('data-server-time') || '');

  const nowCursors = /** @type {HTMLElement[]} */ (Array.from(cockpit.querySelectorAll('[data-sc-now-cursor]')));
  for (const cursor of nowCursors) {
    cursor.style.left = `${metrics.nowPct}%`;
    cursor.hidden = false;
    cursor.dataset.scNowLabel = metrics.nowLabel;
    const labelEl = cursor.querySelector('[data-sc-now-label], .sky-trace-now-label');
    if (labelEl) {
      labelEl.textContent = metrics.nowLabel;
    }
  }

  const donutRing = scope.querySelector('[data-sc-donut-ring]');
  if (donutRing) {
    const radius = Number(donutRing.getAttribute('r')) || 15;
    const circumference = 2 * Math.PI * radius;
    const offset = circumference * (1 - metrics.freePct / 100);
    donutRing.setAttribute('stroke-dasharray', circumference.toFixed(2));
    donutRing.setAttribute('stroke-dashoffset', offset.toFixed(2));
  }

  const donutValue = scope.querySelector('[data-sc-donut-value]');
  if (donutValue) {
    donutValue.textContent = `${metrics.freePct}%`;
  }

  const eventCountEl = scope.querySelector('[data-sc-event-count]');
  if (eventCountEl) {
    eventCountEl.textContent = String(metrics.eventCount);
  }

  const sparkbars = /** @type {HTMLElement[]} */ (Array.from(scope.querySelectorAll('[data-sc-sparkbar]')));
  const maxCount = Math.max(1, ...metrics.dailyCounts);
  sparkbars.forEach((bar, index) => {
    const count = metrics.dailyCounts[index] ?? 0;
    const heightPct = count > 0 ? Math.max(24, Math.round((count / maxCount) * 100)) : 16;
    bar.dataset.count = String(count);
    bar.style.height = `${heightPct}%`;
  });

  cockpit.dataset.scHydrated = 'true';
  return metrics;
}
