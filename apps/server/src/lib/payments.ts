/**
 * Payment provider boundary. The rest of the app only talks to this interface, so a
 * licensed processor (card acquirer, crypto custodian, etc.) can be added as another
 * implementation without touching wallet or game code.
 *
 * Only `sandbox` ships: it completes deposits instantly with no real money, for local
 * testing. `disabled` turns deposits and payouts off. The server refuses to start in
 * production with the sandbox enabled.
 */
export interface DepositRequest { depositId: bigint; userId: bigint; currency: string; amount: bigint }
export interface DepositInit { status: 'completed' | 'pending'; providerRef: string; redirectUrl?: string }
export interface PayoutRequest { withdrawalId: bigint; userId: bigint; currency: string; amount: bigint; destination: string }

export interface PaymentProvider {
  readonly name: string;
  readonly enabled: boolean;
  createDeposit(req: DepositRequest): Promise<DepositInit>;
  sendPayout(req: PayoutRequest): Promise<{ providerRef: string }>;
}

const sandbox: PaymentProvider = {
  name: 'sandbox',
  enabled: true,
  async createDeposit(req) {
    return { status: 'completed', providerRef: `sandbox-dep-${req.depositId}` };
  },
  async sendPayout(req) {
    return { providerRef: `sandbox-pay-${req.withdrawalId}` };
  },
};

const disabled: PaymentProvider = {
  name: 'disabled',
  enabled: false,
  async createDeposit() {
    throw new Error('payments disabled');
  },
  async sendPayout() {
    throw new Error('payments disabled');
  },
};

export function paymentProvider(name: string): PaymentProvider {
  return name === 'sandbox' ? sandbox : disabled;
}
