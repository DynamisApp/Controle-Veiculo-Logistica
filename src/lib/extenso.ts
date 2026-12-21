const UNID = ['', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze',
  'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'];
const DEZ = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
const CEN = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];

function ate999(n: number): string {
  if (n === 0) return '';
  if (n === 100) return 'cem';
  const c = Math.floor(n / 100), r = n % 100;
  const partes: string[] = [];
  if (c) partes.push(CEN[c]);
  if (r) partes.push(r < 20 ? UNID[r] : DEZ[Math.floor(r / 10)] + (r % 10 ? ' e ' + UNID[r % 10] : ''));
  return partes.join(' e ');
}

/** Valor em reais por extenso: 1234.56 → "mil duzentos e trinta e quatro reais e cinquenta e seis centavos". */
export function porExtenso(valor: number): string {
  const total = Math.round(valor * 100);
  const reais = Math.floor(total / 100), cent = total % 100;
  const mil = Math.floor(reais / 1000), resto = reais % 1000;
  const milhoes = Math.floor(mil / 1000), milhar = mil % 1000;
  const blocos: string[] = [];
  if (milhoes) blocos.push(milhoes === 1 ? 'um milhão' : ate999(milhoes) + ' milhões');
  if (milhar) blocos.push(milhar === 1 ? 'mil' : ate999(milhar) + ' mil');
  if (resto) blocos.push(ate999(resto));
  let texto = '';
  blocos.forEach((b, i) => {
    if (i === 0) texto = b;
    else {
      const ultimo = i === blocos.length - 1;
      const n = ultimo ? resto : milhar;
      texto += (ultimo && (n < 100 || n % 100 === 0) ? ' e ' : ' ') + b;
    }
  });
  if (reais) texto += (milhoes && !milhar && !resto ? ' de' : '') + (reais === 1 ? ' real' : ' reais');
  if (cent) texto += (reais ? ' e ' : '') + ate999(cent) + (cent === 1 ? ' centavo' : ' centavos');
  return texto || 'zero reais';
}
