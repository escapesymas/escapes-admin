/** Ficha ampliada de un pedido (`GET /api/admin?action=order-insight`). Importes en céntimos; fechas en ISO. */

export type PaymentState = 'paid' | 'partially_refunded' | 'refunded' | 'not_paid' | 'failed' | 'in_progress' | 'canceled' | 'unknown';

export interface StripeAttempt {
  id: string;
  kind: 'payment_intent' | 'checkout_session';
  status: string;
  statusLabel: string;
  paid: boolean;
  amount: number;
  amountReceived: number;
  amountRefunded: number;
  currency: string;
  createdAt: string;
  methods: string[];
  method: string | null;
  lastError: { code: string | null; message: string | null; declineCode: string | null } | null;
  canceledAt: string | null;
  cancellationReason: string | null;
  receiptUrl: string | null;
  riskLevel: string | null;
}

export interface PaymentVerdict {
  state: PaymentState;
  label: string;
  detail: string;
  warnings: string[];
  /** true/false según Stripe; null si no se pudo consultar. */
  stripeConfirmsPaid: boolean | null;
}

export interface TimelineEvent {
  at: string;
  kind: 'pedido' | 'stripe' | 'pago' | 'estado' | 'factura';
  tone: 'ok' | 'warn' | 'info';
  title: string;
  detail?: string;
}

export interface OrderInsight {
  orderId: number;
  checkedAt: string;
  payment: {
    verdict: PaymentVerdict;
    stripe: { available: boolean; mode: 'live' | 'test'; reason?: string; attempts: StripeAttempt[] };
    shop: { status: string; paidAt: string | null; method: string | null; paymentId: string | null; chargeId: string | null; lastError: string | null; refundedAmount: number };
  };
  timeline: TimelineEvent[];
  customer: { userId: number; role: string; createdAt: string | null; orders: number; paidOrders: number; paidTotal: number } | null;
  money: {
    subtotal: number; shipping: number; discount: number; promoCode: string | null; total: number;
    taxRate: number | null; taxAmount: number | null; taxLabel: string | null; taxNote: string | null;
    costTotal: number | null; netGoods: number | null; margin: number | null;
  };
  origin: { channel: string | null; createdBy: string | null; chatOrderId: number | null; carrier: string | null };
  invoice: { number: string; issuedAt: string } | null;
}
