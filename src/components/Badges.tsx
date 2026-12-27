import React from 'react';

export const OrderStatusBadge = ({ status }: { status: string }) => {
  const map: Record<string, string> = {
    pending: 'bg-yellow-950/20 text-yellow-500 border-yellow-900/30',
    processing: 'bg-blue-950/20 text-blue-400 border-blue-900/30',
    completed: 'bg-green-950/20 text-green-500 border-green-900/30',
    cancelled: 'bg-red-950/20 text-red-500 border-red-900/30',
    refunded: 'bg-sky-950/20 text-sky-400 border-sky-900/30',
    partially_refunded: 'bg-sky-950/20 text-sky-400 border-sky-900/30',
    pending_payment: 'bg-yellow-950/20 text-yellow-500 border-yellow-900/30',
    payment_failed: 'bg-red-950/20 text-red-500 border-red-900/30',
    paid: 'bg-green-950/20 text-green-500 border-green-900/30',
    shipped: 'bg-emerald-950/20 text-emerald-400 border-emerald-900/30',
    delivered: 'bg-green-950/20 text-green-500 border-green-900/30',
    payment_amount_mismatch: 'bg-red-950/20 text-red-500 border-red-900/30',
  };
  const labels: Record<string, string> = {
    pending: 'Pendiente',
    processing: 'Procesando',
    completed: 'Completado',
    cancelled: 'Cancelado',
    refunded: 'Reembolsado',
    partially_refunded: 'Reembolso parcial',
    pending_payment: 'Pendiente de pago',
    payment_failed: 'Pago fallido',
    paid: 'Pagado',
    shipped: 'Enviado',
    delivered: 'Entregado',
    payment_amount_mismatch: 'Importe no coincide',
  };
  return (
    <span className={`px-2.5 py-0.5 rounded text-[9px] font-black uppercase italic border ${map[status] || 'bg-[#1a1b1e] text-tech-muted border-tech-border'}`}>
      {labels[status] || status}
    </span>
  );
};

export const DropshippingStatusBadge = ({ status, trackingNumber, trackingUrl }: { status: string; trackingNumber?: string | null; trackingUrl?: string | null }) => {
  const map: Record<string, string> = {
    not_sent: 'bg-zinc-955 text-zinc-550 border-tech-border',
    pending_bihr: 'bg-amber-955/20 text-amber-500 border-amber-900/30 animate-pulse',
    ordered: 'bg-blue-955/20 text-blue-400 border-blue-900/30',
    shipped: 'bg-emerald-955/20 text-emerald-500 border-emerald-900/30',
    cancelled: 'bg-red-955/20 text-red-500 border-red-900/30',
    error: 'bg-red-955/20 text-red-500 border-red-900/30',
  };
  const labels: Record<string, string> = {
    not_sent: 'No Enviado',
    pending_bihr: 'Pendiente',
    ordered: 'Pedido a Bihr',
    shipped: 'Enviado',
    cancelled: 'Cancelado',
    error: 'Error en Bihr',
  };

  return (
    <div className="flex flex-col items-start gap-1">
      <span className={`px-2.5 py-0.5 rounded text-[9px] font-black uppercase italic border ${map[status] || 'bg-[#1a1b1e] text-zinc-550 border-tech-border'}`}>
        {labels[status] || 'No Enviado'}
      </span>
      {status === 'shipped' && trackingNumber && (
        <div className="flex items-center gap-1 mt-0.5">
          <span className="text-[9px] font-mono text-tech-muted">Track:</span>
          {trackingUrl ? (
            <a href={trackingUrl} target="_blank" rel="noreferrer" className="text-[9px] font-mono font-bold text-blue-400 hover:text-blue-300 underline">
              {trackingNumber}
            </a>
          ) : (
            <span className="text-[9px] font-mono font-bold text-[#cbd5e1]">{trackingNumber}</span>
          )}
        </div>
      )}
    </div>
  );
};

/**
 * Pago según la tienda (no consulta a Stripe: eso lo hace el detalle del pedido). «Sin pagar» = la tienda no tiene ningún cobro anotado.
 */
export const PaymentBadge = ({ status, paidAt, refundedAmount, lastPaymentError }: { status: string; paidAt?: string | null; refundedAmount?: number; lastPaymentError?: string | null }) => {
  let cls = 'bg-yellow-950/20 text-yellow-500 border-yellow-900/30';
  let text = 'Sin pagar';
  if (status === 'cancelled') { cls = 'bg-[#1a1b1e] text-tech-muted border-tech-border'; text = '—'; }
  else if (status === 'refunded') { cls = 'bg-sky-950/20 text-sky-400 border-sky-900/30'; text = 'Reembolsado'; }
  else if (paidAt) { cls = 'bg-green-950/20 text-green-500 border-green-900/30'; text = (refundedAmount ?? 0) > 0 ? 'Cobrado (reemb. parcial)' : 'Cobrado'; }
  else if (lastPaymentError) { cls = 'bg-red-950/20 text-red-500 border-red-900/30'; text = 'Pago fallido'; }
  return (
    <span
      className={`px-2.5 py-0.5 rounded text-[9px] font-black uppercase italic border whitespace-nowrap ${cls}`}
      title={lastPaymentError || (paidAt ? 'La tienda tiene el cobro anotado' : 'La tienda no tiene ningún cobro anotado: abre el pedido para ver el estado real en Stripe')}
    >
      {text}
    </span>
  );
};
