const locale = 'es-ES';
const currency = 'EUR';

const formatter = new Intl.NumberFormat(locale, {
  style: 'currency',
  currency,
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export const formatPrice = (cents: number): string => {
  if (typeof cents !== 'number' || isNaN(cents)) return formatter.format(0);
  return formatter.format(cents / 100);
};

export const formatEuros = (euros: number): string => {
  if (typeof euros !== 'number' || isNaN(euros)) return formatter.format(0);
  return formatter.format(euros);
};

/** Fecha y hora en Madrid («03/12/2026 01:11»); cadena vacía si no hay fecha válida. */
export const formatDateTime = (iso?: string | null): string => {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleString(locale, { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', '');
};
