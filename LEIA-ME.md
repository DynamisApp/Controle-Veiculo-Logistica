# Controle Veiculo Logistica — Etapa 0

Esta pasta tem tudo o que é preciso para pôr o sistema no ar:

| Pasta / arquivo | O que é |
| --- | --- |
| `supabase/migrations/0001_estrutura.sql` | Banco completo: tabelas, regras, segurança e funções |
| `supabase/migrations/0003_ajustes_seguranca.sql` | Ajustes pedidos pelo verificador de segurança do Supabase |
| (fora do repositório) | Carga inicial com usuários e telefones: já aplicada no banco, guardada fora daqui por conter dados pessoais |
| `supabase/functions/auth-pin/index.ts` | Função de login por matrícula + PIN |
| `src/` | O aplicativo (telas) |

O que já funciona nesta etapa: login com matrícula + PIN (com criação do PIN no primeiro acesso e bloqueio após 5 erros), painel com a Strada e o KM, lista de manutenção com semáforo, troca de PIN e sair. As telas de saída, checklist e assinaturas chegam nas próximas etapas; o banco já está pronto para elas.

---

## Já feito por Claude no Supabase (17/12/2026)

- Banco instalado: `0001_estrutura`, `0002_carga_inicial` (fora do repositório) e `0003_ajustes_seguranca` (pasta `supabase/migrations`). **Não rode esses arquivos de novo.**
- Conferido: 8 usuários, Strada THOC722 com 30.656 km, 5 itens de manutenção, 9 itens de checklist, pasta de fotos e tempo real.
- Função de login `auth-pin` publicada com Verify JWT desligado.
- Verificador de segurança do Supabase: só restam os avisos esperados das funções que o app chama de propósito.

## Passo 1 — Bloquear cadastro aberto (Supabase)

1. Vá em **Authentication** → **Sign In / Providers**.
2. Desligue **Allow new users to sign up** e salve. As contas são criadas só pela função de login.

## Passo 2 — Código no GitHub

1. No GitHub, clique em **New repository**, nome `controle-veiculo-logistica`, marque **Private** e crie.
2. Na página do repositório vazio, clique em **uploading an existing file**.
3. Arraste **todo o conteúdo desta pasta** (não a pasta em si) e clique em **Commit changes**.

## Passo 3 — Publicar (Vercel)

1. Na Vercel, clique em **Add New** → **Project** e importe `controle-veiculo-logistica`.
2. Framework: **Vite** (é detectado sozinho).
3. Em **Environment Variables**, cadastre:
   - `VITE_SUPABASE_URL` = `https://jwmmsuzgeiwbguqotntq.supabase.co`
   - `VITE_SUPABASE_ANON_KEY` = `sb_publishable_il9g-1Y5MP4r8CnRnnglGg_fXMy85a1`

   (Os mesmos valores estão no arquivo `.env.example`. Essa chave é pública por natureza: ela só dá acesso ao que as regras do banco permitem.)
4. Clique em **Deploy**. Em cerca de 1 minuto a Vercel mostra o endereço, algo como `controle-veiculo-logistica.vercel.app`.

## Passo 4 — Testar e instalar no celular

1. Abra o endereço no celular, digite a matrícula  e crie o PIN de 4 números.
2. Para instalar como aplicativo:
   - **Android (Chrome):** menu ⋮ → **Instalar app** ou **Adicionar à tela inicial**.
   - **iPhone (Safari):** botão Compartilhar → **Adicionar à Tela de Início**.

### Acessos

Cada pessoa entra com a própria matrícula. A lista de usuários fica só no banco (não neste repositório).

**Importante:** o primeiro PIN é criado por quem entrar primeiro com aquela matrícula. Peça a cada pessoa que faça o primeiro acesso logo. Se alguém esquecer o PIN, um supervisor ou o gerente poderá zerá-lo (tela de usuários, Etapa 1); até lá, rode no SQL Editor:

```sql
update usuarios set pin_hash = null, pin_erros = 0, bloqueado_ate = null where matricula = 'MATRICULA';
```

## Se algo der errado

| Sintoma | Causa provável |
| --- | --- |
| Tela "Falta configurar o Supabase" | Variáveis do passo 3 não cadastradas, ou cadastradas depois do deploy: em Vercel → Deployments → ⋯ → **Redeploy** |
| "Não foi possível falar com o servidor" no login | Variável `VITE_SUPABASE_URL` digitada errada, ou sem internet |
| "Esta matrícula não tem acesso ao aplicativo" | Matrícula digitada errada |

## Para desenvolvedores

```bash
npm install
cp .env.example .env.local   # já vem com os valores do projeto
npm run dev
```

Stack: React 19 + Vite + TypeScript + Tailwind CSS 4 + vite-plugin-pwa, Supabase (Postgres com RLS, Auth, Edge Functions, Storage, Realtime). Toda regra de negócio fica em funções do banco (`criar_saida`, `autorizar_saida`, `criar_link_autorizacao`, `assinar_link`, `registrar_retirada`, `registrar_devolucao`, `decidir_ocorrencia`, `corrigir_km`, `registrar_manutencao` e outras). As telas só chamam essas funções.
