import React, { useCallback, useEffect, useState } from 'react';
import * as Icons from 'lucide-react';
import type { Review, ReviewStatus } from '../../types/admin';

/**
 * Reseñas: las de un producto dentro de su ficha (con `productId`) o todas
 * juntas en la pestaña «Reseñas» (sin él).
 *
 * La pestaña se quitó el 19/12/2026 y volvió el 31/12/2026: sin un listado, una
 * reseña ya aprobada no se veía en ningún sitio sin saber de qué producto era.
 */

interface ProductReviewsPanelProps {
  adminToken: string;
  productId?: number;
  /** Avisa al panel para que renueve el contador de reseñas pendientes. */
  onChanged?: () => void;
}

const STATUS_BADGE: Record<ReviewStatus, { label: string; cls: string }> = {
  approved: { label: 'Aprobada', cls: 'bg-emerald-950/40 text-emerald-400 border-emerald-800/40' },
  pending: { label: 'Pendiente', cls: 'bg-amber-950/40 text-amber-400 border-amber-800/40' },
  rejected: { label: 'Rechazada', cls: 'bg-red-950/40 text-red-400 border-red-800/40' },
};

export const ProductReviewsPanel: React.FC<ProductReviewsPanelProps> = ({ adminToken, productId, onChanged }) => {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [total, setTotal] = useState(0);
  const [filter, setFilter] = useState<'all' | ReviewStatus>('all');

  const headers = { Authorization: `Bearer ${adminToken}` };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ action: 'reviews-list', limit: '100' });
      if (productId) params.set('productId', String(productId));
      const res = await fetch(`/api/admin?${params.toString()}`, { headers });
      if (res.ok) {
        const data = await res.json();
        setReviews(Array.isArray(data.reviews) ? data.reviews : []);
        setTotal(Number(data.total) || 0);
      }
    } catch {
      setReviews([]);
    } finally {
      setLoading(false);
    }
  }, [productId, adminToken]);

  useEffect(() => { load(); }, [load]);

  const setStatus = async (reviewId: number, status: ReviewStatus) => {
    setBusyId(reviewId);
    try {
      const res = await fetch('/api/admin?action=update-review-status', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ reviewId, status }),
      });
      if (res.ok) {
        await load();
        onChanged?.();
      }
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (reviewId: number) => {
    if (!window.confirm('¿Eliminar la reseña definitivamente?')) return;
    setBusyId(reviewId);
    try {
      const res = await fetch('/api/admin?action=delete-review', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ reviewId }),
      });
      if (res.ok) {
        await load();
        onChanged?.();
      }
    } finally {
      setBusyId(null);
    }
  };

  const shown = filter === 'all' ? reviews : reviews.filter((r) => r.status === filter);
  const pending = reviews.filter((r) => r.status !== 'approved').length;
  const average = reviews.length
    ? (reviews.reduce((a, r) => a + (Number(r.rating) || 0), 0) / reviews.length).toFixed(1)
    : '—';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-[10px] font-black uppercase tracking-widest text-tech-muted">
          {reviews.length} reseña{reviews.length === 1 ? '' : 's'}
          {reviews.length > 0 && <> · media {average}/5</>}
          {pending > 0 && <span className="ml-2 text-amber-400">{pending} sin moderar</span>}
        </p>
        <div className="flex items-center gap-1.5 ml-auto">
          {([['all', 'Todas'], ['pending', 'Pendientes'], ['approved', 'Aprobadas'], ['rejected', 'Rechazadas']] as const).map(([id, label]) => (
            <button key={id} onClick={() => setFilter(id)}
              className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider border transition-all ${
                filter === id ? 'bg-tech-yellow/15 text-tech-yellow border-tech-yellow/30' : 'bg-[#1a1b1e] text-tech-muted border-tech-border hover:text-tech-text'
              }`}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {loading && (
        <p className="text-xs text-tech-muted italic flex items-center gap-2">
          <Icons.Loader2 size={13} className="animate-spin" /> Cargando reseñas…
        </p>
      )}
      {!loading && shown.length === 0 && (
        <p className="text-xs text-tech-muted italic py-6 text-center border border-dashed border-tech-border rounded-xl">
          {productId ? 'Este producto no tiene reseñas' : 'Todavía no hay reseñas'}{filter !== 'all' ? ' con ese estado' : ''}.
        </p>
      )}

      <ul className="space-y-2">
        {shown.map((r) => (
          <li key={r.id} className="bg-[#1a1b1e] border border-tech-border rounded-xl p-3 space-y-2">
            {!productId && (
              <p className="text-[11px] text-tech-muted">
                {r.product_name || `Producto #${r.product_id}`}
                {r.product_sku && (
                  <a href={`https://escapesymas.com/producto/${encodeURIComponent(r.product_sku)}#opiniones`}
                    target="_blank" rel="noreferrer" className="ml-2 font-mono text-tech-yellow hover:underline">
                    {r.product_sku}
                  </a>
                )}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex items-center gap-0.5 text-amber-400">
                {[1, 2, 3, 4, 5].map((s) => (
                  <Icons.Star key={s} size={12} className={s <= Number(r.rating) ? 'fill-amber-400' : 'text-zinc-700'} />
                ))}
              </span>
              {r.title && <span className="text-xs font-bold text-tech-text">{r.title}</span>}
              <span className={`px-2 py-0.5 rounded text-[9px] font-black uppercase tracking-wider border ${STATUS_BADGE[r.status]?.cls || ''}`}>
                {STATUS_BADGE[r.status]?.label || r.status}
              </span>
              {r.verified_purchase && (
                <span className="text-[9px] font-mono uppercase text-tech-muted border border-tech-border rounded px-1.5 py-0.5">Compra verificada</span>
              )}
              <span className="ml-auto text-[10px] text-tech-muted font-mono">
                {r.username || r.user_email || 'Cliente'} · {new Date(r.created_at).toLocaleDateString('es-ES')}
              </span>
            </div>
            {r.content && <p className="text-xs text-tech-text whitespace-pre-wrap leading-relaxed">{r.content}</p>}
            <div className="flex items-center gap-2 pt-1">
              {r.status !== 'approved' && (
                <button onClick={() => setStatus(r.id, 'approved')} disabled={busyId === r.id}
                  className="px-2.5 py-1 rounded text-[10px] font-black uppercase tracking-wider bg-emerald-950/40 text-emerald-400 border border-emerald-800/40 hover:bg-emerald-900/40 disabled:opacity-50">
                  Aprobar
                </button>
              )}
              {r.status !== 'rejected' && (
                <button onClick={() => setStatus(r.id, 'rejected')} disabled={busyId === r.id}
                  className="px-2.5 py-1 rounded text-[10px] font-black uppercase tracking-wider bg-amber-950/40 text-amber-400 border border-amber-800/40 hover:bg-amber-900/40 disabled:opacity-50">
                  Rechazar
                </button>
              )}
              <button onClick={() => remove(r.id)} disabled={busyId === r.id}
                className="px-2.5 py-1 rounded text-[10px] font-black uppercase tracking-wider bg-red-950/30 text-red-400 border border-red-900/40 hover:bg-red-900/40 disabled:opacity-50 ml-auto">
                Eliminar
              </button>
            </div>
          </li>
        ))}
      </ul>
      {total > reviews.length && (
        <p className="text-[10px] text-tech-muted italic text-center">Se muestran las {reviews.length} más recientes de {total}.</p>
      )}
    </div>
  );
};

export default ProductReviewsPanel;
