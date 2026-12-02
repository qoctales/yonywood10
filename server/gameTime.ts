import { GAME_TIMEZONE } from '../src/config/gameConfig';

const dayFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: GAME_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
});

export function getGameDayKey(date: Date = new Date()): string {
  return dayFormatter.format(date); // YYYY-MM-DD in Africa/Porto-Novo (UTC+1)
}

export function getGameMonthKey(date: Date = new Date()): string {
  return getGameDayKey(date).slice(0, 7); // YYYY-MM
}

export function getNextMonthlyRefillIso(date: Date = new Date()): string {
  const dayKey = getGameDayKey(date);
  const [y, m] = dayKey.split('-').map((n) => parseInt(n, 10));
  const nextMonth = m === 12 ? 1 : m + 1;
  const nextYear = m === 12 ? y + 1 : y;
  return `${String(nextYear).padStart(4, '0')}-${String(nextMonth).padStart(2, '0')}-01`;
}

export function addHoursIso(date: Date, hours: number): string {
  return new Date(date.getTime() + hours * 3600 * 1000).toISOString();
}

export function addDaysIso(date: Date, days: number): string {
  return new Date(date.getTime() + days * 24 * 3600 * 1000).toISOString();
}

export function computeAgeYearsAtDate(birthDateIso: string, referenceDate: Date = new Date()): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDateIso.trim());
  if (!match) return null;
  const birthYear = Number(match[1]);
  const birthMonth = Number(match[2]);
  const birthDay = Number(match[3]);
  if (
    !Number.isInteger(birthYear) ||
    !Number.isInteger(birthMonth) ||
    !Number.isInteger(birthDay) ||
    birthMonth < 1 ||
    birthMonth > 12 ||
    birthDay < 1 ||
    birthDay > 31
  ) {
    return null;
  }

  // Validate calendar date strictly (e.g. reject 2005-02-31)
  const check = new Date(Date.UTC(birthYear, birthMonth - 1, birthDay));
  if (
    check.getUTCFullYear() !== birthYear ||
    check.getUTCMonth() + 1 !== birthMonth ||
    check.getUTCDate() !== birthDay
  ) {
    return null;
  }

  const refDayKey = getGameDayKey(referenceDate);
  const [refYear, refMonth, refDay] = refDayKey.split('-').map((n) => parseInt(n, 10));
  if (
    birthYear > refYear ||
    (birthYear === refYear && birthMonth > refMonth) ||
    (birthYear === refYear && birthMonth === refMonth && birthDay > refDay)
  ) {
    return null; // date in the future
  }

  let age = refYear - birthYear;
  if (refMonth < birthMonth || (refMonth === birthMonth && refDay < birthDay)) {
    age -= 1;
  }
  return age;
}
