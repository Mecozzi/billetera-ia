import { useCallback, useEffect, useState } from 'react';
import { api, NoAutenticado, type Comparacion, type Movimiento, type Anomalia, type Cuotas, type Estado, type Meta, type Presupuesto, type Proyeccion, type ProximosMeses, type PuntoEvolucion, type Resumen, type Suscripcion } from './api';
import { BarrasCategorias, ColumnasCuotas, FlujoProximosMeses, LineaEvolucion } from './Graficos';
import { Chat } from './Chat';
import { fechaCorta, nombreMes, pct, pesos, usd } from './formato';

interface Datos {
  meses: string[]; movimientos: Movimiento[]; comparacion: Comparacion | null;
  estado: Estado; resumen: Resumen; subs: Suscripcion[]; cuotas: Cuotas; anomalias: Anomalia[];
  proyeccion: Proyeccion; proximos: ProximosMeses; presupuestos: Presupuesto[]; metas: Meta[]; evolucion: PuntoEvolucion[];
}

const ICONO: Record<Anomalia['tipo'], string> = { gasto_inusual: '💥', posible_duplicado: '⚠️', categoria_disparada: '📈' };
const ESTADO: Record<Presupuesto['estado'], string> = { excedido: 'Excedido', vas_rapido: 'Vas rápido', en_linea: 'En línea' };

export function App() {
  const [d, setD] = useState<Datos | null>(null);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [login, setLogin] = useState(false);

  const [mesElegido, setMesElegido] = useState<string | null>(null);
  const [compararCon, setCompararCon] = useState<string>('');

  const cargar = useCallback(async () => {
    try {
      const estado = await api.estado();
      const meses = estado.cantidad ? await api.meses() : [];
      const mes = mesElegido && meses.includes(mesElegido) ? mesElegido : (meses[0] ?? estado.hoy.slice(0, 7));
      const [movimientos, comparacion] = await Promise.all([
        estado.cantidad ? api.movimientosDelMes(mes) : Promise.resolve([]),
        compararCon && compararCon !== mes ? api.comparar(compararCon, mes) : Promise.resolve(null),
      ]);
      const [resumen, subs, cuotas, anomalias, proyeccion, proximos, presupuestos, metas, evolucion] = await Promise.all([
        api.resumen(mes), api.suscripciones(), api.cuotas(), api.anomalias(mes), api.proyeccion(), api.proximosMeses(), api.presupuestos(), api.metas(), api.evolucion(),
      ]);
      setD({ meses, movimientos, comparacion, estado, resumen, subs, cuotas, anomalias, proyeccion, proximos, presupuestos, metas, evolucion });
    } catch (e) {
      if (e instanceof NoAutenticado) setLogin(true);
      else setError((e as Error).message);
    }
  }, [mesElegido, compararCon]);

  async function salir() {
    await api.logout();
    setD(null);
    setLogin(true);
  }

  async function borrarTodo() {
    if (prompt('Esto borra TODOS tus movimientos, presupuestos y metas. Escribí BORRAR TODO para confirmar.') !== 'BORRAR TODO') return;
    await api.borrarTodo();
    await cargar();
  }
  useEffect(() => void cargar(), [cargar]);

  async function importar(archivo?: File) {
    if (!archivo) return;
    try {
      const r = await api.importar(archivo);
      setAviso(`${r.insertados} movimientos nuevos, ${r.duplicados} ya estaban${r.errores.length ? `, ${r.errores.length} líneas sin leer` : ''}.`);
      await cargar();
    } catch (e) {
      setAviso(`No se pudo importar: ${(e as Error).message}`);
    }
  }

  if (login) return <Login onOk={() => (setLogin(false), cargar())} />;
  if (error) return <main className="vacio">No pude conectar con la API: {error}</main>;
  if (!d) return <main className="vacio">Cargando…</main>;
  if (!d.estado.cantidad)
    return (
      <main className="vacio">
        <h1>Billetera IA</h1>
        <p>Todavía no hay movimientos. Subí el CSV de tu banco o el PDF del resumen de la tarjeta, o corré <code>npm run seed</code>.</p>
        <label className="boton">Importar archivo<input type="file" accept=".csv,.pdf,.txt" hidden onChange={(e) => importar(e.target.files?.[0])} /></label>
      </main>
    );

  const { resumen: r, proyeccion: p } = d;
  const aumentaronMas = d.subs.filter((s) => s.inflacionMismoPeriodoPct !== null && s.aumentoDesdeInicioPct > s.inflacionMismoPeriodoPct + 2);

  return (
    <div className="layout">
      <main>
        <header className="cabecera">
          <div>
            <h1>💸 Billetera IA</h1>
            <p className="sub">{d.estado.cantidad} movimientos · hoy {fechaCorta(d.estado.hoy)}</p>
            <div className="filtros">
              <label>Mes
                <select value={r.mes} onChange={(e) => setMesElegido(e.target.value)}>
                  {d.meses.map((m) => <option key={m} value={m}>{nombreMes(m)}</option>)}
                </select>
              </label>
              <label>Comparar con
                <select value={compararCon} onChange={(e) => setCompararCon(e.target.value)}>
                  <option value="">— nada —</option>
                  {d.meses.filter((m) => m !== r.mes).map((m) => <option key={m} value={m}>{nombreMes(m)}</option>)}
                </select>
              </label>
            </div>
          </div>
          <div className="acciones">
            <label className="boton">Importar CSV / PDF<input type="file" accept=".csv,.pdf,.txt" hidden onChange={(e) => importar(e.target.files?.[0])} /></label>
            <details className="menu">
              <summary aria-label="Privacidad y cuenta">🔒</summary>
              <div>
                <a href="/api/exportar">Exportar mis datos</a>
                <button onClick={borrarTodo}>Borrar todos mis datos</button>
                <button onClick={salir}>Cerrar sesión</button>
              </div>
            </details>
          </div>
        </header>
        {aviso && <p className="aviso" onClick={() => setAviso('')}>{aviso}</p>}

        {p.gastadoHastaHoy === 0 && r.mes < d.estado.hoy.slice(0, 7) ? (
        <section className="kpis">
          <div className="kpi"><span>Último mes cargado ({nombreMes(r.mes)})</span><strong>{pesos(r.gastosARS)}</strong><small>{r.gastosUSD ? `+ ${usd(r.gastosUSD)} en dólares` : 'sin consumos en dólares'}</small></div>
          <div className="kpi"><span>Cuotas de {nombreMes(d.estado.hoy.slice(0, 7))}</span><strong>{pesos(d.cuotas.compromisoPorMes.find((c) => c.mes === d.estado.hoy.slice(0, 7))?.total ?? 0)}</strong><small>vienen en los próximos resúmenes</small></div>
          <div className="kpi"><span>Cuotas de {nombreMes(d.proximos.meses[0]?.mes ?? '')}</span><strong>{pesos(d.proximos.meses[0]?.cuotas ?? 0)}</strong><small>{d.proximos.alivios.filter((a) => a.desde <= (d.proximos.meses[1]?.mes ?? '')).length} planes terminan antes de {nombreMes(d.proximos.meses[1]?.mes ?? '')}</small></div>
          <div className="kpi"><span>Cuotas pendientes</span><strong>{pesos(d.cuotas.totalPendienteARS)}</strong><small>{d.cuotas.planes.length} compras en cuotas</small></div>
        </section>
        ) : (
        <section className="kpis">
          <div className="kpi"><span>Gastado en el mes</span><strong>{pesos(p.gastadoHastaHoy)}</strong><small>día {p.diaDelMes} de {p.diasDelMes}</small></div>
          <div className="kpi"><span>Proyección de cierre</span><strong>{pesos(p.proyeccionCierre)}</strong><small className={(p.vsPromedioPct ?? 0) > 10 ? 'malo' : ''}>{pct(p.vsPromedioPct)} vs promedio</small></div>
          <div className="kpi"><span>Ritmo vs. lo habitual</span><strong>{pct(p.ritmoVsHabitualPct)}</strong><small>gasto variable a esta altura del mes</small></div>
          <div className="kpi"><span>Cuotas pendientes</span><strong>{pesos(d.cuotas.totalPendienteARS)}</strong><small>{d.cuotas.planes.length} compras en cuotas</small></div>
        </section>
        )}

        {d.anomalias.length > 0 && (
          <section className="tarjeta alertas">
            <h2>Para revisar</h2>
            <ul>{d.anomalias.map((a, i) => <li key={i}><span aria-hidden>{ICONO[a.tipo]}</span>{a.detalle}</li>)}</ul>
          </section>
        )}

        {d.comparacion && (
          <section className="tarjeta">
            <h2>{nombreMes(d.comparacion.b.mes)} vs. {nombreMes(d.comparacion.a.mes)}</h2>
            <p className="nota">
              Gastaste {pesos(d.comparacion.b.total)} contra {pesos(d.comparacion.a.total)}: {pct(d.comparacion.variacionNominalPct)} en pesos,{' '}
              <b>{pct(d.comparacion.variacionRealPct)} descontando la inflación</b> ({pct(d.comparacion.inflacionEntreMesesPct, false)} entre un mes y otro).
            </p>
            <table>
              <thead><tr><th>Categoría</th><th>{nombreMes(d.comparacion.a.mes)}</th><th>{nombreMes(d.comparacion.b.mes)}</th><th>Diferencia</th><th>En pesos</th><th>Real</th></tr></thead>
              <tbody>
                {d.comparacion.porCategoria.map((c) => (
                  <tr key={c.categoria}>
                    <td>{c.categoria}</td><td>{pesos(c.a)}</td><td>{pesos(c.b)}</td>
                    <td className={c.diferencia > 0 ? 'malo' : ''}>{c.diferencia > 0 ? '+' : ''}{pesos(c.diferencia)}</td>
                    <td>{c.a ? pct(c.variacionNominalPct) : 'nuevo'}</td><td>{c.a ? pct(c.variacionRealPct) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        <div className="grilla-2">
          <section className="tarjeta">
            <h2>¿En qué se fue la plata?</h2>
            <p className="nota">{nombreMes(r.mes)} · variación contra {r.comparadoHastaDia ? `los primeros ${r.comparadoHastaDia} días del mes anterior` : 'el mes anterior'}</p>
            <BarrasCategorias datos={r.porCategoria.slice(0, 8)} />
          </section>
          <section className="tarjeta">
            <h2>¿Gasto más o es la inflación?</h2>
            <p className="nota">Gasto mensual en pesos de cada mes vs. llevado a pesos de hoy con el IPC{d.evolucion[0]?.fuente === 'ejemplo' ? ' (IPC de ejemplo, sin conexión)' : ''}</p>
            {d.evolucion.length >= 2 ? <LineaEvolucion datos={d.evolucion} /> : <p className="vacio-tarjeta">Se arma con 2 meses o más. Cargá los resúmenes anteriores para ver la evolución.</p>}
          </section>
        </div>

        <section className="tarjeta">
          <h2>¿Cómo venís los próximos meses?</h2>
          {d.proximos.supuestos.ingresoMensualBase === 0 && <p className="nota destacada">Todavía no cargaste ingresos (sueldo, honorarios): importá el CSV de tu cuenta para ver cuánto te sobra cada mes.</p>}
          <p className="nota">Estimación: cuotas exactas + suscripciones + tu gasto habitual, con {pct(d.proximos.supuestos.inflacionMensualPct, false)} de inflación mensual esperada.</p>
          <div className="grilla-flujo">
            <FlujoProximosMeses meses={d.proximos.meses} />
            <ul className="lista flujo-detalle">
              {d.proximos.meses.map((m) => (
                <li key={m.mes}>
                  <span>{nombreMes(m.mes)}{m.mes === d.proximos.mesMasPesado && <span className="chip">el más pesado</span>}</span>
                  {d.proximos.supuestos.ingresoMensualBase > 0 ? (
                    <span>{m.ahorro >= 0 ? 'te sobran' : 'te faltan'} <b className={m.ahorro < 0 ? 'malo' : ''}>{pesos(Math.abs(m.ahorro))}</b>{m.ahorroUSD !== null && ` (${usd(Math.abs(m.ahorroUSD))})`}</span>
                  ) : (
                    <span>gasto estimado <b>{pesos(m.totalGastos)}</b> · cuotas {pesos(m.cuotas)}</span>
                  )}
                </li>
              ))}
              {d.proximos.alivios.map((a) => (
                <li key={a.comercio} className="alivio"><span>🎉 Desde {nombreMes(a.desde)}</span><span>terminás {a.comercio}: se liberan {pesos(a.liberaPorMes)}/mes</span></li>
              ))}
            </ul>
          </div>
        </section>

        <section className="tarjeta">
          <h2>Movimientos de {nombreMes(r.mes)}</h2>
          <details>
            <summary className="nota">Ver los {d.movimientos.length} movimientos</summary>
            <table>
              <thead><tr><th>Fecha</th><th>Comercio</th><th>Categoría</th><th>Cuota</th><th>Monto</th></tr></thead>
              <tbody>
                {d.movimientos.map((m) => (
                  <tr key={m.id}>
                    <td>{fechaCorta(m.fecha)}</td><td>{m.comercio}</td><td>{m.categoria}</td>
                    <td>{m.cuotasTotal ? `${m.cuotaActual}/${m.cuotasTotal}` : ''}</td>
                    <td className={m.tipo === 'ingreso' ? 'bueno' : ''}>{m.tipo === 'ingreso' ? '+' : ''}{m.moneda === 'USD' ? usd(m.monto) : pesos(m.monto)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </section>

        <section className="tarjeta">
          <h2>Suscripciones y débitos</h2>
          {aumentaronMas.length > 0 && (
            <p className="nota destacada">
              {aumentaronMas.map((s) => s.comercio).join(', ')} {aumentaronMas.length > 1 ? 'aumentaron' : 'aumentó'} más que la inflación del mismo período.
            </p>
          )}
          {d.subs.length === 0 ? <p className="vacio-tarjeta">Se detectan cuando un mismo débito aparece al menos 2 meses seguidos. Cargá más resúmenes para verlas, con sus aumentos.</p> : (
          <table>
            <thead><tr><th>Servicio</th><th>Monto</th><th>Aumento</th><th>Inflación</th><th>Próximo cobro</th><th>Por año</th></tr></thead>
            <tbody>
              {d.subs.map((s) => (
                <tr key={s.comercio + s.moneda}>
                  <td>{s.comercio}{s.tipo === 'servicio' && <span className="chip">servicio</span>}</td>
                  <td>{s.moneda === 'USD' ? usd(s.montoActual) : pesos(s.montoActual)}</td>
                  <td className={s.inflacionMismoPeriodoPct !== null && s.aumentoDesdeInicioPct > s.inflacionMismoPeriodoPct + 2 ? 'malo' : ''}>{pct(s.aumentoDesdeInicioPct)}</td>
                  <td>{s.inflacionMismoPeriodoPct === null ? '—' : pct(s.inflacionMismoPeriodoPct)}</td>
                  <td>{fechaCorta(s.proximoCobroEstimado)}</td>
                  <td>{s.moneda === 'USD' ? usd(s.costoAnualEstimado) : pesos(s.costoAnualEstimado)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          )}
        </section>

        <div className="grilla-2">
          <section className="tarjeta">
            <h2>Cuotas que vienen</h2>
            <ColumnasCuotas datos={d.cuotas.compromisoPorMes} />
            <ul className="lista">
              {d.cuotas.planes.map((c) => (
                <li key={c.comercio}><span>{c.comercio} · {c.cuotaActual}/{c.cuotasTotal}</span><span>{pesos(c.montoCuota)}/mes hasta {nombreMes(c.ultimaCuotaMes)}</span></li>
              ))}
            </ul>
          </section>
          <section className="tarjeta">
            <h2>Presupuestos y metas</h2>
            {d.presupuestos.length === 0 && d.metas.length === 0 && <p className="vacio-tarjeta">Todavía no definiste presupuestos ni metas. Pedíselo al chat, por ejemplo: "poné un presupuesto de $150.000 para ropa" o "quiero ahorrar US$ 2.000 para un viaje en marzo".</p>}
            {d.presupuestos.map((b) => (
              <div key={b.categoria} className="presupuesto">
                <div className="fila"><span>{b.categoria}</span><span className={`estado ${b.estado}`}>{ESTADO[b.estado]}</span></div>
                <div className="progreso"><span className={b.estado} style={{ width: `${Math.min(100, b.usadoPct)}%` }} /></div>
                <small>{pesos(b.gastado)} de {pesos(b.presupuesto)} · {b.estado === 'excedido' ? `te pasaste ${pesos(b.gastado - b.presupuesto)}` : `${pesos(b.disponiblePorDia)} por día`}</small>
              </div>
            ))}
            {d.metas.map((m) => (
              <div key={m.meta} className="presupuesto meta">
                <div className="fila"><span>🎯 {m.meta}</span><span className={`estado ${m.llega ? 'en_linea' : 'excedido'}`}>{m.llega ? 'Llegás' : 'No llegás'}</span></div>
                <div className="progreso"><span className="en_linea" style={{ width: `${(m.ahorradoUsd / m.objetivoUsd) * 100}%` }} /></div>
                <small>{usd(m.ahorradoUsd)} de {usd(m.objetivoUsd)} · necesitás {usd(m.ahorroNecesarioPorMesUsd)}/mes y venís ahorrando {usd(m.ahorroPromedioRealPorMesUsd)}</small>
              </div>
            ))}
          </section>
        </div>
      </main>
      <Chat disponible={d.estado.chatDisponible} onCambio={cargar} />
    </div>
  );
}

function Login({ onOk }: { onOk: () => void }) {
  const [clave, setClave] = useState('');
  const [error, setError] = useState('');
  async function entrar(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api.login(clave);
      onOk();
    } catch (err) {
      setError((err as Error).message);
    }
  }
  return (
    <main className="vacio">
      <form className="login" onSubmit={entrar}>
        <h1>💸 Billetera IA</h1>
        <p className="sub">Tus datos están cifrados. Ingresá tu contraseña.</p>
        <input type="password" autoComplete="current-password" value={clave} onChange={(e) => setClave(e.target.value)} placeholder="Contraseña" autoFocus />
        <button className="boton">Entrar</button>
        {error && <p className="error">{error}</p>}
      </form>
    </main>
  );
}
