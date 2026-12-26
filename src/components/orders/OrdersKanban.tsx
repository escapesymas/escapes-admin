import React from 'react';
import * as Icons from 'lucide-react';
import { DropshippingStatusBadge, PaymentBadge } from '../Badges';
import { formatPrice } from '../../utils/format';
import type { DropshippingStatus, OrderStatus } from '../../types/admin';

/** Tarjeta del tablero: lo justo para pintarla (el endpoint `orders-board` no trae los artículos). */
export interface OrderBoardCard {
  id: number;
  status: OrderStatus;
  total: number;
  createdAt: string;
  paidAt: string | null;
  nombre: string;
  email: string;
  dropshippingStatus: DropshippingStatus;
  bihrCartId: string | null;
  bihrCartStatus: string | null;
  bihrDeliveryModeOk: boolean | null;
  trackingNumber: string | null;
  refundedAmount: number;
  lineas: number;
}

interface OrdersKanbanProps {
  adminToken: string;
  /** Texto del buscador de la pestaña: también filtra el tablero. */
  search: string;
  /** Abre el detalle del pedido (el tablero solo tiene la tarjeta, no el pedido entero). */
  onOpenOrder: (id: number) => void;
}

/** Cada columna agrupa los estados de la tienda que significan lo mismo para el equipo. */
const COLUMNAS: Array<{ id: string; titulo: string; estados: OrderStatus[]; punto: string }> = [
  { id: 'sin-cobrar', titulo: 'Sin cobrar', estados: ['pending', 'pending_payment', 'payment_failed', 'payment_amount_mismatch'], punto: 'bg-yellow-500' },
  { id: 'pagado', titulo: 'Pagado', estados: ['paid'], punto: 'bg-green-500' },
  { id: 'procesando', titulo: 'Procesando', estados: ['processing'], punto: 'bg-blue-400' },
  { id: 'enviado', titulo: 'Enviado', estados: ['shipped'], punto: 'bg-emerald-500' },
  { id: 'entregado', titulo: 'Entregado', estados: ['delivered', 'completed'], punto: 'bg-zinc-400' },
  { id: 'cerrado', titulo: 'Cancelado / reembolsado', estados: ['cancelled', 'refunded', 'partially_refunded'], punto: 'bg-red-500' },
];

/** Cada cuánto se consulta el tablero (solo con la pestaña a la vista). */
const CADA_CUANTO_MS = 30_000;
/** Cuánto tiempo se resalta una tarjeta que ha cambiado de estado. */
const RESALTAR_MS = 20_000;

const estadoDe = (status: string): string => COLUMNAS.find((c) => c.estados.includes(status as OrderStatus))?.id || 'otros';

const haceCuanto = (desde: Date | null, ahora: number): string => {
  if (!desde) return '—';
  const s = Math.max(0, Math.round((ahora - desde.getTime()) / 1000));
  if (s < 10) return 'ahora mismo';
  if (s < 60) return `hace ${s} s`;
  return `hace ${Math.round(s / 60)} min`;
};

/**
 * OrdersKanban — Tablero de pedidos por estado (26/12/2026)
 *
 * Una columna por situación del pedido. Se refresca solo cada 30 segundos (y al
 * volver a la pestaña) para que se vea cualquier cambio sin recargar. Es de solo
 * lectura: una tarjeta abre el pedido, no cambia su estado.
 */
const OrdersKanban: React.FC<OrdersKanbanProps> = ({ adminToken, search, onOpenOrder }) => {
  const [tarjetas, setTarjetas] = React.useState<OrderBoardCard[]>([]);
  const [cargando, setCargando] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [actualizado, setActualizado] = React.useState<Date | null>(null);
  const [ahora, setAhora] = React.useState(() => Date.now());
  const [ocultarCerrados, setOcultarCerrados] = React.useState(false);
  /** Pedidos que han cambiado de estado desde la última pasada: id → momento del cambio. */
  const [cambiados, setCambiados] = React.useState<Record<number, number>>({});
  const estadoPrevio = React.useRef<Record<number, string>>({});

  const cargar = React.useCallback(async () => {
    try {
      const res = await fetch('/api/admin?action=orders-board', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (res.status === 401) { setError('La sesión ha caducado: vuelve a entrar.'); return; }
      if (!res.ok) throw new Error('respuesta no válida');
      const d = await res.json();
      const nuevas: OrderBoardCard[] = Array.isArray(d.orders) ? d.orders : [];

      // ¿Qué pedidos han cambiado de estado desde la última vez que se miró?
      const mapa: Record<number, string> = {};
      const cambios: Record<number, number> = {};
      const momento = Date.now();
      for (const t of nuevas) {
        mapa[t.id] = t.status;
        const antes = estadoPrevio.current[t.id];
        if (antes && antes !== t.status) cambios[t.id] = momento;
      }
      estadoPrevio.current = mapa;

      setTarjetas(nuevas);
      setCambiados((prev) => {
        const siguiente: Record<number, number> = {};
        for (const [id, ts] of Object.entries(prev)) if (momento - ts < RESALTAR_MS) siguiente[Number(id)] = ts;
        return { ...siguiente, ...cambios };
      });
      setActualizado(new Date());
      setError(null);
    } catch {
      setError('No se ha podido actualizar el tablero. Se reintentará solo.');
    } finally {
      setCargando(false);
    }
  }, [adminToken]);

  React.useEffect(() => {
    cargar();
    const intervalo = setInterval(() => { if (!document.hidden) cargar(); }, CADA_CUANTO_MS);
    const alVolver = () => { if (!document.hidden) cargar(); };
    document.addEventListener('visibilitychange', alVolver);
    return () => { clearInterval(intervalo); document.removeEventListener('visibilitychange', alVolver); };
  }, [cargar]);

  // Para que el «actualizado hace X» no se quede congelado entre consultas.
  React.useEffect(() => {
    const t = setInterval(() => setAhora(Date.now()), 15_000);
    return () => clearInterval(t);
  }, []);

  const q = search.trim().toLowerCase();
  const visibles = tarjetas.filter((t) => {
    if (ocultarCerrados && estadoDe(t.status) === 'cerrado') return false;
    if (!q) return true;
    return `#${t.id}`.includes(q) || String(t.id).includes(q) || t.nombre.toLowerCase().includes(q) || t.email.toLowerCase().includes(q);
  });

  return (
    <div className="space-y-4">
      {/* Barra de estado del tablero */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-tech-muted">
          <span className={`w-2 h-2 rounded-full ${error ? 'bg-red-500' : 'bg-green-500'}`} />
          {error ? (
            <span className="text-red-400 font-bold">{error}</span>
          ) : (
            <span>
              Se actualiza solo cada 30 s · última vez <strong className="text-zinc-300">{haceCuanto(actualizado, ahora)}</strong>
              {cargando && ' · cargando…'}
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-zinc-400">
            <input
              type="checkbox"
              checked={ocultarCerrados}
              onChange={(e) => setOcultarCerrados(e.target.checked)}
              className="w-4 h-4 rounded border-tech-border bg-[#1a1b1e] text-tech-yellow focus:ring-tech-yellow cursor-pointer"
            />
            Ocultar cancelados y entregados
          </label>
          <button
            onClick={cargar}
            className="bg-[#1a1b1e] hover:bg-tech-border border border-tech-border text-zinc-300 px-3 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <Icons.RefreshCw className="w-3.5 h-3.5" />
            Actualizar
          </button>
        </div>
      </div>

      {/* Columnas */}
      <div className="flex gap-4 overflow-x-auto pb-3">
        {COLUMNAS.filter((c) => !(ocultarCerrados && c.id === 'cerrado')).map((columna) => {
          const suyas = visibles.filter((t) => estadoDe(t.status) === columna.id);
          const suma = suyas.reduce((s, t) => s + (Number(t.total) || 0), 0);
          return (
            <div key={columna.id} className="min-w-[270px] flex-1 bg-[#1a1b1e]/50 border border-tech-border rounded-2xl p-3">
              <div className="flex items-center justify-between gap-2 mb-3 px-1">
                <div className="flex items-center gap-2">
                  <span className={`w-2 h-2 rounded-full ${columna.punto}`} />
                  <h4 className="text-[11px] font-black uppercase tracking-wider text-zinc-300">{columna.titulo}</h4>
                </div>
                <span className="text-[10px] font-black text-tech-muted" title={`${suyas.length} pedidos · ${formatPrice(suma)}`}>
                  {suyas.length} · {formatPrice(suma)}
                </span>
              </div>

              <div className="space-y-2 max-h-[60vh] overflow-y-auto pr-1">
                {suyas.length === 0 ? (
                  <p className="text-[11px] text-zinc-600 italic text-center py-6">Ningún pedido</p>
                ) : suyas.map((t) => {
                  const cambiado = ahora - (cambiados[t.id] || 0) < RESALTAR_MS;
                  const pagadoSinEnviar = Boolean(t.paidAt) && t.dropshippingStatus === 'not_sent';
                  return (
                    <button
                      key={t.id}
                      onClick={() => onOpenOrder(t.id)}
                      title="Abrir el pedido"
                      className={`w-full text-left bg-tech-card hover:border-tech-yellow/40 border rounded-xl p-3 transition-colors cursor-pointer ${
                        cambiado ? 'border-tech-yellow ring-1 ring-tech-yellow/40' : 'border-tech-border'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="font-black text-tech-text text-sm">#{t.id}</span>
                        <span className="text-[10px] text-tech-muted">
                          {new Date(t.createdAt).toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit' })}
                        </span>
                      </div>
                      <p className="text-xs font-bold text-zinc-300 truncate">{t.nombre || 'Sin nombre'}</p>
                      {t.email && <p className="text-[10px] text-zinc-500 font-mono truncate">{t.email}</p>}
                      <div className="flex items-center justify-between gap-2 mt-2">
                        <span className="font-black italic text-zinc-200 text-xs">{formatPrice(t.total)}</span>
                        <span className="text-[10px] text-tech-muted">
                          {t.lineas} {t.lineas === 1 ? 'línea' : 'líneas'}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 mt-2">
                        <PaymentBadge status={t.status} paidAt={t.paidAt} refundedAmount={t.refundedAmount} />
                        <DropshippingStatusBadge status={t.dropshippingStatus} trackingNumber={t.trackingNumber} />
                        {pagadoSinEnviar && (
                          <span
                            className="px-1.5 py-0.5 rounded text-[9px] font-black uppercase border border-amber-600/60 text-amber-400"
                            title="El pedido está cobrado y todavía no se ha pedido a Bihr"
                          >
                            Sin pedir a Bihr
                          </span>
                        )}
                        {cambiado && (
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-black uppercase bg-tech-yellow/15 text-tech-yellow border border-tech-yellow/30">
                            Cambiado
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <p className="text-[11px] text-zinc-600">
        El tablero es de solo lectura: al tocar una tarjeta se abre el pedido, que es donde se cambia su estado.
      </p>
    </div>
  );
};

export default OrdersKanban;
