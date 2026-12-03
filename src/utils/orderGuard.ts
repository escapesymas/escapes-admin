/**
 * Confirmación antes de cambiar el estado de un pedido a mano.
 *
 * Contexto (3/12/2026): un pedido SIN cobrar se pasó a «Procesando» de un clic, sin aviso. Eso genera una factura, hace que parezca
 * cobrado y, si el cliente paga después, el cobro de Stripe no se anota en el pedido. Ahora todo cambio manual pide confirmación y,
 * cuando Stripe (o la tienda) dice que no hay cobro, la confirmación lo explica en rojo.
 */
import type { Order } from '../types/admin';
import type { OrderInsight } from '../types/orderInsight';
import { formatPrice } from './format';

export const STATUS_LABELS: Record<string, string> = {
  pending: 'Pendiente', processing: 'Procesando', completed: 'Completado', cancelled: 'Cancelado',
  paid: 'Pagado', refunded: 'Reembolsado', partially_refunded: 'Reembolso parcial', pending_payment: 'Pendiente de pago',
  payment_failed: 'Pago fallido', payment_amount_mismatch: 'Importe no coincide', shipped: 'Enviado', delivered: 'Entregado',
};
const label = (s: string) => STATUS_LABELS[s] || s;

export interface ChangeConfirm {
  /** danger = el cambio contradice el cobro; warning = efectos que conviene saber; default = rutinario. */
  level: 'danger' | 'warning' | 'default';
  title: string;
  message: string;
  confirmLabel: string;
}

/** Marcar «Procesando» o «Completado» da el pedido por cobrado y genera la factura. */
const MARKS_AS_PAID = new Set(['processing', 'completed']);

/** ¿El pedido está cobrado? Según Stripe si se pudo consultar; si no, según lo que guarda la tienda. null = no se sabe. */
function isPaid(order: Order, insight: OrderInsight | null): boolean | null {
  const confirmed = insight?.payment.verdict.stripeConfirmsPaid;
  if (confirmed === true || confirmed === false) return confirmed;
  if (order.paidAt) return true;
  return null;
}

/** Confirmación para cambiar UN pedido a `next`. */
export function singleChangeConfirm(order: Order, insight: OrderInsight | null, next: string): ChangeConfirm {
  const from = label(order.status);
  const to = label(next);
  const title = `Pedido #${order.id}: de «${from}» a «${to}»`;
  const paid = isPaid(order, insight);
  const verdict = insight?.payment.verdict;

  if (MARKS_AS_PAID.has(next)) {
    if (paid === true) {
      return { level: 'default', title, confirmLabel: `Marcar como ${to}`, message: `El pago está confirmado${insight ? ' en Stripe' : ''}. Se cambiará el estado y se generará la factura si aún no existe.` };
    }
    const why = verdict && verdict.stripeConfirmsPaid === false
      ? `Stripe indica que este pedido NO está pagado. ${verdict.detail}`
      : 'No consta ningún pago de este pedido en la tienda y no se ha podido confirmar con Stripe.';
    return {
      level: 'danger', title, confirmLabel: 'Sí, marcar igualmente',
      message: `${why}\n\nSi lo pasas a «${to}»: se generará una factura, el pedido parecerá cobrado y, si el cliente paga después, el cobro no se anotará en el pedido (no se guardaría el pago ni se descontaría el stock).\n\nSolo continúa si se ha cobrado fuera de Stripe (transferencia, efectivo…).`,
    };
  }

  if (next === 'cancelled') {
    const base = 'Se cancelará el pedido y se avisará al cliente por correo.';
    if (paid === true && order.status !== 'refunded') {
      const amount = formatPrice(insight?.payment.stripe.attempts.find((a) => a.paid)?.amountReceived ?? order.total);
      return {
        level: 'danger', title, confirmLabel: 'Cancelar igualmente',
        message: `El cliente ha pagado ${amount}. Cancelar el pedido NO le devuelve el dinero: para eso usa «Reembolsos (Stripe)».\n\n${base}`,
      };
    }
    return { level: 'warning', title, confirmLabel: 'Cancelar pedido', message: base };
  }

  if (next === 'pending' && paid === true) {
    return {
      level: 'warning', title, confirmLabel: 'Sí, volver a Pendiente',
      message: 'El pedido ya está cobrado. Ponerlo en «Pendiente» lo deja incoherente con el cobro: úsalo solo si lo marcaste por error.',
    };
  }

  return { level: 'default', title, confirmLabel: 'Confirmar cambio', message: `Se cambiará el estado del pedido a «${to}».` };
}

/** Confirmación para cambiar VARIOS pedidos (acción en lote del listado). Solo conoce lo que guarda la tienda (sin consultar Stripe). */
export function bulkChangeConfirm(orders: Order[], next: string): ChangeConfirm {
  const to = label(next);
  const title = `${orders.length} pedido${orders.length === 1 ? '' : 's'}: pasar a «${to}»`;
  const ids = (list: Order[]) => list.slice(0, 8).map((o) => `#${o.id}`).join(', ') + (list.length > 8 ? '…' : '');

  if (MARKS_AS_PAID.has(next)) {
    const unpaid = orders.filter((o) => !o.paidAt);
    if (unpaid.length > 0) {
      return {
        level: 'danger', title, confirmLabel: 'Sí, marcar igualmente',
        message: `${unpaid.length === 1 ? '1 de los pedidos seleccionados NO consta como pagado' : `${unpaid.length} de los pedidos seleccionados NO constan como pagados`} (${ids(unpaid)}).\n\nSi ${unpaid.length === 1 ? 'lo pasas' : 'los pasas'} a «${to}» se ${unpaid.length === 1 ? 'generará su factura y parecerá cobrado' : 'generarán sus facturas y parecerán cobrados'}; si el cliente paga después, el cobro no se anotará. Abre cada pedido para ver su estado real en Stripe.`,
      };
    }
    return { level: 'default', title, confirmLabel: `Marcar como ${to}`, message: 'Todos constan como pagados. Se cambiará el estado y se generarán las facturas que falten.' };
  }

  if (next === 'cancelled') {
    const paid = orders.filter((o) => !!o.paidAt && o.status !== 'refunded');
    return {
      level: paid.length > 0 ? 'danger' : 'warning', title, confirmLabel: 'Cancelar igualmente',
      message: `Se cancelarán y se avisará a los clientes por correo.${paid.length > 0 ? `\n\n${paid.length === 1 ? '1 ya está cobrado' : `${paid.length} ya están cobrados`} (${ids(paid)}): cancelar NO devuelve el dinero, hay que reembolsarlo desde cada pedido.` : ''}`,
    };
  }

  return { level: 'default', title, confirmLabel: 'Confirmar cambio', message: `Se cambiará el estado de ${orders.length} pedido${orders.length === 1 ? '' : 's'} a «${to}».` };
}
