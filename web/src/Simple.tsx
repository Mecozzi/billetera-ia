import { useState } from 'react';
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
}

export function VistaSimple({ resumen: r, proyeccion: p, esMesEnCurso, cuotas, proximos, anomalias, movimientos, hoy }: Props) {
  const [todasCategorias, setTodasCategorias] = useState(false);
  const [todosMovs, setTodosMovs] = useState(false);
  const categorias = r.porCategoria.filter((c) => c.categoria !== 'Transferencias');
  const totalCat = categorias.reduce((s, c) => s + c.total, 0) || 1;
  const mesQueViene = proximos.meses[0];
  const cuotasMesQueViene = cuotas.compromisoPorMes.find((c) => c.mes === mesQueViene?.mes)?.total ?? mesQueViene?.cuotas ?? 0;
  const primerAlivio = proximos.alivios.map((a) => a.desde).sort()[0];
  const alivios = proximos.alivios.filter((a) => a.desde === primerAlivio);
  const alivioTotal = alivios.reduce((s, a) => s + a.liberaPorMes, 0);
  const gastos = movimientos.filter((m) => m.tipo === 'gasto' && m.categoria !== 'Transferencias');

  return (
    <div className="simple">
      <Semaforo r={r} p={p} esMesEnCurso={esMesEnCurso} />

      <section className="bloque">
        <h2>¿En qué gastaste en {mesLargo(r.mes)}?</h2>
        <ul className="categorias">
          {(todasCategorias ? categorias : categorias.slice(0, 5)).map((c) => {
            const de100 = Math.round((c.total / totalCat) * 100);
            return (
              <li key={c.categoria} style={{ '--lleno': `${Math.max(de100, 2)}%` } as React.CSSProperties}>
                <span className="icono" aria-hidden>{icono(c.categoria)}</span>
                <span className="cat-texto">
                  <strong>{c.categoria}</strong>
                  <small>{de100 < 1 ? 'Menos de $1' : `$${de100}`} de cada $100 que gastaste</small>
                </span>
                <span className="cat-monto">{pesos(c.total)}</span>
              </li>
            );
          })}
        </ul>
        {categorias.length > 5 && (
          <button className="mas" onClick={() => setTodasCategorias((v) => !v)}>
            {todasCategorias ? 'Mostrar menos' : `Ver las otras ${categorias.length - 5} categorías`}
          </button>
        )}
      </section>

      {cuotas.planes.length > 0 && (
        <section className="bloque">
          <h2>Cuotas que ya tenés que pagar</h2>
          <p className="grande">
            En {mesQueViene ? mesLargo(mesQueViene.mes) : 'el próximo mes'} ya tenés <b>{pesos(cuotasMesQueViene)}</b> en cuotas, antes de gastar nada nuevo.
          </p>
          {alivioTotal > 0 && primerAlivio && (
            <p className="buena-noticia">
              <span aria-hidden>🎉</span> Buena noticia: a partir de {mesLargo(primerAlivio)} terminás de pagar {alivios.length === 1 ? alivios[0].comercio : `${alivios.length} compras en cuotas`} y te quedan <b>{pesos(alivioTotal)} más por mes</b>.
            </p>
          )}
          <ul className="cuotas-lista">
            {cuotas.planes.map((c) => {
              const faltan = c.cuotasTotal - c.cuotaActual;
              return (
                <li key={c.comercio}>
                  <span className="cuota-nombre"><strong>{c.comercio}</strong><small>{faltan === 0 ? 'Es la última cuota' : `Te ${faltan === 1 ? 'queda 1 cuota' : `quedan ${faltan} cuotas`}`}</small></span>
                  <span className="puntitos" aria-label={`Cuota ${c.cuotaActual} de ${c.cuotasTotal}`}>
                    {Array.from({ length: c.cuotasTotal }, (_, i) => <i key={i} className={i < c.cuotaActual ? 'pagada' : ''} />)}
                  </span>
                  <span className="cat-monto">{pesos(c.montoCuota)}<small>por mes</small></span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {anomalias.length > 0 && (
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

      <section className="bloque">
        <h2>Tus gastos de {mesLargo(r.mes)}</h2>
        <ul className="movs">
          {(todosMovs ? gastos : gastos.slice(0, 8)).map((m) => (
            <li key={m.id}>
              <span className="icono chico" aria-hidden>{icono(m.categoria)}</span>
              <span className="cat-texto"><strong>{m.comercio}</strong><small>{fechaCorta(m.fecha)}{m.cuotasTotal ? ` · cuota ${m.cuotaActual} de ${m.cuotasTotal}` : ''}</small></span>
              <span className="cat-monto">{m.moneda === 'USD' ? usd(m.monto) : pesos(m.monto)}</span>
            </li>
          ))}
        </ul>
        {gastos.length > 8 && (
          <button className="mas" onClick={() => setTodosMovs((v) => !v)}>{todosMovs ? 'Mostrar menos' : `Ver los ${gastos.length} gastos`}</button>
        )}
      </section>
      <p className="ayuda centro">Datos hasta el {fechaCorta(hoy)}. Para sumar más, subí un resumen nuevo.</p>
    </div>
  );
}

function Semaforo({ r, p, esMesEnCurso }: { r: Resumen; p: Proyeccion; esMesEnCurso: boolean }) {
  if (!esMesEnCurso) {
    const v = r.vsMesAnteriorPct;
    const color = v === null ? 'neutro' : v > 10 ? 'rojo' : v < -10 ? 'verde' : 'amarillo';
    return (
      <section className={`semaforo ${color}`}>
        <span className="luz" aria-hidden>{color === 'rojo' ? '🔴' : color === 'verde' ? '🟢' : color === 'amarillo' ? '🟡' : '📅'}</span>
        <div>
          <h2>En {mesLargo(r.mes)} gastaste {pesos(r.gastosARS)}</h2>
          {v !== null && <p>{v > 10 ? 'Fue más que el mes anterior.' : v < -10 ? '¡Fue menos que el mes anterior!' : 'Parecido al mes anterior.'}</p>}
        </div>
      </section>
    );
  }
  const v = p.vsPromedioPct;
  const color = v === null ? 'neutro' : v > 10 ? 'rojo' : v < -10 ? 'verde' : 'amarillo';
  const titulo =
    color === 'rojo' ? 'Este mes venís gastando más que de costumbre'
      : color === 'verde' ? '¡Este mes venís gastando menos que de costumbre!'
      : color === 'amarillo' ? 'Este mes venís gastando lo normal'
      : `Llevás ${pesos(p.gastadoHastaHoy)} gastados este mes`;
  const usado = p.promedioUltimos3Meses > 0 ? Math.round((p.gastadoHastaHoy / p.promedioUltimos3Meses) * 100) : null;
  return (
    <section className={`semaforo ${color}`}>
      <span className="luz" aria-hidden>{color === 'rojo' ? '🔴' : color === 'verde' ? '🟢' : color === 'amarillo' ? '🟡' : '📅'}</span>
      <div>
        <h2>{titulo}</h2>
        <p>
          Llevás <b>{pesos(p.gastadoHastaHoy)}</b> en {p.diaDelMes} días.
          {p.proyeccionCierre > p.gastadoHastaHoy && <> Si seguís así, a fin de mes vas a llegar a unos <b>{pesos(redondo(p.proyeccionCierre))}</b>.</>}
          {p.promedioUltimos3Meses > 0 && <> Normalmente gastás unos {pesos(redondo(p.promedioUltimos3Meses))} por mes.</>}
        </p>
        {usado !== null && (
          <div className="bateria">
            <div className="bateria-barra" role="progressbar" aria-valuenow={Math.min(usado, 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Cuánto de tu gasto normal ya usaste">
              <span style={{ width: `${Math.min(usado, 100)}%` }} />
            </div>
            <small>
              {usado >= 100
                ? `Ya gastaste más de lo que gastás normalmente en todo un mes, y faltan ${p.diasDelMes - p.diaDelMes} días.`
                : `Ya usaste el ${usado}% de lo que gastás en un mes normal, y faltan ${p.diasDelMes - p.diaDelMes} días.`}
            </small>
          </div>
        )}
      </div>
    </section>
  );
}
