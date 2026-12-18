import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { CheckCircle2, XCircle, AlertTriangle } from 'lucide-react';
import { chamar, dispositivo } from '../lib/supabase';
import { dataHora } from '../lib/formato';
import { AssinaturaPin } from '../components/AssinaturaPin';

type Pedido = {
  numero: number;
  placa: string;
  veiculo: string;
  motorista: string;
  motorista_matricula: string;
  destino: string;
  motivo: string;
  previsao_retorno: string | null;
  pedido_por: string;
  pedido_em: string;
  expira_hora: string;
  signatario_matricula: string | null;
  signatario_nome: string | null;
  texto_termo: string;
};

type Estado =
  | { tipo: 'carregando' }
  | { tipo: 'erro'; mensagem: string }
  | { tipo: 'pedido'; p: Pedido }
  | { tipo: 'feito'; decisao: 'autorizada' | 'recusada'; numero: number };

const botao = 'flex h-14 w-full items-center justify-center gap-2 rounded-2xl text-lg font-semibold';

/** Página aberta pelo link do WhatsApp: não exige login, só matrícula + PIN de quem autoriza */
export function Autorizar() {
  const { token = '' } = useParams();
  const [estado, setEstado] = useState<Estado>({ tipo: 'carregando' });
  const [decisao, setDecisao] = useState<null | 'autorizar' | 'recusar' | 'motivo'>(null);
  const [motivo, setMotivo] = useState('');

  useEffect(() => {
    chamar<Pedido>('ver_link', { p_token: token }).then((r) =>
      setEstado(r.ok ? { tipo: 'pedido', p: r as unknown as Pedido } : { tipo: 'erro', mensagem: r.mensagem }),
    );
  }, [token]);

  const assinar = (d: 'autorizar' | 'recusar') => (matricula: string, pin: string) =>
    chamar<{ status: 'autorizada' | 'recusada'; numero: number }>('assinar_link', {
      p_token: token, p_matricula: matricula, p_pin: pin, p_decisao: d,
      p_motivo: d === 'recusar' ? motivo : null, p_dispositivo: dispositivo(),
    });

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col px-5 pb-8 pt-[max(1.5rem,env(safe-area-inset-top))]">
      <div className="mb-6 flex items-center gap-3">
        <img src="/icon-192.png" alt="" className="h-11 w-11 rounded-xl" />
        <div>
          <p className="font-bold leading-tight text-blue-900">Controle Veiculo Logistica</p>
          <p className="text-sm text-slate-500">Autorização de Saída</p>
        </div>
      </div>

      {estado.tipo === 'carregando' && <p className="text-center text-slate-500">Carregando o pedido…</p>}

      {estado.tipo === 'erro' && (
        <div className="rounded-2xl bg-white p-6 text-center shadow-sm">
          <AlertTriangle className="mx-auto mb-3 h-10 w-10 text-amber-500" />
          <p className="text-lg font-semibold text-slate-900">{estado.mensagem}</p>
        </div>
      )}

      {estado.tipo === 'feito' && (
        <div className="rounded-2xl bg-white p-6 text-center shadow-sm">
          {estado.decisao === 'autorizada'
            ? <CheckCircle2 className="mx-auto mb-3 h-14 w-14 text-green-600" />
            : <XCircle className="mx-auto mb-3 h-14 w-14 text-red-600" />}
          <p className="text-xl font-bold text-slate-900">
            Saída Nº {estado.numero} {estado.decisao === 'autorizada' ? 'Autorizada' : 'Recusada'}
          </p>
          <p className="mt-2 text-slate-600">O guardião da chave já vê a decisão no aplicativo. Pode fechar esta página.</p>
        </div>
      )}

      {estado.tipo === 'pedido' && (
        <>
          <div className="rounded-2xl bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">Pedido de {estado.p.pedido_por} · {estado.p.pedido_em}</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">Saída Nº {estado.p.numero}</p>
            <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
              <dt className="text-slate-500">Veículo</dt><dd className="font-medium">{estado.p.veiculo} · {estado.p.placa}</dd>
              <dt className="text-slate-500">Motorista</dt><dd className="font-medium">{estado.p.motorista} ({estado.p.motorista_matricula})</dd>
              <dt className="text-slate-500">Destino</dt><dd>{estado.p.destino}</dd>
              <dt className="text-slate-500">Motivo</dt><dd>{estado.p.motivo}</dd>
              {estado.p.previsao_retorno && (<><dt className="text-slate-500">Retorno</dt><dd>{dataHora(estado.p.previsao_retorno)}</dd></>)}
            </dl>
            <p className="mt-3 text-sm text-slate-500">Link válido até {estado.p.expira_hora}.</p>
          </div>

          <div className="mt-6 flex flex-col gap-3">
            <button onClick={() => setDecisao('autorizar')} className={`${botao} bg-green-700 text-white`}>
              <CheckCircle2 className="h-6 w-6" /> Autorizar
            </button>
            <button onClick={() => setDecisao('motivo')} className={`${botao} bg-white text-red-700 shadow-sm`}>
              <XCircle className="h-6 w-6" /> Recusar
            </button>
          </div>

          {decisao === 'motivo' && (
            <div className="mt-4 rounded-2xl bg-white p-4 shadow-sm">
              <label htmlFor="motivo" className="mb-2 block font-medium text-slate-700">Motivo da Recusa</label>
              <textarea
                id="motivo" rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)}
                className="w-full rounded-2xl border-2 border-slate-300 p-3 text-lg outline-none focus:border-blue-800"
              />
              <button
                disabled={motivo.trim().length < 3} onClick={() => setDecisao('recusar')}
                className={`${botao} mt-3 bg-red-700 text-white disabled:opacity-40`}
              >
                Continuar Para o PIN
              </button>
            </div>
          )}

          {(decisao === 'autorizar' || decisao === 'recusar') && (
            <AssinaturaPin
              titulo={decisao === 'autorizar' ? 'Autorizar Saída' : 'Recusar Pedido'}
              matricula={estado.p.signatario_matricula ?? undefined}
              editavel={!estado.p.signatario_matricula}
              resumo={
                <>
                  <p className="font-semibold text-slate-900">Saída Nº {estado.p.numero} · {estado.p.placa}</p>
                  <p>{estado.p.motorista} → {estado.p.destino}</p>
                  {decisao === 'recusar' && <p className="mt-1 text-red-700">Motivo: {motivo}</p>}
                </>
              }
              termo={decisao === 'autorizar' ? estado.p.texto_termo : undefined}
              onAssinar={assinar(decisao)}
              onConcluido={(r) => setEstado({ tipo: 'feito', decisao: r.status, numero: r.numero })}
              onFechar={() => setDecisao(null)}
            />
          )}
        </>
      )}
    </div>
  );
}
