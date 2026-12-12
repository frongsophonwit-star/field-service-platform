export function formatThaiNumber(value: unknown): string {
  return (Number(value) || 0).toLocaleString('th-TH');
}

export function formatThaiBaht(value: unknown): string {
  return `฿${(Number(value) || 0).toLocaleString('th-TH')}`;
}

export function formatThaiDateTime(value?: string | null): string {
  if (!value) return '-';
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) return value;
  try {
    return new Intl.DateTimeFormat('th-TH', {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(new Date(parsed));
  } catch {
    return value;
  }
}
