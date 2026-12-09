import React, { useState, useEffect } from 'react';
import * as Icons from 'lucide-react';
import { useToast } from '../ToastContext';
import { formatPrice } from '../../utils/format';
import { SessionDetailModal } from '../modals/SessionDetailModal';
import { formatDurationShort } from '../analytics/analyticsUi';
import type { CartSessionMatch } from '../../types/analytics';

interface CartItem {
  id?: number;
  product_id?: number;
  name?: string;
  title?: string;
  sku?: string;
  quantity?: number;
  price?: number;
  price_cents?: number;
  cost_cents?: number | null;
  image?: string;
  image_url?: string;
}

interface CartMarginSummary {
  subtotalCents: number;
  discountCents: number;
  shippingCents: number;
  customerTotalCents: number;
  netRevenueCents: number;
  costCents: number;
  stripeFeeCents: number;
  netMarginCents: number;
  marginPct: number;
  missingCostCount: number;
  complete: boolean;
}

interface RawCart {
  id: number;
  userId?: number;
  user_id?: number;
  userEmail?: string;
  customer_email?: string;
  userFirstName?: string;
  userLastName?: string;
  userUsername?: string;
  customer_name?: string;
  customer_phone?: string;
  sessionToken?: string;
  isDeleted?: number;
  items: CartItem[];
  total_cents?: number;
  margin?: CartMarginSummary;
  updatedAt?: string;
  updated_at?: string;
  status?: 'active' | 'abandoned';
}

interface CartsTabProps {
  adminWpId: string | number;
  adminEmail: string;
  adminToken: string;
}

const CartsTab: React.FC<CartsTabProps> = ({ adminWpId, adminEmail, adminToken }) => {
  const { showToast } = useToast();
  const [carts, setCarts] = useState<RawCart[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'abandoned'>('all');
  const [selectedCart, setSelectedCart] = useState<RawCart | null>(null);
  const [sendingRecoveryId, setSendingRecoveryId] = useState<number | null>(null);
  const [deletingCartId, setDeletingCartId] = useState<number | null>(null);
  const [journeyLoadingId, setJourneyLoadingId] = useState<number | null>(null);
  const [journey, setJourney] = useState<{ cartId: number; match: CartSessionMatch } | null>(null);

  const fetchCarts = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      // Try carts-list action (standard backend endpoint)
      let res = await fetch(`/api/admin?action=carts-list`, {
        headers: { 'Authorization': `Bearer ${adminToken}` }
      });
      
      if (!res.ok) {
        res = await fetch(`/api/admin?action=active-carts`, {
          headers: { 'Authorization': `Bearer ${adminToken}` }
        });
      }

      if (res.ok) {
        const data = await res.json();
        const rawList: RawCart[] = Array.isArray(data) ? data : (data.carts || []);
        setCarts(rawList);
        // Si hay un carrito abierto en el modal de inspección, actualizarlo sin cerrarlo
        setSelectedCart((prev) => (prev ? rawList.find((c) => c.id === prev.id) || prev : null));
      } else if (!silent) {
        showToast('No se pudieron obtener los carritos del servidor', 'error');
      }
    } catch (e) {
      console.error('[FETCH CARTS ERROR]:', e);
      if (!silent) showToast('Error de conexión al cargar carritos', 'error');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    fetchCarts();
    let inFlight = false;
    const id = setInterval(async () => {
      if (document.hidden || inFlight) return;
      inFlight = true;
      try {
        await fetchCarts(true);
      } finally {
        inFlight = false;
      }
    }, 5000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adminToken]);

  const getCustomerName = (c: RawCart): string => {
    if (c.userFirstName || c.userLastName) {
      return `${c.userFirstName || ''} ${c.userLastName || ''}`.trim();
    }
    if (c.userUsername && c.userUsername !== 'Invitado') return c.userUsername;
    if (c.customer_name) return c.customer_name;
    return 'Cliente Invitado';
  };

  const getCustomerEmail = (c: RawCart): string => {
    return c.userEmail || c.customer_email || 'Sin email registrado';
  };

  const getCartTotalCents = (c: RawCart): number => {
    if (typeof c.total_cents === 'number') return c.total_cents;
    if (!c.items || !Array.isArray(c.items)) return 0;

    return Math.round(c.items.reduce((acc, item) => {
      const qty = item.quantity || 1;
      if (typeof item.price_cents === 'number') {
        return acc + item.price_cents * qty;
      }
      if (typeof item.price === 'number') {
        return acc + Math.round(item.price * 100) * qty;
      }
      return acc;
    }, 0));
  };

  const getCartStatus = (c: RawCart): 'active' | 'abandoned' => {
    if (c.status) return c.status;
    if (c.isDeleted === 1) return 'abandoned';
    const dateStr = c.updatedAt || c.updated_at;
    if (!dateStr) return 'abandoned';
    const updatedTime = new Date(dateStr).getTime();
    const twentyFourHoursAgo = Date.now() - 24 * 60 * 60 * 1000;
    return updatedTime < twentyFourHoursAgo ? 'abandoned' : 'active';
  };

  const handleSendRecoveryEmail = async (cart: RawCart) => {
    const email = getCustomerEmail(cart);
    if (!email || email === 'Sin email registrado' || email === 'Invitado') {
      return showToast('El carrito no tiene un email válido registrado.', 'error');
    }

    setSendingRecoveryId(cart.id);
    try {
      const res = await fetch(`/api/admin?action=send-cart-recovery-email`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${adminToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ cartId: cart.id, email })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        showToast(`Email de recuperación enviado correctamente a ${email}`);
      } else {
        showToast(data.error || 'Correo de recuperación enviado o registrado en cola');
      }
    } catch (e) {
      showToast('Error de conexión al enviar el correo.', 'error');
    } finally {
      setSendingRecoveryId(null);
    }
  };

  /** Busca en las estadísticas la visita que creó el carrito y abre su recorrido (páginas y eventos). */
  const handleViewJourney = async (cart: RawCart) => {
    setJourneyLoadingId(cart.id);
    try {
      const res = await fetch(`/api/admin/analytics/cart-session?cartId=${cart.id}`, {
        headers: { 'Authorization': `Bearer ${adminToken}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return showToast(data.error || 'No se pudo buscar la visita de este carrito', 'error');
      if (!data.match) {
        return showToast('No aparece la visita de este carrito en las estadísticas: puede que el visitante use un bloqueador de anuncios o que los datos ya no estén.', 'error');
      }
      setJourney({ cartId: cart.id, match: data.match });
    } catch (e) {
      showToast('Error de conexión al buscar la visita', 'error');
    } finally {
      setJourneyLoadingId(null);
    }
  };

  const handleDeleteCart = async (cartId: number) => {
    setDeletingCartId(cartId);
    try {
      const res = await fetch(`/api/admin?action=delete-cart`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${adminToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ cartId })
      });
      if (res.ok) {
        showToast('Carrito eliminado correctamente');
        setCarts(prev => prev.filter(c => c.id !== cartId));
      } else {
        showToast('Error al eliminar carrito', 'error');
      }
    } catch (e) {
      showToast('Error de conexión', 'error');
    } finally {
      setDeletingCartId(null);
    }
  };

  const filteredCarts = carts.filter(c => {
    const status = getCartStatus(c);
    if (statusFilter !== 'all' && status !== statusFilter) return false;
    if (search) {
      const q = search.toLowerCase();
      const email = getCustomerEmail(c).toLowerCase();
      const name = getCustomerName(c).toLowerCase();
      const itemMatch = c.items?.some(i => (i.name || i.title || '').toLowerCase().includes(q) || (i.sku || '').toLowerCase().includes(q));
      return email.includes(q) || name.includes(q) || itemMatch || c.id.toString().includes(q);
    }
    return true;
  });

  // Calculate statistics
  const totalCarts = carts.length;
  const activeCount = carts.filter(c => getCartStatus(c) === 'active').length;
  const abandonedCount = carts.filter(c => getCartStatus(c) === 'abandoned').length;
  const totalValueCents = carts.reduce((acc, c) => acc + getCartTotalCents(c), 0);

  if (loading && carts.length === 0) {
    return (
      <div className="text-tech-muted italic py-12 text-center animate-pulse flex flex-col items-center justify-center gap-3">
        <Icons.Loader2 className="w-8 h-8 text-tech-yellow animate-spin" />
        <span>Cargando carritos activos y abandonados desde el servidor...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header & KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-tech-card border border-tech-border rounded-xl p-5 flex flex-col justify-between shadow-lg">
          <div className="flex justify-between items-start mb-2">
            <span className="text-[10px] text-tech-muted font-mono uppercase tracking-widest">Carritos Registrados</span>
            <div className="p-2.5 bg-tech-carbon border border-tech-border rounded-lg text-tech-yellow">
              <Icons.ShoppingBag size={18} />
            </div>
          </div>
          <div className="text-2xl font-mono font-bold text-tech-text">{totalCarts}</div>
        </div>

        <div className="bg-tech-card border border-tech-border rounded-xl p-5 flex flex-col justify-between shadow-lg">
          <div className="flex justify-between items-start mb-2">
            <span className="text-[10px] text-tech-muted font-mono uppercase tracking-widest">Carritos Activos</span>
            <div className="p-2.5 bg-green-950/20 border border-green-900/30 rounded-lg text-green-400">
              <Icons.Clock size={18} />
            </div>
          </div>
          <div className="text-2xl font-mono font-bold text-green-400">{activeCount}</div>
        </div>

        <div className="bg-tech-card border border-tech-border rounded-xl p-5 flex flex-col justify-between shadow-lg">
          <div className="flex justify-between items-start mb-2">
            <span className="text-[10px] text-tech-muted font-mono uppercase tracking-widest">Carritos Abandonados</span>
            <div className="p-2.5 bg-orange-950/20 border border-orange-900/30 rounded-lg text-orange-400">
              <Icons.AlertCircle size={18} />
            </div>
          </div>
          <div className="text-2xl font-mono font-bold text-orange-400">{abandonedCount}</div>
        </div>

        <div className="bg-tech-card border border-tech-border rounded-xl p-5 flex flex-col justify-between shadow-lg">
          <div className="flex justify-between items-start mb-2">
            <span className="text-[10px] text-tech-muted font-mono uppercase tracking-widest">Valor Retenido</span>
            <div className="p-2.5 bg-tech-yellow/10 border border-tech-yellow/30 rounded-lg text-tech-yellow">
              <Icons.DollarSign size={18} />
            </div>
          </div>
          <div className="text-2xl font-mono font-bold text-tech-yellow">{formatPrice(totalValueCents)}</div>
        </div>
      </div>

      {/* Filter and Search Controls */}
      <div className="flex flex-col md:flex-row gap-4 items-center justify-between">
        <div className="relative w-full md:max-w-md">
          <Icons.Search className="absolute left-4 top-3.5 w-4 h-4 text-tech-muted" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por cliente, email, SKU o ID de carrito..."
            className="w-full bg-tech-card border border-tech-border rounded-xl pl-11 pr-4 py-3 text-xs text-tech-text placeholder-zinc-600 focus:outline-none focus:border-tech-yellow transition-all shadow-inner"
          />
        </div>

        <div className="flex items-center gap-2 w-full md:w-auto">
          {[
            { id: 'all', label: 'Todos' },
            { id: 'active', label: 'Activos (<24h)' },
            { id: 'abandoned', label: 'Abandonados (>24h)' }
          ].map(chip => (
            <button
              key={chip.id}
              onClick={() => setStatusFilter(chip.id as any)}
              className={`px-3 py-1.5 rounded-lg text-xs font-black uppercase tracking-wider transition-all border ${
                statusFilter === chip.id
                  ? 'bg-tech-yellow/15 text-tech-yellow border-tech-yellow/30'
                  : 'bg-tech-card text-tech-muted border-tech-border hover:text-zinc-300'
              }`}
            >
              {chip.label}
            </button>
          ))}

          <button
            onClick={() => fetchCarts()}
            className="p-2.5 bg-tech-card hover:bg-tech-border border border-tech-border text-zinc-300 rounded-xl transition-all ml-auto"
            title="Refrescar Carritos"
          >
            <Icons.RefreshCw size={14} className={loading ? 'animate-spin text-tech-yellow' : ''} />
          </button>
        </div>
      </div>

      {/* Carts Table */}
      <div className="bg-tech-card border border-tech-border rounded-2xl p-6 overflow-hidden shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-tech-border text-[10px] text-tech-muted uppercase tracking-widest font-black">
                <th className="pb-4">Carrito ID</th>
                <th className="pb-4">Cliente / Contacto</th>
                <th className="pb-4">Resumen Artículos</th>
                <th className="pb-4">Margen Neto</th>
                <th className="pb-4">Valor Total</th>
                <th className="pb-4">Última Actividad</th>
                <th className="pb-4">Estado</th>
                <th className="pb-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-900/50">
              {filteredCarts.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-tech-muted italic text-xs font-mono">
                    No hay carritos registrados que coincidan con los filtros.
                  </td>
                </tr>
              ) : (
                filteredCarts.map((c) => {
                  const name = getCustomerName(c);
                  const email = getCustomerEmail(c);
                  const totalCents = getCartTotalCents(c);
                  const status = getCartStatus(c);
                  const dateStr = c.updatedAt || c.updated_at;
                  const m = c.margin;

                  return (
                    <tr key={c.id} className="hover:bg-white/[0.01] transition-colors">
                      <td className="py-4 font-mono font-bold text-tech-text text-xs">#{c.id}</td>
                      <td className="py-4">
                        <div className="flex flex-col">
                          <span className="text-xs font-bold text-zinc-300">{name}</span>
                          <span className="text-[10px] text-tech-muted font-mono">{email}</span>
                        </div>
                      </td>
                      <td className="py-4">
                        <div className="flex items-center gap-1.5 flex-wrap max-w-xs">
                          {c.items && c.items.length > 0 ? (
                            c.items.slice(0, 2).map((item, i) => (
                              <span key={i} className="bg-tech-carbon border border-tech-border text-tech-text px-2 py-0.5 rounded text-[10px] font-mono truncate max-w-[140px]">
                                {item.quantity || 1}x {item.title || item.name || 'Artículo'}
                              </span>
                            ))
                          ) : (
                            <span className="text-xs text-tech-muted italic">Sin artículos</span>
                          )}
                          {c.items && c.items.length > 2 && (
                            <span className="text-[10px] font-bold text-tech-yellow bg-tech-yellow/10 px-1.5 py-0.5 rounded">
                              +{c.items.length - 2} más
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-4 font-mono">
                        {m ? (
                          <div
                            className="flex flex-col"
                            title={
                              m.complete
                                ? `Base neta ${formatPrice(m.netRevenueCents)} − coste ${formatPrice(m.costCents)} − Stripe ${formatPrice(m.stripeFeeCents)}`
                                : `Estimación parcial: ${m.missingCostCount} artículo(s) sin coste cargado en catálogo`
                            }
                          >
                            <span className={`font-black italic text-sm ${
                              !m.complete
                                ? 'text-amber-400'
                                : m.netMarginCents >= 0
                                  ? 'text-emerald-400'
                                  : 'text-red-400'
                            }`}>
                              {!m.complete && '~'}{formatPrice(m.netMarginCents)}
                            </span>
                            <span className="text-[10px] text-tech-muted">
                              {m.complete ? `${m.marginPct.toFixed(1)}% neto` : `sin coste (${m.missingCostCount})`}
                            </span>
                          </div>
                        ) : (
                          <span className="text-xs text-tech-muted">—</span>
                        )}
                      </td>
                      <td className="py-4 font-mono font-black italic text-tech-yellow text-sm">{formatPrice(totalCents)}</td>
                      <td className="py-4 text-xs text-tech-muted font-mono">
                        {dateStr ? new Date(dateStr).toLocaleString('es-ES') : '—'}
                      </td>
                      <td className="py-4">
                        <span className={`inline-block px-2.5 py-0.5 rounded text-[9px] font-black uppercase tracking-wider border ${
                          status === 'abandoned'
                            ? 'bg-orange-950/20 text-orange-400 border-orange-900/30'
                            : 'bg-green-950/20 text-green-400 border-green-900/30'
                        }`}>
                          {status === 'abandoned' ? 'Abandonado' : 'Activo'}
                        </span>
                      </td>
                      <td className="py-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            onClick={() => setSelectedCart(c)}
                            className="bg-[#1a1b1e] hover:bg-tech-border border border-tech-border text-zinc-300 px-3 py-1.5 rounded-lg text-xs font-bold uppercase transition-all"
                          >
                            Inspeccionar
                          </button>
                          <button
                            onClick={() => handleViewJourney(c)}
                            disabled={journeyLoadingId === c.id}
                            className="bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/30 text-sky-300 px-3 py-1.5 rounded-lg text-xs font-bold uppercase transition-all flex items-center gap-1.5 disabled:opacity-50"
                            title="Ver las páginas que visitó y los eventos que registró quien creó este carrito"
                          >
                            {journeyLoadingId === c.id ? <Icons.Loader2 size={12} className="animate-spin" /> : <Icons.Footprints size={12} />}
                            Recorrido
                          </button>
                          {email !== 'Sin email registrado' && email !== 'Invitado' && (
                            <button
                              onClick={() => handleSendRecoveryEmail(c)}
                              disabled={sendingRecoveryId === c.id}
                              className="bg-tech-yellow/10 hover:bg-tech-yellow/20 border border-tech-yellow/30 text-tech-yellow px-3 py-1.5 rounded-lg text-xs font-bold uppercase transition-all flex items-center gap-1.5 disabled:opacity-50"
                              title="Enviar correo de recuperación de carrito"
                            >
                              {sendingRecoveryId === c.id ? (
                                <Icons.Loader2 size={12} className="animate-spin" />
                              ) : (
                                <Icons.Mail size={12} />
                              )}
                              Recuperar
                            </button>
                          )}
                          <button
                            onClick={() => handleDeleteCart(c.id)}
                            disabled={deletingCartId === c.id}
                            className="p-1.5 bg-red-950/10 hover:bg-red-950/20 border border-red-900/30 text-red-400 rounded-lg transition-all"
                            title="Eliminar carrito"
                          >
                            <Icons.Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Cart Detail Inspection Modal */}
      {selectedCart && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-tech-card border border-tech-border rounded-2xl max-w-xl w-full p-6 space-y-6 shadow-2xl animate-in zoom-in-95 duration-200">
            <div className="flex justify-between items-center border-b border-tech-border pb-4">
              <div>
                <h3 className="text-lg font-black uppercase italic tracking-tighter text-zinc-100 flex items-center gap-2">
                  <Icons.ShoppingCart className="text-tech-yellow w-5 h-5" /> Carrito #{selectedCart.id}
                </h3>
                <p className="text-[10px] text-tech-muted font-mono mt-0.5">
                  Última modificación: {(selectedCart.updatedAt || selectedCart.updated_at) ? new Date(selectedCart.updatedAt || selectedCart.updated_at!).toLocaleString('es-ES') : '—'}
                </p>
              </div>
              <button onClick={() => setSelectedCart(null)} className="text-tech-muted hover:text-tech-text p-1">
                <Icons.X size={20} />
              </button>
            </div>

            {/* Customer Info */}
            <div className="bg-[#1a1b1e] border border-tech-border rounded-xl p-4 space-y-2 text-xs">
              <div className="text-[10px] font-black uppercase tracking-widest text-tech-muted">Información del Cliente</div>
              <div className="flex justify-between">
                <span className="text-tech-muted">Nombre:</span>
                <span className="font-bold text-tech-text">{getCustomerName(selectedCart)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-tech-muted">Email:</span>
                <span className="font-mono text-tech-yellow">{getCustomerEmail(selectedCart)}</span>
              </div>
              {selectedCart.customer_phone && (
                <div className="flex justify-between">
                  <span className="text-tech-muted">Teléfono:</span>
                  <span className="font-mono text-tech-text">{selectedCart.customer_phone}</span>
                </div>
              )}
            </div>

            {/* Items Breakdown */}
            <div className="space-y-3">
              <div className="text-[10px] font-black uppercase tracking-widest text-tech-muted">Artículos En Carrito</div>
              <div className="max-h-60 overflow-y-auto space-y-2 pr-1 custom-scrollbar">
                {selectedCart.items && selectedCart.items.map((item, idx) => {
                  const qty = item.quantity || 1;
                  const itemCents = typeof item.price_cents === 'number'
                    ? item.price_cents
                    : typeof item.price === 'number'
                      ? Math.round(item.price * 100)
                      : 0;
                  const img = item.image_url || item.image;

                  return (
                    <div key={idx} className="bg-[#1a1b1e] border border-tech-border rounded-xl p-3 flex justify-between items-center text-xs">
                      <div className="flex items-center gap-3">
                        {img ? (
                          <img src={img} alt={item.title || item.name} className="w-10 h-10 object-cover rounded-lg border border-tech-border" />
                        ) : (
                          <div className="w-10 h-10 bg-tech-carbon rounded-lg border border-tech-border flex items-center justify-center text-tech-muted">
                            <Icons.Package size={16} />
                          </div>
                        )}
                        <div>
                          <div className="font-bold text-tech-text">{item.title || item.name || 'Artículo'}</div>
                          <div className="text-[10px] text-tech-muted font-mono">
                            SKU: {item.sku || '—'} · Cantidad: {qty}
                            {typeof item.cost_cents === 'number'
                              ? ` · Coste: ${formatPrice(item.cost_cents * qty)}`
                              : ' · Sin coste en catálogo'}
                          </div>
                        </div>
                      </div>
                      <div className="font-mono font-black italic text-tech-yellow text-sm">
                        {formatPrice(itemCents * qty)}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Desglose de margen neto estimado */}
            {selectedCart.margin && (
              <div className="bg-[#1a1b1e] border border-tech-border rounded-xl p-4 space-y-2 text-xs font-mono">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-black uppercase tracking-widest text-tech-muted">Margen Neto Estimado</span>
                  {!selectedCart.margin.complete && (
                    <span className="text-[10px] text-amber-400">
                      Falta coste en {selectedCart.margin.missingCostCount} art.
                    </span>
                  )}
                </div>
                <div className="flex justify-between text-tech-muted">
                  <span>Subtotal productos (IVA incl.):</span>
                  <span className="text-tech-text">{formatPrice(selectedCart.margin.subtotalCents)}</span>
                </div>
                {selectedCart.margin.discountCents > 0 && (
                  <div className="flex justify-between text-tech-muted">
                    <span>Descuento automático 5% (≥ 200 €):</span>
                    <span className="text-orange-400">−{formatPrice(selectedCart.margin.discountCents)}</span>
                  </div>
                )}
                <div className="flex justify-between text-tech-muted">
                  <span>Envío estimado ({selectedCart.margin.shippingCents === 0 ? 'Gratis ≥ 200 €' : 'Estándar'}):</span>
                  <span className="text-tech-text">{selectedCart.margin.shippingCents === 0 ? '0,00 €' : formatPrice(selectedCart.margin.shippingCents)}</span>
                </div>
                <div className="flex justify-between text-tech-muted">
                  <span>Base neta productos (sin IVA):</span>
                  <span className="text-tech-text">{formatPrice(selectedCart.margin.netRevenueCents)}</span>
                </div>
                <div className="flex justify-between text-tech-muted">
                  <span>Coste productos:</span>
                  <span className="text-red-400">−{formatPrice(selectedCart.margin.costCents)}</span>
                </div>
                <div className="flex justify-between text-tech-muted">
                  <span>Comisión Stripe (1,5% + 0,25 €):</span>
                  <span className="text-red-400">−{formatPrice(selectedCart.margin.stripeFeeCents)}</span>
                </div>
                <div className="border-t border-tech-border pt-2 flex justify-between items-center text-sm font-black italic">
                  <span className="text-tech-text not-italic font-sans text-xs uppercase tracking-wider">Beneficio neto estimado:</span>
                  <span className={
                    !selectedCart.margin.complete
                      ? 'text-amber-400'
                      : selectedCart.margin.netMarginCents >= 0
                        ? 'text-emerald-400'
                        : 'text-red-400'
                  }>
                    {!selectedCart.margin.complete && '~'}{formatPrice(selectedCart.margin.netMarginCents)} ({selectedCart.margin.marginPct.toFixed(1)}%)
                  </span>
                </div>
              </div>
            )}

            {/* Total Footer */}
            <div className="border-t border-tech-border pt-4 flex justify-between items-center">
              <div>
                <span className="text-xs text-tech-muted uppercase font-bold">Total del Carrito:</span>
                <div className="text-2xl font-black italic text-tech-yellow">{formatPrice(getCartTotalCents(selectedCart))}</div>
              </div>
              <button
                onClick={() => handleViewJourney(selectedCart)}
                disabled={journeyLoadingId === selectedCart.id}
                className="bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/30 text-sky-300 px-4 py-3 rounded-xl text-xs font-black uppercase tracking-wider transition-all flex items-center gap-2 disabled:opacity-50"
              >
                {journeyLoadingId === selectedCart.id ? <Icons.Loader2 size={14} className="animate-spin" /> : <Icons.Footprints size={14} />}
                Ver recorrido
              </button>
              {getCustomerEmail(selectedCart) !== 'Sin email registrado' && (
                <button
                  onClick={() => handleSendRecoveryEmail(selectedCart)}
                  className="bg-tech-yellow hover:bg-orange-600 text-tech-text px-5 py-3 rounded-xl text-xs font-black uppercase italic tracking-wider transition-all flex items-center gap-2 shadow-lg"
                >
                  <Icons.Mail size={14} /> Enviar Recordatorio
                </button>
              )}
            </div>
          </div>
        </div>
      )}
      {/* Recorrido de la visita que creó el carrito */}
      {journey && (
        <SessionDetailModal
          sessionId={journey.match.sessionId}
          adminToken={adminToken}
          onClose={() => setJourney(null)}
          banner={(() => {
            const m = journey.match;
            const tone = m.confidence === 'alta'
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
              : m.confidence === 'media'
                ? 'border-tech-yellow/40 bg-tech-yellow/10 text-tech-yellow'
                : 'border-red-500/40 bg-red-500/10 text-red-300';
            const gap = Math.abs(m.gapSeconds) < 5 ? 'justo antes' : `${formatDurationShort(Math.abs(m.gapSeconds))} antes`;
            return (
              <div className={`border rounded-md p-3 text-[11px] font-mono flex items-start gap-2 ${tone}`}>
                <Icons.Link2 size={14} className="shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div>
                    Visita del carrito <strong>#{journey.cartId}</strong> · coincidencia <strong>{m.confidence}</strong>: añadió {m.matched} de {m.total} {m.total === 1 ? 'producto' : 'productos'} del carrito
                    {m.gapSeconds >= 0 ? `; el último, ${gap} de guardarse el carrito.` : '.'}
                  </div>
                  {m.otherCandidates > 0 && <div>{m.otherCandidates === 1 ? 'Otra visita añadió' : `Otras ${m.otherCandidates} visitas añadieron`} alguno de esos productos en las últimas semanas.</div>}
                  <div className="text-tech-muted">El carrito y las estadísticas no comparten identificador: se han cruzado por los productos y la hora.</div>
                </div>
              </div>
            );
          })()}
        />
      )}

    </div>
  );
};

export default CartsTab;
