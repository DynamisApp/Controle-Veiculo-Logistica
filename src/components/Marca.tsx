/**
 * Elementos da identidade visual Grupo Cosampa.
 * Manual de Uso da Marca v1.0: logo sem distorção, sem troca de cor,
 * largura mínima de 265 px na web e área de respiro ao redor.
 */
export function LogoCosampa({ cor = 'preto', className = '' }: { cor?: 'preto' | 'branco'; className?: string }) {
  return (
    <img
      src={cor === 'preto' ? '/logo-cosampa-preto.png' : '/logo-cosampa-branco.png'}
      alt="Grupo Cosampa"
      width={265}
      height={51}
      className={`h-auto w-[265px] max-w-none ${className}`}
    />
  );
}

export const SETOR = 'Logística Corporativa';
export const SISTEMA = 'Controle Veiculo Logistica';

/** Cabeçalho das telas sem login (entrada e link de autorização) */
export function CabecalhoMarca({ subtitulo }: { subtitulo?: string }) {
  return (
    <header className="mb-8">
      <LogoCosampa />
      <div className="mt-5 h-1.5 w-24 bg-marca" />
      <p className="mt-4 text-xl font-semibold leading-tight text-tinta">{SISTEMA}</p>
      <p className="text-sm uppercase tracking-[0.18em] text-neutral-500">{SETOR}</p>
      {subtitulo && <p className="mt-1 text-sm text-neutral-600">{subtitulo}</p>}
    </header>
  );
}

/** Faixa colorida "Nossos Valores" dos timbrados oficiais */
export function FaixaValores({ className = '' }: { className?: string }) {
  return <div className={`faixa-valores ${className}`} aria-hidden="true" />;
}
