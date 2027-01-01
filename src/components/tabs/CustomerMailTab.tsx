import React, { useCallback, useEffect, useState } from 'react';
import * as Icons from 'lucide-react';

/**
 * Correos con clientes: lo que escriben a info@ y lo que se les contesta (1/1/2027). Solo lectura: se responde en el
 * webmail. Los trae el servidor de correo cada 2 minutos.
 */

interface Thread {
  address: string;
  name: string;
  subject: string;
  snippet: string;
  direction: 'in' | 'out';
  lastAt: string;
  unread: number;
}

interface Mail {
  id: number;
  direction: 'in' | 'out';
  name: string;
  subject: string;
  body: string;
  attachments: string[];
  sentAt: string;
}

interface CustomerMailTabProps {
  adminToken: string;
  /** Avisa al panel para que renueve el contador de correos sin leer. */
  onRead?: () => void;
}

const WEBMAIL_URL = 'https://webmail.escapesymas.com';

const when = (iso: string) =>
  new Date(iso).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

export const CustomerMailTab: React.FC<CustomerMailTabProps> = ({ adminToken, onRead }) => {
  const [threads, setThreads] = useState<Thread[]>([]);
  const [checkedAt, setCheckedAt] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [messages, setMessages] = useState<Mail[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const get = useCallback(async (params: Record<string, string>) => {
    const res = await fetch(`/api/admin?${new URLSearchParams(params).toString()}`, { headers: { Authorization: `Bearer ${adminToken}` } });
    if (!res.ok) throw new Error(String(res.status));
    return res.json();
  }, [adminToken]);

  const loadThreads = useCallback(async () => {
    try {
      const data = await get({ action: 'customer-mail-threads' });
      setThreads(Array.isArray(data.threads) ? data.threads : []);
      setCheckedAt(data.checkedAt || null);
      setError(false);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [get]);

  const open = useCallback(async (address: string) => {
    try {
      const data = await get({ action: 'customer-mail-thread', address });
      setMessages(Array.isArray(data.messages) ? data.messages : []);
      setSelected(address);
      setThreads((list) => list.map((t) => (t.address === address ? { ...t, unread: 0 } : t)));
      onRead?.();
    } catch {
      setError(true);
    }
  }, [get, onRead]);

  useEffect(() => {
    loadThreads();
    const id = setInterval(() => { if (!document.hidden) loadThreads(); }, 30000);
    return () => clearInterval(id);
  }, [loadThreads]);

  // Si llega algo nuevo en la conversación abierta, se vuelve a pedir.
  const openThreadUnread = threads.find((t) => t.address === selected)?.unread || 0;
  useEffect(() => { if (selected && openThreadUnread) open(selected); }, [selected, openThreadUnread, open]);

  const current = threads.find((t) => t.address === selected);
  const stale = checkedAt !== null && Date.now() - new Date(checkedAt).getTime() > 10 * 60 * 1000;

  if (loading) {
    return <div className="flex justify-center py-16"><Icons.Loader2 className="w-6 h-6 animate-spin text-tech-muted" /></div>;
  }

  return (
    <div className="space-y-3">
      {error && <p className="text-xs font-bold text-red-400">No se han podido cargar los correos. Se reintenta solo.</p>}
      {stale && (
        <p className="text-xs font-bold text-amber-400">
          El buzón no se revisa desde las {when(checkedAt as string)}. Mira el webmail por si hay algo nuevo.
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-[20rem_minmax(0,1fr)] items-start">
        <ul className={`bg-tech-surface border border-tech-border rounded-xl divide-y divide-tech-border overflow-hidden ${selected ? 'hidden lg:block' : ''}`}>
          {threads.length === 0 && <li className="p-6 text-sm text-tech-muted">Todavía no hay correos de clientes.</li>}
          {threads.map((t) => (
            <li key={t.address}>
              <button
                type="button"
                onClick={() => open(t.address)}
                aria-current={t.address === selected}
                className={`w-full text-left p-3 hover:bg-white/5 ${t.address === selected ? 'bg-white/5' : ''}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`truncate text-sm ${t.unread ? 'font-black' : 'font-semibold'}`}>{t.name || t.address}</span>
                  <span className="shrink-0 text-[11px] text-tech-muted">{when(t.lastAt)}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs">{t.subject || '(sin asunto)'}</span>
                  {t.unread > 0 && <span className="shrink-0 rounded-full bg-red-600 px-1.5 text-[10px] font-black text-white">{t.unread}</span>}
                </div>
                <p className="truncate text-xs text-tech-muted">{t.direction === 'out' ? 'Tú: ' : ''}{t.snippet}</p>
              </button>
            </li>
          ))}
        </ul>

        {selected ? (
          <section className="min-w-0 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-tech-surface border border-tech-border rounded-xl p-3">
              <div className="flex items-center gap-2 min-w-0">
                <button type="button" onClick={() => setSelected(null)} className="lg:hidden p-1" aria-label="Volver a la lista">
                  <Icons.ArrowLeft className="w-5 h-5" />
                </button>
                <div className="min-w-0">
                  <div className="truncate text-sm font-black">{current?.name || selected}</div>
                  <div className="truncate text-xs text-tech-muted">{selected}</div>
                </div>
              </div>
              <a
                href={WEBMAIL_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-tech-border px-3 py-1.5 text-xs font-bold hover:bg-white/5"
              >
                Responder en el webmail <Icons.ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>

            {messages.map((m) => (
              <article
                key={m.id}
                className={`rounded-xl border p-4 ${m.direction === 'out' ? 'lg:ml-10 border-tech-border bg-tech-surface' : 'lg:mr-10 border-emerald-800/40 bg-emerald-950/20'}`}
              >
                <div className="flex flex-wrap justify-between gap-2 text-[11px] font-bold uppercase text-tech-muted">
                  <span>{m.direction === 'out' ? 'Escapes y Más' : m.name || 'Cliente'}</span>
                  <span>{when(m.sentAt)}</span>
                </div>
                <h3 className="mt-1 text-sm font-bold break-words">{m.subject || '(sin asunto)'}</h3>
                <p className="mt-2 text-sm whitespace-pre-wrap break-words">{m.body || '(sin texto)'}</p>
                {m.attachments.length > 0 && (
                  <p className="mt-2 text-xs text-tech-muted break-words">
                    Adjuntos (ábrelos en el webmail): {m.attachments.join(', ')}
                  </p>
                )}
              </article>
            ))}
          </section>
        ) : (
          <p className="hidden lg:block text-sm text-tech-muted p-6">Elige una conversación para leerla.</p>
        )}
      </div>

      {checkedAt && !stale && <p className="text-[11px] text-tech-muted">Buzón info@ revisado: {when(checkedAt)}. Se mira cada 2 minutos.</p>}
    </div>
  );
};
