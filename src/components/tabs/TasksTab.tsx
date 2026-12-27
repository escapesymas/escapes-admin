import React from 'react';
import * as Icons from 'lucide-react';

interface Task {
  id: number;
  title: string;
  detail: string;
  area: string;
  priority: 'alta' | 'media' | 'baja';
  status: 'pendiente' | 'en_curso' | 'hecha';
  dueDate: string | null;
  /** Hora de Madrid a la que hay que hacer la tarea ('HH:MM'). */
  dueTime: string | null;
  /** Antelación del recordatorio en minutos; null = sin recordatorio. */
  reminderMinutes: number | null;
  reminderAt: string | null;
  reminderSentAt: string | null;
  doneAt: string | null;
  createdAt: string | null;
}

type EstadoTarea = Task['status'];

interface TasksTabProps {
  adminToken: string;
}

interface Borrador {
  id?: number;
  title: string;
  detail: string;
  area: string;
  priority: Task['priority'];
  status: EstadoTarea;
  dueDate: string;
  dueTime: string;
  /** Antelación elegida en el desplegable ('' = sin recordatorio). */
  reminderMinutes: string;
}

/** Las columnas del tablero: el estado de la tarea. */
const COLUMNAS: Array<{ id: EstadoTarea; titulo: string; punto: string }> = [
  { id: 'pendiente', titulo: 'Pendiente', punto: 'bg-yellow-500' },
  { id: 'en_curso', titulo: 'En curso', punto: 'bg-blue-400' },
  { id: 'hecha', titulo: 'Hecha', punto: 'bg-green-500' },
];

const PRIORIDAD: Record<Task['priority'], { etiqueta: string; clase: string }> = {
  alta: { etiqueta: 'Alta', clase: 'bg-red-950/30 text-red-400 border-red-900/40' },
  media: { etiqueta: 'Media', clase: 'bg-amber-950/30 text-amber-400 border-amber-900/40' },
  baja: { etiqueta: 'Baja', clase: 'bg-zinc-900 text-zinc-400 border-tech-border' },
};

/** Antelaciones que se pueden elegir para el recordatorio. */
const RECORDATORIOS: Array<{ valor: string; etiqueta: string }> = [
  { valor: '', etiqueta: 'Sin recordatorio' },
  { valor: '0', etiqueta: 'A la hora' },
  { valor: '15', etiqueta: '15 minutos antes' },
  { valor: '30', etiqueta: '30 minutos antes' },
  { valor: '60', etiqueta: '1 hora antes' },
  { valor: '120', etiqueta: '2 horas antes' },
  { valor: '1440', etiqueta: '1 día antes' },
];

const DIAS_SEMANA = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

const dosDigitos = (n: number) => String(n).padStart(2, '0');
const hoyISO = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${dosDigitos(d.getMonth() + 1)}-${dosDigitos(d.getDate())}`;
};
const fechaBonita = (iso: string): string => {
  const [, m, d] = iso.split('-');
  return `${Number(d)} de ${MESES[Number(m) - 1]}`;
};
const textoRecordatorio = (minutos: number | null): string => {
  if (minutos === null || minutos === undefined) return 'Sin recordatorio';
  if (minutos === 0) return 'A la hora';
  if (minutos < 60) return `${minutos} min antes`;
  if (minutos < 1440) return `${minutos / 60} h antes`;
  return `${minutos / 1440} ${minutos === 1440 ? 'día' : 'días'} antes`;
};
const tareaVacia = (dueDate: string): Borrador => ({
  title: '', detail: '', area: 'General', priority: 'media', status: 'pendiente',
  dueDate: dueDate || hoyISO(), dueTime: '09:00', reminderMinutes: '30',
});

/**
 * TasksTab — Tareas pendientes del equipo (27/12/2026)
 *
 * Dos vistas de los mismos datos: un tablero por estado (las tarjetas se pueden
 * arrastrar de columna, y en el móvil se cambia con el desplegable de la tarjeta)
 * y un calendario por la fecha y la hora en que hay que hacer cada tarea.
 * Cada tarea puede llevar un recordatorio que llega al móvil.
 */
const TasksTab: React.FC<TasksTabProps> = ({ adminToken }) => {
  const [tareas, setTareas] = React.useState<Task[]>([]);
  const [cargando, setCargando] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [vista, setVista] = React.useState<'tablero' | 'calendario'>('tablero');
  const [mes, setMes] = React.useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [diaSeleccionado, setDiaSeleccionado] = React.useState<string | null>(null);
  const [arrastrando, setArrastrando] = React.useState<number | null>(null);
  const [columnaSobre, setColumnaSobre] = React.useState<string | null>(null);
  const [borrador, setBorrador] = React.useState<Borrador | null>(null);
  const [guardando, setGuardando] = React.useState(false);

  const cabeceras = React.useMemo(() => ({ Authorization: `Bearer ${adminToken}` }), [adminToken]);

  const cargar = React.useCallback(async () => {
    try {
      const res = await fetch('/api/admin?action=tasks', { headers: cabeceras });
      if (res.status === 401) { setError('La sesión ha caducado: vuelve a entrar.'); return; }
      if (!res.ok) throw new Error('respuesta no válida');
      const d = await res.json();
      setTareas(Array.isArray(d) ? d : []);
      setError(null);
    } catch {
      setError('No se han podido cargar las tareas.');
    } finally {
      setCargando(false);
    }
  }, [cabeceras]);

  React.useEffect(() => { cargar(); }, [cargar]);

  /** Cambia el estado de una tarea (al arrastrar la tarjeta o con su desplegable). */
  const cambiarEstado = async (id: number, status: EstadoTarea) => {
    const anterior = tareas;
    setTareas((prev) => prev.map((t) => (t.id === id ? { ...t, status } : t)));
    try {
      const res = await fetch('/api/admin?action=tasks', {
        method: 'PATCH',
        headers: { ...cabeceras, 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, status }),
      });
      if (!res.ok) throw new Error('no guardado');
    } catch {
      setTareas(anterior);
      setError('No se ha podido cambiar el estado de la tarea.');
    }
  };

  const guardar = async () => {
    if (!borrador || !borrador.title.trim() || !borrador.dueDate || !borrador.dueTime || guardando) return;
    setGuardando(true);
    try {
      const esNueva = !borrador.id;
      const cuerpo = {
        title: borrador.title,
        detail: borrador.detail,
        area: borrador.area,
        priority: borrador.priority,
        due_date: borrador.dueDate,
        due_time: borrador.dueTime,
        reminder_minutes: borrador.reminderMinutes === '' ? null : Number(borrador.reminderMinutes),
        ...(esNueva ? {} : { id: borrador.id, status: borrador.status }),
      };
      const res = await fetch('/api/admin?action=tasks', {
        method: esNueva ? 'POST' : 'PATCH',
        headers: { ...cabeceras, 'Content-Type': 'application/json' },
        body: JSON.stringify(cuerpo),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(data.error || 'No se ha podido guardar la tarea.'); return; }
      setBorrador(null);
      await cargar();
    } catch {
      setError('Error de red al guardar la tarea.');
    } finally {
      setGuardando(false);
    }
  };

  const borrar = async (id: number) => {
    if (!window.confirm('¿Borrar esta tarea?')) return;
    try {
      const res = await fetch(`/api/admin?action=tasks&id=${id}`, { method: 'DELETE', headers: cabeceras });
      if (!res.ok) { setError('No se ha podido borrar la tarea.'); return; }
      setBorrador(null);
      await cargar();
    } catch {
      setError('Error de red al borrar la tarea.');
    }
  };

  const abrirEdicion = (t: Task) => setBorrador({
    id: t.id, title: t.title, detail: t.detail, area: t.area, priority: t.priority, status: t.status,
    dueDate: t.dueDate || hoyISO(), dueTime: t.dueTime || '09:00',
    reminderMinutes: t.reminderMinutes === null || t.reminderMinutes === undefined ? '' : String(t.reminderMinutes),
  });

  const hoy = hoyISO();
  const ahora = Date.now();
  const momentoDe = (t: Task) => (t.dueDate ? new Date(`${t.dueDate}T${t.dueTime || '09:00'}:00`).getTime() : null);
  const estaVencida = (t: Task) => t.status !== 'hecha' && (momentoDe(t) ?? Infinity) < ahora;
  const pendientes = tareas.filter((t) => t.status !== 'hecha').length;
  const vencidas = tareas.filter(estaVencida).length;

  /** Tarjeta de una tarea: se usa igual en el tablero y en el detalle de un día. */
  const tarjeta = (t: Task) => {
    const vencida = estaVencida(t);
    const esHoy = t.dueDate === hoy && t.status !== 'hecha';
    return (
      <div
        key={t.id}
        draggable
        onDragStart={() => setArrastrando(t.id)}
        onDragEnd={() => { setArrastrando(null); setColumnaSobre(null); }}
        className={`bg-tech-card border border-tech-border rounded-xl p-3 cursor-grab active:cursor-grabbing ${arrastrando === t.id ? 'opacity-40' : ''}`}
      >
        <div className="flex items-start justify-between gap-2">
          <button
            onClick={() => abrirEdicion(t)}
            className={`text-left text-xs font-bold hover:text-tech-yellow cursor-pointer ${t.status === 'hecha' ? 'text-zinc-500 line-through' : 'text-zinc-200'}`}
          >
            {t.title}
          </button>
          <span className={`shrink-0 px-1.5 py-0.5 rounded text-[9px] font-black uppercase border ${PRIORIDAD[t.priority]?.clase || ''}`}>
            {PRIORIDAD[t.priority]?.etiqueta || t.priority}
          </span>
        </div>
        {t.detail && <p className="text-[11px] text-zinc-500 line-clamp-2 mt-1">{t.detail}</p>}
        <div className="flex items-center justify-between gap-2 mt-2">
          <span className="text-[10px] text-tech-muted truncate">{t.area}</span>
          {t.dueDate && (
            <span className={`text-[10px] font-bold shrink-0 ${vencida ? 'text-red-400' : esHoy ? 'text-amber-400' : 'text-tech-muted'}`}>
              {vencida ? 'Vencida · ' : ''}{fechaBonita(t.dueDate)}{t.dueTime ? ` · ${t.dueTime}` : ''}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5 mt-1.5">
          <Icons.Bell className={`w-3 h-3 shrink-0 ${t.reminderMinutes === null ? 'text-zinc-700' : t.reminderSentAt ? 'text-zinc-600' : 'text-tech-yellow'}`} />
          <span className="text-[10px] text-tech-muted truncate">
            {t.reminderMinutes === null
              ? 'Sin recordatorio'
              : `${textoRecordatorio(t.reminderMinutes)}${t.reminderSentAt ? ' · ya avisado' : ''}`}
          </span>
        </div>
        <div className="flex items-center gap-2 mt-2">
          {/* En el móvil arrastrar no es cómodo: el desplegable hace lo mismo. */}
          <select
            value={t.status}
            onChange={(e) => cambiarEstado(t.id, e.target.value as EstadoTarea)}
            className="bg-[#1a1b1e] border border-tech-border rounded-lg px-2 py-1 text-[10px] text-zinc-400 cursor-pointer focus:outline-none focus:border-tech-yellow"
          >
            {COLUMNAS.map((c) => <option key={c.id} value={c.id}>{c.titulo}</option>)}
          </select>
          <button
            onClick={() => abrirEdicion(t)}
            className="ml-auto text-[10px] font-bold text-zinc-500 hover:text-tech-yellow cursor-pointer"
          >
            Editar
          </button>
        </div>
      </div>
    );
  };

  /** Celdas del mes: los huecos del principio y los días, con su fecha en 'YYYY-MM-DD'. */
  const celdas: Array<{ fecha: string | null; numero: number | null }> = [];
  {
    const desplazamiento = (new Date(mes.getFullYear(), mes.getMonth(), 1).getDay() + 6) % 7; // lunes = 0
    const dias = new Date(mes.getFullYear(), mes.getMonth() + 1, 0).getDate();
    for (let i = 0; i < desplazamiento; i++) celdas.push({ fecha: null, numero: null });
    for (let d = 1; d <= dias; d++) {
      celdas.push({ fecha: `${mes.getFullYear()}-${dosDigitos(mes.getMonth() + 1)}-${dosDigitos(d)}`, numero: d });
    }
  }

  return (
    <div className="space-y-6">
      {/* Cabecera: contadores, vista y botón de nueva tarea */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="px-2.5 py-1 rounded-lg bg-tech-card border border-tech-border text-zinc-300 font-bold">
            {pendientes} {pendientes === 1 ? 'pendiente' : 'pendientes'}
          </span>
          {vencidas > 0 && (
            <span className="px-2.5 py-1 rounded-lg bg-red-950/30 border border-red-900/40 text-red-400 font-bold">
              {vencidas} {vencidas === 1 ? 'vencida' : 'vencidas'}
            </span>
          )}
          {cargando && <span className="text-tech-muted">cargando…</span>}
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-lg border border-tech-border overflow-hidden">
            <button
              onClick={() => setVista('tablero')}
              className={`px-3 py-1.5 text-xs font-black uppercase tracking-wider transition-all cursor-pointer ${
                vista === 'tablero' ? 'bg-tech-yellow/15 text-tech-yellow' : 'bg-tech-card text-tech-muted hover:text-zinc-300'
              }`}
            >
              Tablero
            </button>
            <button
              onClick={() => setVista('calendario')}
              className={`px-3 py-1.5 text-xs font-black uppercase tracking-wider transition-all cursor-pointer ${
                vista === 'calendario' ? 'bg-tech-yellow/15 text-tech-yellow' : 'bg-tech-card text-tech-muted hover:text-zinc-300'
              }`}
            >
              Calendario
            </button>
          </div>
          <button
            onClick={() => setBorrador(tareaVacia(diaSeleccionado || ''))}
            className="bg-tech-yellow hover:bg-orange-600 text-tech-text px-4 py-2 rounded-lg text-xs font-black uppercase tracking-wider transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <Icons.Plus className="w-3.5 h-3.5" />
            Nueva tarea
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-red-950/20 border border-red-900/40 rounded-xl px-4 py-3 text-xs font-bold text-red-400">
          {error}
        </div>
      )}

      {vista === 'tablero' ? (
        /* TABLERO: una columna por estado; las tarjetas se arrastran de una a otra */
        <div className="flex gap-4 overflow-x-auto pb-3">
          {COLUMNAS.map((columna) => {
            const suyas = tareas.filter((t) => t.status === columna.id);
            return (
              <div
                key={columna.id}
                onDragOver={(e) => { e.preventDefault(); setColumnaSobre(columna.id); }}
                onDragLeave={() => setColumnaSobre(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  if (arrastrando !== null) cambiarEstado(arrastrando, columna.id);
                  setArrastrando(null);
                  setColumnaSobre(null);
                }}
                className={`min-w-[280px] flex-1 bg-[#1a1b1e]/50 border rounded-2xl p-3 transition-colors ${
                  columnaSobre === columna.id ? 'border-tech-yellow' : 'border-tech-border'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-3 px-1">
                  <div className="flex items-center gap-2">
                    <span className={`w-2 h-2 rounded-full ${columna.punto}`} />
                    <h4 className="text-[11px] font-black uppercase tracking-wider text-zinc-300">{columna.titulo}</h4>
                  </div>
                  <span className="text-[10px] font-black text-tech-muted">{suyas.length}</span>
                </div>
                <div className="space-y-2 max-h-[60vh] overflow-y-auto pr-1">
                  {suyas.length === 0 ? (
                    <p className="text-[11px] text-zinc-600 italic text-center py-6">Nada aquí</p>
                  ) : suyas.map(tarjeta)}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* CALENDARIO: las tareas en el día y la hora en que hay que hacerlas */
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                onClick={() => setMes(new Date(mes.getFullYear(), mes.getMonth() - 1, 1))}
                className="bg-[#1a1b1e] hover:bg-tech-border border border-tech-border text-zinc-300 p-2 rounded-lg cursor-pointer"
                title="Mes anterior"
              >
                <Icons.ChevronLeft className="w-4 h-4" />
              </button>
              <h3 className="text-sm font-black uppercase tracking-wider text-zinc-200 min-w-[10rem] text-center">
                {MESES[mes.getMonth()]} {mes.getFullYear()}
              </h3>
              <button
                onClick={() => setMes(new Date(mes.getFullYear(), mes.getMonth() + 1, 1))}
                className="bg-[#1a1b1e] hover:bg-tech-border border border-tech-border text-zinc-300 p-2 rounded-lg cursor-pointer"
                title="Mes siguiente"
              >
                <Icons.ChevronRight className="w-4 h-4" />
              </button>
            </div>
            <button
              onClick={() => { const d = new Date(); setMes(new Date(d.getFullYear(), d.getMonth(), 1)); setDiaSeleccionado(hoyISO()); }}
              className="bg-[#1a1b1e] hover:bg-tech-border border border-tech-border text-zinc-300 px-3 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider cursor-pointer"
            >
              Hoy
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1">
            {DIAS_SEMANA.map((d) => (
              <div key={d} className="text-[10px] font-black uppercase tracking-wider text-tech-muted text-center pb-1">{d}</div>
            ))}
            {celdas.map((celda, i) => {
              if (!celda.fecha) return <div key={`hueco-${i}`} className="min-h-[5.5rem]" />;
              const delDia = tareas.filter((t) => t.dueDate === celda.fecha);
              const esHoy = celda.fecha === hoy;
              const seleccionado = celda.fecha === diaSeleccionado;
              return (
                <button
                  key={celda.fecha}
                  onClick={() => setDiaSeleccionado(celda.fecha)}
                  className={`min-h-[5.5rem] text-left rounded-xl border p-2 transition-colors cursor-pointer ${
                    seleccionado ? 'border-tech-yellow bg-tech-yellow/5' : 'border-tech-border bg-tech-card hover:border-zinc-700'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className={`text-xs font-black ${esHoy ? 'text-tech-yellow' : 'text-zinc-300'}`}>{celda.numero}</span>
                    {delDia.length > 0 && <span className="text-[9px] font-bold text-tech-muted">{delDia.length}</span>}
                  </div>
                  <div className="mt-1 space-y-1">
                    {delDia.slice(0, 3).map((t) => (
                      <div
                        key={t.id}
                        className={`text-[10px] truncate px-1 py-0.5 rounded ${
                          t.status === 'hecha' ? 'text-zinc-600 line-through' : 'bg-tech-yellow/10 text-zinc-300'
                        }`}
                      >
                        {t.dueTime ? `${t.dueTime} ` : ''}{t.title}
                      </div>
                    ))}
                    {delDia.length > 3 && <div className="text-[9px] text-tech-muted">+{delDia.length - 3} más</div>}
                  </div>
                </button>
              );
            })}
          </div>

          {diaSeleccionado && (
            <div className="bg-tech-card border border-tech-border rounded-2xl p-4">
              <div className="flex items-center justify-between gap-2 mb-3">
                <h4 className="text-xs font-black uppercase tracking-wider text-zinc-300">
                  Tareas del {fechaBonita(diaSeleccionado)}
                </h4>
                <button
                  onClick={() => setBorrador(tareaVacia(diaSeleccionado))}
                  className="bg-[#1a1b1e] hover:bg-tech-border border border-tech-border text-zinc-300 px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider cursor-pointer"
                >
                  Añadir tarea este día
                </button>
              </div>
              {tareas.filter((t) => t.dueDate === diaSeleccionado).length === 0 ? (
                <p className="text-[11px] text-zinc-600 italic">No hay tareas con esta fecha.</p>
              ) : (
                <div className="space-y-2">{tareas.filter((t) => t.dueDate === diaSeleccionado).map(tarjeta)}</div>
              )}
            </div>
          )}
        </div>
      )}

      <p className="text-[11px] text-zinc-600">
        En el tablero se arrastra una tarjeta a otra columna para cambiar su estado; en el móvil, con el desplegable de la tarjeta.
        Las horas son de Madrid y el recordatorio llega al móvil de los administradores.
      </p>

      {/* Formulario de alta y edición */}
      {borrador && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-start justify-center p-4 pt-[var(--safe-top)] overflow-y-auto">
          <div className="bg-tech-card border border-tech-border rounded-2xl w-full max-w-lg p-5 my-auto">
            <h3 className="text-sm font-black uppercase tracking-wider text-zinc-200 mb-4">
              {borrador.id ? 'Editar tarea' : 'Nueva tarea'}
            </h3>
            <div className="space-y-3">
              <div>
                <label className="block text-[10px] font-black uppercase tracking-widest text-tech-muted mb-1">Título</label>
                <input
                  value={borrador.title}
                  onChange={(e) => setBorrador({ ...borrador, title: e.target.value })}
                  placeholder="Qué hay que hacer"
                  className="w-full bg-[#1a1b1e] border border-tech-border rounded-xl px-3 py-2 text-xs text-tech-text placeholder-zinc-600 focus:outline-none focus:border-tech-yellow"
                />
              </div>
              <div>
                <label className="block text-[10px] font-black uppercase tracking-widest text-tech-muted mb-1">Detalle</label>
                <textarea
                  value={borrador.detail}
                  onChange={(e) => setBorrador({ ...borrador, detail: e.target.value })}
                  rows={3}
                  placeholder="Notas, enlaces, con quién hay que hablar…"
                  className="w-full bg-[#1a1b1e] border border-tech-border rounded-xl px-3 py-2 text-xs text-tech-text placeholder-zinc-600 focus:outline-none focus:border-tech-yellow"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-widest text-tech-muted mb-1">Fecha</label>
                  <input
                    type="date"
                    value={borrador.dueDate}
                    onChange={(e) => setBorrador({ ...borrador, dueDate: e.target.value })}
                    className="w-full bg-[#1a1b1e] border border-tech-border rounded-xl px-3 py-2 text-xs text-tech-text focus:outline-none focus:border-tech-yellow"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-widest text-tech-muted mb-1">Hora (Madrid)</label>
                  <input
                    type="time"
                    value={borrador.dueTime}
                    onChange={(e) => setBorrador({ ...borrador, dueTime: e.target.value })}
                    className="w-full bg-[#1a1b1e] border border-tech-border rounded-xl px-3 py-2 text-xs text-tech-text focus:outline-none focus:border-tech-yellow"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-widest text-tech-muted mb-1">Recordatorio</label>
                  <select
                    value={borrador.reminderMinutes}
                    onChange={(e) => setBorrador({ ...borrador, reminderMinutes: e.target.value })}
                    className="w-full bg-[#1a1b1e] border border-tech-border rounded-xl px-3 py-2 text-xs text-tech-text focus:outline-none focus:border-tech-yellow cursor-pointer"
                  >
                    {RECORDATORIOS.map((r) => <option key={r.valor} value={r.valor}>{r.etiqueta}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-widest text-tech-muted mb-1">Prioridad</label>
                  <select
                    value={borrador.priority}
                    onChange={(e) => setBorrador({ ...borrador, priority: e.target.value as Task['priority'] })}
                    className="w-full bg-[#1a1b1e] border border-tech-border rounded-xl px-3 py-2 text-xs text-tech-text focus:outline-none focus:border-tech-yellow cursor-pointer"
                  >
                    <option value="alta">Alta</option>
                    <option value="media">Media</option>
                    <option value="baja">Baja</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-[10px] font-black uppercase tracking-widest text-tech-muted mb-1">Área</label>
                <input
                  value={borrador.area}
                  onChange={(e) => setBorrador({ ...borrador, area: e.target.value })}
                  placeholder="Bihr, pedidos, web…"
                  className="w-full bg-[#1a1b1e] border border-tech-border rounded-xl px-3 py-2 text-xs text-tech-text placeholder-zinc-600 focus:outline-none focus:border-tech-yellow"
                />
              </div>
              {borrador.id && (
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-widest text-tech-muted mb-1">Estado</label>
                  <select
                    value={borrador.status}
                    onChange={(e) => setBorrador({ ...borrador, status: e.target.value as EstadoTarea })}
                    className="w-full bg-[#1a1b1e] border border-tech-border rounded-xl px-3 py-2 text-xs text-tech-text focus:outline-none focus:border-tech-yellow cursor-pointer"
                  >
                    {COLUMNAS.map((c) => <option key={c.id} value={c.id}>{c.titulo}</option>)}
                  </select>
                </div>
              )}
            </div>
            <div className="flex items-center justify-between gap-2 mt-5">
              {borrador.id ? (
                <button
                  onClick={() => borrar(borrador.id!)}
                  className="text-[10px] font-bold uppercase tracking-wider text-red-400 hover:text-red-300 cursor-pointer"
                >
                  Borrar
                </button>
              ) : <span />}
              <div className="flex gap-2">
                <button
                  onClick={() => setBorrador(null)}
                  className="bg-[#1a1b1e] hover:bg-tech-border border border-tech-border text-zinc-300 px-4 py-2 rounded-lg text-xs font-bold uppercase tracking-wider cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  onClick={guardar}
                  disabled={!borrador.title.trim() || !borrador.dueDate || !borrador.dueTime || guardando}
                  className="bg-tech-yellow hover:bg-orange-600 disabled:opacity-50 text-tech-text px-4 py-2 rounded-lg text-xs font-black uppercase tracking-wider cursor-pointer"
                >
                  {guardando ? 'Guardando…' : 'Guardar'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default TasksTab;
