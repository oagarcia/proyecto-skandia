// @spec src/specs/lib/skandia-funds.spec.md
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fetchFunds, fetchSeries } from './skandia-funds';

const fetchMock = vi.fn();
const page = (data: unknown) => new Response(`<script>var data = ${JSON.stringify(data)};</script>`);
const fund = (Id: string) => ({ Id, LongName: `Fondo ${Id}`, Clasification: 'RV', LastClose: 123.45 });

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe('fetchFunds', () => {
  it('should read the funds of the first category', async () => {
    fetchMock.mockResolvedValue(page([
      { CategoryName: 'A', Products: [{ Portfolios: [fund('TEST01')] }, { Portfolios: null }, { Portfolios: [fund('TEST02')] }] },
      { CategoryName: 'B', Products: [{ Portfolios: [fund('TEST03')] }] },
    ]));
    expect(await fetchFunds()).toEqual([
      { id: 'TEST01', name: 'Fondo TEST01', type: 'RV', unitValue: 123.45 },
      { id: 'TEST02', name: 'Fondo TEST02', type: 'RV', unitValue: 123.45 },
    ]);
  });

  it('should throw when the portal fails or has no funds', async () => {
    for (const response of [new Response('', { status: 500 }), new Response('<html></html>'), page([])]) {
      fetchMock.mockResolvedValueOnce(response);
      await expect(fetchFunds()).rejects.toThrow();
    }
  });
});

describe('fetchSeries', () => {
  it('should return no points when a series fails', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ Series: [{ Date: '2026-03-01T00:00:00', Value: 1000 }] }));
    expect(await fetchSeries('TEST01')).toEqual([{ date: '2026-03-01', value: 1000 }]);
    fetchMock.mockResolvedValueOnce(new Response('', { status: 500 }));
    expect(await fetchSeries('TEST01')).toEqual([]);
    fetchMock.mockRejectedValueOnce(new Error('timeout'));
    expect(await fetchSeries('TEST01')).toEqual([]);
  });

  it('should never request an invalid fund ID', async () => {
    expect(await fetchSeries('../admin')).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
