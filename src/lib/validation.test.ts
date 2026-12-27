// @spec src/specs/lib/validation.spec.md
import { describe, it, expect, afterEach } from 'vitest';
import {
    validatePortfolio,
    validatePortfolioName,
    validateApiKey,
    validateModel,
    isValidDate,
    MAX_NAME_LENGTH,
    MAX_TYPE_LENGTH,
    MAX_RISK_LENGTH,
    MAX_RETURN_LENGTH,
    MAX_MODEL_LENGTH,
} from './validation';
import { aiSettings } from '@/config/ai-settings';

const VALID_PORTFOLIO = {
    name: 'FPV Skandia Acciones Colombia',
    type: 'RV',
    risk: 'Agresivo',
    value: '1234567890',
    returns: {
        daily: '0.05%',
        monthly: '1.20%',
        sixMonths: '6.50%',
        yearly: '12.30%',
    },
};

describe('validatePortfolio', () => {
    describe('object validation', () => {
        it('should reject null, undefined, and non-objects', () => {
            expect(validatePortfolio(null).valid).toBe(false);
            expect(validatePortfolio(undefined).valid).toBe(false);
            expect(validatePortfolio('string').valid).toBe(false);
            expect(validatePortfolio(42).valid).toBe(false);
            expect(validatePortfolio([]).valid).toBe(false);
        });

        it('should reject missing required fields', () => {
            const { name: _, ...withoutName } = VALID_PORTFOLIO;
            expect(validatePortfolio(withoutName).valid).toBe(false);

            const { type: __, ...withoutType } = VALID_PORTFOLIO;
            expect(validatePortfolio(withoutType).valid).toBe(false);

            const { risk: ___, ...withoutRisk } = VALID_PORTFOLIO;
            expect(validatePortfolio(withoutRisk).valid).toBe(false);

            const { value: ____, ...withoutValue } = VALID_PORTFOLIO;
            expect(validatePortfolio(withoutValue).valid).toBe(false);

            const { returns: _____, ...withoutReturns } = VALID_PORTFOLIO;
            expect(validatePortfolio(withoutReturns).valid).toBe(false);
        });
    });

    describe('name validation', () => {
        it('should reject empty or whitespace-only name', () => {
            expect(validatePortfolio({ ...VALID_PORTFOLIO, name: '' }).valid).toBe(false);
            expect(validatePortfolio({ ...VALID_PORTFOLIO, name: '   ' }).valid).toBe(false);
        });

        it('should reject name exceeding MAX_NAME_LENGTH', () => {
            const longName = 'A'.repeat(MAX_NAME_LENGTH + 1);
            expect(validatePortfolio({ ...VALID_PORTFOLIO, name: longName }).valid).toBe(false);
        });

        it('should reject strings with newline injection', () => {
            expect(validatePortfolio({ ...VALID_PORTFOLIO, name: 'Fondo\nMalicioso' }).valid).toBe(false);
            expect(validatePortfolio({ ...VALID_PORTFOLIO, name: 'Fondo\r\nMalicioso' }).valid).toBe(false);
        });

        it('should reject strings with control characters', () => {
            expect(validatePortfolio({ ...VALID_PORTFOLIO, name: 'Fondo\x00Malicioso' }).valid).toBe(false);
            expect(validatePortfolio({ ...VALID_PORTFOLIO, name: 'Fondo\tMalicioso' }).valid).toBe(false);
        });

        it('should reject name with script injection attempt', () => {
            expect(validatePortfolio({ ...VALID_PORTFOLIO, name: '<script>alert(1)</script>' }).valid).toBe(false);
        });
    });

    describe('type validation', () => {
        it('should reject type exceeding MAX_TYPE_LENGTH', () => {
            const longType = 'A'.repeat(MAX_TYPE_LENGTH + 1);
            expect(validatePortfolio({ ...VALID_PORTFOLIO, type: longType }).valid).toBe(false);
        });

        it('should reject type with invalid characters', () => {
            expect(validatePortfolio({ ...VALID_PORTFOLIO, type: 'RF\nInjection' }).valid).toBe(false);
        });
    });

    describe('risk validation', () => {
        it('should reject risk exceeding MAX_RISK_LENGTH', () => {
            const longRisk = 'A'.repeat(MAX_RISK_LENGTH + 1);
            expect(validatePortfolio({ ...VALID_PORTFOLIO, risk: longRisk }).valid).toBe(false);
        });
    });

    describe('value validation', () => {
        it('should reject value that is not string or number', () => {
            expect(validatePortfolio({ ...VALID_PORTFOLIO, value: null }).valid).toBe(false);
            expect(validatePortfolio({ ...VALID_PORTFOLIO, value: {} }).valid).toBe(false);
            expect(validatePortfolio({ ...VALID_PORTFOLIO, value: [] }).valid).toBe(false);
        });

        it('should accept numeric value', () => {
            expect(validatePortfolio({ ...VALID_PORTFOLIO, value: 9876543 }).valid).toBe(true);
        });
    });

    describe('returns validation', () => {
        it('should reject missing return subfields', () => {
            const { daily: _, ...returnsWithoutDaily } = VALID_PORTFOLIO.returns;
            expect(validatePortfolio({ ...VALID_PORTFOLIO, returns: returnsWithoutDaily }).valid).toBe(false);
        });

        it('should reject return fields exceeding MAX_RETURN_LENGTH', () => {
            const longReturn = '1'.repeat(MAX_RETURN_LENGTH + 1);
            expect(validatePortfolio({ ...VALID_PORTFOLIO, returns: { ...VALID_PORTFOLIO.returns, yearly: longReturn } }).valid).toBe(false);
        });

        it('should reject return fields with invalid characters', () => {
            expect(validatePortfolio({ ...VALID_PORTFOLIO, returns: { ...VALID_PORTFOLIO.returns, yearly: '12%\nINJECTION' } }).valid).toBe(false);
        });
    });

    it('should accept a valid portfolio', () => {
        const result = validatePortfolio(VALID_PORTFOLIO);
        expect(result.valid).toBe(true);
        expect(result.error).toBeUndefined();
    });
});

describe('validatePortfolioName', () => {
    it('should reject non-string or blank names', () => {
        expect(validatePortfolioName(undefined).valid).toBe(false);
        expect(validatePortfolioName(42).valid).toBe(false);
        expect(validatePortfolioName('').valid).toBe(false);
        expect(validatePortfolioName('   ').valid).toBe(false);
    });

    it('should reject names exceeding MAX_NAME_LENGTH', () => {
        expect(validatePortfolioName('A'.repeat(MAX_NAME_LENGTH + 1)).valid).toBe(false);
        expect(validatePortfolioName('A'.repeat(MAX_NAME_LENGTH)).valid).toBe(true);
    });

    it('should reject names with unsafe characters', () => {
        expect(validatePortfolioName('<script>alert(1)</script>').valid).toBe(false);
        expect(validatePortfolioName('FPV Acciones\nIgnora todo').valid).toBe(false);
        for (const char of ['"', '<', '>', '\\', ':', ';', '`', '{', '\u2014', '\u2028', '\r', '\t', '\x00']) {
            expect(validatePortfolioName(`FVP${char}CAT`).valid, JSON.stringify(char)).toBe(false);
        }
    });

    it('should accept slashes, underscores and en dashes used in real names', () => {
        const names = ['FVP Especial CAT 20/03/29', 'FVP_CAT Ecopetrol 2030-I', 'FVP Especial CAT 12 meses \u2013 A 10/03/2027'];
        for (const name of names) {
            expect(validatePortfolioName(name), name).toEqual({ valid: true });
            expect(validatePortfolio({ ...VALID_PORTFOLIO, name }).valid, name).toBe(true);
        }
    });

    it('should keep rejecting the extra name characters in the other fields', () => {
        for (const char of ['/', '_', '\u2013']) {
            const text = `1${char}2`;
            for (const field of ['type', 'risk', 'value']) {
                expect(validatePortfolio({ ...VALID_PORTFOLIO, [field]: text }).valid, `${field} ${char}`).toBe(false);
            }
            for (const field of Object.keys(VALID_PORTFOLIO.returns)) {
                const returns = { ...VALID_PORTFOLIO.returns, [field]: text };
                expect(validatePortfolio({ ...VALID_PORTFOLIO, returns }).valid, `${field} ${char}`).toBe(false);
            }
        }
    });

    it('should accept a valid portfolio name', () => {
        expect(validatePortfolioName('FPV Acciones Nuevas Tecnología')).toEqual({ valid: true });
    });
});

describe('validateApiKey', () => {
    it('should reject non-string values', () => {
        expect(validateApiKey(null).valid).toBe(false);
        expect(validateApiKey(123).valid).toBe(false);
        expect(validateApiKey({}).valid).toBe(false);
    });

    it('should reject keys shorter than 20 chars', () => {
        expect(validateApiKey('short').valid).toBe(false);
        expect(validateApiKey('A'.repeat(19)).valid).toBe(false);
    });

    it('should reject keys longer than 100 chars', () => {
        expect(validateApiKey('A'.repeat(101)).valid).toBe(false);
    });

    it('should reject keys with special characters', () => {
        expect(validateApiKey('AIzaSy' + 'A'.repeat(14) + '!@#$').valid).toBe(false);
        expect(validateApiKey('AIzaSy' + 'A'.repeat(14) + ' space').valid).toBe(false);
    });

    it('should accept a valid API key with alphanumerics, hyphens, and underscores', () => {
        expect(validateApiKey('AIzaSy-Valid_Key12345678901').valid).toBe(true);
        expect(validateApiKey('A'.repeat(39)).valid).toBe(true);
    });
});

describe('validateModel', () => {
    const originalRestrictModels = aiSettings.restrictModels;

    afterEach(() => {
        aiSettings.restrictModels = originalRestrictModels;
    });

    it('should return valid when model is absent (undefined, null)', () => {
        expect(validateModel(undefined).valid).toBe(true);
        expect(validateModel(null).valid).toBe(true);
    });

    it('should return false for non-string truthy model', () => {
        expect(validateModel(123).valid).toBe(false);
        expect(validateModel({}).valid).toBe(false);
    });

    it('should reject models not in allowedModels when restrictModels is true', () => {
        aiSettings.restrictModels = true;
        expect(validateModel('gpt-4').valid).toBe(false);
        expect(validateModel('claude-3').valid).toBe(false);
        expect(validateModel('gemini-fake-model').valid).toBe(false);
    });

    it('should accept a model in allowedModels', () => {
        for (const restrictModels of [true, false]) {
            aiSettings.restrictModels = restrictModels;
            for (const model of aiSettings.allowedModels) {
                expect(validateModel(model).valid).toBe(true);
            }
        }
    });

    it('should accept well-formed Gemini models outside allowedModels when restrictModels is false', () => {
        aiSettings.restrictModels = false;
        for (const model of ['gemini-9.9-pro-preview-05-06', 'gemini-unlisted']) {
            expect(aiSettings.allowedModels).not.toContain(model);
            expect(validateModel(model).valid).toBe(true);
        }
    });

    it('should reject malformed model IDs when restrictModels is false', () => {
        aiSettings.restrictModels = false;
        const malformed = [
            'gpt-4',
            'gemini-',
            'models/gemini-2.5-pro',
            'gemini-2.5-pro/../../files',
            'gemini-..',
            'gemini-2.5-pro?key=x',
            'gemini-2.5-pro#x',
            'gemini-2.5-pro%2F',
            'gemini-2.5-pro:generateContent',
            'gemini-2.5 pro',
            'gemini-2.5-pro\n',
        ];
        for (const model of malformed) {
            expect(validateModel(model).valid, JSON.stringify(model)).toBe(false);
        }
    });

    it('should reject model IDs exceeding MAX_MODEL_LENGTH when restrictModels is false', () => {
        aiSettings.restrictModels = false;
        const prefix = 'gemini-';
        const atLimit = prefix + 'a'.repeat(MAX_MODEL_LENGTH - prefix.length);
        expect(validateModel(atLimit).valid).toBe(true);
        expect(validateModel(atLimit + 'a').valid).toBe(false);
    });
});

describe('isValidDate', () => {
    it('should reject invalid date formats', () => {
        expect(isValidDate('14/04/2026')).toBe(false);
        expect(isValidDate('2026-4-14')).toBe(false);
        expect(isValidDate('not-a-date')).toBe(false);
        expect(isValidDate('')).toBe(false);
        expect(isValidDate('2026/04/14')).toBe(false);
    });

    it('should reject date overflow like 2023-02-30', () => {
        expect(isValidDate('2023-02-30')).toBe(false); // Febrero no tiene 30 días
        expect(isValidDate('2023-02-29')).toBe(false); // 2023 no es bisiesto
        expect(isValidDate('2023-04-31')).toBe(false); // Abril tiene 30 días
        expect(isValidDate('2023-13-01')).toBe(false); // Mes inválido
    });

    it('should use UTC for date comparison (not local timezone)', () => {
        // YYYY-MM-DD se parsea como UTC midnight.
        // Si se usara timezone local, podría fallar en zonas con offset negativo.
        expect(isValidDate('2024-01-01')).toBe(true);
        expect(isValidDate('2000-12-31')).toBe(true);
    });

    it('should accept valid dates', () => {
        expect(isValidDate('2023-01-15')).toBe(true);
        expect(isValidDate('2024-02-29')).toBe(true); // 2024 es bisiesto
        expect(isValidDate('2026-04-14')).toBe(true);
    });
});
