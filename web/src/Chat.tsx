import { useRef, useState } from 'react';
import { api, type AccionPendiente, type RespuestaChat } from './api';

const SUGERENCIAS = [
  '¿Qué suscripciones me aumentaron más que la inflación?',
  '¿Cuánto gasté en delivery este mes en dólares?',
  '¿Gasto más en el súper que en julio o es inflación?',
  '¿Llego con la plata para el viaje?',
];

interface Mensaje { de: 'yo' | 'ia'; texto: string; pasos?: RespuestaChat['pasos']; pendientes?: Array<AccionPendiente & { estado?: 'hecho' | 'cancelado' | 'error' }> }

const NOMBRE: Record<string, string> = { definir_presupuesto: 'Definir presupuesto', definir_meta: 'Definir meta', recategorizar: 'Cambiar categoría' };

export function Chat({ disponible, onCambio }: { disponible: boolean; onCambio: () => void }) {
  const [mensajes, setMensajes] = useState<Mensaje[]>([]);
  const [texto, setTexto] = useState('');
  const [pensando, setPensando] = useState(false);
  const sesion = useRef(crypto.randomUUID());
  const fin = useRef<HTMLDivElement>(null);

  async function enviar(t: string) {
    if (!t.trim() || pensando) return;
    setMensajes((m) => [...m, { de: 'yo', texto: t }]);
    setTexto('');
    setPensando(true);
    try {
      const r = await api.chat(t, sesion.current);
      setMensajes((m) => [...m, { de: 'ia', texto: r.texto, pasos: r.pasos, pendientes: r.pendientes }]);
    } catch (e) {
      setMensajes((m) => [...m, { de: 'ia', texto: `⚠️ ${(e as Error).message}` }]);
    } finally {
      setPensando(false);
      setTimeout(() => fin.current?.scrollIntoView({ behavior: 'smooth' }), 50);
    }
  }

  async function decidir(i: number, id: string, decision: 'confirmar' | 'cancelar') {
    let estado: 'hecho' | 'cancelado' | 'error' = decision === 'confirmar' ? 'hecho' : 'cancelado';
    try {
      await api.decidir(id, decision, sesion.current);
      if (decision === 'confirmar') onCambio();
    } catch {
      estado = 'error';
    }
    setMensajes((ms) => ms.map((m, j) => (j !== i ? m : { ...m, pendientes: m.pendientes?.map((p) => (p.id === id ? { ...p, estado } : p)) })));
  }

  return (
    <aside className="chat">
      <header>
        <h2>Preguntale a tu billetera</h2>
        <p>Responde con tus propios movimientos, cuotas e inflación.</p>
      </header>
      <div className="chat-mensajes">
        {mensajes.length === 0 && (
          <div className="sugerencias">
            {!disponible && <p className="aviso">El chat se activa cuando agregás tu clave de Anthropic en el archivo <code>.env</code> (<code>ANTHROPIC_API_KEY</code>) y reiniciás la app.</p>}
            {SUGERENCIAS.map((s) => (
              <button key={s} disabled={!disponible} onClick={() => enviar(s)}>{s}</button>
            ))}
          </div>
        )}
        {mensajes.map((m, i) => (
          <div key={i} className={`burbuja ${m.de}`}>
            {m.pasos && m.pasos.length > 0 && (
              <div className="pasos" title="Herramientas que usó el agente para responder">
                {m.pasos.map((p, j) => (
                  <span key={j} className={p.ok ? '' : 'error'}>{p.herramienta}</span>
                ))}
              </div>
            )}
            <p>{m.texto}</p>
            {m.pendientes?.map((p) => (
              <div key={p.id} className="confirmacion">
                <span>{NOMBRE[p.herramienta] ?? p.herramienta}: {Object.values(p.input).join(' · ')}</span>
                {p.estado ? (
                  <em>{p.estado === 'hecho' ? 'Hecho ✓' : p.estado === 'cancelado' ? 'Cancelado' : 'No se pudo (¿venció?)'}</em>
                ) : (
                  <div>
                    <button onClick={() => decidir(i, p.id, 'confirmar')}>Confirmar</button>
                    <button className="secundario" onClick={() => decidir(i, p.id, 'cancelar')}>Cancelar</button>
                  </div>
                )}
              </div>
            ))}
          </div>
        ))}
        {pensando && <div className="burbuja ia pensando">Pensando…</div>}
        <div ref={fin} />
      </div>
      <form onSubmit={(e) => (e.preventDefault(), enviar(texto))}>
        <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Ej: ¿cuánto llevo gastado en Uber?" disabled={!disponible} />
        <button disabled={!disponible || pensando}>Enviar</button>
      </form>
    </aside>
  );
}
