// @spec src/specs/lib/prompt-safety.spec.md
import { describe, it, expect } from 'vitest';
import { stripTag } from './prompt-safety';

const TAG = 'noticias_externas';

describe('stripTag', () => {
    it.each([
        '<noticias_externas>',
        '</noticias_externas>',
        '<noticias_externas >',
        '</noticias_externas  >',
        '</noticias_externas\n>',
        '<noticias_externas id="1" class=\'x\'>',
        '</noticias_externas x>',
        '</NOTICIAS_EXTERNAS>',
        '<Noticias_Externas ID="1">',
    ])('should remove the tag variant %j', variant => {
        expect(stripTag(`antes ${variant}despues`, TAG)).toBe('antes despues');
    });

    it('should remove every appearance', () => {
        expect(stripTag('</noticias_externas>a<noticias_externas>b</noticias_externas>c</Noticias_Externas >', TAG)).toBe('abc');
    });

    it.each([
        '</noticias_<noticias_externas>externas>',
        '<</noticias_externas>noticias_externas>',
        '</noti</noti</noticias_externas>cias_externas>cias_externas>',
        '</noticias_<NOTICIAS_EXTERNAS x>externas >',
    ])('should remove the tag formed after removing another one in %j', nested => {
        expect(stripTag(`antes ${nested}despues`, TAG)).toBe('antes despues');
    });

    it.each([
        '',
        'Texto sin etiquetas\n\n  con  espacios, tildes y ñ',
        '<b>negrita</b> <datos_portafolio>x</datos_portafolio>',
        '<noticias_externas_2>x</noticias_externas_2>',
        '<mis_noticias_externas>x</mis_noticias_externas>',
        'Las noticias_externas: 3 < 5 y 7 > 2',
    ])('should keep the text without the tag unchanged: %j', text => {
        expect(stripTag(text, TAG)).toBe(text);
    });

    it('should keep other tags next to the removed one', () => {
        expect(stripTag('<b>uno</b></noticias_externas>\n<i>dos</i>', TAG)).toBe('<b>uno</b>\n<i>dos</i>');
    });
});
