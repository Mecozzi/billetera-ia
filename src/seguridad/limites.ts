/**
 * Límite de pedidos por ventana de tiempo, en memoria (una sola instancia).
 * Protege el login contra fuerza bruta y el chat contra abuso de costo de la API.
 */
export class Limitador {
  private intentos = new Map<string, number[]>();
  constructor(private maximo: number, private ventanaMs: number, private ahora: () => number = Date.now) {}

  /** Registra un intento y devuelve los segundos que hay que esperar (0 si está permitido). */
  consumir(clave: string): number {
    const t = this.ahora();
    const recientes = (this.intentos.get(clave) ?? []).filter((x) => t - x < this.ventanaMs);
    if (recientes.length >= this.maximo) {
      this.intentos.set(clave, recientes);
      return Math.ceil((recientes[0] + this.ventanaMs - t) / 1000);
    }
    recientes.push(t);
    this.intentos.set(clave, recientes);
    return 0;
  }

  reiniciar(clave: string) {
    this.intentos.delete(clave);
  }
}
