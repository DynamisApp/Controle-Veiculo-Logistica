import { NavLink, Outlet } from 'react-router';
import { ClipboardList, Home, ShieldAlert, User, Wrench } from 'lucide-react';

const abas = [
  { para: '/', rotulo: 'Início', Icone: Home },
  { para: '/saidas', rotulo: 'Saídas', Icone: ClipboardList },
  { para: '/manutencao', rotulo: 'Manutenção', Icone: Wrench },
  { para: '/ocorrencias', rotulo: 'Ocorrências', Icone: ShieldAlert },
  { para: '/conta', rotulo: 'Conta', Icone: User },
];

export function Layout() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col">
      <main className="flex-1 px-4 pb-28 pt-[max(1rem,env(safe-area-inset-top))]">
        <Outlet />
      </main>
      <nav className="fixed inset-x-0 bottom-0 bg-white pb-[env(safe-area-inset-bottom)] shadow-[0_-1px_0_#e5e5e5]">
        <div className="mx-auto grid max-w-md grid-cols-5">
          {abas.map(({ para, rotulo, Icone }) => (
            <NavLink
              key={para}
              to={para}
              end={para === '/'}
              className={({ isActive }) =>
                `flex h-16 flex-col items-center justify-center gap-1 border-t-[3px] text-[11px] ${
                  isActive ? 'border-marca font-semibold text-marca' : 'border-transparent text-neutral-500'
                }`
              }
            >
              <Icone className="h-6 w-6" />
              {rotulo}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}

export function Cartao({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <section className={`rounded-lg bg-white p-4 shadow-sm ${className}`}>{children}</section>;
}
