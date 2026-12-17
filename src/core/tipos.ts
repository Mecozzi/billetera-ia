export const CATEGORIAS = [
  'Supermercado',
  'Delivery y restaurantes',
  'Transporte',
  'Servicios del hogar',
  'Suscripciones',
  'Salud y bienestar',
  'Ropa y cuidado personal',
  'Hogar y electrónica',
  'Viajes',
  'Educación',
  'Entretenimiento',
  'Impuestos y comisiones',
  'Transferencias',
  'Ingresos',
  'Otros',
] as const;

export type Categoria = (typeof CATEGORIAS)[number];

export type OrigenCategoria = 'usuario' | 'aprendido' | 'regla' | 'ia' | 'sin_clasificar';

/** Movimiento ya normalizado, listo para guardar. monto > 0 siempre; tipo indica el sentido. */
export interface MovimientoNuevo {
  fecha: string; // YYYY-MM-DD
  descripcion: string;
  monto: number;
  moneda: 'ARS' | 'USD';
  tipo: 'gasto' | 'ingreso';
  cuotaActual?: number | null;
  cuotasTotal?: number | null;
  origen: string;
  /** Categoría ya conocida (p. ej. de un CSV exportado por la misma app). Se guarda como elegida por el usuario. */
  categoria?: Categoria;
  /** Cargado a mano: dos gastos iguales el mismo día son dos gastos distintos (no se deduplican). */
  manual?: boolean;
}

export interface Movimiento extends MovimientoNuevo {
  id: number;
  comercio: string;
  categoria: Categoria;
  categorizadoPor: OrigenCategoria;
}
