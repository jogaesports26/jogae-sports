import {
  decodeBase32,
  encodeBase32,
  generateTotpSecret,
  matchTotp,
  totpCode,
  totpStep,
} from './totp';

// Chave dos exemplos da RFC 6238 (SHA-1).
const SECRET = encodeBase32(Buffer.from('12345678901234567890'));

describe('TOTP', () => {
  it.each([
    [59, '287082'],
    [1111111109, '081804'],
    [1111111111, '050471'],
    [1234567890, '005924'],
    [2000000000, '279037'],
  ])('confere com a RFC 6238 no segundo %i', (seconds, expected) => {
    expect(totpCode(SECRET, totpStep(seconds * 1000))).toBe(expected);
  });

  it('vai e volta no formato dos autenticadores', () => {
    const secret = generateTotpSecret();
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(encodeBase32(decodeBase32(secret))).toBe(secret);
  });

  const now = 1_800_000_000_000;
  const step = totpStep(now);

  it('aceita um intervalo de folga para cada lado, não mais', () => {
    for (const offset of [-1, 0, 1]) {
      expect(
        matchTotp(SECRET, totpCode(SECRET, step + offset), now, null),
      ).toBe(step + offset);
    }
    for (const offset of [-2, 2]) {
      expect(
        matchTotp(SECRET, totpCode(SECRET, step + offset), now, null),
      ).toBeNull();
    }
  });

  it('não aceita o mesmo código de novo nem um anterior', () => {
    const code = totpCode(SECRET, step);
    expect(matchTotp(SECRET, code, now, step)).toBeNull();
    expect(matchTotp(SECRET, totpCode(SECRET, step - 1), now, step)).toBeNull();
  });

  it('recusa o que não são seis números', () => {
    for (const code of ['', '12345', '1234567', 'abcdef']) {
      expect(matchTotp(SECRET, code, now, null)).toBeNull();
    }
  });
});
