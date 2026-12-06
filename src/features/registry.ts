import type { Feature } from './types.js';
import { accountsFeature } from './f01-accounts/feature.js';
import { eventsFeature } from './f02-events/feature.js';
import { purchaseFeature } from './f03-purchase/feature.js';
import { gatewayFeature } from './f04-gateway/feature.js';
import { partnerApiFeature } from './f05-partner-api/feature.js';
import { checkinFeature } from './f06-checkin/feature.js';
import { cancellationFeature } from './f07-cancellation/feature.js';
import { dashboardFeature } from './f08-dashboard/feature.js';

/**
 * Features registradas, na ordem de registro.
 * Cada feature acrescenta UMA linha aqui (conflitos de merge nas waves paralelas ficam triviais).
 */
export const features: Feature[] = [
  accountsFeature,
  eventsFeature,
  purchaseFeature,
  gatewayFeature,
  partnerApiFeature,
  checkinFeature,
  cancellationFeature,
  dashboardFeature,
];
