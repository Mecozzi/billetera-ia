import { useEffect, useRef, useState } from 'react';
import { api, type Movimiento } from './api';
import { ICONO } from './Simple';
import { leerMonto, pesos } from './formato';

const CATEGORIAS_GASTO = Object.keys(ICONO).filter((c) => c !== 'Ingresos' && c !== 'Transferencias');

const diaAntes = (f: string, dias: number) => {
  const d = new Date(`${f}T12:00:00`);
  d.setDate(d.getDate() - dias);
  return d.toISOString().slice(0, 10);
};

interface Props {
  hoy: string;
  /** Si viene, se edita ese movimiento; si no, se anota uno nuevo. */
  movimiento?: Movimiento;
  onCerrar: () => void;
  onListo: (mensaje: string) => void;
}

export function Anotar({ hoy, movimiento: m, onCerrar, onListo }: Props) {
  const editando = !!m;
  const [tipo, setTipo] = useState<'gasto' | 'ingreso'>(m?.tipo ?? 'gasto');
  const [monto, setMonto] = useState(m ? m.monto.toLocaleString('es-AR', { maximumFractionDigits: 2 }) : '');
  const [descripcion, setDescripcion] = useState(m?.descripcion ?? '');
  const [categoria, setCategoria] = useState<string>(m?.categoria ?? '');
  const [fecha, setFecha] = useState(m?.fecha ?? hoy);
  const [aplicarAlComercio, setAplicarAlComercio] = useState(true);
  const [confirmarBorrado, setConfirmarBorrado] = useState(false);
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const montoRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!editando) montoRef.current?.focus();
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onCerrar();
    document.addEventListener('keydown', esc);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', esc);
      document.body.style.overflow = '';
    };
  }, [editando, onCerrar]);

  const categoriaFinal = tipo === 'ingreso' ? 'Ingresos' : categoria;
  const cambioCategoria = editando && categoriaFinal !== m.categoria;
  const otroDia = fecha !== hoy && fecha !== diaAntes(hoy, 1);

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    const n = leerMonto(monto);
    if (!n) return setError('Poné cuánto fue.');
    if (!descripcion.trim()) return setError(tipo === 'gasto' ? 'Contanos en qué fue (por ejemplo: verdulería).' : 'Contanos de dónde vino (por ejemplo: sueldo).');
    if (!categoriaFinal) return setError('Elegí una categoría tocando un ícono.');
    setError('');
    setGuardando(true);
    try {
      const datos = { fecha, descripcion: descripcion.trim(), monto: n, tipo, categoria: categoriaFinal };
      if (editando) {
        const r = await api.editar(m.id, { ...datos, aplicarAlComercio: cambioCategoria && aplicarAlComercio });
        onListo(r.afectados > 1 ? `Listo: pasé ${r.afectados} gastos de ${m.comercio} a ${categoriaFinal}.` : 'Cambios guardados.');
      } else {
        await api.anotar(datos);
        onListo(tipo === 'gasto' ? `Anotado: ${pesos(n)} en ${categoriaFinal}.` : `Anotado: ingreso de ${pesos(n)}.`);
      }
    } catch (err) {
      setError((err as Error).message);
      setGuardando(false);
    }
  }

  async function borrar() {
    if (!m) return;
    setGuardando(true);
    try {
      await api.borrarMovimiento(m.id);
      onListo('Gasto borrado.');
    } catch (err) {
      setError((err as Error).message);
      setGuardando(false);
    }
  }

  return (
    <div className="hoja-fondo" onClick={onCerrar}>
      <form className="hoja" role="dialog" aria-modal="true" aria-labelledby="hoja-titulo" onClick={(e) => e.stopPropagation()} onSubmit={guardar}>
        <div className="hoja-manija" aria-hidden />
        <div className="hoja-cabecera">
          <h2 id="hoja-titulo">{editando ? 'Editar' : 'Anotar'}</h2>
          <button type="button" className="hoja-cerrar" onClick={onCerrar} aria-label="Cerrar">✕</button>
        </div>

        <div className="segmentos" role="radiogroup" aria-label="Tipo">
          {(['gasto', 'ingreso'] as const).map((t) => (
            <button key={t} type="button" role="radio" aria-checked={tipo === t} className={tipo === t ? 'activo' : ''} onClick={() => setTipo(t)}>
              {t === 'gasto' ? 'Gasté' : 'Me entró plata'}
            </button>
          ))}
        </div>

        <label className="campo-monto">
          <span className="oculto">Monto</span>
          <span aria-hidden>$</span>
          <input ref={montoRef} inputMode="decimal" autoComplete="off" placeholder="0" value={monto} onChange={(e) => setMonto(e.target.value)} />
        </label>

        <label className="campo">
          <span>{tipo === 'gasto' ? '¿En qué?' : '¿De dónde?'}</span>
          <input maxLength={120} placeholder={tipo === 'gasto' ? 'Ej: verdulería, nafta, regalo' : 'Ej: sueldo, venta, devolución'} value={descripcion} onChange={(e) => setDescripcion(e.target.value)} />
        </label>

        {tipo === 'gasto' && (
          <fieldset className="campo">
            <legend>Categoría</legend>
            <div className="cat-grilla">
              {CATEGORIAS_GASTO.map((c) => (
                <button key={c} type="button" aria-pressed={categoria === c} className={categoria === c ? 'elegida' : ''} onClick={() => setCategoria(c)}>
                  <span aria-hidden>{ICONO[c]}</span>
                  {c}
                </button>
              ))}
            </div>
          </fieldset>
        )}

        {cambioCategoria && (
          <label className="check">
            <input type="checkbox" checked={aplicarAlComercio} onChange={(e) => setAplicarAlComercio(e.target.checked)} />
            Usar {categoriaFinal} para todo lo de <b>{m.comercio}</b>, también lo que cargues más adelante
          </label>
        )}

        <fieldset className="campo">
          <legend>¿Cuándo?</legend>
          <div className="chips">
            <button type="button" className={fecha === hoy ? 'elegida' : ''} onClick={() => setFecha(hoy)}>Hoy</button>
            <button type="button" className={fecha === diaAntes(hoy, 1) ? 'elegida' : ''} onClick={() => setFecha(diaAntes(hoy, 1))}>Ayer</button>
            <label className={`chip-fecha ${otroDia ? 'elegida' : ''}`}>
              <span className="oculto">Otro día</span>
              <input type="date" value={fecha} max={hoy} onChange={(e) => e.target.value && setFecha(e.target.value)} />
            </label>
          </div>
        </fieldset>

        {error && <p className="error" role="alert">{error}</p>}

        <button type="submit" className="boton boton-grande" disabled={guardando}>
          {guardando ? 'Guardando…' : editando ? 'Guardar cambios' : 'Anotar'}
        </button>

        {editando && (
          confirmarBorrado ? (
            <div className="borrar-confirmar">
              <span>¿Borrar este movimiento? No se puede deshacer.</span>
              <button type="button" className="peligro" onClick={borrar} disabled={guardando}>Sí, borrar</button>
              <button type="button" className="boton-sec" onClick={() => setConfirmarBorrado(false)}>No</button>
            </div>
          ) : (
            <button type="button" className="enlace-peligro" onClick={() => setConfirmarBorrado(true)}>Borrar</button>
          )
        )}
      </form>
    </div>
  );
}
