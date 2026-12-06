import type { Feature } from './types.js';
import { accountsFeature } from './f01-accounts/feature.js';

/**
 * Features registradas, na ordem de registro.
 * Cada feature acrescenta UMA linha aqui (conflitos de merge nas waves paralelas ficam triviais).
 */
export const features: Feature[] = [
  accountsFeature,
];
