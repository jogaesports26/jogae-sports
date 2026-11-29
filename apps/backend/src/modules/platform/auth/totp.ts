import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/** Código de uso único por tempo (TOTP, RFC 6238), no formato dos aplicativos autenticadores. */
export const TOTP_PERIOD_SECONDS = 30;
const DIGITS = 6;
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function encodeBase32(bytes: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of bytes) {
    value = ((value << 8) | byte) & 0xffff;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

export function decodeBase32(text: string): Buffer {
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const char of text.toUpperCase().replace(/[\s=]/g, '')) {
    const index = ALPHABET.indexOf(char);
    if (index < 0) throw new Error('Chave do autenticador inválida');
    value = ((value << 5) | index) & 0xffff;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export const generateTotpSecret = () => encodeBase32(randomBytes(20));

export const totpStep = (atMs: number) =>
  Math.floor(atMs / 1000 / TOTP_PERIOD_SECONDS);

export function totpCode(secret: string, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const digest = createHmac('sha1', decodeBase32(secret))
    .update(counter)
    .digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const number = digest.readUInt32BE(offset) & 0x7fffffff;
  return String(number % 10 ** DIGITS).padStart(DIGITS, '0');
}

/**
 * Devolve o intervalo do código aceito, ou null. Vale o intervalo atual e um para cada lado
 * (relógios um pouco diferentes), nunca um já usado (`lastStep`) ou anterior a ele.
 */
export function matchTotp(
  secret: string,
  code: string,
  atMs: number,
  lastStep: number | null,
): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const now = totpStep(atMs);
  for (const step of [now - 1, now, now + 1]) {
    if (lastStep !== null && step <= lastStep) continue;
    if (
      timingSafeEqual(Buffer.from(totpCode(secret, step)), Buffer.from(code))
    ) {
      return step;
    }
  }
  return null;
}

/** Endereço que o aplicativo autenticador entende. */
export const totpUri = (secret: string, username: string) =>
  `otpauth://totp/${encodeURIComponent(`Jogaê Plataforma:${username}`)}?secret=${secret}&issuer=${encodeURIComponent('Jogaê Plataforma')}`;
