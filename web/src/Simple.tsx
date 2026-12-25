import { useEffect, useState } from 'react';
import { Mascota, type Animo } from './Mascota';
import type { Anomalia, Cuotas, Movimiento, Proyeccion, ProximosMeses, Resumen } from './api';
import { fechaCorta, mesLargo, pesos, usd } from './formato';

/** Un ícono por categoría: se reconoce de un vistazo, sin leer. */
export const ICONO: Record<string, string> = {
  Supermercado: '🛒',
  'Delivery y restaurantes': '🍕',
  Transporte: '🚌',
  'Servicios del hogar': '💡',
  Suscripciones: '📺',
  'Salud y bienestar': '💊',
  'Ropa y cuidado personal': '👕',
  'Hogar y electrónica': '🛋️',
  Viajes: '✈️',
  Educación: '📚',
  Entretenimiento: '🎬',
  'Impuestos y comisiones': '🏛️',
  Transferencias: '🔁',
  Ingresos: '💰',
  Otros: '📦',
};
const icono = (c: string) => ICONO[c] ?? '📦';

/** Un color suave por categoría (acompaña al ícono y al nombre; nunca es la única pista). */
const COLOR: Record<string, string> = {
  Supermercado: '#3f8f5f',
  'Delivery y restaurantes': '#d9772b',
  Transporte: '#3d7fc4',
  'Servicios del hogar': '#d4a017',
  Suscripciones: '#8a5cc7',
  'Salud y bienestar': '#d0577b',
  'Ropa y cuidado personal': '#c45c9e',
  'Hogar y electrónica': '#2f8f9d',
  Viajes: '#4a8fd6',
  Educación: '#6a6fd1',
  Entretenimiento: '#c2493d',
  'Impuestos y comisiones': '#7d8580',
  Transferencias: '#7d8580',
  Ingresos: '#2e7d46',
  Otros: '#6b7f95',
};
const color = (c: string) => ({ '--c': COLOR[c] ?? '#6b7f95' }) as React.CSSProperties;

/** Redondea a un número fácil de leer: 1.901.732 → 1.900.000. */
const redondo = (n: number) => {
  const paso = n >= 1_000_000 ? 50_000 : n >= 100_000 ? 10_000 : 1_000;
  return Math.round(n / paso) * paso;
};

interface Props {
  resumen: Resumen;
  proyeccion: Proyeccion;
  esMesEnCurso: boolean;
  cuotas: Cuotas;
  proximos: ProximosMeses;
  anomalias: Anomalia[];
  movimientos: Movimiento[];
  hoy: string;
  pantalla: 'inicio' | 'gastos' | 'cuotas';
  irA: (p: 'gastos' | 'cuotas') => void;
  onEditar: (m: Movimiento) => void;
}

export function VistaSimple({ resumen: r, proyeccion: p, esMesEnCurso, cuotas, proximos, anomalias, movimientos, hoy, pantalla, irA, onEditar }: Props) {
  const enInicio = pantalla === 'inicio';
  const [todasCategorias, setTodasCategorias] = useState(false);
  const [todosMovs, setTodosMovs] = useState(false);
  const categorias = r.porCategoria.filter((c) => c.categoria !== 'Transferencias');
  const totalCat = categorias.reduce((s, c) => s + c.total, 0) || 1;
  const maxCat = categorias[0]?.total || 1;
  const mesQueViene = proximos.meses[0];
  const cuotasMesQueViene = cuotas.compromisoPorMes.find((c) => c.mes === mesQueViene?.mes)?.total ?? mesQueViene?.cuotas ?? 0;
  const primerAlivio = proximos.alivios.map((a) => a.desde).sort()[0];
  const alivios = proximos.alivios.filter((a) => a.desde === primerAlivio);
  const alivioTotal = alivios.reduce((s, a) => s + a.liberaPorMes, 0);
  const gastos = movimientos.filter((m) => m.tipo === 'gasto' && m.categoria !== 'Transferencias');

  return (
    <div className="simple">
      {enInicio && <Semaforo r={r} p={p} esMesEnCurso={esMesEnCurso} />}

      {pantalla !== 'cuotas' && <section className="bloque">
        <div className="bloque-titulo">
          <h2>¿En qué se fue la plata?</h2>
          {enInicio && categorias.length > 4 && <button className="ver-todo" onClick={() => irA('gastos')}>Ver todo</button>}
        </div>
        <ul className="categorias">
          {(enInicio ? categorias.slice(0, 4) : todasCategorias ? categorias : categorias.slice(0, 6)).map((c) => {
            const de100 = Math.round((c.total / totalCat) * 100);
            return (
              <li key={c.categoria} style={{ ...color(c.categoria), '--lleno': `${Math.max((c.total / maxCat) * 100, 3)}%` } as React.CSSProperties}>
                <span className="icono" aria-hidden>{icono(c.categoria)}</span>
                <span className="cat-texto">
                  <span className="cat-fila"><strong>{c.categoria}</strong><span className="cat-monto">{pesos(c.total)}</span></span>
                  <span className="cat-barra" aria-hidden><i /></span>
                  <small>{de100 < 1 ? 'Menos de $1' : `$${de100}`} de cada $100 que gastaste</small>
                </span>
              </li>
            );
          })}
        </ul>
        {!enInicio && categorias.length > 6 && (
          <button className="mas" onClick={() => setTodasCategorias((v) => !v)}>
            {todasCategorias ? 'Mostrar menos' : categorias.length - 6 === 1 ? 'Ver 1 categoría más' : `Ver las otras ${categorias.length - 6} categorías`}
          </button>
        )}
      </section>}

      {pantalla !== 'gastos' && cuotas.planes.length > 0 && (
        <section className="bloque">
          <div className="bloque-titulo">
            <h2>{enInicio ? 'Tus cuotas' : 'Cuotas que ya tenés que pagar'}</h2>
            {enInicio && <button className="ver-todo" onClick={() => irA('cuotas')}>Ver todas</button>}
          </div>
          <p className="grande">
            En {mesQueViene ? mesLargo(mesQueViene.mes) : 'el próximo mes'} ya tenés <b>{pesos(cuotasMesQueViene)}</b> en cuotas, antes de gastar nada nuevo.
          </p>
          {alivioTotal > 0 && primerAlivio && (
            <p className="buena-noticia">
              <span aria-hidden>🎉</span> Buena noticia: a partir de {mesLargo(primerAlivio)} terminás de pagar {alivios.length === 1 ? alivios[0].comercio : `${alivios.length} compras en cuotas`} y te quedan <b>{pesos(alivioTotal)} más por mes</b>.
            </p>
          )}
          {!enInicio && <ul className="cuotas-lista">
            {cuotas.planes.map((c) => {
              const faltan = c.cuotasTotal - c.cuotaActual;
              return (
                <li key={c.comercio}>
                  <span className="icono chico tarjeta-ico" aria-hidden>💳</span>
                  <span className="cuota-nombre"><strong>{c.comercio}</strong><small>{faltan === 0 ? 'Es la última cuota' : `Te ${faltan === 1 ? 'queda 1 cuota' : `quedan ${faltan} cuotas`}`}</small></span>
                  <span className="puntitos" aria-label={`Cuota ${c.cuotaActual} de ${c.cuotasTotal}`}>
                    {Array.from({ length: c.cuotasTotal }, (_, i) => <i key={i} className={i < c.cuotaActual ? 'pagada' : ''} />)}
                  </span>
                  <span className="cat-monto">{pesos(c.montoCuota)}<small>por mes</small></span>
                </li>
              );
            })}
          </ul>}
        </section>
      )}

      {enInicio && anomalias.length > 0 && (
        <section className="bloque">
          <h2>Para que mires</h2>
          <p className="ayuda">Cosas que nos llamaron la atención. Si están bien, no tenés que hacer nada.</p>
          <ul className="avisos">
            {anomalias.slice(0, 3).map((a, i) => (
              <li key={i}><span aria-hidden>{a.tipo === 'posible_duplicado' ? '👀' : '⚠️'}</span>{a.detalle}</li>
            ))}
          </ul>
        </section>
      )}

      {pantalla === 'gastos' && <section className="bloque">
        <h2>Tus gastos de {mesLargo(r.mes)}</h2>
        <p className="ayuda">Tocá un gasto para cambiarle la categoría, corregirlo o borrarlo.</p>
        <div className="movs-dias">
          {agruparPorDia(todosMovs ? gastos : gastos.slice(0, 8), hoy).map(([dia, lista]) => (
            <div key={dia} className="dia">
              <h3>{dia}</h3>
              <ul className="movs">
                {lista.map((m) => (
                  <li key={m.id}>
                    <button className="mov-boton" onClick={() => onEditar(m)} aria-label={`Editar ${m.comercio}`}>
                      <span className="icono chico" style={color(m.categoria)} aria-hidden>{icono(m.categoria)}</span>
                      <span className="cat-texto"><strong>{m.comercio}</strong><small>{m.categoria}{m.cuotasTotal ? ` · cuota ${m.cuotaActual} de ${m.cuotasTotal}` : ''}</small></span>
                      <span className="cat-monto">{m.moneda === 'USD' ? usd(m.monto) : pesos(m.monto)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        {gastos.length > 8 && (
          <button className="mas" onClick={() => setTodosMovs((v) => !v)}>{todosMovs ? 'Mostrar menos' : `Ver los ${gastos.length} gastos`}</button>
        )}
      </section>}
      <p className="ayuda centro">Datos hasta el {fechaCorta(hoy)}. Para sumar más, subí un resumen nuevo.</p>
    </div>
  );
}

function agruparPorDia(movs: Movimiento[], hoy: string): Array<[string, Movimiento[]]> {
  const ayer = new Date(`${hoy}T12:00:00`);
  ayer.setDate(ayer.getDate() - 1);
  const fAyer = ayer.toISOString().slice(0, 10);
  const grupos = new Map<string, Movimiento[]>();
  for (const m of movs) {
    const titulo = m.fecha === hoy ? 'Hoy' : m.fecha === fAyer ? 'Ayer' : fechaLarga(m.fecha);
    grupos.set(titulo, [...(grupos.get(titulo) ?? []), m]);
  }
  return [...grupos];
}

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const fechaLarga = (f: string) => {
  const d = new Date(`${f}T12:00:00`);
  return `${DIAS[d.getDay()][0].toUpperCase()}${DIAS[d.getDay()].slice(1)} ${d.getDate()} de ${mesLargo(f)}`;
};

type Tono = 'rojo' | 'amarillo' | 'verde' | 'neutro';
const tonoDe = (v: number | null): Tono => (v === null ? 'neutro' : v > 10 ? 'rojo' : v < -10 ? 'verde' : 'amarillo');
const ANIMO: Record<Tono, Animo> = { rojo: 'preocupada', amarillo: 'tranqui', verde: 'contenta', neutro: 'curiosa' };

/** El monto "sube" una vez al abrir, salvo que la persona haya pedido menos movimiento. */
function useContador(valor: number) {
  const [v, setV] = useState(valor);
  useEffect(() => {
    if (typeof window === 'undefined' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return setV(valor);
    let raf = 0;
    const t0 = performance.now();
    const paso = (t: number) => {
      const k = Math.min((t - t0) / 900, 1);
      setV(Math.round(valor * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(paso);
    };
    raf = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(raf);
  }, [valor]);
  return v;
}

function Semaforo({ r, p, esMesEnCurso }: { r: Resumen; p: Proyeccion; esMesEnCurso: boolean }) {
  const tono = esMesEnCurso ? tonoDe(p.vsPromedioPct) : tonoDe(r.vsMesAnteriorPct);
  const monto = useContador(esMesEnCurso ? p.gastadoHastaHoy : r.gastosARS);
  if (!esMesEnCurso) {
    const estado = { rojo: 'Gastaste más que el mes anterior', amarillo: 'Parecido al mes anterior', verde: '¡Gastaste menos que el mes anterior!', neutro: 'Mes cerrado' }[tono];
    return (
      <section className={`semaforo ${tono}`}>
        <div className="semaforo-arriba">
          <div className="hero">
            <p className="saludo">Así terminó {mesLargo(r.mes)}</p>
            <small>Gastaste</small>
            <strong>{pesos(monto)}</strong>
            {r.gastosUSD > 0 && <small>y {usd(r.gastosUSD)}</small>}
          </div>
          <Mascota animo={ANIMO[tono]} />
        </div>
        <span className="pastilla">{estado}</span>
      </section>
    );
  }
  const estado = { rojo: 'Ojo: gastás más que de costumbre', amarillo: 'Vas bien: gastás lo normal', verde: '¡Bien! Gastás menos que de costumbre', neutro: 'Sin meses para comparar todavía' }[tono];
  const usado = p.promedioUltimos3Meses > 0 ? Math.round((p.gastadoHastaHoy / p.promedioUltimos3Meses) * 100) : null;
  const faltan = p.diasDelMes - p.diaDelMes;
  return (
    <section className={`semaforo ${tono}`}>
      <div className="semaforo-arriba">
        <div className="hero">
          <p className="saludo">¡Hola! Así viene {mesLargo(r.mes)}</p>
          <small>Llevás gastado</small>
          <strong>{pesos(monto)}</strong>
        </div>
        <Mascota animo={ANIMO[tono]} />
      </div>
      <span className="pastilla">{estado}</span>
      <p className="explica">
        {p.proyeccionCierre > p.gastadoHastaHoy && <>Si seguís así, a fin de mes vas a llegar a unos <b>{pesos(redondo(p.proyeccionCierre))}</b>. </>}
        {p.promedioUltimos3Meses > 0 && <>Normalmente gastás unos <b>{pesos(redondo(p.promedioUltimos3Meses))}</b> por mes.</>}
      </p>
      {usado !== null && (
        <div className="bateria">
          <div className="bateria-barra" role="progressbar" aria-valuenow={Math.min(usado, 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Cuánto de tu gasto normal ya usaste">
            <span style={{ width: `${Math.min(usado, 100)}%` }} />
          </div>
          <div className="bateria-pie">
            <span>{usado >= 100 ? 'Ya pasaste tu gasto de un mes normal' : `Usaste el ${usado}% de un mes normal`}</span>
            <span>{faltan === 1 ? 'Falta 1 día' : `Faltan ${faltan} días`}</span>
          </div>
        </div>
      )}
    </section>
  );
}
