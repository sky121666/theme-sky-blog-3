import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { renderCalendarWidget } from '../src/widgets/shared/clock-calendar.js';
import { normalizeScheduleWeekData } from '../src/widgets/system/calendar/data.js';
import { normalizeDesktopWidgetSources } from '../src/shell/desktop-shell/runtime/widgets/protocol.js';
import {
  computeCockpitMetrics,
  computeSpanLayout,
  parseClockMinutes
} from '../src/apps/reader/schedule-cockpit.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const escapeHtml = (value) => String(value ?? '')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&#39;');

test('schedule-calendar.html and schedule-calendar-card.html satisfy template contracts without Java reflection', () => {
  const pageHtml = read('templates/schedule-calendar.html');
  const cardHtml = read('templates/schedule-calendar-card.html');

  assert.match(pageHtml, /plugin-contract:\s*schedule-calendar;\s*surface:\s*schedule-page;\s*contract-version:\s*3\.6\.0;/);
  assert.match(pageHtml, /th:replace="~\{modules\/shell\/layout :: html\(/, 'schedule-calendar.html must reuse modules/shell/layout :: html');
  assert.match(pageHtml, /windowVariant\s*=\s*'browser'/, 'schedule-calendar.html must render inside the macOS browser window');
  assert.match(pageHtml, /schedule-calendar\.ics[^>]*data-no-swup|data-no-swup[^>]*schedule-calendar\.ics/, 'schedule-calendar.ics download link must carry data-no-swup');
  for (const token of ['weekStart', 'weekEnd', 'previousWeekStart', 'nextWeekStart', 'occupied', 'free', '/schedule-calendar.ics']) {
    assert.ok(pageHtml.includes(token), `schedule-calendar.html missing contract token: ${token}`);
  }
  for (const hudAttr of ['data-schedule-cockpit', 'data-sc-donut-ring', 'data-sc-donut-value', 'data-sc-event-count', 'data-sc-sparkbar', 'data-sc-now-cursor', 'data-sc-span']) {
    assert.ok(pageHtml.includes(hudAttr), `schedule-calendar.html missing Telemetry HUD hook: ${hudAttr}`);
  }
  assert.match(pageHtml, /scheduleViewStyle\s*=\s*\$\{theme\.config\.plugins\?\.schedule\?\.view_style\s*==\s*'calendar'\s*\?\s*'calendar'\s*:\s*'cockpit'\}/, 'schedule-calendar.html must resolve dual view_style (cockpit default / calendar)');
  assert.match(pageHtml, /data-schedule-view-style\s*=\s*\$\{scheduleViewStyle\}/, 'schedule-calendar.html must expose data-schedule-view-style attribute');
  assert.match(pageHtml, /class="sky-trace-board"[\s\S]*?th:if="\$\{scheduleViewStyle == 'cockpit'/, 'cockpit view must render .sky-trace-board when scheduleViewStyle == cockpit');
  assert.match(pageHtml, /class="sky-cal7-board"[\s\S]*?th:if="\$\{scheduleViewStyle == 'calendar'/, 'calendar view must render .sky-cal7-board when scheduleViewStyle == calendar');

  assert.match(cardHtml, /plugin-contract:\s*schedule-calendar;\s*surface:\s*schedule-card;\s*contract-version:\s*3\.6\.0;/);
  assert.match(cardHtml, /class="[^"]*\bschedule-card\b/, 'schedule-calendar-card.html must keep .schedule-card root for iframe height auto-resize');
  for (const token of ['title', 'color', 'summary', 'nextOccurrenceLabel', 'sourceLabel', 'location', 'description']) {
    assert.ok(cardHtml.includes(token), `schedule-calendar-card.html missing contract variable: ${token}`);
  }
  assert.match(cardHtml, /window\.parent|MutationObserver/, 'schedule-calendar-card.html must sync parent theme/dark mode');

  for (const [name, html] of [['schedule-calendar.html', pageHtml], ['schedule-calendar-card.html', cardHtml]]) {
    assert.doesNotMatch(html, /\bT\s*\([^)]+\)\s*\.|\.\s*class\b|\bgetClass\s*\(|\bClass\s*\.\s*forName\b/, `${name} must avoid Java reflection`);
  }
});

test('resolve.html guards schedule-calendar availability without calling scheduleCalendarFinder on home SSR', () => {
  const resolveHtml = read('templates/modules/config/resolve.html');
  assert.match(resolveHtml, /scheduleWidgetIntegration\s*=\s*\$\{v1Plugins\?\.schedule\?\.widget_integration\s*!=\s*false\}/, 'resolve.html must read plugins.schedule.widget_integration with default true');
  assert.match(resolveHtml, /widgetsScheduleAvailable\s*=\s*\$\{widgetsEnabled\s+and\s+scheduleWidgetIntegration\s+and\s+pluginFinder\.available\('schedule-calendar'\)\}/, 'resolve.html must gate widgetsScheduleAvailable on widgetsEnabled, scheduleWidgetIntegration, and pluginFinder.available');
  assert.doesNotMatch(resolveHtml, /scheduleCalendarFinder/, 'resolve.html must not query scheduleCalendarFinder during home SSR');

  const normalized = normalizeDesktopWidgetSources({ scheduleAvailable: true, scheduleUrl: '/schedule-calendar' });
  assert.equal(normalized.scheduleAvailable, true);
  assert.equal(normalized.scheduleUrl, '/schedule-calendar');

  const disabled = normalizeDesktopWidgetSources({});
  assert.equal(disabled.scheduleAvailable, false);
  assert.equal(disabled.scheduleUrl, '/schedule-calendar');
});

test('renderCalendarWidget falls back to pure system calendar when scheduleAvailable is false or preview mode', () => {
  const now = new Date('2026-12-25T10:00:00Z');
  const htmlDisabled = renderCalendarWidget(
    { now, escapeHtml, sources: { scheduleAvailable: false, scheduleUrl: '/schedule-calendar' } },
    { size: 'medium' }
  );
  assert.doesNotMatch(htmlDisabled, /wg-cal-schedule-pill|is-has-schedule|\/schedule-calendar/);

  const scheduleData = normalizeScheduleWeekData({
    summary: { current: { busy: true, text: '忙碌中', titles: ['产品评审'] } },
    days: [{ date: '2026-12-25', occupied: [{ title: '产品评审', color: '#ef4444' }] }]
  });
  const htmlPreview = renderCalendarWidget(
    { now, escapeHtml, sources: { scheduleAvailable: true, scheduleUrl: '/schedule-calendar' }, scheduleData },
    { size: 'medium' },
    { mode: 'preview' }
  );
  assert.doesNotMatch(htmlPreview, /wg-cal-schedule-pill|is-has-schedule/);
});

test('renderCalendarWidget renders free and busy schedule pills, occupied date dots, and schedule link', () => {
  const now = new Date('2026-12-25T10:00:00Z');
  const freeData = normalizeScheduleWeekData({
    summary: { current: { busy: false, text: '当前空闲', titles: [] } },
    days: [{ date: '2026-12-25', occupied: [] }]
  });
  const smallFree = renderCalendarWidget(
    { now, escapeHtml, sources: { scheduleAvailable: true, scheduleUrl: '/schedule-calendar' }, scheduleData: freeData },
    { size: 'small' }
  );
  assert.match(smallFree, /wg-cal-schedule-pill/);
  assert.match(smallFree, /\bis-free\b/);
  assert.match(smallFree, /当前空闲/);
  assert.match(smallFree, /href="\/schedule-calendar"/);

  const busyData = normalizeScheduleWeekData({
    summary: { current: { busy: true, text: '忙碌中', titles: ['周会'] } },
    days: [
      { date: '2026-12-25', occupied: [{ title: '周会', color: '#ef4444' }] },
      { date: '2026-12-26', occupied: [{ title: '发布', color: 'javascript:alert(1)' }] }
    ]
  });
  assert.equal(busyData?.occupiedDates['2026-12-25']?.color, '#ef4444');
  assert.notEqual(busyData?.occupiedDates['2026-12-26']?.color, 'javascript:alert(1)');

  const mediumBusy = renderCalendarWidget(
    { now, escapeHtml, sources: { scheduleAvailable: true, scheduleUrl: '/schedule-calendar' }, scheduleData: busyData },
    { size: 'medium' }
  );
  assert.match(mediumBusy, /wg-cal-schedule-pill/);
  assert.match(mediumBusy, /\bis-busy\b/);
  assert.match(mediumBusy, /周会/);
  assert.match(mediumBusy, /is-has-schedule/);
  assert.match(mediumBusy, /--cal-schedule-dot:#ef4444/);
  assert.match(mediumBusy, /href="\/schedule-calendar"/);
});

test('schedule-cockpit pure helpers compute 24h span positions, overlap lanes, free ratio, and NOW cursor', () => {
  assert.equal(parseClockMinutes('00:00'), 0);
  assert.equal(parseClockMinutes('12:30'), 750);
  assert.equal(parseClockMinutes('24:00'), 1440);
  assert.equal(parseClockMinutes('25:00'), null);
  assert.equal(parseClockMinutes('invalid'), null);

  const layout = computeSpanLayout([
    { start: '09:00', end: '11:00' },
    { start: '10:00', end: '12:00' },
    { start: '14:00', end: '14:10' },
    { start: '23:55', end: '24:00' }
  ]);
  assert.equal(layout.length, 4);
  assert.equal(layout[0].lane, 0);
  assert.equal(layout[1].lane, 1, 'overlapping spans must be assigned separate lanes');
  assert.ok(Math.abs(layout[0].leftPct - (540 / 1440) * 100) < 0.01);
  assert.ok(Math.abs(layout[0].widthPct - (120 / 1440) * 100) < 0.01);
  assert.ok(layout[2].widthPct >= 3.5, 'very short spans must keep minimum 3.5% visual width');
  assert.ok(layout[3].leftPct + layout[3].widthPct <= 100.01, 'late spans must stay within 100% track width');

  const metrics = computeCockpitMetrics(
    [
      [{ start: '09:00', end: '11:00' }, { start: '10:00', end: '12:00' }],
      [],
      [{ start: '15:00', end: '16:00' }],
      [],
      [],
      [],
      []
    ],
    '2026-12-25T12:00:00+08:00'
  );
  assert.equal(metrics.eventCount, 3);
  assert.equal(metrics.occupiedMinutes, 240, 'overlapping intervals on day 0 (09:00-12:00 = 180m) + day 2 (60m) = 240m');
  assert.equal(metrics.freePct, Math.round(((7 * 1440 - 240) / (7 * 1440)) * 100));
  assert.deepEqual(metrics.dailyCounts, [2, 0, 1, 0, 0, 0, 0]);
  assert.ok(Math.abs(metrics.nowPct - 50) < 0.01);
  assert.equal(metrics.nowLabel, '12:00');
});
