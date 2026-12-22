const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function calendarDateText(iso: string): string {
  const date = new Date(iso);
  const monthDay = `${MONTHS[date.getMonth()]} ${date.getDate()}`;
  const year = date.getFullYear();
  return year === new Date().getFullYear() ? monthDay : `${monthDay}, ${year}`;
}
