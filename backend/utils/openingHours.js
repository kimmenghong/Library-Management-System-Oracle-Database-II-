const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const DEFAULT_WEEKLY_HOURS = Object.fromEntries(DAYS.map((day, index) => [day, {
  is_open: index < 5,
  open_time: '08:00',
  close_time: '20:00',
}]));

function normalizeSchedule(value) {
  let source = value;
  if (typeof source === 'string') {
    try { source = JSON.parse(source); } catch (error) { source = null; }
  }
  const schedule = {};
  for (const day of DAYS) {
    const input = source && source[day] || DEFAULT_WEEKLY_HOURS[day];
    const openTime = String(input.open_time || '');
    const closeTime = String(input.close_time || '');
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(openTime) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(closeTime)) {
      throw new Error(`Opening and closing times for ${day} must use HH:MM.`);
    }
    if (input.is_open && openTime >= closeTime) throw new Error(`Closing time must be later than opening time for ${day}.`);
    const isOpen = input.is_open === true || input.is_open === 1 || input.is_open === 'true';
    schedule[day] = { is_open: isOpen, open_time: openTime, close_time: closeTime };
  }
  return schedule;
}

function getCambodiaDateTime(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Phnom_Penh', year: 'numeric', month: '2-digit', day: '2-digit',
    weekday: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return { date: `${values.year}-${values.month}-${values.day}`, day: values.weekday, minutes: Number(values.hour) * 60 + Number(values.minute) };
}

function formatDisplayTime(value) {
  const [hours, minutes] = String(value || '').split(':').map(Number);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return String(value || '');
  const period = hours < 12 ? 'AM' : 'PM';
  return `${hours % 12 || 12}:${String(minutes).padStart(2, '0')} ${period}`;
}

function getPublicOpeningStatus(scheduleInput, holidays = [], now = new Date()) {
  const schedule = normalizeSchedule(scheduleInput);
  const local = getCambodiaDateTime(now);
  const holidayDates = new Set(holidays.map(item => item.holiday_date));
  const todayHoliday = holidays.find(item => item.holiday_date === local.date);
  if (todayHoliday) {
    const nextOpening = findNextOpening(schedule, holidayDates, local, 1);
    return {
      is_open_now: false,
      is_holiday: true,
      status: 'Closed Today',
      announcement: `Closed for ${todayHoliday.holiday_name}`,
      message: [todayHoliday.description, nextOpening?.message].filter(Boolean).join(' '),
      reason: todayHoliday.holiday_name,
      next_opening: nextOpening?.value || null,
    };
  }
  const today = schedule[local.day];
  if (!today.is_open) {
    const nextOpening = findNextOpening(schedule, holidayDates, local, 1);
    return {
      is_open_now: false,
      is_holiday: false,
      status: 'Closed Today',
      announcement: ['Saturday', 'Sunday'].includes(local.day) ? 'Weekend closure' : 'Closed today',
      message: nextOpening?.message || 'The library is closed today.',
      reason: null,
      next_opening: nextOpening?.value || null,
    };
  }
  const [openHour, openMinute] = today.open_time.split(':').map(Number);
  const [closeHour, closeMinute] = today.close_time.split(':').map(Number);
  const openAt = openHour * 60 + openMinute;
  const closeAt = closeHour * 60 + closeMinute;
  if (local.minutes >= openAt && local.minutes < closeAt) {
    return { is_open_now: true, is_holiday: false, status: 'Open Now', announcement: 'Library is open', message: `Open until ${formatDisplayTime(today.close_time)}.`, reason: null, next_opening: null };
  }
  if (local.minutes < openAt) return {
    is_open_now: false, is_holiday: false, status: 'Closed Now', announcement: 'Opens later today',
    message: `Opens today at ${formatDisplayTime(today.open_time)}.`, reason: null,
    next_opening: { date: local.date, day: local.day, time: today.open_time },
  };

  const nextOpening = findNextOpening(schedule, holidayDates, local, 1);
  return {
    is_open_now: false, is_holiday: false, status: 'Closed Now', announcement: 'Outside opening hours',
    message: nextOpening?.message || 'The library is currently closed.', reason: null,
    next_opening: nextOpening?.value || null,
  };
}

function findNextOpening(schedule, holidayDates, local, firstOffset) {
  const dayIndex = DAYS.indexOf(local.day);
  const baseDate = new Date(`${local.date}T00:00:00Z`);
  for (let offset = firstOffset; offset <= 366; offset += 1) {
    const date = new Date(baseDate);
    date.setUTCDate(date.getUTCDate() + offset);
    const dateString = date.toISOString().slice(0, 10);
    const day = DAYS[(dayIndex + offset) % DAYS.length];
    const rule = schedule[day];
    if (!rule?.is_open || holidayDates.has(dateString)) continue;
    const dateLabel = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Phnom_Penh', weekday: 'long', day: 'numeric', month: 'long',
    }).format(new Date(`${dateString}T12:00:00+07:00`));
    return {
      value: { date: dateString, day, time: rule.open_time },
      message: `Next opening: ${dateLabel} at ${formatDisplayTime(rule.open_time)}.`,
    };
  }
  return null;
}

module.exports = { DAYS, DEFAULT_WEEKLY_HOURS, normalizeSchedule, getCambodiaDateTime, formatDisplayTime, getPublicOpeningStatus, findNextOpening };
