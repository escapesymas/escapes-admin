import React from 'react';
import * as Icons from 'lucide-react';

/** Un pedido confirmado en Bihr, tal como lo tenemos sincronizado (backend `bihr-orders`). */
interface PedidoBihr {
  orderId: number;
  cliente: string;
  ourStatus: string;
  dropshippingStatus: string;
  bihrOrderId: string;
  estado: string | null;
  estadoLegible: string;
  referencia: string | null;
  creadoBihr: string | null;
  envioCents: number | null;
  totalCents: number | null;
  lineas: Array<{ partNumber?: string; quantity?: number; customerReference?: string }>;
  entregas: Array<{ creationDate?: string; status?: string; totalPrice?: number; totalPriceWithTax?: number; deliveryOrderLines?: Array<{ product?: string; quantity?: number; totalPrice?: number }> }>;
  direccion: Record<string, string> | null;
  raw: unknown;
  tracking: string | null;
  trackingUrl: string | null;
  envios: Array<{ seguimiento: string | null; url: string | null; transportista: string | null; fechaSalida: string | null }>;
  numeroBihr: string[];
  sincronizado: string | null;
  cambioEstado: string | null;
  error: string | null;
}

/** Un carrito que se envió a Bihr pero aún no se ha confirmado como pedido. */
interface CarritoBihr {
  orderId: number;
  cliente: string;
  ourStatus: string;
  dropshippingStatus: string;
  cartId: string | null;
  cartStatus: string | null;
  envioCents: number | null;
  totalCents: number | null;
  modoEntregaOk: boolean;
  mensaje: string | null;
  creado: string | null;
}

interface Props {
  adminToken: string;
}

const eur = (c: number | null | undefined) =>
  typeof c === 'number' ? `${(c / 100).toFixed(2).replace('.', ',')} €` : '—';
const fecha = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
/** «0003127025» es el pedido 3127025 en los correos y facturas de Bihr. */
const sinCeros = (codigo: string) => codigo.replace(/^0+/, '');
const haceCuanto = (iso: string | null | undefined) => {
  if (!iso) return 'nunca';
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (min < 1) return 'ahora mismo';
  if (min < 60) return `hace ${min} min`;
  if (min < 1440) return `hace ${Math.round(min / 60)} h`;
  return `hace ${Math.round(min / 1440)} d`;
};

/**
 * BihrOrdersTab — Pedidos hechos a Bihr (28/12/2026)
 *
 * Lo que enseña es la copia de lo que dice la API de Bihr de cada pedido, refrescada
 * cada 15 minutos o al pulsar «Sincronizar ahora». Bihr no deja listar pedidos: solo
 * salen los que se hacen desde este panel, no los que se compren a mano en mybihr.com.
 */
const BihrOrdersTab: React.FC<Props> = ({ adminToken }) => {
  const [pedidos, setPedidos] = React.useState<PedidoBihr[]>([]);
  const [carritos, setCarritos] = React.useState<CarritoBihr[]>([]);
  const [cargando, setCargando] = React.useState(true);
  const [sincronizando, setSincronizando] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [aviso, setAviso] = React.useState<string | null>(null);
  const [abierto, setAbierto] = React.useState<PedidoBihr | null>(null);
  const cabeceras = React.useMemo(() => ({ Authorization: `Bearer ${adminToken}` }), [adminToken]);

  const cargar = React.useCallback(async () => {
    try {
      const res = await fetch('/api/admin?action=bihr-orders', { headers: cabeceras });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'No se pudieron cargar los pedidos de Bihr');
      setPedidos(d.pedidos || []);
      setCarritos(d.carritos || []);
      setError(null);
      setAbierto((a) => (a ? (d.pedidos || []).find((p: PedidoBihr) => p.bihrOrderId === a.bihrOrderId) || null : a));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setCargando(false);
    }
  }, [cabeceras]);

  React.useEffect(() => {
    cargar();
    const t = setInterval(cargar, 60000);
    return () => clearInterval(t);
  }, [cargar]);

  const sincronizar = async (bihrOrderId?: string) => {
    setSincronizando(true);
    setAviso(null);
    try {
      const res = await fetch('/api/admin?action=bihr-orders', {
        method: 'POST',
        headers: { ...cabeceras, 'Content-Type': 'application/json' },
        body: JSON.stringify(bihrOrderId ? { bihrOrderId } : {}),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'No se pudo sincronizar con Bihr');
      setAviso(d.revisados === 0
        ? 'Ya hay una sincronización en marcha, o no hay pedidos que sincronizar.'
        : `Sincronizado con Bihr: ${d.revisados} pedido(s) revisado(s), ${d.cambios} con cambios${d.fallos ? `, ${d.fallos} con error` : ''}.`);
      await cargar();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSincronizando(false);
    }
  };

  const ultimaSync = pedidos.map((p) => p.sincronizado).filter(Boolean).sort().pop() || null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#111214] border border-tech-border rounded-2xl p-4">
        <p className="text-xs text-tech-muted max-w-3xl">
          Copia de lo que dice la API de Bihr de cada pedido, refrescada cada 15 minutos. Bihr no permite listar pedidos:
          aquí salen los que se confirman desde este panel; lo que se compre a mano en mybihr.com no aparece.
          <span className="ml-1 text-zinc-500">Última sincronización: {haceCuanto(ultimaSync)}.</span>
        </p>
        <button
          onClick={() => sincronizar()}
          disabled={sincronizando}
          className="bg-tech-yellow hover:bg-orange-600 disabled:opacity-60 disabled:cursor-wait text-tech-text px-4 py-2 rounded-xl text-[10px] font-black uppercase italic tracking-wider transition-all flex items-center gap-2"
        >
          <Icons.RefreshCw className={`w-3.5 h-3.5 ${sincronizando ? 'animate-spin' : ''}`} />
          <span>{sincronizando ? 'Preguntando a Bihr…' : 'Sincronizar ahora'}</span>
        </button>
      </div>

      {aviso && <div className="bg-emerald-950/30 border border-emerald-900/40 rounded-xl p-3 text-xs text-emerald-300">{aviso}</div>}
      {error && <div className="bg-red-950/30 border border-red-900/40 rounded-xl p-3 text-xs text-red-300">{error}</div>}

      <section className="bg-[#111214] border border-tech-border rounded-2xl p-4 overflow-x-auto">
        <h3 className="text-[10px] font-black uppercase tracking-widest text-zinc-500 mb-3">Pedidos confirmados en Bihr ({pedidos.length})</h3>
        {cargando ? (
          <p className="text-xs text-tech-muted">Cargando…</p>
        ) : pedidos.length === 0 ? (
          <p className="text-xs text-tech-muted">Todavía no se ha confirmado ningún pedido en Bihr desde el panel.</p>
        ) : (
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-[10px] uppercase tracking-widest text-zinc-600 border-b border-tech-border/60">
                <th className="py-2 pr-3">Pedido</th>
                <th className="py-2 pr-3">Nº en Bihr</th>
                <th className="py-2 pr-3">Estado en Bihr</th>
                <th className="py-2 pr-3">Creado</th>
                <th className="py-2 pr-3">Envío</th>
                <th className="py-2 pr-3">Total</th>
                <th className="py-2 pr-3">Seguimiento</th>
                <th className="py-2 pr-3">Sincronizado</th>
              </tr>
            </thead>
            <tbody>
              {pedidos.map((p) => (
                <tr key={p.bihrOrderId} onClick={() => setAbierto(p)} className="border-b border-tech-border/30 hover:bg-white/5 cursor-pointer">
                  <td className="py-3 pr-3 font-black text-tech-text">#{p.orderId}<span className="block text-[10px] font-normal text-zinc-500 truncate max-w-[10rem]">{p.cliente}</span></td>
                  <td className="py-3 pr-3 font-mono text-tech-text">
                    {p.numeroBihr.map(sinCeros).join(', ') || p.bihrOrderId}
                  </td>
                  <td className="py-3 pr-3">
                    <span className={`inline-block px-2 py-0.5 rounded border text-[10px] font-bold ${p.error ? 'border-red-900/60 text-red-400 bg-red-950/30' : p.estado ? 'border-emerald-900/60 text-emerald-300 bg-emerald-950/30' : 'border-tech-border text-zinc-400'}`}>
                      {p.error ? 'Error al consultar' : p.estadoLegible}
                    </span>
                    {p.estado && <span className="block text-[9px] font-mono text-zinc-600 mt-0.5">{p.estado}</span>}
                  </td>
                  <td className="py-3 pr-3 text-tech-muted">{fecha(p.creadoBihr)}</td>
                  <td className="py-3 pr-3 font-mono">{eur(p.envioCents)}</td>
                  <td className="py-3 pr-3 font-mono font-bold">{eur(p.totalCents)}</td>
                  <td className="py-3 pr-3 font-mono">
                    {p.tracking || (p.dropshippingStatus === 'shipped' ? 'Enviado, sin número' : <span className="text-zinc-600">sin datos aún</span>)}
                  </td>
                  <td className="py-3 pr-3 text-zinc-500">{haceCuanto(p.sincronizado)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {carritos.length > 0 && (
        <section className="bg-[#111214] border border-tech-border rounded-2xl p-4 overflow-x-auto">
          <h3 className="text-[10px] font-black uppercase tracking-widest text-zinc-500 mb-1">Carritos en Bihr sin confirmar ({carritos.length})</h3>
          <p className="text-[11px] text-zinc-600 mb-3">Son «cestas guardadas»: Bihr aún no los ha convertido en pedido. Se confirman desde el pedido, en «Gestionar».</p>
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-[10px] uppercase tracking-widest text-zinc-600 border-b border-tech-border/60">
                <th className="py-2 pr-3">Pedido</th><th className="py-2 pr-3">Carrito</th><th className="py-2 pr-3">Estado</th>
                <th className="py-2 pr-3">Envío</th><th className="py-2 pr-3">Total</th><th className="py-2 pr-3">¿Se puede confirmar?</th>
              </tr>
            </thead>
            <tbody>
              {carritos.map((c) => (
                <tr key={`${c.orderId}-${c.cartId}`} className="border-b border-tech-border/30">
                  <td className="py-3 pr-3 font-black text-tech-text">#{c.orderId}<span className="block text-[10px] font-normal text-zinc-500">{c.cliente}</span></td>
                  <td className="py-3 pr-3 font-mono">{c.cartId || '—'}</td>
                  <td className="py-3 pr-3 text-tech-muted">{c.cartStatus || c.dropshippingStatus}</td>
                  <td className="py-3 pr-3 font-mono">{eur(c.envioCents)}</td>
                  <td className="py-3 pr-3 font-mono">{eur(c.totalCents)}</td>
                  <td className="py-3 pr-3">{c.modoEntregaOk ? <span className="text-emerald-400 font-bold">Sí</span> : <span className="text-amber-400 font-bold">No: sin modo de entrega</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {abierto && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-start justify-center overflow-y-auto p-4 pt-[var(--safe-top)]" onClick={() => setAbierto(null)}>
          <div className="bg-[#0f1012] border border-tech-border rounded-2xl w-full max-w-3xl my-6 p-6 space-y-5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-black italic uppercase text-tech-text">Pedido #{abierto.orderId} en Bihr</h3>
                <p className="font-mono text-xs text-zinc-500">{abierto.bihrOrderId}</p>
                {abierto.numeroBihr.map((codigo) => (
                  <a
                    key={codigo}
                    href={`https://www.mybihr.com/es/es/my-account/order/${encodeURIComponent(codigo)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-block mr-3 text-xs font-bold text-blue-400 hover:text-blue-300 hover:underline"
                  >
                    Ver el pedido {sinCeros(codigo)} en mybihr.com
                  </a>
                ))}
              </div>
              <button onClick={() => setAbierto(null)} className="text-tech-muted hover:text-tech-text"><Icons.X className="w-5 h-5" /></button>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-3 gap-3 text-xs">
              <Dato titulo="Estado en Bihr" valor={abierto.estadoLegible} sub={abierto.estado || undefined} />
              <Dato titulo="Referencia nuestra" valor={abierto.referencia || '—'} mono />
              <Dato titulo="Creado en Bihr" valor={fecha(abierto.creadoBihr)} />
              <Dato titulo="Envío" valor={eur(abierto.envioCents)} mono />
              <Dato titulo="Total" valor={eur(abierto.totalCents)} mono />
              <Dato titulo="Último cambio de estado" valor={fecha(abierto.cambioEstado)} />
              <Dato titulo="Sincronizado" valor={`${fecha(abierto.sincronizado)} (${haceCuanto(abierto.sincronizado)})`} />
              <Dato titulo="Estado en nuestra tienda" valor={`${abierto.ourStatus} · ${abierto.dropshippingStatus}`} />
              <Dato titulo="Seguimiento" valor={abierto.tracking || 'Bihr aún no lo ha publicado'} />
            </div>

            {abierto.error && (
              <div className="bg-red-950/30 border border-red-900/40 rounded-xl p-3 text-xs text-red-300">
                Último intento de sincronizar falló: {abierto.error}
              </div>
            )}

            <div>
              <p className="text-[10px] font-black uppercase tracking-widest text-zinc-500 mb-2">Productos ({abierto.lineas.length})</p>
              {abierto.lineas.length === 0 ? <p className="text-xs text-zinc-600">Bihr no ha devuelto líneas.</p> : (
                <ul className="text-xs space-y-1">
                  {abierto.lineas.map((l, i) => (
                    <li key={i} className="flex justify-between bg-white/5 rounded-lg px-3 py-2">
                      <span className="font-mono">{l.partNumber}</span><span>× {l.quantity}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <p className="text-[10px] font-black uppercase tracking-widest text-zinc-500 mb-2">Envíos ({abierto.envios.length})</p>
              {abierto.envios.length === 0 ? (
                <p className="text-xs text-zinc-500">
                  Bihr todavía no publica en su API ninguna salida de este pedido. En cuanto lo haga, aparece aquí solo y el
                  pedido pasa a «Enviado».
                </p>
              ) : (
                <ul className="text-xs space-y-2">
                  {abierto.envios.map((e, i) => (
                    <li key={i} className="bg-white/5 rounded-lg px-3 py-2">
                      <div className="flex flex-wrap justify-between gap-2">
                        {e.url ? (
                          <a href={e.url} target="_blank" rel="noreferrer" className="font-mono font-bold text-blue-400 hover:text-blue-300 underline break-all">
                            {e.seguimiento || 'Ver envío'}
                          </a>
                        ) : (
                          <b className="font-mono break-all">{e.seguimiento || 'Sin número todavía'}</b>
                        )}
                        <span className="text-zinc-500">Salida: {fecha(e.fechaSalida)}</span>
                      </div>
                      {e.transportista && <div className="text-zinc-400">Transportista: {e.transportista}</div>}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {abierto.direccion && (
              <div>
                <p className="text-[10px] font-black uppercase tracking-widest text-zinc-500 mb-2">Dirección de entrega que tiene Bihr</p>
                <p className="text-xs text-tech-muted">
                  {[abierto.direccion.firstName, abierto.direccion.lastName].filter(Boolean).join(' ')}<br />
                  {[abierto.direccion.line1, abierto.direccion.line2].filter(Boolean).join(', ')}<br />
                  {[abierto.direccion.zipCode, abierto.direccion.town, abierto.direccion.country].filter(Boolean).join(' · ')}
                  {abierto.direccion.phone ? ` · ${abierto.direccion.phone}` : ''}
                </p>
              </div>
            )}

            <details className="text-xs">
              <summary className="cursor-pointer text-zinc-500 hover:text-tech-text">Ver la respuesta completa de Bihr (JSON)</summary>
              <pre className="mt-2 bg-black/40 rounded-lg p-3 overflow-x-auto text-[10px] text-zinc-400 max-h-72">{JSON.stringify(abierto.raw, null, 2)}</pre>
            </details>

            <div className="flex justify-end">
              <button
                onClick={() => sincronizar(abierto.bihrOrderId)}
                disabled={sincronizando}
                className="bg-[#1a1b1e] hover:bg-tech-border border border-tech-border text-zinc-300 px-4 py-2 rounded-xl text-[10px] font-black uppercase italic tracking-wider transition-all flex items-center gap-2 disabled:opacity-60"
              >
                <Icons.RefreshCw className={`w-3.5 h-3.5 ${sincronizando ? 'animate-spin' : ''}`} />
                <span>Sincronizar este pedido</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const Dato: React.FC<{ titulo: string; valor: string; sub?: string; mono?: boolean }> = ({ titulo, valor, sub, mono }) => (
  <div className="bg-white/5 rounded-xl p-3">
    <p className="text-[10px] font-black uppercase tracking-widest text-zinc-600 mb-1">{titulo}</p>
    <p className={`text-tech-text break-words ${mono ? 'font-mono' : 'font-medium'}`}>{valor}</p>
    {sub && <p className="text-[9px] font-mono text-zinc-600 mt-0.5">{sub}</p>}
  </div>
);

export default BihrOrdersTab;
