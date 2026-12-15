import { useState } from 'react';
import { compacto, nombreMes, pesos, pct } from './formato';
import type { MesProyectado, PuntoEvolucion } from './api';

/** Barras horizontales, una sola serie (un solo tono). Etiqueta y valor en texto, no en color. */
export function BarrasCategorias({ datos }: { datos: Array<{ categoria: string; total: number; pctDelTotal: number; vsMesAnteriorPct: number | null }> }) {
  const max = Math.max(...datos.map((d) => d.total), 1);
  return (
    <ul className="barras" aria-label="Gasto por categoría">
      {datos.map((d) => (
        <li key={d.categoria} title={`${d.categoria}: ${pesos(d.total)} · ${d.pctDelTotal}% del total · ${pct(d.vsMesAnteriorPct)} vs mes anterior`}>
          <span className="barras-nombre">{d.categoria}</span>
          <span className="barras-pista">
            <span className="barras-relleno" style={{ width: `${(d.total / max) * 100}%` }} />
          </span>
          <span className="barras-valor">{pesos(d.total)}</span>
          <span className={`barras-var ${(d.vsMesAnteriorPct ?? 0) > 10 ? 'sube' : ''}`}>{pct(d.vsMesAnteriorPct)}</span>
        </li>
      ))}
    </ul>
  );
}

/** Gasto mensual nominal vs. el mismo gasto expresado en pesos de hoy. Un solo eje, dos series, etiquetas directas. */
export function LineaEvolucion({ datos }: { datos: PuntoEvolucion[] }) {
  const [hover, setHover] = useState<number | null>(null);
  if (datos.length < 2) return null;
  const W = 560, H = 220, m = { t: 16, r: 108, b: 28, l: 52 };
  const valores = datos.flatMap((d) => [d.gastos, d.gastosEnPesosDeHoy]);
  const maxY = Math.max(...valores) * 1.1;
  const x = (i: number) => m.l + (i * (W - m.l - m.r)) / (datos.length - 1);
  const y = (v: number) => H - m.b - (v / maxY) * (H - m.t - m.b);
  const ruta = (k: 'gastos' | 'gastosEnPesosDeHoy') => datos.map((d, i) => `${i ? 'L' : 'M'}${x(i)},${y(d[k])}`).join(' ');
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * maxY);
  const ult = datos[datos.length - 1];
  const ultReal = datos[datos.length - 2];
  return (
    <div className="grafico">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Evolución del gasto mensual, nominal y en pesos de hoy" onMouseLeave={() => setHover(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={m.l} x2={W - m.r} y1={y(t)} y2={y(t)} className="grilla" />
            <text x={m.l - 8} y={y(t) + 4} textAnchor="end" className="eje">{compacto(t)}</text>
          </g>
        ))}
        {datos.map((d, i) => (
          <text key={d.mes} x={x(i)} y={H - 8} textAnchor="middle" className="eje">{nombreMes(d.mes)}</text>
        ))}
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={m.t} y2={H - m.b} className="cursor" />}
        <path d={ruta('gastosEnPesosDeHoy')} className="serie serie-2" />
        <path d={ruta('gastos')} className="serie serie-1" />
        {datos.map((d, i) => (
          <g key={d.mes}>
            <circle cx={x(i)} cy={y(d.gastosEnPesosDeHoy)} r={hover === i ? 5 : 3.5} className="punto serie-2" />
            <circle cx={x(i)} cy={y(d.gastos)} r={hover === i ? 5 : 3.5} className="punto serie-1" />
            <rect x={x(i) - 30} y={m.t} width={60} height={H - m.t - m.b} fill="transparent" onMouseEnter={() => setHover(i)} />
          </g>
        ))}
        <text x={x(datos.length - 1) + 10} y={y(ult.gastos) + 4} className="etiqueta">Nominal</text>
        <text x={x(datos.length - 2) + 10} y={y(ultReal.gastosEnPesosDeHoy) - 10} className="etiqueta">En pesos de hoy</text>
      </svg>
      {hover !== null && (
        <div className="tooltip" style={{ left: `${(x(hover) / W) * 100}%` }}>
          <strong>{nombreMes(datos[hover].mes)}</strong>
          <span><i className="dot serie-1" />Nominal {pesos(datos[hover].gastos)}</span>
          <span><i className="dot serie-2" />En pesos de hoy {pesos(datos[hover].gastosEnPesosDeHoy)}</span>
        </div>
      )}
      <div className="leyenda">
        <span><i className="dot serie-1" />Gasto nominal</span>
        <span><i className="dot serie-2" />Ajustado por inflación (pesos de hoy)</span>
      </div>
    </div>
  );
}

/** Compromiso de cuotas por mes: columnas de una serie. */
export function ColumnasCuotas({ datos }: { datos: Array<{ mes: string; total: number }> }) {
  const max = Math.max(...datos.map((d) => d.total), 1);
  return (
    <div className="columnas" role="img" aria-label="Cuotas a pagar por mes">
      {datos.map((d) => (
        <div key={d.mes} className="columna" title={`${nombreMes(d.mes)}: ${pesos(d.total)}`}>
          <span className="columna-valor">{compacto(d.total)}</span>
          <span className="columna-barra" style={{ height: `${(d.total / max) * 100}%` }} />
          <span className="columna-mes">{nombreMes(d.mes).slice(0, 3)}</span>
        </div>
      ))}
    </div>
  );
}

const COMPONENTES = [
  { clave: 'cuotas', nombre: 'Cuotas', clase: 'serie-1' },
  { clave: 'suscripcionesYServicios', nombre: 'Suscripciones y servicios', clase: 'serie-2' },
  { clave: 'variable', nombre: 'Gasto variable habitual', clase: 'serie-3' },
] as const;

/** Próximos meses: gasto proyectado apilado por componente (con 2px de separación) y el ingreso esperado como referencia. */
export function FlujoProximosMeses({ meses }: { meses: MesProyectado[] }) {
  const max = Math.max(...meses.map((m) => Math.max(m.totalGastos, m.ingresos)), 1);
  return (
    <div>
      <div className="flujo" role="img" aria-label="Gasto proyectado por mes y componente">
        {meses.map((m) => (
          <div key={m.mes} className="flujo-mes">
            <div className="flujo-columna" title={`${nombreMes(m.mes)}\nIngresos esperados ${pesos(m.ingresos)}\nCuotas ${pesos(m.cuotas)}\nSuscripciones y servicios ${pesos(m.suscripcionesYServicios)}\nVariable ${pesos(m.variable)}\nAhorro ${pesos(m.ahorro)}`}>
              {m.ingresos > 0 && <span className="flujo-ingreso" style={{ bottom: `${(m.ingresos / max) * 100}%` }} />}
              <span className="flujo-pila" style={{ height: `${(m.totalGastos / max) * 100}%` }}>
                {[...COMPONENTES].reverse().map((c) => (
                  <span key={c.clave} className={`flujo-seg ${c.clase}`} style={{ flexGrow: m[c.clave] }} />
                ))}
              </span>
            </div>
            <strong>{compacto(m.totalGastos)}</strong>
            <span className="columna-mes">{nombreMes(m.mes)}</span>
          </div>
        ))}
      </div>
      <div className="leyenda">
        {COMPONENTES.map((c) => <span key={c.clave}><i className={`dot ${c.clase}`} />{c.nombre}</span>)}
        {meses.some((m) => m.ingresos > 0) && <span><i className="linea-ingreso" />Ingreso esperado</span>}
      </div>
    </div>
  );
}

/**
 * Regla del mes: una sola escala en pesos. Lo gastado hasta hoy (lleno), lo que falta según el ritmo
 * (rayado) y una marca con el promedio de los últimos meses como referencia.
 */
export function ReglaDelMes({ gastado, cierre, promedio }: { gastado: number; cierre: number; promedio: number }) {
  const max = Math.max(cierre, promedio, gastado, 1) * 1.08;
  const x = (v: number) => `${(v / max) * 100}%`;
  return (
    <div className="regla" role="img" aria-label={`Gastado ${pesos(gastado)}, cierre estimado ${pesos(cierre)}, promedio ${pesos(promedio)}`}>
      <div className="regla-pista">
        <span className="regla-gastado" style={{ width: x(gastado) }} />
        {cierre > gastado && <span className="regla-falta" style={{ left: x(gastado), width: `calc(${x(cierre - gastado)} - 2px)` }} />}
        {promedio > 0 && <span className="regla-promedio" style={{ left: x(promedio) }} />}
      </div>
      <div className="regla-etiquetas">
        <span style={{ left: x(gastado) }} className="fin">hoy <b>{compacto(gastado)}</b></span>
        {cierre > gastado && <span style={{ left: x(cierre) }} className="fin">cierre estimado <b>{compacto(cierre)}</b></span>}
      </div>
      {promedio > 0 && <span className="regla-promedio-txt" style={{ left: x(promedio) }}>tu promedio {compacto(promedio)}</span>}
    </div>
  );
}
