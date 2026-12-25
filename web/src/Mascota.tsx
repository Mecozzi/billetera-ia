/**
 * "Bille", la billetera de la app. Su cara cuenta cómo venís sin que haga falta leer un número:
 * contenta si gastás menos de lo normal, tranqui si vas parejo, preocupada si te estás pasando.
 */
export type Animo = 'contenta' | 'tranqui' | 'preocupada' | 'curiosa';

export function Mascota({ animo, tamano = 132 }: { animo: Animo; tamano?: number }) {
  return (
    <svg className={`mascota mascota-${animo}`} width={tamano} height={tamano} viewBox="0 0 160 160" role="img" aria-label={DESCRIPCION[animo]}>
      {/* sombra */}
      <ellipse cx="80" cy="146" rx="46" ry="7" fill="rgb(0 0 0 / 0.16)" />
      <g className="mascota-cuerpo">
        {/* billete que asoma */}
        <rect x="40" y="22" width="78" height="44" rx="6" fill="#9ee2b8" stroke="#1b2433" strokeWidth="4" transform="rotate(-8 79 44)" />
        <circle cx="79" cy="44" r="9" fill="none" stroke="#1b2433" strokeWidth="3.5" transform="rotate(-8 79 44)" />
        {/* cuerpo */}
        <rect x="22" y="48" width="116" height="88" rx="24" fill="#ffc93c" stroke="#1b2433" strokeWidth="4.5" />
        {/* solapa con broche */}
        <path d="M110 66h28v38h-28a19 19 0 0 1 0-38z" fill="#ffb21f" stroke="#1b2433" strokeWidth="4.5" />
        <circle cx="112" cy="85" r="6" fill="#fff" stroke="#1b2433" strokeWidth="3.5" />
        {/* cachetes */}
        <circle cx="34" cy="104" r="7" fill="#ff8a7a" opacity="0.7" />
        <circle cx="80" cy="104" r="7" fill="#ff8a7a" opacity="0.7" />
        <Cara animo={animo} />
      </g>
      {animo === 'preocupada' && <path className="mascota-gota" d="M134 40c5 8 8 12 8 16a8 8 0 0 1-16 0c0-4 3-8 8-16z" fill="#7cc7ef" stroke="#1b2433" strokeWidth="3" />}
      {animo === 'contenta' && (
        <g className="mascota-brillos" fill="#ffc93c" stroke="#1b2433" strokeWidth="2.5" strokeLinejoin="round">
          <path d="M14 34l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" />
          <path d="M146 18l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" />
        </g>
      )}
    </svg>
  );
}

function Cara({ animo }: { animo: Animo }) {
  const t = { fill: 'none', stroke: '#1b2433', strokeWidth: 4.5, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  switch (animo) {
    case 'contenta':
      return (
        <>
          <path {...t} d="M38 88q6-8 12 0M66 88q6-8 12 0" />
          <path d="M45 104q13 14 26 0z" fill="#1b2433" stroke="#1b2433" strokeWidth="4" strokeLinejoin="round" />
        </>
      );
    case 'preocupada':
      return (
        <>
          <path {...t} d="M36 78l12 4M80 78l-12 4" />
          <circle className="ojo" cx="44" cy="90" r="5" fill="#1b2433" />
          <circle className="ojo" cx="72" cy="90" r="5" fill="#1b2433" />
          <path {...t} d="M47 112q5-5 11 0t11 0" />
        </>
      );
    case 'curiosa':
      return (
        <>
          <circle className="ojo" cx="44" cy="88" r="6" fill="#1b2433" />
          <circle className="ojo" cx="72" cy="88" r="6" fill="#1b2433" />
          <circle cx="58" cy="108" r="5" fill="none" stroke="#1b2433" strokeWidth="4" />
        </>
      );
    default:
      return (
        <>
          <circle className="ojo" cx="44" cy="88" r="5.5" fill="#1b2433" />
          <circle className="ojo" cx="72" cy="88" r="5.5" fill="#1b2433" />
          <path {...t} d="M49 104q9 7 18 0" />
        </>
      );
  }
}

const DESCRIPCION: Record<Animo, string> = {
  contenta: 'Bille, la billetera, contenta',
  tranqui: 'Bille, la billetera, tranquila',
  preocupada: 'Bille, la billetera, preocupada',
  curiosa: 'Bille, la billetera, curiosa',
};
