export const HEADER_MOBILE_BREAKPOINT = 640;

const HEADER_TIME_PRESETS = new Set([
  'time-only',
  'time-seconds',
  'date-time',
  'weekday-date-time',
  'month-day-weekday-time'
]);

export function parseBooleanData(value, fallback = false) {
  if (value === 'true')
    return true;
  if (value === 'false')
    return false;
  return fallback;
}

export function normalizeHourCycle(value) {
  return String(value) === '24' ? '24' : '12';
}

export function normalizeTimePreset(value, fallback = 'time-only') {
  return HEADER_TIME_PRESETS.has(value) ? value : fallback;
}

function formatDayPeriod(hours) {
  return hours < 12 ? '上午' : '下午';
}

export function formatHeaderTime(date, preset, hourCycle) {
  const now = date instanceof Date ? date : new Date();
  const month = now.getMonth() + 1;
  const day = now.getDate();
  const weekday = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][now.getDay()];
  const minutes = String(now.getMinutes()).padStart(2, '0');
  const seconds = String(now.getSeconds()).padStart(2, '0');
  const is24Hour = hourCycle === '24';
  const rawHours = now.getHours();
  const hourNumber = is24Hour ? rawHours : (rawHours % 12 || 12);
  const hourText = is24Hour ? String(hourNumber).padStart(2, '0') : String(hourNumber);
  const dayPeriod = is24Hour ? '' : `${formatDayPeriod(rawHours)} `;
  const timeText = `${dayPeriod}${hourText}:${minutes}`;
  const timeWithSecondsText = `${timeText}:${seconds}`;
  const dateText = `${month}月${day}日`;
  switch (preset) {
    case 'time-seconds':
      return timeWithSecondsText;
    case 'date-time':
      return `${dateText} ${timeText}`;
    case 'weekday-date-time':
      return `${weekday} ${dateText} ${timeText}`;
    case 'month-day-weekday-time':
      return `${dateText} ${weekday} ${timeText}`;
    case 'time-only':
    default:
      return timeText;
  }
}

export function getDesktopWidgetProtocol() {
  return window.__THEME_DESKTOP_PROTOCOL__?.widgets || window.__THEME_WIDGETS__ || {};
}

export function normalizeWeatherCityName(value) {
  return String(value || '').trim();
}

export function notificationWeatherEntryKey(cityName) {
  return normalizeWeatherCityName(cityName).toLowerCase();
}
