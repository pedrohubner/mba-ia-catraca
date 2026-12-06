export type PaymentOutcome = 'approved' | 'declined';

export interface DecisionRule {
  outcome: PaymentOutcome;
  /** Faixa do atraso em ms no modo padrão (escala 1). */
  minMs: number;
  maxMs: number;
}

/** 2,0–4,5 s: dentro dos 2–5 s do brief, com folga para o intervalo do worker e a latência. */
const FAST = { minMs: 2_000, maxMs: 4_500 } as const;
/** 31–39 s: dentro dos 30–40 s do brief, com a mesma folga. */
const SLOW = { minMs: 31_000, maxMs: 39_000 } as const;

const RULES: Record<string, DecisionRule> = {
  '0001': { outcome: 'approved', ...FAST },
  '0002': { outcome: 'declined', ...FAST },
  '0003': { outcome: 'approved', ...SLOW },
  '0004': { outcome: 'declined', ...SLOW },
};

const OTHER: DecisionRule = { outcome: 'declined', ...FAST };

/** Tabela de decisão do brief (R08): resultado e faixa de atraso pelo final do cartão. */
export function decide(cardNumber: string): DecisionRule {
  return RULES[cardNumber.slice(-4)] ?? OTHER;
}

/** Atraso sorteado (uniforme) na faixa da regra, multiplicado por GATEWAY_DELAY_SCALE. */
export function pickDelayMs(rule: DecisionRule, scale: number, random: () => number = Math.random): number {
  const base = rule.minMs + random() * (rule.maxMs - rule.minMs);
  return base * scale;
}
