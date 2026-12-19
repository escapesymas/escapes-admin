import { useState, useEffect, useCallback } from 'react';
import * as Icons from 'lucide-react';
import { useToast } from './ToastContext';
import { formatPrice } from '../utils/format';

interface FinancialSummary {
  totalOrders: number;
  grossRevenue: number;
  totalShipping: number;
  totalDiscounts: number;
  avgOrderValue: number;
  cogs: number;
  grossProfit: number;
  vatCollected: number;
  taxBase: number;
}

interface Invoice {
  id: number;
  orderId: number;
  invoiceNumber: string;
  total: number;
  taxAmount: number;
  issuedAt: string;
  customerName: string;
  customerEmail: string;
}

interface AnalyticsData {
  period: string;
  summary: FinancialSummary;
  prevPeriod: { grossRevenue: number; totalOrders: number };
}


interface KpiCardProps {
  icon: React.ElementType;
  label: string;
  value: string | number;
  sub?: string;
  trend?: number;
  color?: 'orange' | 'green' | 'blue' | 'red' | 'purple';
}

const KpiCard = ({ icon: Icon, label, value, sub, trend, color = 'orange' }: KpiCardProps) => {
  const colors: Record<string, string> = {
    orange: 'bg-tech-yellow/10 text-tech-yellow border-tech-yellow/20',
    green: 'bg-emerald-950/30 text-emerald-400 border-emerald-900/30',
    blue: 'bg-blue-950/30 text-blue-400 border-blue-900/30',
    red: 'bg-red-950/30 text-red-400 border-red-900/30',
    purple: 'bg-purple-950/30 text-purple-400 border-purple-900/30',
  };
  return (
    <div className={`bg-tech-card border rounded-2xl p-5 flex gap-4 items-start ${colors[color]}`}>
      <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${colors[color]}`}>
        <Icon size={18} />
      </div>
      <div className="min-w-0">
        <p className="text-[10px] font-black uppercase tracking-widest text-tech-muted mb-1">{label}</p>
        <p className="text-2xl font-black italic tracking-tighter text-tech-text">{value}</p>
        {sub && <p className="text-[10px] text-tech-muted mt-0.5">{sub}</p>}
        {trend !== undefined && (
          <p className={`text-[10px] font-bold mt-1 flex items-center gap-1 ${trend >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
            {trend >= 0 ? <Icons.TrendingUp size={10} /> : <Icons.TrendingDown size={10} />}
            {trend >= 0 ? '+' : ''}{trend.toFixed(1)}% vs período anterior
          </p>
        )}
      </div>
    </div>
  );
};

export default function AccountingTab({ adminWpId, adminEmail, adminToken }: { adminWpId: string; adminEmail: string; adminToken: string }) {
  const { showToast } = useToast();
  const [period, setPeriod] = useState('30d');
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [invoiceLoading, setInvoiceLoading] = useState<number | null>(null);
  const [activeView, setActiveView] = useState<'invoices'>('invoices');
  const [csvExporting, setCsvExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Audit 2026-08-15, finding #X: previous BASE was `/api/admin` and the call
// sites appended `&action=…`, producing `/api/admin&action=…` (broken — no
// `?`). Use a `?action=…` BASE so the URL is well-formed.
const BASE = `/api/admin`;
  const authHeaders = { 'Authorization': `Bearer ${adminToken}` };

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [analyticsRes, invRes] = await Promise.all([
        fetch(`${BASE}?action=financial-analytics&period=${period}`, { headers: authHeaders }),
        fetch(`${BASE}?action=invoices-list`, { headers: authHeaders }),
      ]);
      if (analyticsRes.ok) setAnalytics(await analyticsRes.json());
      if (invRes.ok) setInvoices(await invRes.json());
    } catch {
      setError('Error al cargar datos financieros.');
    } finally {
      setLoading(false);
    }
  }, [period, adminToken]);

  useEffect(() => { loadAnalytics(); }, [loadAnalytics]);

  const generateInvoice = async (orderId: number) => {
    setInvoiceLoading(orderId);
    try {
      const res = await fetch(`${BASE}?action=generate-invoice`, {
        method: 'POST',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error generando factura');
      showToast(`Factura generada: ${data.invoice.invoice_number}`);
      loadAnalytics();
    } catch (err) {
      showToast(`${(err as Error).message}`, 'error');
    } finally {
      setInvoiceLoading(null);
    }
  };

  const downloadInvoice = (orderId: number) => {
    window.open(`${BASE}?action=download-invoice&orderId=${orderId}`, '_blank');
  };

  const exportCsv = async () => {
    setCsvExporting(true);
    window.open(`${BASE}?action=export-accounting-csv&period=${period}`, '_blank');
    setTimeout(() => setCsvExporting(false), 2000);
  };

  const pct = (cur: number, prev: number) => prev > 0 ? ((cur - prev) / prev) * 100 : 0;

  const statusLabel: Record<string, string> = {
    pending: 'Pendiente', processing: 'Procesando',
    completed: 'Completado', cancelled: 'Cancelado', refunded: 'Reembolsado',
  };
  const statusColor: Record<string, string> = {
    pending: 'text-yellow-400', processing: 'text-blue-400',
    completed: 'text-emerald-400', cancelled: 'text-red-400', refunded: 'text-purple-400',
  };

  const periods = [
    { id: '7d', label: '7 días' }, { id: '30d', label: '30 días' },
    { id: '90d', label: '90 días' }, { id: '365d', label: '12 meses' },
  ];

  const s = analytics?.summary;
  const prev = analytics?.prevPeriod;

  return (
    <div className="space-y-6">
      {/* Header Controls */}
      <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
        <div className="flex gap-2 flex-wrap items-center">
          {/* Period Selector */}
          <div className="flex bg-tech-card border border-tech-border rounded-xl p-1 gap-1">
            {periods.map(p => (
              <button key={p.id} onClick={() => setPeriod(p.id)} className={`px-3 py-1.5 rounded-lg text-xs font-black uppercase tracking-wider transition-all ${period === p.id ? 'bg-tech-yellow/15 text-tech-yellow' : 'text-tech-muted hover:text-zinc-300'}`}>
                {p.label}
              </button>
            ))}
          </div>
          {/* Export CSV */}
          <button
            onClick={exportCsv}
            disabled={csvExporting}
            className="bg-[#1a1b1e] hover:bg-tech-border border border-tech-border text-zinc-300 px-4 py-2 rounded-xl text-xs font-black uppercase italic tracking-wider transition-all flex items-center gap-2 disabled:opacity-50"
          >
            {csvExporting ? <Icons.Loader2 size={14} className="animate-spin" /> : <Icons.Download size={14} />}
            Exportar CSV
          </button>
          <button onClick={loadAnalytics} disabled={loading} className="bg-[#1a1b1e] hover:bg-tech-border border border-tech-border p-2 rounded-xl transition-all disabled:opacity-50">
            <Icons.RefreshCw size={14} className={`text-[#cbd5e1] ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-red-950/20 border border-red-900/30 text-red-400 text-xs rounded-xl flex items-center gap-3">
          <Icons.AlertTriangle size={16} />{error}
        </div>
      )}

      {loading && !analytics ? (
        <div className="flex items-center justify-center h-64 text-tech-muted">
          <Icons.Loader2 size={24} className="animate-spin mr-3" /> Cargando datos financieros...
        </div>
      ) : activeView === 'invoices' ? (
        /* INVOICES VIEW */
        <div className="bg-tech-card border border-tech-border rounded-2xl p-6">
          <div className="flex items-center justify-between mb-6">
            <h3 className="text-xs font-black uppercase tracking-widest text-tech-muted">Facturas Emitidas</h3>
            <span className="text-xs text-tech-muted">{invoices.length} facturas</span>
          </div>

          {/* Lo único que no está en la Vista general: el IVA y el coste de los
              productos (para el contador). El resto de cifras de ventas están
              en «Vista general», con comparativa de periodos. */}
          {s && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6 pb-6 border-b border-tech-border">
              <KpiCard icon={Icons.BadgePercent} label="IVA repercutido" color="purple" value={formatPrice(s.vatCollected)} sub={`Base: ${formatPrice(s.taxBase)}`} />
              <KpiCard icon={Icons.Landmark} label="Beneficio bruto" color="green" value={formatPrice(s.grossProfit)} sub={`Coste de productos: ${formatPrice(s.cogs)}`} />
              <KpiCard icon={Icons.TrendingUp} label="Facturación bruta" color="orange" value={formatPrice(s.grossRevenue)} sub={`${s.totalOrders} pedidos`} />
              <KpiCard icon={Icons.Receipt} label="Ticket medio" color="blue" value={formatPrice(s.avgOrderValue)} sub={`Envío medio: ${formatPrice(Math.round(s.totalShipping / (s.totalOrders || 1)))}`} />
            </div>
          )}
          {invoices.length === 0 ? (
            <div className="py-16 text-center">
              <Icons.FileText size={40} className="text-zinc-800 mx-auto mb-4" />
              <p className="text-tech-muted text-sm italic">No hay facturas emitidas aún.</p>
              <p className="text-zinc-600 text-xs mt-1">Las facturas se generan desde la ficha de cada pedido.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-tech-border text-[10px] text-tech-muted uppercase tracking-widest font-black">
                    <th className="pb-3">Nº Factura</th>
                    <th className="pb-3">Pedido</th>
                    <th className="pb-3">Cliente</th>
                    <th className="pb-3">Fecha</th>
                    <th className="pb-3 text-right">IVA</th>
                    <th className="pb-3 text-right">Total</th>
                    <th className="pb-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-900/50">
                  {invoices.map(inv => (
                    <tr key={inv.id} className="hover:bg-white/[0.01]">
                      <td className="py-3 font-mono text-xs font-bold text-tech-yellow">{inv.invoiceNumber}</td>
                      <td className="py-3 text-xs font-bold text-tech-text">#{inv.orderId}</td>
                      <td className="py-3">
                        <div className="flex flex-col">
                          <span className="text-xs font-bold text-zinc-300">{inv.customerName || '—'}</span>
                          <span className="text-[10px] text-tech-muted font-mono">{inv.customerEmail}</span>
                        </div>
                      </td>
                      <td className="py-3 text-xs text-tech-muted">{new Date(inv.issuedAt).toLocaleDateString('es-ES')}</td>
                      <td className="py-3 text-right text-xs text-tech-muted font-bold">{formatPrice(inv.taxAmount)}</td>
                      <td className="py-3 text-right font-black italic text-zinc-300 text-sm">{formatPrice(inv.total)}</td>
                      <td className="py-3 text-right">
                        <button
                          onClick={() => downloadInvoice(inv.orderId)}
                          className="bg-[#1a1b1e] hover:bg-tech-border border border-tech-border text-zinc-300 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all flex items-center gap-1.5 ml-auto"
                        >
                          <Icons.Download size={11} /> PDF
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : null}

      {/* Generate Invoice from Orders hint */}
      {activeView === 'invoices' && (
        <div className="bg-tech-card/60 border border-tech-border/50 rounded-xl p-4 flex items-start gap-3 text-xs text-tech-muted">
          <Icons.Info size={14} className="text-tech-yellow shrink-0 mt-0.5" />
          <span>Para generar una factura, ve a <strong className="text-zinc-300">Historial de Pedidos</strong>, abre un pedido y usa el botón <strong className="text-zinc-300">"Generar Factura"</strong> en la sección de facturación de la ficha.</span>
        </div>
      )}
    </div>
  );
}
