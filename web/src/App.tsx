import { useCallback, useEffect, useState } from 'react';
import { api, NoAutenticado, type Comparacion, type Movimiento, type Anomalia, type Cuotas, type Estado, type Meta, type Presupuesto, type Proyeccion, type ProximosMeses, type PuntoEvolucion, type Resumen, type Suscripcion } from './api';
import { BarrasCategorias, ColumnasCuotas, FlujoProximosMeses, LineaEvolucion, ReglaDelMes } from './Graficos';
import { Chat } from './Chat';
import { VistaSimple } from './Simple';
import { Anotar } from './Anotar';
import { Mascota } from './Mascota';
import { fechaCorta, mesConAnio, mesLargo, nombreMes, pct, pesos, usd } from './formato';

interface Datos {
  meses: string[]; movimientos: Movimiento[]; comparacion: Comparacion | null;
  estado: Estado; resumen: Resumen; subs: Suscripcion[]; cuotas: Cuotas; anomalias: Anomalia[];
  proyeccion: Proyeccion; proximos: ProximosMeses; presupuestos: Presupuesto[]; metas: Meta[]; evolucion: PuntoEvolucion[];
}

const TIPO: Record<Anomalia['tipo'], string> = { gasto_inusual: 'Gasto fuera de lo común', posible_duplicado: 'Posible duplicado', categoria_disparada: 'Categoría en alza' };
const ESTADO: Record<Presupuesto['estado'], string> = { excedido: 'Excedido', vas_rapido: 'Vas rápido', en_linea: 'En línea' };

export function App() {
  const [d, setD] = useState<Datos | null>(null);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [login, setLogin] = useState(false);

  const [mesElegido, setMesElegido] = useState<string | null>(null);
  const [compararCon, setCompararCon] = useState<string>('');
  const [verTodasAlertas, setVerTodasAlertas] = useState(false);
  const [tab, setTab] = useState<Tab>('inicio');
  const [hoja, setHoja] = useState<{ movimiento?: Movimiento } | null>(null);
  function irA(t: Tab) {
    setTab(t);
    window.scrollTo({ top: 0 });
  }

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
        <Mascota animo="curiosa" tamano={150} />
        <h1 className="marca">Billetera</h1>
        <p>Todavía no hay nada por acá. Subí el resumen de tu tarjeta o de tu banco (PDF o CSV) y te muestro en qué se va tu plata.</p>
        <label className="boton boton-grande">Subir mi primer resumen<input type="file" accept=".csv,.pdf,.txt" hidden onChange={(e) => importar(e.target.files?.[0])} /></label>
      </main>
    );

  const { resumen: r, proyeccion: p } = d;
  const esMesEnCurso = r.mes === d.estado.hoy.slice(0, 7) && p.gastadoHastaHoy > 0;
  const idxMes = d.meses.indexOf(r.mes);
  const alertas = verTodasAlertas ? d.anomalias : d.anomalias.slice(0, 3);
  const aumentaronMas = d.subs.filter((s) => s.inflacionMismoPeriodoPct !== null && s.aumentoDesdeInicioPct > s.inflacionMismoPeriodoPct + 2);

  const TITULOS: Record<Tab, string> = { inicio: 'Inicio', gastos: 'Gastos', cuotas: 'Cuotas', chat: 'Preguntar', analisis: 'Análisis' };

  return (
    <div className="app">
      <nav className="tabs" aria-label="Secciones">
        <span className="marca tabs-marca">Billetera</span>
        {(Object.keys(TITULOS) as Tab[]).map((t) => (
          <button key={t} className={t === tab ? 'activa' : ''} aria-current={t === tab ? 'page' : undefined} onClick={() => irA(t)}>
            <IconoTab tab={t} />
            <span>{TITULOS[t]}</span>
          </button>
        ))}
      </nav>

      <div className={`pantalla pantalla-${tab}`}>
        <header className="app-top">
          {tab === 'chat' ? <h1 className="app-titulo">Preguntar</h1> : (
            <div className="mes-pill">
              <button aria-label="Mes anterior" disabled={idxMes >= d.meses.length - 1} onClick={() => setMesElegido(d.meses[idxMes + 1])}>{CHEVRON_IZQ}</button>
              <label>
                <span className="oculto">Mes</span>
                <select value={r.mes} onChange={(e) => setMesElegido(e.target.value)}>
                  {d.meses.map((m) => <option key={m} value={m}>{mesConAnio(m)}</option>)}
                </select>
              </label>
              <button aria-label="Mes siguiente" disabled={idxMes <= 0} onClick={() => setMesElegido(d.meses[idxMes - 1])}>{CHEVRON_DER}</button>
            </div>
          )}
          <div className="acciones">
            <label className="boton boton-subir" title="Subir resumen">
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4m0 0l-5 5m5-5l5 5M5 20h14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
              <span>Subir resumen</span>
              <input type="file" accept=".csv,.pdf,.txt" hidden onChange={(e) => importar(e.target.files?.[0])} />
            </label>
            <details className="menu">
              <summary aria-label="Mi cuenta">
                <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
              </summary>
              <div>
                <a href="/api/exportar">Exportar mis datos</a>
                <button onClick={borrarTodo}>Borrar todos mis datos</button>
                <button onClick={salir}>Cerrar sesión</button>
              </div>
            </details>
          </div>
        </header>
        {aviso && <p className="aviso" onClick={() => setAviso('')}>{aviso}</p>}

        {tab === 'chat' ? (
          <Chat disponible={d.estado.chatDisponible} onCambio={cargar} />
        ) : tab === 'analisis' ? (
          <main className="contenido analisis">
            <header className="portada">
          <label className="comparar">Comparar con
            <select value={compararCon} onChange={(e) => setCompararCon(e.target.value)}>
              <option value="">Ningún mes</option>
              {d.meses.filter((m) => m !== r.mes).map((m) => <option key={m} value={m}>{mesConAnio(m)}</option>)}
            </select>
          </label>
          {(esMesEnCurso ? (
            <>
              <p className="frase">
                Llevás <b>{pesos(p.gastadoHastaHoy)}</b> al día {p.diaDelMes}. A este ritmo cerrás {mesLargo(r.mes)} en <b>{pesos(p.proyeccionCierre)}</b>
                {p.vsPromedioPct !== null && <>, <span className={p.vsPromedioPct > 10 ? 'malo' : ''}>{Math.abs(Math.round(p.vsPromedioPct))}% {p.vsPromedioPct >= 0 ? 'más' : 'menos'} que tu promedio</span></>}.
              </p>
              <ReglaDelMes gastado={p.gastadoHastaHoy} cierre={p.proyeccionCierre} promedio={p.promedioUltimos3Meses} />
            </>
          ) : (
            <p className="frase">
              En {mesLargo(r.mes)} gastaste <b>{pesos(r.gastosARS)}</b>{r.gastosUSD ? <> y <b>{usd(r.gastosUSD)}</b></> : null}.
            </p>
          ))}

          {<dl className="datos">
            {esMesEnCurso && <div><dt>Gasto variable vs. lo habitual</dt><dd>{pct(p.ritmoVsHabitualPct)}</dd></div>}
            {!esMesEnCurso && <div><dt>Cuotas de {mesLargo(d.estado.hoy.slice(0, 7))}</dt><dd>{pesos(d.cuotas.compromisoPorMes.find((c) => c.mes === d.estado.hoy.slice(0, 7))?.total ?? 0)}</dd></div>}
            <div><dt>Cuotas pendientes</dt><dd>{pesos(d.cuotas.totalPendienteARS)}</dd><small>{d.cuotas.planes.length} compras</small></div>
            <div><dt>Movimientos de {mesLargo(r.mes)}</dt><dd>{d.movimientos.length}</dd><small>{d.estado.cantidad} en total</small></div>
          </dl>}
            </header>

        {d.anomalias.length > 0 && (
          <section className="tarjeta alertas">
            <h2>Para revisar</h2>
            <ul>{alertas.map((a, i) => <li key={i} className={a.tipo}><span className="tipo">{TIPO[a.tipo]}</span>{a.detalle}</li>)}</ul>
            {d.anomalias.length > 3 && (
              <button className="enlace" onClick={() => setVerTodasAlertas((v) => !v)}>
                {verTodasAlertas ? 'Ver menos' : `Ver las ${d.anomalias.length - 3} restantes`}
              </button>
            )}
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
                <li key={a.comercio} className="alivio"><span>Desde {nombreMes(a.desde)} terminás {a.comercio}</span><span>+{pesos(a.liberaPorMes)}/mes libres</span></li>
              ))}
            </ul>
          </div>
        </section>

        <section className="tarjeta">
          <h2>Movimientos de {mesLargo(r.mes)}</h2>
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
                <div className="fila"><span>{m.meta}</span><span className={`estado ${m.llega ? 'en_linea' : 'excedido'}`}>{m.llega ? 'Llegás' : 'No llegás'}</span></div>
                <div className="progreso"><span className="en_linea" style={{ width: `${(m.ahorradoUsd / m.objetivoUsd) * 100}%` }} /></div>
                <small>{usd(m.ahorradoUsd)} de {usd(m.objetivoUsd)} · necesitás {usd(m.ahorroNecesarioPorMesUsd)}/mes y venís ahorrando {usd(m.ahorroPromedioRealPorMesUsd)}</small>
              </div>
            ))}
          </section>
        </div>
          </main>
        ) : (
          <main className="contenido">
            <VistaSimple resumen={r} proyeccion={p} esMesEnCurso={esMesEnCurso} cuotas={d.cuotas} proximos={d.proximos}
              anomalias={d.anomalias} movimientos={d.movimientos} hoy={d.estado.hoy} pantalla={tab} irA={irA}
              onEditar={(m) => setHoja({ movimiento: m })} />
          </main>
        )}
      </div>

      {tab !== 'chat' && (
        <button className="fab" onClick={() => setHoja({})} aria-label="Anotar un gasto">
          <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" /></svg>
          <span>Anotar</span>
        </button>
      )}
      {hoja && (
        <Anotar hoy={d.estado.hoy} movimiento={hoja.movimiento} onCerrar={() => setHoja(null)}
          onListo={(msg) => { setHoja(null); setAviso(msg); cargar(); }} />
      )}
    </div>
  );
}

type Tab = 'inicio' | 'gastos' | 'cuotas' | 'chat' | 'analisis';
const CHEVRON_IZQ = <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const CHEVRON_DER = <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;

function IconoTab({ tab }: { tab: Tab }) {
  const trazo = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
      {tab === 'inicio' && <path {...trazo} d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" />}
      {tab === 'gastos' && <><path {...trazo} d="M6 3h12v18l-3-2-3 2-3-2-3 2z" /><path {...trazo} d="M9 8h6M9 12h6" /></>}
      {tab === 'cuotas' && <><rect {...trazo} x="3" y="5" width="18" height="14" rx="2.5" /><path {...trazo} d="M3 10h18M7 15h4" /></>}
      {tab === 'chat' && <path {...trazo} d="M4 5h16v11H9l-5 4z" />}
      {tab === 'analisis' && <path {...trazo} d="M4 20V10M10 20V4M16 20v-7M22 20H2" />}
    </svg>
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
        <Mascota animo="tranqui" tamano={110} />
        <h1 className="marca">Billetera</h1>
        <p className="sub">Tus datos están cifrados. Ingresá tu contraseña.</p>
        <input type="password" autoComplete="current-password" value={clave} onChange={(e) => setClave(e.target.value)} placeholder="Contraseña" autoFocus />
        <button className="boton">Entrar</button>
        {error && <p className="error">{error}</p>}
      </form>
    </main>
  );
}
