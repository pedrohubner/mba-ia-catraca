import { setPaymentGateway } from '../f03-purchase/index.js';
import type { Feature } from '../types.js';
import { createSimulatedGateway } from './simulated-gateway.js';
import { DEFAULT_WORKER_INTERVAL_MS, startPaymentWorker, type PaymentWorker } from './worker.js';

let worker: PaymentWorker | undefined;

export const gatewayFeature: Feature = {
  id: 'F04',
  register(_app, deps) {
    // Substitui o nullGateway da F03: a compra passa a gravar o pedido ao gateway simulado.
    setPaymentGateway(createSimulatedGateway(deps.config.gatewayDelayScale));
  },
  start(deps) {
    if (!worker) worker = startPaymentWorker(deps.pool, DEFAULT_WORKER_INTERVAL_MS);
  },
  async stop() {
    const current = worker;
    worker = undefined;
    await current?.stop();
  },
};
