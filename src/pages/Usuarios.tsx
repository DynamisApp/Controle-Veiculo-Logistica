import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { ArrowLeft, KeyRound, Pencil, Plus, Search, UserCheck, UserX } from 'lucide-react';
import { chamar } from '../lib/supabase';
import { ehAdministrador, ehGerente, nomePerfil, useAuth, type Perfil } from '../lib/auth';
import { carregarPessoas, telefoneBonito, type Pessoa } from '../lib/saidas';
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

  const carregar = useCallback(() => carregarPessoas().then(setLista), []);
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
