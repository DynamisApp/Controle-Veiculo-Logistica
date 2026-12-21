import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { AlertTriangle, CheckCircle2, PenLine } from 'lucide-react';
import { chamar, dispositivo } from '../lib/supabase';
import { criarPinPrimeiroAcesso } from '../lib/saidas';
import { nomeCombustivel, type Combustivel } from '../lib/checklist';
import { AssinaturaPin } from '../components/AssinaturaPin';
import { CabecalhoMarca, FaixaValores } from '../components/Marca';

type Dados = {
  tipo: 'retirada' | 'devolucao'; numero: number; placa: string; veiculo: string; destino: string;
  motorista: string; motorista_matricula: string; tem_pin: boolean; acessa_app: boolean; guardiao: string;
  nivel_combustivel: string; km: number | null; observacoes: string | null;
  problemas: { item: string; observacao: string | null }[]; expira_hora: string; texto_termo: string;
};
type Feito = { hora: string; numero: number; km_rodado?: number | null; ocorrencia_id?: string | null };

/** Página aberta pelo motorista no próprio celular (link do WhatsApp ou QR Code). Não exige login. */
export function AssinarRemoto() {
  const { token = '' } = useParams();
  const [dados, setDados] = useState<Dados | null>(null);
  const [erro, setErro] = useState('');
  const [assinando, setAssinando] = useState(false);
  const [feito, setFeito] = useState<Feito | null>(null);

  useEffect(() => {
    chamar<Dados>('ver_assinatura_remota', { p_token: token })
      .then((r) => (r.ok ? setDados(r as unknown as Dados) : setErro(r.mensagem)));
  }, [token]);

  const retirada = dados?.tipo === 'retirada';

  return (
    <div className="flex min-h-dvh flex-col">
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col px-5 pb-8 pt-[max(2rem,env(safe-area-inset-top))]">
      <CabecalhoMarca subtitulo="Assinatura do Motorista" />
      <main className="flex flex-1 flex-col gap-4">
        {!dados && !erro && <p className="pt-8 text-center text-neutral-500">Carregando…</p>}

        {erro && (
          <div className="flex flex-col items-center gap-3 pt-8 text-center">
            <AlertTriangle className="h-14 w-14 text-cs-laranja" />
            <p className="text-lg font-semibold text-tinta">{erro}</p>
          </div>
        )}

        {feito && dados && (
          <div className="flex flex-col items-center gap-3 pt-8 text-center">
            <CheckCircle2 className="h-16 w-16 text-cs-verde-escuro" />
            <h1 className="text-2xl font-bold text-tinta">{retirada ? 'Retirada Assinada' : 'Devolução Assinada'}</h1>
            <p className="text-neutral-700">
              Saída Nº {feito.numero} · {dados.placa} · às {feito.hora}.
              {retirada ? ' Boa viagem!' : feito.km_rodado != null ? ` ${feito.km_rodado.toLocaleString('pt-BR')} km rodados.` : ''}
            </p>
            {feito.ocorrencia_id && (
              <p className="rounded-lg border-l-4 border-cs-laranja bg-white p-3 text-left text-sm">
                Foi aberta uma ocorrência de avaria para apuração, por causa de um problema novo apontado no checklist.
              </p>
            )}
            <p className="text-sm text-neutral-500">Pode fechar esta página.</p>
          </div>
        )}

        {dados && !feito && (
          <>
            <div>
              <h1 className="text-2xl font-bold text-tinta">{retirada ? 'Assinar Retirada' : 'Assinar Devolução'}</h1>
              <p className="text-neutral-600">Olá, {dados.motorista.split(' ')[0]}. Confira o checklist feito por {dados.guardiao}.</p>
            </div>
            <section className="rounded-lg bg-white p-4 shadow-sm">
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5">
                <dt className="text-neutral-500">Saída</dt><dd className="font-semibold">Nº {dados.numero}</dd>
                <dt className="text-neutral-500">Veículo</dt><dd>{dados.veiculo} · {dados.placa}</dd>
                <dt className="text-neutral-500">Destino</dt><dd>{dados.destino}</dd>
                <dt className="text-neutral-500">Combustível</dt><dd>{nomeCombustivel[dados.nivel_combustivel as Combustivel] ?? dados.nivel_combustivel}</dd>
                <dt className="text-neutral-500">KM</dt><dd>{dados.km ? dados.km.toLocaleString('pt-BR') : 'Não informado'}</dd>
                {dados.observacoes && <><dt className="text-neutral-500">Observações</dt><dd>{dados.observacoes}</dd></>}
              </dl>
            </section>
            <section className={`rounded-lg bg-white p-4 shadow-sm border-l-4 ${dados.problemas.length ? 'border-cs-vermelho' : 'border-cs-verde'}`}>
              <p className="font-semibold text-tinta">Itens do Checklist</p>
              {dados.problemas.length === 0 ? (
                <p className="text-neutral-600">Todos os itens OK.</p>
              ) : (
                <ul className="mt-1 list-disc pl-5 text-sm text-neutral-700">
                  {dados.problemas.map((p, i) => <li key={i}><strong>{p.item}:</strong> {p.observacao}</li>)}
                </ul>
              )}
            </section>
            <p className="text-center text-sm text-neutral-500">Link válido até {dados.expira_hora}. Se algo estiver errado, não assine e avise o guardião.</p>
            <button onClick={() => setAssinando(true)}
              className="flex h-14 items-center justify-center gap-2 rounded-xl bg-marca text-lg font-semibold text-white">
              <PenLine className="h-6 w-6" /> Conferi, Quero Assinar
            </button>
          </>
        )}
      </main>
    </div>
    <FaixaValores />

      {assinando && dados && (
        <AssinaturaPin<Feito>
          titulo={retirada ? 'Assinatura da Retirada' : 'Assinatura da Devolução'}
          matricula={dados.motorista_matricula}
          resumo={<p className="font-semibold text-tinta">Saída Nº {dados.numero} · {dados.placa} · {dados.motorista}</p>}
          termo={dados.texto_termo}
          criarPin={dados.acessa_app
            ? criarPinPrimeiroAcesso
            : (m, p) => chamar('criar_pin_remoto', { p_token: token, p_matricula: m, p_pin: p })}
          onAssinar={(m, p) => chamar<Feito>('assinar_remoto', { p_token: token, p_matricula: m, p_pin: p, p_dispositivo: dispositivo() })}
          onConcluido={(r) => { setAssinando(false); setFeito(r); }}
          onFechar={() => setAssinando(false)}
        />
      )}
    </div>
  );
}
