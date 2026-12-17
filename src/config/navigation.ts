export const routes = {
  ranking: '/',
  harvest: '/asegurar-ganancias',
  history: '/historial-contratos',
} as const;

/** Main menu, in order. Only the ranking is public; the other sections ask to sign in. */
export const navigation = [
  { href: routes.ranking, label: 'Ranking de desempeño' },
  { href: routes.harvest, label: 'Asegurar ganancias' },
  { href: routes.history, label: 'Historial de contratos' },
];
