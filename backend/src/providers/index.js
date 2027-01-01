import { bad } from '../lib/errors.js';

/**
 * Interface commune des prestataires de paiement :
 *   supports({country}) -> bool
 *   createCheckout({payment, customer, callbackUrl}) -> { providerRef, url }
 *   fetchStatus(providerRef) -> 'approved' | 'pending' | 'declined' | 'canceled'
 *   verifyWebhook(rawBody, headers) -> { providerRef, event }   (lève une erreur si la signature est invalide)
 */
export function createFedapay(cfg, sdk) {
  const ready = !!cfg.fedapay.secretKey;
  let S = sdk;
  const load = async () => {
    if (!S) { const m = await import('fedapay'); S = m.default ?? m; }
    S.FedaPay.setApiKey(cfg.fedapay.secretKey);
    S.FedaPay.setEnvironment(cfg.fedapay.env);
    return S;
  };
  return {
    name: 'fedapay', label: 'Mobile money et carte (FedaPay)', ready,
    supports: ({ country }) => country.currency === 'XOF',
    async createCheckout({ payment, customer, callbackUrl, description }) {
      if (!ready) throw bad('FedaPay n’est pas configuré (FEDAPAY_SECRET_KEY)', 'PROVIDER_NOT_CONFIGURED');
      const { Transaction } = await load();
      const tx = await Transaction.create({
        description, amount: Math.round(Number(payment.amount)), currency: { iso: payment.currency }, callback_url: callbackUrl,
        custom_metadata: { payment_id: payment.id },
        customer: { firstname: customer.firstName, lastname: customer.lastName, email: customer.email, ...(customer.phone ? { phone_number: { number: customer.phone.replace(new RegExp('^' + customer.prefix), ''), country: customer.iso2.toLowerCase() } } : {}) },
      });
      const token = await tx.generateToken();
      return { providerRef: String(tx.id), url: token.url };
    },
    async fetchStatus(providerRef) {
      const { Transaction } = await load();
      const tx = await Transaction.retrieve(providerRef);
      return { status: tx.status, amount: tx.amount, metadata: tx.custom_metadata };
    },
    async verifyWebhook(raw, headers) {
      if (!cfg.fedapay.webhookSecret) throw bad('FEDAPAY_WEBHOOK_SECRET manquant', 'PROVIDER_NOT_CONFIGURED');
      const { Webhook } = await load();
      const sig = headers['x-fedapay-signature'];
      const event = Webhook.constructEvent(raw.toString('utf8'), sig, cfg.fedapay.webhookSecret);
      const entity = event.entity ?? {};
      return {
        providerRef: String(entity.id ?? ''),
        event: event.name,
        metadata: entity.custom_metadata ?? {},
      };
    },
  };
}

export function createMockProvider() {
  return {
    name: 'mock', label: 'Paiement simulé (développement)', ready: true,
    supports: () => true,
    async createCheckout({ payment, appUrl }) { return { providerRef: `mock_${payment.id}`, url: `${appUrl}/paiement/simulation/${payment.id}` }; },
    async fetchStatus(ref, payment) { return { status: payment?.meta?.mock_status ?? 'pending', amount: payment?.amount }; },
    async verifyWebhook() { throw bad('Webhook non pris en charge'); },
  };
}
