// @spec src/specs/lib/skandia-funds.spec.md
// fetch se stubbea con vi.stubGlobal: los tests no tocan la API real.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  SKANDIA_ORIGIN,
  requestSkandia,
  fetchCatalog,
  fetchPortfolios,
  fetchFunds,
  parseSeriesPeriod,
  fetchUnitSeries,
  fetchSeries,
} from './skandia-funds';

const fetchMock = vi.fn<(input: string | URL, init?: RequestInit) => Promise<Response>>();
const respondWith = (body: unknown) => fetchMock.mockImplementation(async () => Response.json(body));
const requestedUrl = (call = 0) => new URL(String(fetchMock.mock.calls[call][0]));

const fund = (id: string, overrides: Record<string, unknown> = {}) => ({
  id,
  longName: `Fondo ${id}`,
  clasification: 'RV',
  profileRisk: '3',
  lastClose: 123.45,
  fundValue: 101678.41,
  // Tasas efectivas anuales: no se deben usar.
  day1: '91.11',
  day30: '92.22',
  day180: '93.33',
  day365: '94.44',
  unitValueDay1: '0.123',
  unitValueDay30: '-1.234',
  unitValueDay180: '5.256533',
  unitValueDay365: '12',
  ...overrides,
});
const product = (portfolios: unknown, productName = 'Portafolios Abiertos') => ({ id: 'IND', origen: '6', productName, portfolios });
const category = (...products: unknown[]) => ({ categoryName: 'Skandia Pensiones y Cesantías S.A.', products });
const onlyFund = async (overrides: Record<string, unknown>) => {
  respondWith([category(product([fund('TEST01', overrides)]))]);
  return (await fetchPortfolios())[0];
};

const BAD_CATALOGS: [string, () => Response][] = [
  ['HTTP 500', () => Response.json([category(product([fund('TEST01')]))], { status: 500 })],
  ['HTTP 404', () => Response.json([category(product([fund('TEST01')]))], { status: 404 })],
  ['invalid JSON', () => new Response('<html></html>')],
  ['null', () => Response.json(null)],
  ['an object', () => Response.json({ error: 'nope' })],
  ['no categories', () => Response.json([])],
  ['no products', () => Response.json([category()])],
  ['no funds', () => Response.json([category(product(null), product([]))])],
  ['funds only in the second category', () => Response.json([category(product([])), category(product([fund('TEST01')]))])],
];

/** Timeouts requested through AbortSignal.timeout or setTimeout, whichever the module uses. */
const trackTimeouts = () => {
  const signals = vi.spyOn(AbortSignal, 'timeout');
  const timers = vi.spyOn(globalThis, 'setTimeout');
  return () => [...signals.mock.calls.map(([ms]) => ms), ...timers.mock.calls.map(([, ms]) => ms ?? 0)].filter(ms => ms >= 1000);
};

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('requestSkandia', () => {
  it('should request the path on the Skandia origin', async () => {
    expect(SKANDIA_ORIGIN).toBe('https://rentabilidades-agatefbyfyd2bhfv.a02.azurefd.net');
    const response = Response.json({});
    fetchMock.mockResolvedValue(response);
    expect(await requestSkandia('/api/unit/TEST01?periodo=1')).toBe(response);
    expect(requestedUrl().href).toBe(`${SKANDIA_ORIGIN}/api/unit/TEST01?periodo=1`);
    expect(fetchMock.mock.calls[0][1]?.method ?? 'GET').toBe('GET');
  });

  it('should reject redirects', async () => {
    respondWith({});
    await requestSkandia('/api');
    expect(fetchMock.mock.calls[0][1]?.redirect).toBe('error');
  });

  it('should time out after 15 seconds by default', async () => {
    const timeouts = trackTimeouts();
    respondWith({});
    await requestSkandia('/api');
    expect(fetchMock.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal);
    expect(timeouts()).toEqual([15000]);
  });

  it('should abort a hanging request after the given timeout', async () => {
    fetchMock.mockImplementation((_, init) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
    }));
    await expect(requestSkandia('/api', 10)).rejects.toThrow();
  });
});

describe('fetchCatalog', () => {
  it('should return the catalog from GET /api', async () => {
    const catalog = [category(product([fund('TEST01')]))];
    respondWith(catalog);
    expect(await fetchCatalog()).toEqual(catalog);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(requestedUrl().href).toBe(`${SKANDIA_ORIGIN}/api`);
  });

  it.each(BAD_CATALOGS)('should throw when the catalog response is unusable: %s', async (_, response) => {
    fetchMock.mockResolvedValue(response());
    await expect(fetchCatalog()).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalled();
  });
});

describe('fetchPortfolios', () => {
  it('should map the catalog fields to the UI shape', async () => {
    respondWith([category(product([fund('TEST01')], 'Portafolios Cerrados'))]);
    expect(await fetchPortfolios()).toEqual([{
      id: 'TEST01',
      category: 'Portafolios Cerrados',
      name: 'Fondo TEST01',
      type: 'RV',
      value: '101.678',
      unitValue: 123.45,
      risk: 'Agresivo',
      returns: { daily: '0.123%', monthly: '-1.234%', sixMonths: '5.256533%', yearly: '12%' },
    }]);
  });

  it('should read only the first category and tolerate null portfolios', async () => {
    respondWith([
      category(product([fund('TEST01')], 'P1'), product(null, 'P2'), product([fund('TEST02')], 'P3')),
      category(product([fund('TEST03')])),
    ]);
    expect((await fetchPortfolios()).map(({ id, category }) => [id, category])).toEqual([['TEST01', 'P1'], ['TEST02', 'P3']]);
  });

  it('should use defaults when fields are missing or null', async () => {
    const expected = {
      id: 'TEST01',
      category: 'Portafolios Abiertos',
      name: 'Fondo TEST01',
      type: 'Unknown',
      value: '0',
      unitValue: 0,
      risk: 'Unknown',
      returns: { daily: '0%', monthly: '0%', sixMonths: '0%', yearly: '0%' },
    };
    const minimal = { id: 'TEST01', longName: 'Fondo TEST01' };
    respondWith([category(product([minimal]))]);
    expect(await fetchPortfolios()).toEqual([expected]);

    const nulls = Object.fromEntries(Object.keys(fund('TEST01')).map(key => [key, null]));
    expect(await onlyFund({ ...nulls, ...minimal })).toEqual(expected);
  });

  it('should map the risk profile', async () => {
    for (const [profileRisk, risk] of [['1', 'Conservador'], ['2', 'Moderado'], ['3', 'Agresivo'], ['4', 'Unknown'], ['', 'Unknown']]) {
      expect((await onlyFund({ profileRisk })).risk, `profileRisk ${profileRisk}`).toBe(risk);
    }
  });

  it('should format the fund value with es-CO thousands separators', async () => {
    for (const [fundValue, value] of [[101678.41, '101.678'], [1234567.2, '1.234.567'], [950.1, '950'], [0, '0']]) {
      expect((await onlyFund({ fundValue })).value).toBe(value);
    }
  });

  it('should keep the exact returns without rounding', async () => {
    const { returns } = await onlyFund({
      unitValueDay1: '-0.003261',
      unitValueDay30: '5.256533',
      unitValueDay180: '5.256534',
      unitValueDay365: '123.456789',
    });
    expect(returns).toEqual({ daily: '-0.003261%', monthly: '5.256533%', sixMonths: '5.256534%', yearly: '123.456789%' });
  });

  it('should use 0% for non-numeric returns', async () => {
    const { returns } = await onlyFund({
      unitValueDay1: 'N/A',
      unitValueDay30: '',
      unitValueDay180: 'NaN',
      unitValueDay365: null,
    });
    expect(returns).toEqual({ daily: '0%', monthly: '0%', sixMonths: '0%', yearly: '0%' });
  });

  it.each(BAD_CATALOGS)('should propagate the catalog error: %s', async (_, response) => {
    fetchMock.mockResolvedValue(response());
    await expect(fetchPortfolios()).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalled();
  });
});

describe('fetchFunds', () => {
  it('should read the funds of the first category', async () => {
    respondWith([
      category(product([fund('TEST01')]), product(null), product([fund('TEST02', { lastClose: null })])),
      category(product([fund('TEST03')])),
    ]);
    expect(await fetchFunds()).toEqual([
      { id: 'TEST01', name: 'Fondo TEST01', type: 'RV', unitValue: 123.45 },
      { id: 'TEST02', name: 'Fondo TEST02', type: 'RV', unitValue: 0 },
    ]);
  });

  it('should pass its timeout to the request', async () => {
    const timeouts = trackTimeouts();
    respondWith([category(product([fund('TEST01')]))]);
    await fetchFunds(4000);
    expect(timeouts()).toEqual([4000]);
  });

  it.each(BAD_CATALOGS)('should throw when the API fails or has no funds: %s', async (_, response) => {
    fetchMock.mockResolvedValue(response());
    await expect(fetchFunds()).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalled();
  });
});

const IMPOSSIBLE_RANGES = [
  'P0_31-11-2026_05-12-2026', // imposible la inicial
  'P0_01-11-2026_31-11-2026', // imposible la final
  'P0_29-02-2026_05-03-2026', // no bisiesto
  'P0_01-02-2100_29-02-2100', // divisible por 100 pero no por 400
  'P0_01-02-2028_30-02-2028',
  'P0_00-01-2026_05-01-2026',
  'P0_01-01-2026_32-01-2026',
  'P0_01-00-2026_05-01-2026',
  'P0_01-01-2026_01-13-2026',
];
// La segunda y la tercera parecen en orden si se comparan como texto DD-MM-YYYY.
const INVERTED_RANGES = ['P0_02-01-2026_01-01-2026', 'P0_01-03-2026_28-02-2026', 'P0_01-01-2026_31-12-2025'];

describe('parseSeriesPeriod', () => {
  it('should translate the fixed periods', () => {
    for (const [period, periodo] of [['P1', '1'], ['P2', '30'], ['P3', '180'], ['P4', '365']]) {
      expect(parseSeriesPeriod(period)).toEqual({ periodo, fechaIni: '', fechaFin: '' });
    }
  });

  it('should translate a custom date range', () => {
    expect(parseSeriesPeriod('P0_05-01-2026_28-02-2026')).toEqual({ periodo: '0', fechaIni: '05-01-2026', fechaFin: '28-02-2026' });
  });

  it('should return null for a range with an impossible date', () => {
    for (const period of IMPOSSIBLE_RANGES) expect(parseSeriesPeriod(period), period).toBeNull();
  });

  it('should return null for an inverted range', () => {
    for (const period of INVERTED_RANGES) expect(parseSeriesPeriod(period), period).toBeNull();
  });

  it('should accept same-day, leap-day and cross-month ranges', () => {
    for (const [fechaIni, fechaFin] of [
      ['05-01-2026', '05-01-2026'],
      ['29-02-2028', '29-02-2028'],
      ['29-02-2000', '01-03-2000'],
      ['28-02-2026', '01-03-2026'],
      ['31-12-2025', '01-01-2026'],
    ]) {
      expect(parseSeriesPeriod(`P0_${fechaIni}_${fechaFin}`)).toEqual({ periodo: '0', fechaIni, fechaFin });
    }
  });

  it('should return null for any other period', () => {
    const invalid = [
      '', 'P0', 'P5', 'P10', 'p1', ' P1', 'P1\n', '365', 'toString', 'constructor', '__proto__',
      'P0_05-01-2026', 'P0_05-01-2026_', 'P0_05/01/2026_28/02/2026', 'P0_2026-01-05_2026-02-28', 'P0_5-1-2026_28-2-2026',
      'P1_05-01-2026_28-02-2026', 'P0_05-01-2026_28-02-2026&base=1', 'xP0_05-01-2026_28-02-2026', 'P0_05-01-2026_28-02-2026_01-03-2026',
    ];
    for (const period of invalid) expect(parseSeriesPeriod(period), JSON.stringify(period)).toBeNull();
  });
});

describe('fetchUnitSeries', () => {
  const series = [{ Date: '2026-03-01T00:00:00', Value: 1000 }, { Date: '2026-03-02T00:00:00', Value: 1001.5 }];

  it('should request the unit series with the period params and base 1000', async () => {
    respondWith({ var: 0.15, series });
    expect(await fetchUnitSeries('TEST_01', 'P3')).toEqual({ var: 0.15, series });
    await fetchUnitSeries('TEST_01', 'P0_05-01-2026_28-02-2026');

    expect(requestedUrl(0).origin + requestedUrl(0).pathname).toBe(`${SKANDIA_ORIGIN}/api/unit/TEST_01`);
    expect(Object.fromEntries(requestedUrl(0).searchParams)).toEqual({ periodo: '180', fechaIni: '', fechaFin: '', base: '1000' });
    expect(Object.fromEntries(requestedUrl(1).searchParams)).toEqual({ periodo: '0', fechaIni: '05-01-2026', fechaFin: '28-02-2026', base: '1000' });
  });

  it('should throw without calling the API when the fund ID or period is invalid', async () => {
    respondWith({ var: 1, series });
    for (const id of ['', '../admin', 'A/B', 'A?x=1', 'A#B', 'A%2F', 'test01', 'TEST-01', 'TEST01\n', 'A'.repeat(51)]) {
      await expect(fetchUnitSeries(id, 'P4'), JSON.stringify(id)).rejects.toThrow();
    }
    for (const period of ['', 'P5', 'P0_x_y']) {
      await expect(fetchUnitSeries('TEST01', period), JSON.stringify(period)).rejects.toThrow();
    }
    expect(fetchMock).not.toHaveBeenCalled();
    await expect(fetchUnitSeries('A'.repeat(50), 'P4')).resolves.toEqual({ var: 1, series });
  });

  it('should throw without calling the API for an impossible date or an inverted range', async () => {
    respondWith({ var: 1, series });
    for (const period of [...IMPOSSIBLE_RANGES, ...INVERTED_RANGES]) {
      await expect(fetchUnitSeries('TEST01', period), period).rejects.toThrow();
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('should throw when the response is not OK', async () => {
    for (const status of [404, 500]) {
      fetchMock.mockResolvedValueOnce(Response.json({ var: 1, series }, { status }));
      await expect(fetchUnitSeries('TEST01', 'P4')).rejects.toThrow();
    }
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('should default to an empty series and zero variation', async () => {
    for (const body of [{}, { var: null, series: null }, { var: 'nope', series: 'nope' }]) {
      respondWith(body);
      expect(await fetchUnitSeries('TEST01', 'P4')).toEqual({ var: 0, series: [] });
    }
  });
});

describe('fetchSeries', () => {
  it('should return the one-year series', async () => {
    respondWith({ var: 0.1, series: [{ Date: '2026-03-01T00:00:00', Value: 1000 }] });
    expect(await fetchSeries('TEST01')).toEqual([{ date: '2026-03-01', value: 1000 }]);
    expect(requestedUrl().pathname).toBe('/api/unit/TEST01');
    expect(requestedUrl().searchParams.get('periodo')).toBe('365');
  });

  it('should return no points when a series fails', async () => {
    fetchMock.mockResolvedValueOnce(new Response('', { status: 500 }));
    expect(await fetchSeries('TEST01')).toEqual([]);
    fetchMock.mockRejectedValueOnce(new Error('timeout'));
    expect(await fetchSeries('TEST01')).toEqual([]);
    fetchMock.mockResolvedValueOnce(new Response('<html></html>'));
    expect(await fetchSeries('TEST01')).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('should never request an invalid fund ID', async () => {
    expect(await fetchSeries('../admin')).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
