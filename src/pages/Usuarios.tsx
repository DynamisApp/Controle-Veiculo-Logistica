import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { ArrowLeft, Check, Copy, KeyRound, MessageCircle, Pencil, Plus, Search, UserCheck, UserPlus, UserX, X } from 'lucide-react';
import { chamar, supabase } from '../lib/supabase';
import { ehAdministrador, ehGerente, nomePerfil, useAuth, type Perfil } from '../lib/auth';
import { carregarPessoas, linkWhatsApp, telefoneBonito, type Pessoa } from '../lib/saidas';
import { haQuanto } from '../lib/formato';
import { Cartao } from '../components/Layout';
import { Folha, campo, rotulo } from '../components/Folha';

const PERFIS: Perfil[] = ['gerente', 'supervisor', 'guardiao', 'motorista', 'administrador'];
const ajuda: Record<Perfil, string> = {
  gerente: 'Decide tudo, inclusive abonos',
  supervisor: 'Autoriza saídas, valida manutenção, decide descontos',
  guardiao: 'Entrega e recebe a chave, registra multas e manutenção',
  motorista: 'Pode conduzir o veículo (assina com PIN)',
  administrador: 'Cadastra usuários e edita o checklist. Marque junto com outra função',
};

type PedidoCadastro = {
  id: string; matricula: string; nome: string; telefone: string | null;
  perfis: Perfil[]; criado_em: string; enviado_por: string;
};

export function Usuarios() {
  const navegar = useNavigate();
  const { usuario } = useAuth();
  const gerente = ehGerente(usuario);
  const darAdmin = gerente || !!usuario?.perfis.includes('administrador');
  const [lista, setLista] = useState<Pessoa[]>([]);
  const [busca, setBusca] = useState('');
  const [verInativos, setVerInativos] = useState(false);
  const [editando, setEditando] = useState<Pessoa | 'novo' | null>(null);
  const [acao, setAcao] = useState<{ p: Pessoa; tipo: 'ativo' | 'pin' } | null>(null);
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);

  const [pedidos, setPedidos] = useState<PedidoCadastro[]>([]);
  const [convite, setConvite] = useState(false);
  const [decidindo, setDecidindo] = useState<{ p: PedidoCadastro; aprovar: boolean } | null>(null);
  const carregar = useCallback(() => {
    carregarPessoas().then(setLista);
    supabase.rpc('pedidos_cadastro_pendentes').then(({ data }) => setPedidos(Array.isArray(data) ? data as PedidoCadastro[] : []));
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  const filtrada = useMemo(() => {
    const b = busca.trim().toLowerCase();
    return lista
      .filter((p) => p.ativo !== verInativos)
      .filter((p) => !b || p.nome.toLowerCase().includes(b) || p.matricula.includes(b))
      .sort((a, b) => PERFIS.indexOf(a.perfis.find((x) => x !== 'motorista') ?? 'motorista')
        - PERFIS.indexOf(b.perfis.find((x) => x !== 'motorista') ?? 'motorista') || a.nome.localeCompare(b.nome));
  }, [lista, busca, verInativos]);

  if (!ehAdministrador(usuario)) return <p className="pt-8 text-center text-neutral-600">Somente Supervisor, Gerente ou Administrador cadastra usuários.</p>;

  const podeMexer = (p: Pessoa) => (gerente || !p.perfis.includes('gerente'));
  const acessaApp = (p: Pessoa) => p.perfis.some((x) => x !== 'motorista');

  const confirmar = async () => {
    if (!acao) return;
    const r = acao.tipo === 'ativo'
      ? await chamar('definir_ativo_usuario', { p_id: acao.p.id, p_ativo: !acao.p.ativo })
      : await chamar('zerar_pin', { p_usuario_id: acao.p.id });
    setAviso(r.ok
      ? { ok: true, texto: acao.tipo === 'pin' ? `PIN de ${acao.p.nome.split(' ')[0]} zerado. No próximo uso, ele cria um novo.` : `${acao.p.nome.split(' ')[0]} ${acao.p.ativo ? 'desativado' : 'reativado'}.` }
      : { ok: false, texto: r.mensagem });
    setAcao(null);
    carregar();
  };

  return (
    <div className="flex flex-col gap-3 pb-4">
      <div className="flex items-center gap-2 pt-2">
        <button onClick={() => navegar('/conta')} className="-ml-2 rounded-full p-2 active:bg-neutral-200" aria-label="Voltar"><ArrowLeft className="h-6 w-6" /></button>
        <h1 className="flex-1 text-2xl font-bold text-tinta">Usuários</h1>
        <button onClick={() => { setAviso(null); setEditando('novo'); }} className="flex items-center gap-1 rounded-full bg-marca px-4 py-2 font-semibold text-white">
          <Plus className="h-5 w-5" /> Novo
        </button>
      </div>

      <button onClick={() => { setAviso(null); setConvite(true); }}
        className="flex h-12 items-center justify-center gap-2 rounded-xl border-2 border-[#1fa855] bg-white font-semibold text-[#14713a]">
        <MessageCircle className="h-5 w-5" /> Enviar Link de Cadastro
      </button>

      {pedidos.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="pt-1 text-xs font-semibold uppercase tracking-wider text-neutral-500">Cadastros Aguardando Aprovação</p>
          {pedidos.map((p) => (
            <Cartao key={p.id} className="border-l-4 border-cs-azul">
              <p className="font-semibold text-tinta">{p.nome}</p>
              <p className="text-sm text-neutral-500">Matrícula {p.matricula}{p.telefone ? ` · ${telefoneBonito(p.telefone)}` : ''}</p>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {p.perfis.map((x) => <span key={x} className="rounded-full bg-fundo px-2 py-0.5 text-xs font-medium">{nomePerfil[x]}</span>)}
              </div>
              <p className="mt-1 text-xs text-neutral-500">Link enviado por {p.enviado_por} · pedido {haQuanto(p.criado_em)}</p>
              <div className="mt-3 flex gap-2">
                <button onClick={() => { setAviso(null); setDecidindo({ p, aprovar: true }); }}
                  className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-cs-verde-escuro py-2 text-sm font-semibold text-white">
                  <Check className="h-4 w-4" /> Aprovar
                </button>
                <button onClick={() => { setAviso(null); setDecidindo({ p, aprovar: false }); }}
                  className="flex flex-1 items-center justify-center gap-1 rounded-lg border-2 border-red-700 py-2 text-sm font-semibold text-red-700">
                  <X className="h-4 w-4" /> Recusar
                </button>
              </div>
            </Cartao>
          ))}
        </div>
      )}

      <div className="relative">
        <Search className="absolute left-3 top-3.5 h-5 w-5 text-neutral-400" />
        <input className={`${campo} pl-10`} value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por nome ou matrícula" aria-label="Buscar" />
      </div>
      <div className="flex gap-2">
        {([[false, 'Ativos'], [true, 'Desativados']] as const).map(([k, t]) => (
          <button key={t} onClick={() => setVerInativos(k)}
            className={`rounded-full border-2 px-4 py-1 text-sm font-semibold ${verInativos === k ? 'border-marca bg-marca text-white' : 'border-neutral-300 bg-white text-neutral-600'}`}>{t}</button>
        ))}
      </div>

      {aviso && <p className={`rounded-lg p-3 text-center ${aviso.ok ? 'bg-cs-verde/15 text-cs-verde-escuro' : 'bg-red-50 text-red-700'}`}>{aviso.texto}</p>}

      {filtrada.map((p) => (
        <Cartao key={p.id}>
          <div className="flex items-start gap-2">
            <div className="flex-1">
              <p className="font-semibold text-tinta">{p.nome}</p>
              <p className="text-sm text-neutral-500">
                Matrícula {p.matricula}{p.telefone ? ` · ${telefoneBonito(p.telefone)}` : ''}
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {p.perfis.map((x) => <span key={x} className="rounded-full bg-fundo px-2 py-0.5 text-xs font-medium">{nomePerfil[x]}</span>)}
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${p.tem_pin ? 'bg-cs-verde/20 text-cs-verde-escuro' : 'bg-cs-laranja/20 text-[#8a3d00]'}`}>
                  {p.bloqueado ? 'PIN Bloqueado' : p.tem_pin ? 'Tem PIN' : acessaApp(p) ? 'Ainda Não Entrou' : 'Sem PIN'}
                </span>
              </div>
            </div>
            {podeMexer(p) && (
              <button onClick={() => { setAviso(null); setEditando(p); }} className="rounded-full p-2 text-neutral-600 active:bg-neutral-200" aria-label={`Editar ${p.nome}`}>
                <Pencil className="h-5 w-5" />
              </button>
            )}
          </div>
          {podeMexer(p) && p.id !== usuario?.id && (
            <div className="mt-3 flex gap-2">
              {p.tem_pin && p.ativo && (
                <button onClick={() => setAcao({ p, tipo: 'pin' })} className="flex flex-1 items-center justify-center gap-1 rounded-lg border-2 border-neutral-300 py-2 text-sm font-semibold">
                  <KeyRound className="h-4 w-4" /> Zerar PIN
                </button>
              )}
              <button onClick={() => setAcao({ p, tipo: 'ativo' })}
                className={`flex flex-1 items-center justify-center gap-1 rounded-lg border-2 py-2 text-sm font-semibold ${p.ativo ? 'border-red-700 text-red-700' : 'border-cs-verde-escuro text-cs-verde-escuro'}`}>
                {p.ativo ? <><UserX className="h-4 w-4" /> Desativar</> : <><UserCheck className="h-4 w-4" /> Reativar</>}
              </button>
            </div>
          )}
        </Cartao>
      ))}
      {filtrada.length === 0 && <p className="py-6 text-center text-neutral-500">Ninguém encontrado.</p>}

      {convite && <LinkCadastro onFechar={() => setConvite(false)} />}
      {decidindo && (
        <DecidirCadastro pedido={decidindo.p} aprovar={decidindo.aprovar} onFechar={() => setDecidindo(null)}
          onFeito={(texto) => { setDecidindo(null); setAviso({ ok: true, texto }); carregar(); }} />
      )}
      {editando && (
        <EditarUsuario pessoa={editando === 'novo' ? null : editando} gerente={gerente} darAdmin={darAdmin}
          onFechar={() => setEditando(null)}
          onSalvo={(nome) => { setEditando(null); setAviso({ ok: true, texto: `${nome} salvo.` }); carregar(); }} />
      )}
      {acao && (
        <Folha titulo={acao.tipo === 'pin' ? 'Zerar PIN' : acao.p.ativo ? 'Desativar Usuário' : 'Reativar Usuário'} onFechar={() => setAcao(null)}>
          <div className="flex flex-col gap-3">
            <p className="text-neutral-700">
              {acao.tipo === 'pin'
                ? `${acao.p.nome} vai criar um PIN novo no próximo uso. Use quando a pessoa esqueceu o PIN ou ele ficou bloqueado.`
                : acao.p.ativo
                  ? `${acao.p.nome} não poderá mais entrar, autorizar nem conduzir. O histórico continua guardado.`
                  : `${acao.p.nome} volta a ter acesso com o mesmo PIN.`}
            </p>
            <button onClick={confirmar} className={`h-14 rounded-xl text-lg font-semibold text-white ${acao.tipo === 'ativo' && acao.p.ativo ? 'bg-red-700' : 'bg-marca'}`}>
              Confirmar
            </button>
          </div>
        </Folha>
      )}
    </div>
  );
}

function EditarUsuario({ pessoa, gerente, darAdmin, onFechar, onSalvo }: {
  pessoa: Pessoa | null; gerente: boolean; darAdmin: boolean; onFechar: () => void; onSalvo: (nome: string) => void;
}) {
  const [nome, setNome] = useState(pessoa?.nome ?? '');
  const [matricula, setMatricula] = useState(pessoa?.matricula ?? '');
  const [telefone, setTelefone] = useState(pessoa?.telefone ? telefoneBonito(pessoa.telefone) : '');
  const [perfis, setPerfis] = useState<Perfil[]>(pessoa?.perfis ?? ['motorista']);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const alternar = (p: Perfil) => setPerfis((l) => (l.includes(p) ? l.filter((x) => x !== p) : [...l, p]));

  const salvar = async () => {
    setSalvando(true); setErro('');
    const r = await chamar('salvar_usuario', {
      p_id: pessoa?.id ?? null, p_matricula: matricula.trim(), p_nome: nome, p_telefone: telefone || null,
      p_perfis: PERFIS.filter((p) => perfis.includes(p)),
    });
    setSalvando(false);
    if (!r.ok) return setErro(r.mensagem);
    onSalvo(nome.trim().split(' ')[0]);
  };

  return (
    <Folha titulo={pessoa ? 'Editar Usuário' : 'Novo Usuário'} onFechar={onFechar}>
      <div className="flex flex-col gap-3">
        <div><label className={rotulo} htmlFor="nome">Nome Completo</label>
          <input id="nome" className={campo} value={nome} onChange={(e) => setNome(e.target.value)} /></div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className={rotulo} htmlFor="mat">Matrícula</label>
            <input id="mat" inputMode="numeric" maxLength={6} className={campo} value={matricula} onChange={(e) => setMatricula(e.target.value.replace(/\D/g, ''))} /></div>
          <div><label className={rotulo} htmlFor="tel">WhatsApp (Opcional)</label>
            <input id="tel" inputMode="tel" className={campo} value={telefone} onChange={(e) => setTelefone(e.target.value)} placeholder="(85) 99999-9999" /></div>
        </div>
        <div>
          <p className={rotulo}>Funções</p>
          <div className="flex flex-col gap-2">
            {PERFIS.map((p) => {
              const bloqueado = (p === 'gerente' && !gerente) || (p === 'administrador' && !darAdmin);
              const on = perfis.includes(p);
              return (
                <button key={p} type="button" disabled={bloqueado} onClick={() => alternar(p)} aria-pressed={on}
                  className={`flex items-center gap-3 rounded-lg border-2 p-3 text-left disabled:opacity-40 ${on ? 'border-marca bg-marca/5' : 'border-neutral-200 bg-white'}`}>
                  <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded border-2 ${on ? 'border-marca bg-marca text-white' : 'border-neutral-400'}`}>{on ? '✓' : ''}</span>
                  <span><span className="block font-semibold">{nomePerfil[p]}</span><span className="text-xs text-neutral-500">{ajuda[p]}</span></span>
                </button>
              );
            })}
          </div>
        </div>
        <p className="text-xs text-neutral-500">
          Quem é Gerente, Supervisor ou Guardião entra no aplicativo com a matrícula e cria o PIN no primeiro acesso.
          Quem é só Motorista cria o PIN na primeira assinatura.
        </p>
        {erro && <p className="rounded-lg bg-red-50 p-3 text-center text-red-700">{erro}</p>}
        <button disabled={salvando} onClick={salvar} className="h-14 rounded-xl bg-marca text-lg font-semibold text-white disabled:opacity-50">
          {salvando ? 'Salvando…' : 'Salvar'}
        </button>
      </div>
    </Folha>
  );
}

function telefoneWhats(t: string) {
  const d = t.replace(/\D/g, '');
  if (d.length === 10 || d.length === 11) return '55' + d;
  return d.length >= 12 ? d : null;
}

function LinkCadastro({ onFechar }: { onFechar: () => void }) {
  const [nome, setNome] = useState('');
  const [telefone, setTelefone] = useState('');
  const [gerado, setGerado] = useState<{ link: string; expira: string } | null>(null);
  const [erro, setErro] = useState('');
  const [copiado, setCopiado] = useState(false);
  const [gerando, setGerando] = useState(false);

  const gerar = async () => {
    setGerando(true); setErro('');
    const r = await chamar<{ token: string; expira_hora: string }>('criar_convite_cadastro', { p_nome: nome.trim() || null });
    setGerando(false);
    if (!r.ok) return setErro(r.mensagem);
    setGerado({ link: `${location.origin}/cadastro/${r.token}`, expira: r.expira_hora });
  };

  const texto = gerado ? [
    `*Cadastro no Controle Veiculo Logistica*${nome.trim() ? ` — ${nome.trim()}` : ''}`,
    'Preencha seus dados e crie seu PIN neste link:',
    gerado.link,
    `Válido até ${gerado.expira}, uma única vez. O cadastro vale depois de aprovado.`,
  ].join('\n') : '';

  return (
    <Folha titulo="Link de Cadastro" onFechar={onFechar}>
      {!gerado ? (
        <div className="flex flex-col gap-3">
          <p className="text-neutral-700">O link vale para uma pessoa, uma única vez, por 48 horas. Ela escolhe Motorista ou Supervisor, cria o PIN, e o cadastro fica aguardando aprovação.</p>
          <div><label className={rotulo} htmlFor="cnome">Nome da Pessoa (Opcional)</label>
            <input id="cnome" className={campo} value={nome} onChange={(e) => setNome(e.target.value)} /></div>
          <div><label className={rotulo} htmlFor="ctel">WhatsApp Dela (Opcional)</label>
            <input id="ctel" inputMode="tel" className={campo} value={telefone} onChange={(e) => setTelefone(e.target.value)} placeholder="(85) 99999-9999" /></div>
          {erro && <p className="rounded-lg bg-red-50 p-3 text-center text-red-700">{erro}</p>}
          <button disabled={gerando} onClick={gerar} className="h-14 rounded-xl bg-marca text-lg font-semibold text-white disabled:opacity-50">
            {gerando ? 'Gerando…' : 'Gerar Link'}
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="text-neutral-700">Link pronto. Válido até <strong>{gerado.expira}</strong>.</p>
          <a href={linkWhatsApp(telefoneWhats(telefone), texto)} target="_blank" rel="noreferrer"
            className="flex h-14 items-center justify-center gap-2 rounded-xl bg-[#1fa855] text-lg font-semibold text-white">
            <MessageCircle className="h-6 w-6" /> Enviar Pelo WhatsApp
          </a>
          <button onClick={() => { navigator.clipboard?.writeText(gerado.link); setCopiado(true); }}
            className="flex h-12 items-center justify-center gap-2 rounded-xl border-2 border-neutral-300 bg-white font-semibold">
            <Copy className="h-5 w-5" /> {copiado ? 'Link Copiado' : 'Copiar Link'}
          </button>
          <p className="text-xs text-neutral-500">Quando a pessoa enviar, o pedido aparece aqui em Usuários e no Início.</p>
        </div>
      )}
    </Folha>
  );
}

function DecidirCadastro({ pedido, aprovar, onFechar, onFeito }: {
  pedido: PedidoCadastro; aprovar: boolean; onFechar: () => void; onFeito: (texto: string) => void;
}) {
  const [perfis, setPerfis] = useState<Perfil[]>(pedido.perfis);
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const opcoes: Perfil[] = ['supervisor', 'guardiao', 'motorista'];
  const primeiro = pedido.nome.split(' ')[0];

  const confirmar = async () => {
    setSalvando(true); setErro('');
    const r = await chamar('decidir_cadastro', {
      p_pedido_id: pedido.id, p_aprovar: aprovar,
      p_perfis: aprovar ? opcoes.filter((p) => perfis.includes(p)) : null,
      p_motivo: aprovar ? null : motivo.trim(),
    });
    setSalvando(false);
    if (!r.ok) return setErro(r.mensagem);
    onFeito(aprovar ? `${primeiro} cadastrado. Já pode usar a matrícula e o PIN que criou.` : `Pedido de ${primeiro} recusado.`);
  };

  return (
    <Folha titulo={aprovar ? 'Aprovar Cadastro' : 'Recusar Cadastro'} onFechar={onFechar}>
      <div className="flex flex-col gap-3">
        <p className="text-neutral-700"><strong>{pedido.nome}</strong> · Matrícula {pedido.matricula}</p>
        {aprovar ? (
          <div>
            <p className={rotulo}>Funções</p>
            <p className="mb-2 text-xs text-neutral-500">Já vem marcado o que a pessoa pediu. Confira antes de aprovar.</p>
            <div className="flex flex-col gap-2">
              {opcoes.map((p) => {
                const on = perfis.includes(p);
                return (
                  <button key={p} type="button" aria-pressed={on}
                    onClick={() => setPerfis((l) => (l.includes(p) ? l.filter((x) => x !== p) : [...l, p]))}
                    className={`flex items-center gap-3 rounded-lg border-2 p-3 text-left ${on ? 'border-marca bg-marca/5' : 'border-neutral-200 bg-white'}`}>
                    <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded border-2 ${on ? 'border-marca bg-marca text-white' : 'border-neutral-400'}`}>{on ? '✓' : ''}</span>
                    <span className="font-semibold">{nomePerfil[p]}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div><label className={rotulo} htmlFor="mrec">Motivo da Recusa</label>
            <textarea id="mrec" rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)}
              className="w-full rounded-xl border-2 border-neutral-300 p-3 text-lg outline-none focus:border-marca" /></div>
        )}
        {erro && <p className="rounded-lg bg-red-50 p-3 text-center text-red-700">{erro}</p>}
        <button disabled={salvando || (aprovar ? perfis.length === 0 : motivo.trim().length < 3)} onClick={confirmar}
          className={`flex h-14 items-center justify-center gap-2 rounded-xl text-lg font-semibold text-white disabled:opacity-40 ${aprovar ? 'bg-cs-verde-escuro' : 'bg-red-700'}`}>
          {aprovar ? <><UserPlus className="h-5 w-5" /> {salvando ? 'Aprovando…' : 'Confirmar Aprovação'}</> : (salvando ? 'Recusando…' : 'Confirmar Recusa')}
        </button>
      </div>
    </Folha>
  );
}
