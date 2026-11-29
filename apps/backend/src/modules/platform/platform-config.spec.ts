import { platformConfig } from './platform-config';

const A = 'a'.repeat(32);
const B = 'b'.repeat(32);

describe('configuração da plataforma', () => {
  it('liga só com as duas chaves longas', () => {
    expect(
      platformConfig({ PLATFORM_JWT_SECRET: A, PLATFORM_TOTP_KEY: B }),
    ).toEqual({ jwtSecret: A, totpKey: B });
    expect(platformConfig({})).toBeNull();
    expect(platformConfig({ PLATFORM_JWT_SECRET: A })).toBeNull();
    expect(
      platformConfig({ PLATFORM_JWT_SECRET: 'curta', PLATFORM_TOTP_KEY: B }),
    ).toBeNull();
  });

  it('não aceita o mesmo segredo das arenas', () => {
    expect(
      platformConfig({
        JWT_SECRET: A,
        PLATFORM_JWT_SECRET: A,
        PLATFORM_TOTP_KEY: B,
      }),
    ).toBeNull();
  });
});
