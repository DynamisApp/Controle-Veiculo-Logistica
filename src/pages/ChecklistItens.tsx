import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { ArrowDown, ArrowLeft, ArrowUp, Camera, Pencil, Plus } from 'lucide-react';
import { supabase, chamar } from '../lib/supabase';
import { ehAdministrador, useAuth } from '../lib/auth';
import { nomeGrupo, type Grupo, type ItemModelo } from '../lib/checklist';
import { Cartao } from '../components/Layout';
import { Folha, campo, rotulo } from '../components/Folha';

type Item = ItemModelo & { ativo: boolean };
const GRUPOS: Grupo[] = ['limpeza', 'organizacao', 'condicoes'];
const nomeAplica = { ambos: 'Retirada e Devolução', retirada: 'Só na Retirada', devolucao: 'Só na Devolução' } as const;

export function ChecklistItens() {
  const navegar = useNavigate();
  const { usuario } = useAuth();
  const [itens, setItens] = useState<Item[]>([]);
  const [editando, setEditando] = useState<Item | Grupo | null>(null);
  const [erro, setErro] = useState('');
  const [movendo, setMovendo] = useState(false);

  const carregar = useCallback(async () => {
    const { data } = await supabase.from('checklist_modelo').select('*').order('ordem').order('descricao');
    setItens((data ?? []) as Item[]);
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  if (!ehAdministrador(usuario)) return <p className="pt-8 text-center text-neutral-600">Somente Supervisor, Gerente ou Administrador altera o checklist.</p>;

  const mover = async (id: string, cima: boolean) => {
    setMovendo(true);
    const r = await chamar('mover_item_checklist', { p_id: id, p_para_cima: cima });
    if (!r.ok) setErro(r.mensagem);
    await carregar();
    setMovendo(false);
  };

  return (
    <div className="flex flex-col gap-3 pb-4">
      <div className="flex items-center gap-2 pt-2">
        <button onClick={() => navegar('/conta')} className="-ml-2 rounded-full p-2 active:bg-neutral-200" aria-label="Voltar"><ArrowLeft className="h-6 w-6" /></button>
        <div>
          <h1 className="text-2xl font-bold text-tinta">Itens do Checklist</h1>
          <p className="text-sm text-neutral-500">Vale para as próximas entregas e devoluções. Os checklists já assinados não mudam.</p>
        </div>
      </div>
      {erro && <p className="rounded-lg bg-red-50 p-3 text-center text-red-700">{erro}</p>}

      {GRUPOS.map((g) => {
        const ativos = itens.filter((i) => i.grupo === g && i.ativo);
        const inativos = itens.filter((i) => i.grupo === g && !i.ativo);
        return (
          <section key={g} className="flex flex-col gap-2">
            <h2 className="pt-2 font-bold text-tinta">{nomeGrupo[g]}</h2>
            {ativos.map((i, n) => (
              <Cartao key={i.id} className="flex items-center gap-2 !p-3">
                <div className="flex flex-col">
                  <button disabled={n === 0 || movendo} onClick={() => mover(i.id, true)} className="rounded p-1 disabled:opacity-25" aria-label="Subir"><ArrowUp className="h-5 w-5" /></button>
                  <button disabled={n === ativos.length - 1 || movendo} onClick={() => mover(i.id, false)} className="rounded p-1 disabled:opacity-25" aria-label="Descer"><ArrowDown className="h-5 w-5" /></button>
                </div>
                <div className="flex-1">
                  <p className="font-medium text-tinta">{i.descricao}</p>
                  <p className="flex flex-wrap items-center gap-x-2 text-xs text-neutral-500">
                    {nomeAplica[i.aplica_a]}
                    {i.exige_foto_se_problema && <span className="flex items-center gap-1"><Camera className="h-3.5 w-3.5" /> Foto obrigatória se houver problema</span>}
                  </p>
                </div>
                <button onClick={() => setEditando(i)} className="rounded-full p-2 text-neutral-600 active:bg-neutral-200" aria-label={`Editar ${i.descricao}`}><Pencil className="h-5 w-5" /></button>
              </Cartao>
            ))}
            {inativos.map((i) => (
              <button key={i.id} onClick={() => setEditando(i)} className="rounded-lg border-2 border-dashed border-neutral-300 p-3 text-left text-sm text-neutral-500">
                Desativado: {i.descricao}
              </button>
            ))}
            <button onClick={() => setEditando(g)} className="flex h-11 items-center justify-center gap-2 rounded-lg border-2 border-dashed border-neutral-400 text-sm font-semibold text-neutral-700">
              <Plus className="h-4 w-4" /> Novo Item em {nomeGrupo[g]}
            </button>
          </section>
        );
      })}

      {editando && (
        <EditarItem item={typeof editando === 'string' ? null : editando} grupo={typeof editando === 'string' ? editando : editando.grupo}
          onFechar={() => setEditando(null)} onSalvo={() => { setEditando(null); carregar(); }} />
      )}
    </div>
  );
}

function EditarItem({ item, grupo: g0, onFechar, onSalvo }: { item: Item | null; grupo: Grupo; onFechar: () => void; onSalvo: () => void }) {
  const [descricao, setDescricao] = useState(item?.descricao ?? '');
  const [grupo, setGrupo] = useState<Grupo>(g0);
  const [aplica, setAplica] = useState<Item['aplica_a']>(item?.aplica_a ?? 'ambos');
  const [foto, setFoto] = useState(item?.exige_foto_se_problema ?? g0 === 'condicoes');
  const [erro, setErro] = useState('');

  const salvar = async (ativo = true) => {
    const r = await chamar('salvar_item_checklist', {
      p_id: item?.id ?? null, p_grupo: grupo, p_descricao: descricao, p_aplica_a: aplica, p_exige_foto: foto, p_ativo: ativo,
    });
    if (!r.ok) return setErro(r.mensagem);
    onSalvo();
  };

  return (
    <Folha titulo={item ? 'Editar Item' : 'Novo Item'} onFechar={onFechar}>
      <div className="flex flex-col gap-3">
        <div><label className={rotulo} htmlFor="desc">O Que Conferir</label>
          <input id="desc" className={campo} value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Ex.: Cartão de abastecimento presente" /></div>
        <div><label className={rotulo} htmlFor="grupo">Grupo</label>
          <select id="grupo" className={campo} value={grupo} onChange={(e) => setGrupo(e.target.value as Grupo)}>
            {GRUPOS.map((x) => <option key={x} value={x}>{nomeGrupo[x]}</option>)}
          </select></div>
        <div><label className={rotulo} htmlFor="aplica">Quando Aparece</label>
          <select id="aplica" className={campo} value={aplica} onChange={(e) => setAplica(e.target.value as Item['aplica_a'])}>
            {(Object.keys(nomeAplica) as Item['aplica_a'][]).map((x) => <option key={x} value={x}>{nomeAplica[x]}</option>)}
          </select></div>
        <label className="flex items-center gap-3 rounded-lg border-2 border-neutral-200 bg-white p-3">
          <input type="checkbox" className="h-5 w-5 accent-black" checked={foto} onChange={(e) => setFoto(e.target.checked)} />
          <span>Exigir foto quando marcar Problema</span>
        </label>
        {erro && <p className="rounded-lg bg-red-50 p-3 text-center text-red-700">{erro}</p>}
        <button onClick={() => salvar(true)} className="h-14 rounded-xl bg-marca text-lg font-semibold text-white">
          {item && !item.ativo ? 'Salvar e Reativar' : 'Salvar'}
        </button>
        {item?.ativo && (
          <button onClick={() => salvar(false)} className="h-12 rounded-xl border-2 border-red-700 font-semibold text-red-700">Desativar Item</button>
        )}
      </div>
    </Folha>
  );
}
