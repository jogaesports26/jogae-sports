const MIN_LENGTH = 32;

export interface PlatformConfig {
  jwtSecret: string;
  totpKey: string;
}

/**
 * A área da plataforma só existe quando as duas chaves estão no ambiente, são longas e
 * diferentes do segredo das arenas. Sem isso, as rotas respondem como se não existissem.
 */
export function platformConfig(
  env: NodeJS.ProcessEnv = process.env,
): PlatformConfig | null {
  const jwtSecret = env.PLATFORM_JWT_SECRET?.trim() ?? '';
  const totpKey = env.PLATFORM_TOTP_KEY?.trim() ?? '';
  if (jwtSecret.length < MIN_LENGTH || totpKey.length < MIN_LENGTH) return null;
  if (jwtSecret === env.JWT_SECRET?.trim()) return null;
  return { jwtSecret, totpKey };
}
