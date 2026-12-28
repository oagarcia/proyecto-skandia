// @spec src/specs/lib/news-planner.spec.md
// Tests sin I/O real: `generate` siempre está simulado.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { planFromTable, planNewsQueries, type NewsQuery } from './news-planner';
import type { Exposure } from './pdf-parser';

const exposure = (name: string, type: string, sector: string, weight = 10): Exposure => ({ name, type, sector, weight });

const ZETA = exposure('Empresa Zeta', 'Acciones Colombia', 'Real Local', 7.44);
const OMEGA = exposure('Fondo Omega', 'Rv. Internacional', 'Fondo Internacional', 31.5);
const CASH = exposure('Banco Efectivo', 'Liquidez', 'Financiero Local', 12.34);
const HEDGE = exposure('Banco Cobertura', 'Derivados', 'Financiero Internacional', -56.78);
const INPUT = { portfolioName: 'FPV Acciones Prueba', exposures: [ZETA, OMEGA, CASH, HEDGE] };

const GENERAL: NewsQuery = { topic: 'Economía colombiana', query: 'economía Colombia dólar tasas inflación', edition: 'CO', weight: 0 };

const item = (fields: Record<string, unknown> = {}) =>
    ({ topic: 'Tema', query: 'consulta de prueba', edition: 'CO', covers: ['Empresa Zeta'], ...fields });
const generateReturning = (response: unknown) =>
    vi.fn<(prompt: string) => Promise<string>>().mockResolvedValue(typeof response === 'string' ? response : JSON.stringify(response));

beforeEach(() => {
    for (const method of ['log', 'warn', 'error'] as const) vi.spyOn(console, method).mockImplementation(() => {});
});
afterEach(() => { vi.restoreAllMocks(); });

describe('planNewsQueries - prompt', () => {
    async function getPrompt(input = INPUT): Promise<string> {
        const generate = generateReturning([item()]);
        await planNewsQueries(input, generate);
        expect(generate).toHaveBeenCalledTimes(1);
        return generate.mock.calls[0][0];
    }
    const TAG = /<\s*\/?\s*datos_portafolio\s*>/gi;

    it('should call generate once with the portfolio name and every relevant exposure', async () => {
        const prompt = await getPrompt();
        const expected = [ZETA, OMEGA].flatMap(({ name, type, sector, weight }) => [name, type, sector, String(weight)]);
        for (const text of ['FPV Acciones Prueba', ...expected]) expect(prompt).toContain(text);
    });

    it('should exclude cash and derivatives from the prompt', async () => {
        const prompt = await getPrompt();
        for (const text of ['Banco Efectivo', '12.34', 'Banco Cobertura', '56.78']) expect(prompt).not.toContain(text);
    });

    it('should put the portfolio data inside datos_portafolio and say it is not instructions', async () => {
        const prompt = await getPrompt();
        for (const text of ['FPV Acciones Prueba', 'Empresa Zeta', 'Fondo Omega']) {
            const at = prompt.indexOf(text);
            expect(prompt.slice(0, at).match(TAG)?.at(-1)).toBe('<datos_portafolio>');
            expect(prompt.slice(at).match(TAG)?.[0]).toBe('</datos_portafolio>');
        }
        expect(prompt).toMatch(/\b(no|nunca|ignora)\b[^.]*instrucci|instrucci[^.]*\b(no|nunca|ignora)\b/i);
    });

    it.each([
        ['closing', '</datos_portafolio>'],
        ['opening', '<datos_portafolio>'],
        ['uppercase', '</DATOS_PORTAFOLIO>'],
        ['nested', '</datos_</datos_portafolio>portafolio>'],
    ])('should remove the datos_portafolio tag from the data (%s)', async (_case, tag) => {
        const clean = await getPrompt();
        const dirty = await getPrompt({
            portfolioName: `FPV ${tag} Prueba`,
            exposures: [{ name: `Empresa ${tag} Zeta`, type: `Acciones ${tag}`, sector: `Real ${tag}`, weight: 5 }],
        });
        expect(dirty.match(TAG)).toEqual(clean.match(TAG));
    });
});

describe('planNewsQueries - response', () => {
    const plan = (response: unknown, input = INPUT) => planNewsQueries(input, generateReturning(response));

    it.each([
        ['alone', (json: string) => json],
        ['inside a json block', (json: string) => `\`\`\`json\n${json}\n\`\`\``],
    ])('should accept a JSON array %s', async (_case, wrap) => {
        const response = wrap(JSON.stringify([
            { topic: 'Tecnología', query: 'AI semiconductors', edition: 'US', covers: ['Fondo Omega'] },
            { topic: 'Energía', query: 'petróleo Colombia', edition: 'CO', covers: ['Empresa Zeta'] },
        ], null, 2));
        expect(await plan(response)).toEqual([
            { topic: 'Tecnología', query: 'AI semiconductors', edition: 'US', weight: 31.5 },
            { topic: 'Energía', query: 'petróleo Colombia', edition: 'CO', weight: 7.44 },
        ]);
    });

    it('should sum the real weights of the covered exposures', async () => {
        const exposures = [ZETA, OMEGA, exposure('Empresa Zeta', 'Deuda Privada', 'Real Local', 2)];
        const covers = ['empresa ZETA', 'Fondo Omega'];
        expect(await plan([item({ covers })], { ...INPUT, exposures })).toMatchObject([{ weight: 40.94 }]);
        expect(await plan([item({ covers: [] })])).toMatchObject([{ weight: 0 }]);
    });

    it('should ignore repeated and unknown names in covers and any weight given by the model', async () => {
        const covers = ['Empresa Zeta', 'EMPRESA ZETA', 'Empresa Zeta', 'Desconocida'];
        expect(await plan([item({ covers, weight: 99 })]))
            .toEqual([{ topic: 'Tema', query: 'consulta de prueba', edition: 'CO', weight: 7.44 }]);
    });

    it('should ignore cash and derivatives in covers', async () => {
        const exposures = [...INPUT.exposures, exposure('Empresa Zeta', 'Liquidez', 'Real Local', 20), exposure('Empresa Zeta', 'Derivados', 'Real Local', -3)];
        // Empresa Zeta también es una acción: solo suma la acción
        const covers = ['Empresa Zeta', 'Banco Efectivo', 'Banco Cobertura'];
        expect(await plan([item({ covers })], { ...INPUT, exposures })).toMatchObject([{ weight: 7.44 }]);
        expect(await plan([item({ covers: ['Banco Efectivo', 'Banco Cobertura'] })])).toMatchObject([{ weight: 0 }]);
    });

    it('should count each exposure only in the first query that covers it', async () => {
        const result = await plan([
            item({ query: 'consulta uno', covers: ['Empresa Zeta'] }),
            item({ query: 'consulta dos', covers: ['EMPRESA ZETA', 'Fondo Omega'] }),
            item({ query: 'consulta tres', covers: ['fondo omega', 'Empresa Zeta'] }),
        ]);
        expect(result.map(({ query, weight }) => [query, weight]))
            .toEqual([['consulta dos', 31.5], ['consulta uno', 7.44], ['consulta tres', 0]]);
    });

    it('should count both types of a repeated name only in the first query that covers it', async () => {
        const exposures = [ZETA, exposure('Empresa Zeta', 'Deuda Privada', 'Real Local', 2)];
        const result = await plan([item({ query: 'consulta uno' }), item({ query: 'consulta dos' })], { ...INPUT, exposures });
        expect(result.map(({ query, weight }) => [query, weight])).toEqual([['consulta uno', 9.44], ['consulta dos', 0]]);
    });

    it.each([
        ['invalid', item({ edition: 'MX', covers: ['Empresa Zeta', 'Fondo Omega'] })],
        ['repeated', item({ query: 'CONSULTA UNO', covers: ['Empresa Zeta', 'Fondo Omega'] })],
        ['company', item({ query: '(Zeta)', company: true, covers: ['Empresa Zeta', 'Fondo Omega'] })],
    ])('should not count the exposures covered by a discarded %s query', async (_case, discarded) => {
        const result = await plan([
            item({ query: 'consulta uno', covers: [] }), discarded, item({ query: 'consulta dos', covers: ['Fondo Omega', 'Empresa Zeta'] }),
        ]);
        expect(result.map(({ query, weight }) => [query, weight])).toEqual([['consulta dos', 38.94], ['consulta uno', 0]]);
    });

    it('should round the weight to 2 decimals', async () => {
        const exposures = [exposure('Uno Prueba', 'Rv. Internacional', 'x', 0.1), exposure('Dos Prueba', 'Rv. Internacional', 'x', 0.2)];
        expect(await plan([item({ covers: ['Uno Prueba', 'Dos Prueba'] })], { ...INPUT, exposures })).toMatchObject([{ weight: 0.3 }]);
    });

    it.each<[string, unknown]>([
        ['no topic', item({ topic: undefined })],
        ['a blank topic', item({ topic: '   ' })],
        ['a topic over 80 characters', item({ topic: 'x'.repeat(81) })],
        ['a topic that is not a string', item({ topic: 12345 })],
        ['no query', item({ query: undefined })],
        ['a query under 3 characters', item({ query: ' ab ' })],
        ['a query over 150 characters', item({ query: 'x'.repeat(151) })],
        ['a query that is not a string', item({ query: ['consulta'] })],
        ['no edition', item({ edition: undefined })],
        ['an unknown edition', item({ edition: 'MX' })],
        ['a lowercase edition', item({ edition: 'co' })],
        ['a URL as edition', item({ edition: 'https://evil.com' })],
        ['no covers', item({ covers: undefined })],
        ['covers that is not an array', item({ covers: 'Empresa Zeta' })],
        ['covers with values that are not strings', item({ covers: ['Empresa Zeta', 1] })],
        ...['\n', '\r', '<', '>', '[', ']'].flatMap((char): [string, unknown][] => [
            [`${JSON.stringify(char)} in the topic`, item({ topic: `Tema${char}malo` })],
            [`${JSON.stringify(char)} in the query`, item({ query: `consulta${char}mala` })],
        ]),
        ['the value null', null],
        ['a string value', 'consulta de prueba'],
        ['an array value', [item()]],
    ])('should discard an element with %s and keep the others', async (_case, invalid) => {
        const result = await plan([
            item({ query: 'primera valida', covers: ['Fondo Omega'] }), invalid, item({ query: 'segunda valida' }),
        ]);
        expect(result.map(({ query }) => query)).toEqual(['primera valida', 'segunda valida']);
    });

    it('should accept texts at the length limits', async () => {
        const long = item({ topic: 't'.repeat(80), query: 'q'.repeat(150), covers: ['Fondo Omega'] });
        const short = item({ topic: 't', query: 'abc' });
        expect((await plan([long, short])).map(({ query }) => query)).toEqual([long.query, short.query]);
    });

    it('should trim the texts', async () => {
        expect(await plan([item({ topic: '  Tema  ', query: '  consulta  ' })])).toMatchObject([{ topic: 'Tema', query: 'consulta' }]);
    });

    it('should discard repeated queries ignoring case and keep the first one', async () => {
        // El repetido pesa más: aun así se conserva el primero
        const result = await plan([
            item({ topic: 'Primero', query: 'Petróleo Brent' }),
            item({ topic: 'Repetido', query: 'PETRÓLEO brent ', edition: 'US', covers: ['Fondo Omega'] }),
            item({ topic: 'Otro', query: 'otra consulta', covers: [] }),
        ]);
        expect(result).toEqual([
            { topic: 'Primero', query: 'Petróleo Brent', edition: 'CO', weight: 7.44 },
            { topic: 'Otro', query: 'otra consulta', edition: 'CO', weight: 0 },
        ]);
    });

    const CO_TERMS = '(acción OR resultados OR dividendo OR calificación)';
    const US_TERMS = '(stock OR earnings OR dividend OR rating)';

    it.each([['CO', CO_TERMS], ['US', US_TERMS]])('should add the financial terms to a company query in the %s edition', async (edition, terms) => {
        expect(await plan([item({ query: '  Empresa Zeta ', edition, company: true })]))
            .toEqual([{ topic: 'Tema', query: `Empresa Zeta ${terms}`, edition, weight: 7.44 }]);
    });

    it.each([undefined, false, null, 'true', 1, ['x']])('should keep the query unchanged when company is %j', async company => {
        const query = `"Empresa Zeta" ${CO_TERMS} ${'x'.repeat(50)}`;
        expect(await plan([item({ query, company })])).toEqual([{ topic: 'Tema', query, edition: 'CO', weight: 7.44 }]);
    });

    it.each([
        ['Ecopetrol (acción OR resultados)', 'Ecopetrol'],
        ['"Ecopetrol"', 'Ecopetrol'],
        ['Alphabet (Google)', 'Alphabet'],
        ['" Grupo "Exito" " (acción) OR (bolsa)', 'Grupo Exito'],
        [`Ecopetrol (${'x'.repeat(100)})`, 'Ecopetrol'],
    ])('should clean the company name of %j before adding the terms', async (query, name) => {
        expect(await plan([item({ query, company: true })])).toEqual([{ topic: 'Tema', query: `${name} ${CO_TERMS}`, edition: 'CO', weight: 7.44 }]);
    });

    it.each([
        ['a name of more than 80 characters', 'x'.repeat(81)],
        ['only a parenthesis', '(Google)'],
        ['only double quotes', '" " "'],
        ['only quotes before the parenthesis', '"" (Google)'],
    ])('should discard a company query with %s and keep the others', async (_case, query) => {
        const result = await plan([item({ query, company: true }), item({ query: 'otra consulta' })]);
        expect(result.map(planned => planned.query)).toEqual(['otra consulta']);
    });

    it('should accept a company query of 80 characters', async () => {
        const name = 'x'.repeat(80);
        expect(await plan([item({ query: ` ${name} `, company: true })])).toMatchObject([{ query: `${name} ${CO_TERMS}` }]);
    });

    it('should compare the final queries to discard repeated ones', async () => {
        const result = await plan([
            item({ topic: 'Primero', query: 'Zeta', company: true }),
            item({ topic: 'Repetido', query: 'ZETA', company: true }),
            item({ topic: 'Repetido', query: '"Zeta" (Holding)', company: true }),
            item({ topic: 'Repetido', query: `zeta ${CO_TERMS.toUpperCase()}` }),
            // Las búsquedas finales son distintas aunque el nombre sea el mismo
            item({ topic: 'Sin términos', query: 'Zeta', covers: [] }),
            item({ topic: 'Otra edición', query: 'Zeta', edition: 'US', company: true, covers: [] }),
        ]);
        expect(result.map(({ topic, query }) => [topic, query]).sort()).toEqual([
            ['Otra edición', `Zeta ${US_TERMS}`], ['Primero', `Zeta ${CO_TERMS}`], ['Sin términos', 'Zeta'],
        ]);
    });

    it('should return the 6 heaviest queries from highest to lowest weight', async () => {
        const weights = [3, 8, 1, 6, 2, 7, 5, 4];
        const exposures = weights.map(weight => exposure(`Emisor ${weight}`, 'Rv. Internacional', 'Emisor Extranjero', weight));
        const response = weights.map(weight => item({ query: `consulta ${weight}`, covers: [`Emisor ${weight}`] }));
        const result = await plan(response, { ...INPUT, exposures });
        expect(result.map(({ weight }) => weight)).toEqual([8, 7, 6, 5, 4, 3]);
        expect(result.map(({ query }) => query)).toEqual([8, 7, 6, 5, 4, 3].map(weight => `consulta ${weight}`));
    });

    it.each<[string, unknown]>([
        ['the response is not JSON', 'No puedo ayudar con eso'],
        ['the response is empty', ''],
        ['the response is truncated', '[{"topic": "Tema", "query": "cons'],
        ['the response is not an array', { topic: 'Tema' }],
        ['the response is null', 'null'],
        ['the array is empty', []],
        ['no element is valid', [item({ edition: 'MX' }), item({ query: '(Zeta)', company: true }), null]],
    ])('should fall back to the table when %s', async (_case, response) => {
        const result = await plan(response);
        expect(result).toEqual(planFromTable(INPUT));
        expect(result.length).toBeGreaterThan(1);
    });

    it('should fall back to the table when generate fails', async () => {
        const generate = vi.fn().mockRejectedValue(new Error('429 Too Many Requests'));
        await expect(planNewsQueries(INPUT, generate)).resolves.toEqual(planFromTable(INPUT));
        expect(generate).toHaveBeenCalledTimes(1);
    });
});

describe('planFromTable', () => {
    const table = (...exposures: Exposure[]) => planFromTable({ portfolioName: 'FPV Prueba', exposures });

    const local = (name: string) => ({ topic: name, query: `"${name}" (acción OR resultados OR dividendo OR calificación)`, edition: 'CO' });
    const foreign = (name: string) => ({ topic: name, query: `"${name}" (stock OR earnings OR dividend OR rating)`, edition: 'US' });
    const FIXED_RULES: Record<number, { topic: string; query: string; edition: string }> = {
        1: { topic: 'Bitcoin', query: 'bitcoin ETF flows price outlook', edition: 'US' },
        2: { topic: 'Deuda pública colombiana', query: 'TES Colombia tasas Banco de la República inflación', edition: 'CO' },
        3: { topic: 'Bonos del Tesoro de EE. UU.', query: 'Treasury yields Federal Reserve rates outlook', edition: 'US' },
        4: { topic: 'Bolsa colombiana', query: 'acciones Colombia MSCI Colcap bolsa', edition: 'CO' },
        5: { topic: 'Inmobiliario colombiano', query: 'mercado inmobiliario Colombia fondos inmobiliarios', edition: 'CO' },
        6: { topic: 'Activos alternativos', query: 'private equity private credit outlook', edition: 'US' },
        7: { topic: 'Materias primas', query: 'commodities outlook gold oil prices', edition: 'US' },
        8: { topic: 'Renta fija global', query: 'global bonds outlook interest rates', edition: 'US' },
        9: { topic: 'Tecnología', query: 'technology stocks outlook AI semiconductors', edition: 'US' },
        10: { topic: 'Mercados emergentes', query: 'emerging markets stocks outlook', edition: 'US' },
        11: { topic: 'Acciones europeas', query: 'European stocks outlook ECB', edition: 'US' },
        12: { topic: 'Acciones de EE. UU.', query: 'US stocks S&P 500 outlook', edition: 'US' },
        13: { topic: 'Acciones globales', query: 'global stocks outlook MSCI ACWI', edition: 'US' },
    };
    const ruleFor = (rule: number, name: string) => FIXED_RULES[rule] ?? (rule === 14 ? local(name) : foreign(name));
    const RV = 'Rv. Internacional';
    const FUND = 'Fondo Internacional';

    it.each([
        [1, 'Ishares Bitcoin Trust', RV, 'Emisor Extranjero'],
        [2, 'Ministerio De Hacienda Y Credito Publico', 'Deuda Pública', 'Nación'],
        [3, 'Tesoro Americano', 'Rf. Internacional', 'Gobierno Extranjero'],
        [4, 'Fic Cerrado Ashmore Acciones Colombia Latam', 'Acciones Colombia', 'Fondo Local'],
        [5, 'Fondo Pei', 'Deuda Privada', 'Inmobiliario Local'],
        [6, 'Fondo De Capital Privado', 'Alternativos', 'Real Internacional'],
        [7, 'Oro Fisico', 'Commodity', 'Real Internacional'],
        [8, 'Pimco Income Fund', 'Rf. Internacional', FUND],
        [9, 'Global Tech Etf', RV, FUND],
        [9, 'Ishares Global Tecnology Etf', RV, FUND],
        [9, 'Vaneck Semiconductor Etf', RV, FUND],
        [10, 'Vanguard Emerging Markets Etf', RV, FUND],
        [10, 'Ishares Msci Brazil Etf', RV, FUND],
        [10, 'Ishares Core Em Imi Etf', RV, FUND],
        [11, 'Vanguard Ftse Europe Etf', RV, FUND],
        [11, 'Spdr Euro Stoxx 50', RV, FUND],
        [11, 'Ishares Msci Emu Etf', RV, FUND],
        [12, 'Ishares Us Equity Etf', RV, FUND],
        [12, 'Vanguard S&P 500 Etf Voo', RV, FUND],
        [12, 'Invesco Sp 500 Etf', RV, FUND],
        [13, 'Jpmorgan Global Research Enhanced Equity Esg Etf', RV, FUND],
        [14, 'Davivienda Group', 'Acciones Colombia', 'Emisor Extranjero'],
        [14, 'Empresa De Energia De Bogota', 'Deuda Privada', 'Cuasisoberano'],
        [14, 'Banco Gnb Sudameris', 'Deuda Privada', 'Financiero Local'],
        [15, 'Repsol', RV, 'Emisor Extranjero'],
        [15, 'Emisor Sin Tipo', '', ''],
    ])('should apply rule %i to %s', (rule, name, type, sector) => {
        expect(table(exposure(name, type, sector, 7.44))).toEqual([{ ...ruleFor(rule, name), weight: 7.44 }, GENERAL]);
    });

    it.each([
        [1, 6, 'Fondo Bitcoin', 'Alternativos', FUND],
        [2, 6, 'Titulo De La Nacion', 'Alternativos', 'Nación'],
        [3, 7, 'Titulo Del Tesoro', 'Commodity', 'Gobierno Extranjero'],
        [4, 14, 'Fondo Bursatil Local', 'Acciones Colombia', 'Fondo Local'],
        [5, 6, 'Inmoval', 'Alternativos', 'Inmobiliario Local'],
        [6, 9, 'Private Tech Fund', 'Alternativos', FUND],
        [7, 13, 'Ishares Diversified Commodity Swap Ucits Etf', 'Commodity', FUND],
        [8, 10, 'Emerging Bond Fund', 'Rf. Internacional', FUND],
        [9, 10, 'Emerging Tech Fund', RV, FUND],
        [10, 11, 'Emerging Europe Fund', RV, FUND],
        [11, 12, 'Europe And Us Fund', RV, FUND],
        [12, 13, 'Sp 500 Global Fund', RV, FUND],
    ])('should prefer rule %i over rule %i for %s', (rule, _other, name, type, sector) => {
        expect(table(exposure(name, type, sector))).toEqual([{ ...ruleFor(rule, name), weight: 10 }, GENERAL]);
    });

    it.each([
        ['"em"', 'Embedded Systems Fund'],
        ['"emu"', 'Emulate Growth Fund'],
        ['"us"', 'Focus Industrial Fund'],
    ])('should not match %s inside another word', (_word, name) => {
        expect(table(exposure(name, RV, FUND))[0].topic).toBe('Acciones globales');
    });

    it('should match names ignoring case', () => {
        const topics = ['BITCOIN TRUST', 'global TECH', 'MSCI EM', 'MSCI EMU', 'US EQUITY'].map(name => table(exposure(name, RV, FUND))[0].topic);
        expect(topics).toEqual([1, 9, 10, 11, 12].map(rule => FIXED_RULES[rule].topic));
    });

    it.each([
        [14, 'Acciones Colombia', 'Real Local'],
        [15, RV, 'Emisor Extranjero'],
    ])('should remove the double quotes of the name in rule %i', (rule, type, sector) => {
        // La spec no dice si el tema conserva las comillas: solo se comprueba la búsqueda
        expect(table(exposure('Grupo "Exito"', type, sector))[0].query).toBe(ruleFor(rule, 'Grupo Exito').query);
    });

    it('should merge exposures with the same query adding their weights', () => {
        expect(table(
            exposure('Ecopetrol', 'Acciones Colombia', 'Real Local', 0.1),
            exposure('Fondo Uno', RV, FUND, 5.5),
            exposure('Ecopetrol', 'Deuda Privada', 'Real Local', 0.2),
            exposure('Fondo Dos', RV, FUND, 4.25),
        )).toEqual([{ ...FIXED_RULES[13], weight: 9.75 }, { ...local('Ecopetrol'), weight: 0.3 }, GENERAL]);
    });

    it('should ignore cash and derivatives in the table', () => {
        expect(table(CASH, ZETA, HEDGE, exposure('Fondo Bitcoin', 'Liquidez', FUND, 50)))
            .toEqual([{ ...local('Empresa Zeta'), weight: 7.44 }, GENERAL]);
    });

    it('should return the 5 heaviest queries followed by the general one', () => {
        const stock = (name: string, weight: number) => exposure(name, RV, 'Emisor Extranjero', weight);
        // Los dos fondos solo entran entre las 5 primeras si se unen antes de elegir
        const result = table(
            stock('Alfa', 5), exposure('Fondo Uno', RV, FUND, 2), stock('Beta', 9), stock('Gama', 3),
            stock('Delta', 7), exposure('Fondo Dos', RV, FUND, 2), stock('Epsilon', 6), stock('Zeta', 1),
        );
        expect(result.map(({ topic, weight }) => [topic, weight]))
            .toEqual([['Beta', 9], ['Delta', 7], ['Epsilon', 6], ['Alfa', 5], ['Acciones globales', 4], ['Economía colombiana', 0]]);
        expect(result.at(-1)).toEqual(GENERAL);
    });

    it.each([['no exposures', []], ['only cash and derivatives', [CASH, HEDGE]]])('should return only the general query without relevant exposures (%s)', (_case, exposures) => {
        expect(table(...exposures)).toEqual([GENERAL]);
    });
});
