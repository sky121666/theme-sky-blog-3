function formatDateKey(year, month, day) {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function sanitizeScheduleUrl(raw) {
  const value = String(raw || '').trim();
  if (!value) return '/schedule-calendar';
  if ((value.startsWith('/') && !value.startsWith('//')) || /^https?:\/\//i.test(value)) {
    return value;
  }
  return '/schedule-calendar';
}

function renderCalendarMarkup(date, occupiedDates = null) {
  const now = date instanceof Date ? date : new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const today = now.getDate();
  const firstDay = new Date(year, month, 1);
  const offset = firstDay.getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const weekdays = ['日', '一', '二', '三', '四', '五', '六'];
  const cells = [];

  weekdays.forEach((day) => {
    cells.push(`<span class="desktop-widget-calendar-weekday">${day}</span>`);
  });

  for (let index = 0; index < offset; index += 1) {
    cells.push('<span class="desktop-widget-calendar-day is-empty"></span>');
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    const activeClass = day === today ? ' is-today' : '';
    const dateKey = formatDateKey(year, month, day);
    const scheduleInfo = occupiedDates && typeof occupiedDates === 'object' ? occupiedDates[dateKey] : null;
    const scheduleClass = scheduleInfo ? ' is-has-schedule' : '';
    const styleAttr = scheduleInfo?.color ? ` style="--cal-schedule-dot:${scheduleInfo.color}"` : '';
    cells.push(`<span class="desktop-widget-calendar-day${activeClass}${scheduleClass}"${styleAttr}>${day}</span>`);
  }

  return cells.join('');
}

function renderSchedulePill(schedule, scheduleUrl, escapeHtml) {
  if (!schedule) return '';
  const stateClass = schedule.busy ? 'is-busy' : 'is-free';
  const label = schedule.pillLabel || (schedule.busy ? (schedule.titles?.[0] || schedule.text || '日程进行中') : (schedule.text || '当前空闲'));
  return `<a class="wg-cal-schedule-link wg-cal-schedule-pill ${stateClass}" href="${escapeHtml(scheduleUrl)}" title="${escapeHtml(label)}"><span class="wg-cal-schedule-dot" aria-hidden="true"></span><span class="wg-cal-schedule-text">${escapeHtml(label)}</span></a>`;
}

export function renderClockWidget({ now }) {
  const hours = now.getHours();
  const minutes = now.getMinutes();
  const seconds = now.getSeconds();
  const elapsedSeconds = seconds + now.getMilliseconds() / 1000;
  const elapsedMinutes = minutes * 60 + elapsedSeconds;
  const elapsedHours = (hours % 12) * 3600 + elapsedMinutes;
  const hourAngle = (hours % 12) * 30 + elapsedMinutes / 120;
  const minuteAngle = minutes * 6 + elapsedSeconds * 0.1;
  const secondAngle = elapsedSeconds * 6;

  const hourNumbers = Array.from({ length: 12 }, (_, i) => {
    const num = i + 1;
    const angle = (num * 30 - 90) * (Math.PI / 180);
    const r = 40;
    const x = 50 + r * Math.cos(angle);
    const y = 50 + r * Math.sin(angle);
    return `<text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="central" class="desktop-widget-clock-number">${num}</text>`;
  }).join('');

  const ticks = Array.from({ length: 60 }, (_, i) => {
    const angle = (i * 6 - 90) * (Math.PI / 180);
    const isHour = i % 5 === 0;
    const r1 = isHour ? 44.5 : 46;
    const r2 = 48;
    const x1 = 50 + r1 * Math.cos(angle);
    const y1 = 50 + r1 * Math.sin(angle);
    const x2 = 50 + r2 * Math.cos(angle);
    const y2 = 50 + r2 * Math.sin(angle);
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="desktop-widget-clock-tick${isHour ? ' is-hour' : ''}"/>`;
  }).join('');

  return `
    <div class="desktop-widget-clock">
      <svg viewBox="0 0 100 100" class="desktop-widget-clock-face">
        <circle cx="50" cy="50" r="49" class="desktop-widget-clock-dial"/>
        ${ticks}
        ${hourNumbers}
        <line x1="50" y1="50" x2="50" y2="22" transform="rotate(${hourAngle} 50 50)" style="--desktop-clock-duration:43200s;--desktop-clock-delay:-${elapsedHours.toFixed(3)}s;--desktop-clock-angle:${hourAngle}deg" class="desktop-widget-clock-hand is-hour"/>
        <line x1="50" y1="50" x2="50" y2="14" transform="rotate(${minuteAngle} 50 50)" style="--desktop-clock-duration:3600s;--desktop-clock-delay:-${elapsedMinutes.toFixed(3)}s;--desktop-clock-angle:${minuteAngle}deg" class="desktop-widget-clock-hand is-minute"/>
        <line x1="50" y1="56" x2="50" y2="12" transform="rotate(${secondAngle} 50 50)" style="--desktop-clock-duration:60s;--desktop-clock-delay:-${elapsedSeconds.toFixed(3)}s;--desktop-clock-angle:${secondAngle}deg" class="desktop-widget-clock-hand is-second"/>
        <circle cx="50" cy="50" r="2.2" class="desktop-widget-clock-center"/>
      </svg>
    </div>
  `;
}

export function renderCalendarWidget({ now, escapeHtml, sources, scheduleData }, widget, options = {}) {
  const mini = widget?.size === 'small';
  const compact = widget?.size === 'medium';
  const isPreview = options.mode === 'preview' || options.preview === true;
  const previewClass = isPreview ? ' is-preview' : '';
  const monthShort = `${now.getMonth() + 1}月`;
  const yearStr = `${now.getFullYear()}年`;
  const weekday = now.toLocaleDateString('zh-CN', { weekday: 'long' });
  const day = now.toLocaleDateString('zh-CN', { day: 'numeric' });
  const dayNumber = String(day).replace(/[^\d]/g, '') || day;
  const schedule = !isPreview && sources?.scheduleAvailable === true
    ? (options.scheduleData ?? scheduleData ?? null)
    : null;
  const scheduleUrl = sanitizeScheduleUrl(sources?.scheduleUrl);
  const schedulePill = renderSchedulePill(schedule, scheduleUrl, escapeHtml);
  const scheduleHeaderLink = schedule
    ? `<a class="wg-cal-schedule-link wg-cal-schedule-header-link" href="${escapeHtml(scheduleUrl)}" aria-label="打开日程日历">日程</a>`
    : '';
  const occupiedDates = schedule?.occupiedDates || null;

  if (mini) {
    return `
      <div class="desktop-widget-calendar desktop-widget-calendar--mini${previewClass}${schedule ? ' has-schedule' : ''}">
        <div class="desktop-widget-calendar-weekday-label">${escapeHtml(weekday)}</div>
        <div class="desktop-widget-calendar-day-number">${escapeHtml(dayNumber)}</div>
        ${schedulePill}
      </div>
    `;
  }

  if (compact) {
    return `
      <div class="desktop-widget-calendar desktop-widget-calendar--compact${previewClass}${schedule ? ' has-schedule' : ''}">
        <div class="desktop-widget-calendar-left">
          <div class="desktop-widget-calendar-weekday-label">${escapeHtml(weekday)}</div>
          <div class="desktop-widget-calendar-day-number">${escapeHtml(dayNumber)}</div>
          ${schedulePill}
        </div>
        <div class="desktop-widget-calendar-right">
          <div class="desktop-widget-calendar-header">
            <span class="desktop-widget-calendar-header-month">${escapeHtml(monthShort)}</span>
            <span class="desktop-widget-calendar-header-year">${escapeHtml(yearStr)}</span>
            ${scheduleHeaderLink}
          </div>
          <div class="desktop-widget-calendar-grid">${renderCalendarMarkup(now, occupiedDates)}</div>
        </div>
      </div>
    `;
  }

  return `
    <div class="desktop-widget-calendar desktop-widget-calendar--large${previewClass}${schedule ? ' has-schedule' : ''}">
      <div class="desktop-widget-calendar-header">
        <span class="desktop-widget-calendar-header-month">${escapeHtml(monthShort)}</span>
        <span class="desktop-widget-calendar-header-year">${escapeHtml(yearStr)}</span>
        ${scheduleHeaderLink}
      </div>
      <div class="desktop-widget-calendar-grid is-large">${renderCalendarMarkup(now, occupiedDates)}</div>
    </div>
  `;
}
