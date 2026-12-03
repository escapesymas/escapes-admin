import React from 'react';
import * as Icons from 'lucide-react';
import { PaymentBadge } from '../Badges';
import { formatPrice, formatDateTime } from '../../utils/format';
import { STATUS_LABELS } from '../../utils/orderGuard';
import type { Order } from '../../types/admin';
import type { OrderInsight, PaymentState, StripeAttempt, TimelineEvent } from '../../types/orderInsight';

interface OrderInsightPanelProps {
  order: Order;
  insight: OrderInsight | null;
  loading: boolean;
  error: string | null;
  onReload: () => void;
}

/** Colores e icono de cada estado del pago. */
const TONE: Record<PaymentState, { box: string; text: string; Icon: React.ComponentType<{ className?: string }> }> = {
  paid: { box: 'bg-green-950/20 border-green-900/40', text: 'text-green-400', Icon: Icons.CheckCircle2 },
  partially_refunded: { box: 'bg-sky-950/20 border-sky-900/40', text: 'text-sky-400', Icon: Icons.CheckCircle2 },
  refunded: { box: 'bg-sky-950/20 border-sky-900/40', text: 'text-sky-400', Icon: Icons.CheckCircle2 },
  not_paid: { box: 'bg-yellow-950/20 border-yellow-900/40', text: 'text-yellow-400', Icon: Icons.Clock },
  failed: { box: 'bg-red-950/20 border-red-900/40', text: 'text-red-400', Icon: Icons.XCircle },
  in_progress: { box: 'bg-blue-950/20 border-blue-900/40', text: 'text-blue-400', Icon: Icons.Loader2 },
  canceled: { box: 'bg-yellow-950/20 border-yellow-900/40', text: 'text-yellow-400', Icon: Icons.XCircle },
  unknown: { box: 'bg-[#1a1b1e]/60 border-tech-border', text: 'text-tech-muted', Icon: Icons.HelpCircle },
};

const DOT: Record<TimelineEvent['tone'], string> = { ok: 'bg-green-500', warn: 'bg-yellow-500', info: 'bg-zinc-500' };

const Card: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <div className="bg-[#1a1b1e]/50 p-4 border border-tech-border rounded-xl">
    <h4 className="text-[10px] font-black uppercase tracking-widest text-tech-muted mb-3">{title}</h4>
    <dl className="space-y-1.5 text-xs">{children}</dl>
  </div>
);

const Row: React.FC<{ k: string; children: React.ReactNode; title?: string }> = ({ k, children, title }) => (
  <div className="flex justify-between gap-3" title={title}>
    <dt className="text-tech-muted shrink-0">{k}</dt>
    <dd className="text-zinc-300 text-right min-w-0 break-words">{children}</dd>
  </div>
);

const shortId = (id: string) => (id.length > 18 ? `${id.slice(0, 7)}…${id.slice(-5)}` : id);

/** Enlace al cobro en el panel de Stripe: el cobrado si lo hay y, si no, el intento más reciente. */
function stripeUrl(insight: OrderInsight): string | null {
  const a = insight.payment.stripe.attempts.find((x) => x.paid) || insight.payment.stripe.attempts[0];
  if (!a || a.kind !== 'payment_intent') return null;
  return `https://dashboard.stripe.com/${insight.payment.stripe.mode === 'test' ? 'test/' : ''}payments/${a.id}`;
}

const AttemptRow: React.FC<{ a: StripeAttempt }> = ({ a }) => (
  <li className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 py-2 text-xs">
    <div className="min-w-0">
      <span className="font-mono text-[10px] text-tech-muted">{shortId(a.id)}</span>
      <span className={`ml-2 font-bold ${a.paid ? 'text-green-400' : a.lastError ? 'text-red-400' : 'text-yellow-400'}`}>{a.statusLabel}</span>
      {a.lastError?.message && <p className="text-[10px] text-red-400/90 mt-0.5">{a.lastError.message}</p>}
    </div>
    <div className="text-tech-muted sm:text-right shrink-0">
      <span className="text-zinc-300 font-bold">{formatPrice(a.paid ? a.amountReceived : a.amount)}</span>
      {a.method ? ` · ${a.method}` : a.methods.length ? ` · ${a.methods.join(', ')}` : ''} · {formatDateTime(a.createdAt)}
    </div>
  </li>
);

/**
 * Detalle ampliado del pedido: estado REAL del pago en Stripe (en directo), incoherencias, línea de tiempo con los cambios de estado
 * y quién los hizo, cliente, importes y origen. Los datos vienen de `GET /api/admin?action=order-insight`.
 */
const OrderInsightPanel: React.FC<OrderInsightPanelProps> = ({ order, insight, loading, error, onReload }) => {
  const verdict = insight?.payment.verdict;
  const tone = TONE[verdict?.state ?? 'unknown'];
  const checkedTime = insight ? new Date(insight.checkedAt).toLocaleTimeString('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '';
  const link = insight ? stripeUrl(insight) : null;

  return (
    <div className="mb-8 space-y-4">
      {/* ── Estado del pago ── */}
      <section className={`rounded-xl border p-4 ${tone.box}`} aria-live="polite">
        <div className="flex items-start gap-3">
          {loading && !insight
            ? <Icons.Loader2 className="w-5 h-5 shrink-0 mt-0.5 text-tech-muted animate-spin" />
            : <tone.Icon className={`w-5 h-5 shrink-0 mt-0.5 ${tone.text} ${verdict?.state === 'in_progress' ? 'animate-spin' : ''}`} />}
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-black uppercase tracking-widest text-tech-muted">Estado del pago · Stripe en directo</p>
            {insight && verdict ? (
              <>
                <p className={`text-base font-black italic uppercase tracking-wider mt-0.5 ${tone.text}`}>{verdict.label}</p>
                <p className="text-xs text-zinc-300 mt-1 leading-relaxed">{verdict.detail}</p>
              </>
            ) : error ? (
              <>
                <p className="text-sm font-black uppercase tracking-wider mt-0.5 text-red-400">No se pudo consultar el pago</p>
                <p className="text-xs text-zinc-300 mt-1">{error}. Según la tienda: <PaymentBadge status={order.status} paidAt={order.paidAt} refundedAmount={order.refunded_amount} lastPaymentError={order.lastPaymentError} /></p>
              </>
            ) : (
              <p className="text-xs text-tech-muted mt-1">Consultando a Stripe… Según la tienda: <PaymentBadge status={order.status} paidAt={order.paidAt} refundedAmount={order.refunded_amount} lastPaymentError={order.lastPaymentError} /></p>
            )}
          </div>
          <button
            onClick={onReload}
            disabled={loading}
            title="Volver a preguntar a Stripe"
            className="shrink-0 p-2 rounded-lg border border-tech-border bg-[#1a1b1e] text-tech-muted hover:text-tech-text disabled:opacity-60 transition-all"
          >
            <Icons.RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
        {insight && (
          <div className="flex flex-wrap items-center justify-between gap-2 mt-3 text-[10px] text-tech-muted">
            <span>Comprobado a las {checkedTime} · se actualiza solo cada 30 s{insight.payment.stripe.mode === 'test' ? ' · MODO DE PRUEBA de Stripe' : ''}</span>
            {link && (
              <a href={link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-bold text-blue-400 hover:text-blue-300 underline">
                Abrir en Stripe <Icons.ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        )}
      </section>

      {/* ── Incoherencias entre la tienda y Stripe ── */}
      {verdict && verdict.warnings.length > 0 && (
        <section className="rounded-xl border border-red-900/50 bg-red-950/25 p-4" role="alert">
          <div className="flex items-center gap-2 mb-2">
            <Icons.AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
            <h4 className="text-[10px] font-black uppercase tracking-widest text-red-400">Ojo: esto no cuadra</h4>
          </div>
          <ul className="space-y-2">
            {verdict.warnings.map((w, i) => <li key={i} className="text-xs text-zinc-300 leading-relaxed">{w}</li>)}
          </ul>
        </section>
      )}

      {/* ── Intentos de pago en Stripe ── */}
      {insight && insight.payment.stripe.available && (
        <section className="bg-[#1a1b1e]/50 border border-tech-border rounded-xl px-4 py-3">
          <h4 className="text-[10px] font-black uppercase tracking-widest text-tech-muted mb-1">Intentos de pago en Stripe ({insight.payment.stripe.attempts.length})</h4>
          {insight.payment.stripe.attempts.length === 0
            ? <p className="text-xs text-tech-muted py-2">Ninguno: el cliente no llegó a abrir el pago.</p>
            : <ul className="divide-y divide-tech-border">{insight.payment.stripe.attempts.map((a) => <AttemptRow key={a.id} a={a} />)}</ul>}
        </section>
      )}

      {/* ── Más información ── */}
      {insight && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card title="Lo que guarda la tienda">
              <Row k="Estado">{STATUS_LABELS[insight.payment.shop.status] || insight.payment.shop.status}</Row>
              <Row k="Cobro anotado">{insight.payment.shop.paidAt ? formatDateTime(insight.payment.shop.paidAt) : <span className="text-yellow-400">No consta</span>}</Row>
              <Row k="Método">{insight.payment.shop.method || '—'}</Row>
              <Row k="Id de pago" title="Mientras no se cobra, la tienda no guarda el id del pago: se busca en Stripe por número de pedido"><span className="font-mono text-[10px]">{insight.payment.shop.paymentId ? shortId(insight.payment.shop.paymentId) : '—'}</span></Row>
              {insight.payment.shop.lastError && <Row k="Último error"><span className="text-red-400">{insight.payment.shop.lastError}</span></Row>}
              {insight.payment.shop.refundedAmount > 0 && <Row k="Reembolsado">{formatPrice(insight.payment.shop.refundedAmount)}</Row>}
            </Card>

            <Card title="Cliente">
              {insight.customer ? (
                <>
                  <Row k="Cuenta creada">{formatDateTime(insight.customer.createdAt) || '—'}</Row>
                  <Row k="Pedidos">{insight.customer.orders}{insight.customer.orders === 1 ? ' (el primero)' : ''}</Row>
                  <Row k="Con cobro">{insight.customer.paidOrders}</Row>
                  <Row k="Gastado (cobrado)">{formatPrice(insight.customer.paidTotal)}</Row>
                  {insight.customer.role !== 'customer' && insight.customer.role !== 'user' && (
                    <Row k="Tipo de cuenta"><span className="text-yellow-400">Personal ({insight.customer.role}): ¿pedido de prueba?</span></Row>
                  )}
                </>
              ) : <p className="text-tech-muted">Pedido sin cuenta de cliente asociada.</p>}
            </Card>

            <Card title="Importes">
              <Row k="Productos">{formatPrice(insight.money.subtotal)}</Row>
              <Row k="Envío">{insight.money.shipping > 0 ? formatPrice(insight.money.shipping) : 'Gratis'}</Row>
              <Row k="Descuento">{formatPrice(insight.money.discount)}{insight.money.promoCode ? ` · cupón ${insight.money.promoCode}` : ''}</Row>
              <Row k="Total (IVA incl.)"><strong>{formatPrice(insight.money.total)}</strong></Row>
              {insight.money.taxAmount !== null && (
                <Row k={insight.money.taxLabel || 'IVA'} title={insight.money.taxNote || undefined}>{formatPrice(insight.money.taxAmount)}</Row>
              )}
              {insight.money.costTotal !== null && <Row k="Coste de productos">{formatPrice(insight.money.costTotal)}</Row>}
              {insight.money.margin !== null && (
                <Row k="Margen bruto" title="Productos sin IVA menos su coste, antes de la comisión de Stripe y del envío">
                  <span className={insight.money.margin < 0 ? 'text-red-400' : 'text-green-400'}>{formatPrice(insight.money.margin)}</span>
                </Row>
              )}
            </Card>

            <Card title="Origen y factura">
              <Row k="Canal">{insight.origin.channel || 'Tienda web'}</Row>
              {insight.origin.createdBy && <Row k="Creado por">{insight.origin.createdBy}</Row>}
              {insight.origin.chatOrderId && <Row k="Pedido de chat">#{insight.origin.chatOrderId}</Row>}
              <Row k="Transportista">{insight.origin.carrier || '—'}</Row>
              <Row k="Factura">
                {insight.invoice
                  ? <span className={insight.payment.verdict.stripeConfirmsPaid === false ? 'text-yellow-400' : ''}>{insight.invoice.number} · {formatDateTime(insight.invoice.issuedAt)}</span>
                  : 'Sin emitir'}
              </Row>
            </Card>
          </div>

          {/* ── Línea de tiempo ── */}
          <section className="bg-[#1a1b1e]/50 border border-tech-border rounded-xl p-4">
            <h4 className="text-[10px] font-black uppercase tracking-widest text-tech-muted mb-3">Línea de tiempo</h4>
            <ol className="space-y-3">
              {insight.timeline.map((ev, i) => (
                <li key={`${ev.at}-${i}`} className="flex gap-3">
                  <span className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${DOT[ev.tone]}`} />
                  <div className="min-w-0 text-xs">
                    <p className="text-zinc-300"><span className="font-bold">{ev.title}</span> <span className="text-tech-muted">· {formatDateTime(ev.at)}</span></p>
                    {ev.detail && <p className="text-[11px] text-tech-muted">{ev.detail}</p>}
                  </div>
                </li>
              ))}
            </ol>
            <p className="text-[10px] text-tech-muted mt-3">Los cambios de estado anteriores al 3/12/2026 no quedaron registrados.</p>
          </section>
        </>
      )}
    </div>
  );
};

export default OrderInsightPanel;
