// @spec src/specs/lib/news-links.spec.md
import { describe, it, expect } from 'vitest';
import { extractLinks, restoreLinks } from './news-links';

const GOOGLE = 'https://news.google.com/rss/articles/CBMiAAA_b-1?oc=5';
const GOOGLE_2 = 'https://news.google.com/rss/articles/CBMiBBB?oc=5';
const YAHOO = 'https://finance.yahoo.com/quote/CIB/';
const source = (url: string) => `[Fuente Noticia](${url})`;

describe('extractLinks', () => {
    it('should number the links in order of appearance and keep the rest of the text', () => {
        const text = [
            '### Grupo Cibest (93.5% del portafolio)',
            `- **Título uno** (Fuente, 2026-12-16) ${source(GOOGLE)}`,
            '  Texto con [corchetes], (paréntesis) y 5% de *alza*.',
            `- **Título dos** (Fuente, 2026-12-15) ${source(GOOGLE_2)}`,
            '',
            `CIB 45.10 [Fuente Yahoo Finance](${YAHOO})`,
        ].join('\n');
        expect(extractLinks(text)).toEqual({
            text: text
                .replace(source(GOOGLE), '[N1]')
                .replace(source(GOOGLE_2), '[N2]')
                .replace(`[Fuente Yahoo Finance](${YAHOO})`, '[N3]'),
            links: [GOOGLE, GOOGLE_2, YAHOO],
        });
    });

    it('should use the same identifier for the same URL', () => {
        expect(extractLinks(`A ${source(GOOGLE)} B ${source(YAHOO)} C [Otro texto](${GOOGLE}) D ${source(GOOGLE_2)}`))
            .toEqual({ text: 'A [N1] B [N2] C [N1] D [N3]', links: [GOOGLE, YAHOO, GOOGLE_2] });
    });

    it('should return the same text when there are no links', () => {
        expect(extractLinks('Sin enlaces.\n- Una línea')).toEqual({ text: 'Sin enlaces.\n- Una línea', links: [] });
        expect(extractLinks('')).toEqual({ text: '', links: [] });
    });

    it.each([
        'https://evil.com/login',
        'http://news.google.com/rss/articles/CBMi',
        'https://news.google.com.evil.com/a',
        'https://evil-news.google.com/a',
        'https://www.news.google.com/a',
        'https://google.com/a',
        'https://news.google.com@evil.com/a',
        'https://evil.com/?u=https://news.google.com/a',
        'https://yahoo.com/quote/CIB/',
        'javascript:alert',
        '/ruta/relativa',
    ])('should replace the link to "%s" by its text', url => {
        expect(extractLinks(`Antes [entra aquí](${url}) después ${source(GOOGLE)}`))
            .toEqual({ text: 'Antes entra aquí después [N1]', links: [GOOGLE] });
    });

    it('should replace an image by its text', () => {
        expect(extractLinks('Antes ![gráfico](https://evil.com/a.png) después')).toEqual({ text: 'Antes gráfico después', links: [] });
    });

    it.each([
        ['a loose identifier', '[N2] Titular'],
        ['an identifier with several digits', 'Titular [N12]'],
        ['a group of identifiers', '[N1, N2] Titular'],
        ['a group without spaces', 'Titular [N3,N1,N12]'],
        ['an identifier hidden inside another', 'Titular [N[N1]2]'],
        ['an identifier in the text of a forbidden link', '[[N2]](https://evil.com/a) Titular'],
    ])('should remove %s that comes in the text', (_case, text) => {
        const result = extractLinks(`${text} ${source(GOOGLE)}`);
        expect(result.links).toEqual([GOOGLE]);
        expect(result.text).toContain('Titular');
        expect(result.text.match(/\[N\d+[^\]]*\]/g)).toEqual(['[N1]']);
    });
});

describe('restoreLinks', () => {
    const LINKS = [GOOGLE, YAHOO];

    it('should replace each identifier by its link and keep the rest of the text', () => {
        const analysis = '## 5. Noticias\n\n- **Título** [N1]: sube *2%* (dato).\n- Otro [N2] y otra vez [N1].\n\n[nota] final';
        expect(restoreLinks(analysis, LINKS)).toBe(
            `## 5. Noticias\n\n- **Título** ${source(GOOGLE)}: sube *2%* (dato).\n- Otro ${source(YAHOO)} y otra vez ${source(GOOGLE)}.\n\n[nota] final`,
        );
    });

    it('should not confuse identifiers that share digits', () => {
        const links = Array.from({ length: 12 }, (_, i) => `https://news.google.com/rss/articles/A${i + 1}`);
        expect(restoreLinks('[N1] [N11] [N12]', links)).toBe([links[0], links[10], links[11]].map(source).join(' '));
    });

    it('should insert the URL literally', () => {
        const url = "https://finance.yahoo.com/a?x=$&y=$1$'";
        expect(restoreLinks('Ver [N1].', [url])).toBe(`Ver ${source(url)}.`);
    });

    it('should separate the links of a group with a space', () => {
        expect(restoreLinks('Ver [N1, N2].', LINKS)).toBe(`Ver ${source(GOOGLE)} ${source(YAHOO)}.`);
    });

    it.each(['https://evil.com/a', GOOGLE_2, 'url', 'cualquier cosa'])('should ignore the target "%s" written after an identifier', target => {
        expect(restoreLinks(`Ver [N1](${target}).`, LINKS)).toBe(`Ver ${source(GOOGLE)}.`);
    });

    it('should remove the identifiers that do not exist', () => {
        const result = restoreLinks('Uno [N3] dos [N0] tres [N1, N9] cuatro [N7](https://evil.com/a) cinco', LINKS);
        expect(result).not.toMatch(/N\d/);
        expect(result.split(source(GOOGLE))).toHaveLength(2);
        expect(result.replace(source(GOOGLE), '').split(/\s+/)).toEqual(['Uno', 'dos', 'tres', 'cuatro', 'cinco']);
        expect(restoreLinks('Uno [N1] dos', []).split(/\s+/)).toEqual(['Uno', 'dos']);
    });

    it.each([
        ['a link', 'Antes [mira aquí](https://evil.com/?d=1) después', 'Antes mira aquí después'],
        ['a link to an allowed host', `Antes [mira aquí](${GOOGLE_2}) después`, 'Antes mira aquí después'],
        ['an image', 'Antes ![mira aquí](https://evil.com/a.png?d=1) después', 'Antes mira aquí después'],
        ['a link with title', 'Antes [mira aquí](https://evil.com/a "título") después', 'Antes mira aquí después'],
    ])('should replace %s written by the model by its text', (_case, analysis, expected) => {
        expect(restoreLinks(analysis, LINKS)).toBe(expected);
    });

    it.each([
        ['an autolink', 'Antes <https://evil.com/a> después'],
        ['a reference definition', 'Antes [mira][x] después\n\n[x]: https://evil.com/a'],
        ['an indented reference definition with title', 'Antes ![mira][x] después\n\n  [x]: https://evil.com/a "título"'],
        ['an image inside a link', 'Antes [![mira](https://evil.com/a.png)](https://evil.com/b) después'],
        ['a link with nested brackets in the text', 'Antes [a [b] c](https://evil.example) después'],
        ['a link with two levels of brackets in the text', 'Antes [a [b [c] d] e](https://evil.example/a) después'],
        ['an image with nested brackets in the text', 'Antes ![a [b] c](https://evil.example/a.png) después'],
        ['a link with parentheses in the URL', 'Antes [mira](https://evil.com/a(b)c) después'],
        ['a link with angle brackets', 'Antes [mira](<https://evil.com/a>) después'],
        ['a link that appears after removing an autolink', 'Antes [mira]<https://x.com>(https://evil.com/a) después'],
    ])('should not leave a working link in the answer with %s', (_case, analysis) => {
        const result = restoreLinks(analysis, LINKS);
        expect(result).toContain('Antes');
        expect(result).toContain('después');
        expect(result).not.toContain('](https://evil.example');
        expect(result).not.toMatch(/\]\(\s*<?\s*https?:/i);
        expect(result).not.toMatch(/<https?:/i);
        expect(result).not.toMatch(/^\s*\[[^\]]+\]:/m);
    });

    it('should restore the links that extractLinks replaced', () => {
        const news = `- **Uno** ${source(GOOGLE)}\n- **Dos** ${source(GOOGLE_2)}`;
        const { text, links } = extractLinks(news);
        expect(restoreLinks(text, links)).toBe(news);
    });
});
