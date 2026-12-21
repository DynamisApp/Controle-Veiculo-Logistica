import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { ArrowLeft, Printer } from 'lucide-react';
import { supabase } from '../lib/supabase';
import {
  dataCurta, lerConfig, porExtenso, real,
  type Avaria, type DadosFormulario, type DescontoPadrao, type Multa, type TipoCaso,
} from '../lib/casos';
import './documento.css';

const PADRAO_FORM: Record<string, DadosFormulario> = {
  'GC-F01-POP-19': { titulo: 'AUTORIZAÇÃO DE DESCONTO', revisao: '69', data_inicio: '2018-06-28', data_revisao: '2025-07-07' },
  'GC-F02-POP-19': { titulo: 'TERMO DE CIÊNCIA E AUTORIZAÇÃO DE DESCONTO MULTA VEICULAR', revisao: '33', data_inicio: '2021-05-03', data_revisao: '2026-09-01' },
};
const nomeEmpresa = (e: string | null) => (e ?? '').replace(/_/g, ' ').trim();
const LINHA = '\u00a0'.repeat(28);

export function Documento() {
  const { tipo: t, id = '' } = useParams();
  const tipo: TipoCaso = t === 'multa' ? 'multa' : 'avaria';
  const navegar = useNavigate();
  const [caso, setCaso] = useState<Avaria | Multa | null>(null);
  const [form, setForm] = useState<DadosFormulario | null>(null);
  const [padrao, setPadrao] = useState<DescontoPadrao | null>(null);
  const codigo = tipo === 'avaria' ? 'GC-F01-POP-19' : 'GC-F02-POP-19';

  useEffect(() => {
    supabase.from(tipo === 'avaria' ? 'ocorrencias_detalhe' : 'multas_detalhe').select('*').eq('id', id).maybeSingle()
      .then(({ data }) => setCaso(data as Avaria | Multa | null));
    lerConfig<Record<string, DadosFormulario>>('formularios', PADRAO_FORM).then((f) => setForm(f[codigo] ?? PADRAO_FORM[codigo]));
    lerConfig<DescontoPadrao>('desconto_padrao', { empresa: '', cnpj: '', centro_custo: '', projeto: '', cidade: 'Fortaleza' }).then(setPadrao);
  }, [id, tipo, codigo]);

  useEffect(() => {
    if (caso) document.title = `${codigo} · ${caso.motorista_nome ?? ''} · ${tipo === 'avaria' ? 'Avaria' : 'Multa'} ${caso.numero}`;
  }, [caso, codigo, tipo]);

  if (!caso || !form || !padrao) return <p className="pt-8 text-center text-neutral-500">Carregando…</p>;
  if (!caso.valor_desconto || !caso.parcelas) {
    return <p className="pt-8 text-center text-neutral-600">Encaminhe para desconto antes de gerar o documento.</p>;
  }

  const valor = caso.valor_desconto, parcelas = caso.parcelas, parcela = valor / parcelas;
  const av = tipo === 'avaria' ? (caso as Avaria) : null;
  const mu = tipo === 'multa' ? (caso as Multa) : null;
  const info = av
    ? `Placa ${av.placa} (${av.veiculo}) — ${av.descricao}. Avaria Nº ${av.numero}, ${av.origem === 'devolucao' ? 'apontada na devolução' : 'encontrada na retirada seguinte'} da saída Nº ${av.viagem_numero}${av.chegada_em ? ` de ${dataCurta(av.chegada_em)}` : ''}.`
    : `Placa ${mu!.placa} (${mu!.veiculo}) — ${mu!.infracao}. Infração em ${dataCurta(mu!.data_infracao)}${mu!.auto_infracao ? `, auto nº ${mu!.auto_infracao}` : ''}${mu!.orgao ? ` (${mu!.orgao})` : ''}.`;

  const Cabecalho = () => (
    <table className="doc-tab cab">
      <tbody>
        <tr>
          <td rowSpan={4} className="logo"><img src="/logo-cosampa-preto.png" alt="Grupo Cosampa" /></td>
          <td rowSpan={4} className="titulo">{form.titulo}</td>
          <td className="rot">Código</td><td className="val">{codigo}</td>
        </tr>
        <tr><td className="rot">Revisão</td><td className="val">{form.revisao}</td></tr>
        <tr><td className="rot">Data Início</td><td className="val">{dataCurta(form.data_inicio)}</td></tr>
        <tr><td className="rot">Data Revisão</td><td className="val">{dataCurta(form.data_revisao)}</td></tr>
      </tbody>
    </table>
  );

  return (
    <div className="doc-fundo">
      <style>{'@page { size: A4 portrait; margin: 10mm; }'}</style>
      <div className="doc-barra">
        <button onClick={() => navegar(-1)} aria-label="Voltar"><ArrowLeft className="h-5 w-5" /> Voltar</button>
        <button onClick={() => window.print()} className="primario"><Printer className="h-5 w-5" /> Imprimir ou Salvar PDF</button>
      </div>
      <p className="doc-dica">Imprima em A4. O CPF{tipo === 'multa' ? ', o RG e as testemunhas' : ''} são preenchidos à mão na assinatura.</p>

      <article className="doc-folha">
        <Cabecalho />
        <div className="faixa">DESCONTO AUTORIZADO</div>
        <table className="doc-tab dados">
          <tbody>
            {tipo === 'avaria' ? (
              <>
                <tr className="hd"><td colSpan={2}>EMPRESA</td><td colSpan={2}>CENTRO DE CUSTO</td><td colSpan={2}>PROJETO</td></tr>
                <tr><td colSpan={2}>{caso.empresa}</td><td colSpan={2}>{caso.centro_custo}</td><td colSpan={2}>{caso.projeto}</td></tr>
              </>
            ) : (
              <>
                <tr className="hd"><td colSpan={2}>EMPRESA</td><td colSpan={4}>LOCAL</td></tr>
                <tr><td colSpan={2}>{caso.empresa}</td><td colSpan={4}>{caso.centro_custo}</td></tr>
              </>
            )}
            <tr className="hd"><td>NATUREZA DO DESCONTO</td><td>MATRÍCULA</td><td>CPF</td><td colSpan={2}>VALOR</td><td>Nº DE PARCELAS</td></tr>
            <tr>
              <td>{tipo === 'avaria' ? 'DANOS/AVARIAS' : 'MULTA DE TRÂNSITO'}</td>
              <td>{caso.motorista_matricula}</td><td></td>
              <td colSpan={2}>{real(valor)}</td><td>{parcelas}</td>
            </tr>
            <tr className="hd"><td colSpan={6}>INFORMAÇÕES ADICIONAIS SOBRE O DESCONTO</td></tr>
            <tr><td colSpan={6} className="info">{info}</td></tr>
          </tbody>
        </table>

        {tipo === 'avaria' ? (
          <section className="texto">
            <p>
              Eu, <span className="preench">{caso.motorista_nome}</span>, autorizo o desconto em minha folha de pagamento no valor de{' '}
              <span className="preench">{real(valor)}</span> ({porExtenso(valor)}), dividido em <span className="preench">{parcelas}</span>{' '}
              parcela(s) de <span className="preench">{real(parcela)}</span>.
            </p>
            <p className="dir">Para clareza, firmamos o presente.</p>
            <Assinatura cidade={padrao.cidade} nome={caso.motorista_nome} matricula={caso.motorista_matricula} />
          </section>
        ) : (
          <section className="texto">
            <p>
              Eu, <span className="preench">{caso.motorista_nome}</span>, portador do RG <span className="linha">{LINHA}</span> e CPF{' '}
              <span className="linha">{LINHA}</span>, estou CIENTE e AUTORIZO à empresa <span className="preench">{nomeEmpresa(caso.empresa)}</span>,
              CNPJ/MF sob o nº {padrao.cnpj ? <span className="preench">{padrao.cnpj}</span> : <span className="linha">{LINHA}</span>} a proceder com desconto,
              em minha folha de pagamento, no valor de <span className="preench">{real(valor)}</span> ({porExtenso(valor)}), dividido em{' '}
              <span className="preench">{parcelas}</span> parcela(s) de <span className="preench">{real(parcela)}</span>, referente à multa de trânsito,
              ocorrida no dia <span className="preench">{dataCurta(mu!.data_infracao)}</span>, pela infração: (<span className="preench">{mu!.infracao}</span>),
              conforme comprovante anexo. EU assumo que estava como condutor do veículo.
            </p>
            <p>AUTORIZO, ainda, a inclusão de meus dados no documento de identificação de condutor para fins de inserção de pontuação negativa em CNH, conforme legislação de trânsito aplicável.</p>
            <p>Estou CIENTE que o desconto será efetuado em meu contracheque quando a empresa receber boleto de pagamento do órgão de trânsito. Ou, em caso de extinção do contrato de trabalho antes do recebimento do boleto, o desconto será efetuado por ocasião da recisão do contrato do trabalho.</p>
            <p>Tenho ciência de que, caso a COSAMPA obtenha desconto em razão de operacionalização do pagamento junto ao órgão de trânsito autuador, o valor a ser descontado será aquele efetivamente pago pela empresa.</p>
            <p>O presente termo foi assinado sem qualquer vício de consentimento, oportunidade em que verifiquei todos os documentos que provam a minha falta na condução de veículo automotor.</p>
            <p>Por ser verdade, firmo o presente termo para todos os fins de direito.</p>
            <Assinatura cidade={padrao.cidade} nome={caso.motorista_nome} matricula={caso.motorista_matricula} />
            <div className="testemunhas">
              <p>Testemunhas:</p>
              <p>1. Nome: <span className="linha longa" /> CPF: <span className="linha" /></p>
              <p>2. Nome: <span className="linha longa" /> CPF: <span className="linha" /></p>
            </div>
          </section>
        )}
        <p className="rodape">Gerado pelo Controle Veiculo Logistica · {tipo === 'avaria' ? 'Avaria' : 'Multa'} Nº {caso.numero} · {new Date().toLocaleString('pt-BR')}</p>
      </article>
    </div>
  );
}

function Assinatura({ cidade, nome, matricula }: { cidade: string; nome: string | null; matricula: string | null }) {
  return (
    <div className="assinatura">
      <p>{cidade || 'Fortaleza'}, ______/______/__________</p>
      <div className="campo-ass">
        <span className="traco" />
        <span>{nome}{matricula ? ` · Matrícula ${matricula}` : ''}</span>
      </div>
    </div>
  );
}
