// API pública da F04 para as outras features e para os testes.
export { decide, pickDelayMs, type DecisionRule, type PaymentOutcome } from './decision.js';
export { gatewayFeature } from './feature.js';
export { createSimulatedGateway } from './simulated-gateway.js';
export { DEFAULT_WORKER_INTERVAL_MS, deliverDuePayments, startPaymentWorker, type PaymentWorker } from './worker.js';
