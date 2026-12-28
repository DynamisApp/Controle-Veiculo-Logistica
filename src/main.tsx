import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router';
import './index.css';
import { AuthProvider, useAuth } from './lib/auth';
import { configurado } from './lib/supabase';
import { Layout } from './components/Layout';
import { Login } from './pages/Login';
import { Inicio } from './pages/Inicio';
import { Manutencao } from './pages/Manutencao';
import { Conta } from './pages/Conta';
import { NovaSaida } from './pages/NovaSaida';
import { Saida } from './pages/Saida';
import { Saidas } from './pages/Saidas';
import { Autorizar } from './pages/Autorizar';
import { Checklist } from './pages/Checklist';
import { RegistrarManutencao } from './pages/RegistrarManutencao';
import { Ocorrencias } from './pages/Ocorrencias';
import { Caso } from './pages/Caso';
import { NovaMulta } from './pages/NovaMulta';
import { Documento } from './pages/Documento';
import { Relatorio } from './pages/Relatorio';
import { AssinarRemoto } from './pages/AssinarRemoto';
import { Usuarios } from './pages/Usuarios';
import { ChecklistItens } from './pages/ChecklistItens';
import { Cadastro } from './pages/Cadastro';

function App() {
  const { carregando, usuario } = useAuth();
  const location = useLocation();

  if (!configurado) {
    return (
      <div className="mx-auto max-w-md p-6 text-neutral-800">
        <h1 className="mb-2 text-xl font-bold">Falta configurar o Supabase</h1>
        <p>Cadastre VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY nas variáveis de ambiente da Vercel e publique de novo.</p>
      </div>
    );
  }
  if (location.pathname.startsWith('/autorizar/') || location.pathname.startsWith('/assinar/') || location.pathname.startsWith('/cadastro/')) {
    return (
      <Routes>
        <Route path="/autorizar/:token" element={<Autorizar />} />
        <Route path="/assinar/:token" element={<AssinarRemoto />} />
        <Route path="/cadastro/:token" element={<Cadastro />} />
      </Routes>
    );
  }
  if (carregando) {
    return <div className="flex min-h-dvh items-center justify-center text-neutral-500">Carregando…</div>;
  }
  if (!usuario) return <Login />;

  return (
    <Routes>
      <Route path="documento/:tipo/:id" element={<Documento />} />
      <Route element={<Layout />}>
        <Route index element={<Inicio />} />
        <Route path="saidas" element={<Saidas />} />
        <Route path="nova-saida" element={<NovaSaida />} />
        <Route path="saida/:id" element={<Saida />} />
        <Route path="saida/:id/checklist/:tipo" element={<Checklist />} />
        <Route path="manutencao" element={<Manutencao />} />
        <Route path="manutencao/registrar" element={<RegistrarManutencao />} />
        <Route path="ocorrencias" element={<Ocorrencias />} />
        <Route path="caso/:tipo/:id" element={<Caso />} />
        <Route path="multas/nova" element={<NovaMulta />} />
        <Route path="relatorio" element={<Relatorio />} />
        <Route path="usuarios" element={<Usuarios />} />
        <Route path="checklist-itens" element={<ChecklistItens />} />
        <Route path="conta" element={<Conta />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
