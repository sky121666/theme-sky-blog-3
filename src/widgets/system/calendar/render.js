/* @halo-contract plugin=schedule-calendar surface=rest-api,availability-guard contract=3.6.0 */
import { renderCalendarWidget } from '../../shared/clock-calendar.js';
import { fetchScheduleWeekData, getCachedScheduleWeekData } from './data.js';

export function renderWidget(context, widget, options = {}) {
  const isPreview = options.mode === 'preview' || options.preview === true;
  let scheduleData = options.scheduleData ?? context?.scheduleData ?? null;

  if (!scheduleData && !isPreview && context?.sources?.scheduleAvailable === true) {
    scheduleData = getCachedScheduleWeekData();
    if (!scheduleData) {
      void fetchScheduleWeekData().then((data) => {
        if (data) context?.notifyDataChanged?.();
      });
    }
  }

  return renderCalendarWidget({ ...context, scheduleData }, widget, options);
}
