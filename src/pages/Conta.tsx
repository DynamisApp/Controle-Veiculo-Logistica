import { useState } from 'react';
import { ChevronRight, ListChecks, LogOut, Users } from 'lucide-react';
import { Link } from 'react-router';
import { useAuth, nomePerfil, ehAdministrador } from '../lib/auth';
import { chamar } from '../lib/supabase';
import { Cartao } from '../components/Layout';
import { PinPad } from '../components/PinPad';
import { LogoCosampa, SETOR, SISTEMA } from '../components/Marca';

export function Conta() {
  const { usuario, sair } = useAuth();
  const [trocando, setTrocando] = useState<'atual' | 'novo' | null>(null);
  const [pinAtual, setPinAtual] = useState('');
  const [pin, setPin] = useState('');
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);

  if (!usuario) return null;

  const digitar = async (v: string) => {
    setPin(v);
    if (v.length < 4) return;
    if (trocando === 'atual') {
      setPinAtual(v);
      setPin('');
      setTrocando('novo');
      return;
    }
    const r = await chamar('alterar_meu_pin', { p_pin_atual: pinAtual, p_pin_novo: v });
    setAviso(r.ok ? { ok: true, texto: 'PIN alterado.' } : { ok: false, texto: r.mensagem });
    setPin('');
    setPinAtual('');
    setTrocando(null);
  };

  return (
    <div className="flex flex-col gap-4">
      <h1 className="pt-2 text-2xl font-bold text-tinta">Conta</h1>
      <Cartao>
        <p className="text-lg font-semibold text-tinta">{usuario.nome}</p>
        <p className="text-neutral-600">Matrícula {usuario.matricula}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {usuario.perfis.map((p) => (
            <span key={p} className="rounded-full bg-fundo px-3 py-1 text-sm font-medium text-marca">
              {nomePerfil[p]}
            </span>
          ))}
        </div>
      </Cartao>

      {aviso && (
        <p className={`rounded-lg p-3 text-center ${aviso.ok ? 'bg-cs-verde/15 text-cs-verde-escuro' : 'bg-red-50 text-red-700'}`}>
          {aviso.texto}
        </p>
      )}

      {trocando ? (
        <Cartao>
          <p className="mb-4 text-center font-semibold">
            {trocando === 'atual' ? 'Digite seu PIN atual' : 'Digite o novo PIN'}
          </p>
          <PinPad valor={pin} onChange={digitar} />
          <button onClick={() => { setTrocando(null); setPin(''); }} className="mt-4 w-full py-3 text-neutral-600">
            Cancelar
          </button>
        </Cartao>
      ) : (
        <button
          onClick={() => { setAviso(null); setTrocando('atual'); }}
          className="h-14 rounded-xl bg-white font-semibold text-marca shadow-sm"
        >
          Alterar Meu PIN
        </button>
      )}

      {ehAdministrador(usuario) && (
        <Cartao className="!p-0">
          <p className="px-4 pt-3 text-xs font-semibold uppercase tracking-wider text-neutral-500">Administração</p>
          <Link to="/usuarios" className="flex items-center gap-3 border-b border-neutral-100 px-4 py-4">
            <Users className="h-5 w-5" /><span className="flex-1 font-semibold">Usuários</span><ChevronRight className="h-5 w-5 text-neutral-400" />
          </Link>
          <Link to="/checklist-itens" className="flex items-center gap-3 px-4 py-4">
            <ListChecks className="h-5 w-5" /><span className="flex-1 font-semibold">Itens do Checklist</span><ChevronRight className="h-5 w-5 text-neutral-400" />
          </Link>
        </Cartao>
      )}

      <button
        onClick={sair}
        className="flex h-14 items-center justify-center gap-2 rounded-xl bg-white font-semibold text-red-700 shadow-sm"
      >
        <LogOut className="h-5 w-5" /> Sair
      </button>
      <div className="mt-4 flex flex-col items-center gap-2 text-center text-xs text-neutral-500">
        <LogoCosampa />
        <p className="uppercase tracking-[0.18em]">{SETOR}</p>
        <p>{SISTEMA} · versão 0.10</p>
      </div>
    </div>
  );
}
