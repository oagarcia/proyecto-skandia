// Verifica que las specs no documenten funciones que el código no exporta.
// Solo compara nombres: no garantiza que la spec describa bien el comportamiento.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const SPECS_DIR = path.join(ROOT, 'src/specs');

// Desfases conocidos. Al corregir una spec hay que quitarla de aquí: el test lo exige.
const KNOWN_MISMATCHES: Record<string, string[]> = {
    'lib/yahoo-finance.spec.md': ['getYahooFinanceNews'],
};

const specs = (fs.readdirSync(SPECS_DIR, { recursive: true }) as string[])
    .map(file => file.split(path.sep).join('/'))
    .filter(file => file.endsWith('.spec.md') && !path.basename(file).startsWith('_'))
    .sort();

// Encabezados como: ### `nombreFuncion(param: Tipo): Retorno`
const getDocumentedFunctions = (spec: string) =>
    [...spec.matchAll(/^#{3,4} .*$/gm)].flatMap(([heading]) =>
        [...heading.matchAll(/`(?:async )?(?:function )?([A-Za-z_$][\w$]*)\s*(?:<[^`(]*>)?\(/g)].map(match => match[1])
    );

const isExported = (source: string, name: string) =>
    new RegExp(`^export\\s+(?:async\\s+)?(?:function|const|let|class)\\s+${name.replace(/\$/g, '\\$')}(?![\\w$])`, 'm').test(source) ||
    [...source.matchAll(/^export\s*\{([^}]*)\}/gm)].some(([, names]) =>
        names.split(',').some(entry => entry.trim().split(/\s+as\s+/).pop() === name)
    );

describe('specs match exported code', () => {
    it('should find documented functions to check', () => {
        const total = specs.flatMap(file => getDocumentedFunctions(fs.readFileSync(path.join(SPECS_DIR, file), 'utf8')));
        expect(total.length).toBeGreaterThan(20);
    });

    it.each(specs)('%s should only document exported functions', file => {
        const spec = fs.readFileSync(path.join(SPECS_DIR, file), 'utf8');
        const sourcePath = spec.match(/^\*\*Archivo:\*\*\s*`([^`]+)`/m)?.[1];
        expect(sourcePath, 'la spec debe indicar **Archivo:**').toBeDefined();
        const source = fs.readFileSync(path.join(ROOT, sourcePath!), 'utf8');

        const missing = getDocumentedFunctions(spec).filter(name => !isExported(source, name));
        expect(missing, `funciones documentadas que ${sourcePath} no exporta`).toEqual(KNOWN_MISMATCHES[file] ?? []);
    });
});
