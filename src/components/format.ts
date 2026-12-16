/** Name of the sum of every contract */
export const TOTAL_TITLE = 'Ahorro voluntario e inversión';

export const pesos = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 });
export const decimal = new Intl.NumberFormat('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const percent = (value: number) => `${decimal.format(value)}%`;
/** Takes a date as YYYY-MM-DD */
export const formatDate = (date: string) =>
  new Date(`${date}T00:00:00`).toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' });
