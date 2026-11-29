import { open, seal } from './secret-box';

const KEY = 'chave-de-teste-com-mais-de-32-caracteres';

describe('cifra da chave do autenticador', () => {
  it('abre só com a mesma chave e não repete o texto cifrado', () => {
    const sealed = seal('SEGREDO', KEY);
    expect(sealed).not.toContain('SEGREDO');
    expect(seal('SEGREDO', KEY)).not.toBe(sealed);
    expect(open(sealed, KEY)).toBe('SEGREDO');
    expect(() => open(sealed, `${KEY}x`)).toThrow();
  });

  it('recusa conteúdo adulterado', () => {
    const [iv, tag, data] = seal('SEGREDO', KEY).split('.');
    const changed = Buffer.from(data, 'base64');
    changed[0] ^= 1;
    expect(() =>
      open([iv, tag, changed.toString('base64')].join('.'), KEY),
    ).toThrow();
  });
});
