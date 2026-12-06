export interface Config {
  port: number;
  databaseUrl: string;
  partnerApiKey: string;
  /** Multiplica os atrasos do gateway simulado. 1 = tabela do brief (modo padrão). */
  gatewayDelayScale: number;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const scale = Number(env.GATEWAY_DELAY_SCALE ?? '1');
  return {
    port: Number(env.PORT ?? '3000'),
    databaseUrl: env.DATABASE_URL ?? 'postgres://catraca:catraca@localhost:5432/catraca',
    partnerApiKey: env.PARTNER_API_KEY || 'catraca-partner-dev-key',
    gatewayDelayScale: Number.isFinite(scale) && scale >= 0 ? scale : 1,
  };
}
