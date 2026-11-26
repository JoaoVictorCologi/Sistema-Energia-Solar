// Declaração de todas as rotas da aplicação: site público, simulador e área restrita.
import { createBrowserRouter, Navigate, Outlet, RouterProvider, ScrollRestoration, type RouteObject } from 'react-router';
import { ErroDaPagina } from './components/ErroDaPagina.tsx';
import { LayoutPublico } from './components/publico/LayoutPublico.tsx';
import { RotaDoNivel, RotaProtegida } from './components/RotaProtegida.tsx';
import { AuthProvider } from './contexts/AuthContext.tsx';
import { rotasAdminDosModulos, rotasPublicasDosModulos, type RotaDeModulo } from './modulos/index.ts';
import { DetalheSolucao } from './pages/publico/DetalheSolucao.tsx';
import { Metodologia } from './pages/publico/Metodologia.tsx';
import { NaoEncontrada } from './pages/publico/NaoEncontrada.tsx';
import { Privacidade } from './pages/publico/Privacidade.tsx';
import { Projetos } from './pages/publico/Projetos.tsx';
import { Simulador } from './pages/publico/Simulador.tsx';
import { Solucoes } from './pages/publico/Solucoes.tsx';

// Converte a rota declarada por um módulo para o formato do React Router.
function comoRota({ caminho, elemento }: RotaDeModulo): RouteObject {
  return { path: caminho, element: elemento };
}

// Sem um módulo que registre a página inicial, a raiz redireciona para o simulador.
const inicioDoSite: RouteObject[] = rotasPublicasDosModulos.some((rota) => rota.caminho === '/')
  ? []
  : [{ path: '/', element: <Navigate to="/simulador" replace /> }];

const rotasPublicas: RouteObject[] = [
  ...inicioDoSite,
  { path: '/simulador', element: <Simulador /> },
  // Rota sob demanda: o Recharts, usado nos gráficos, não entra no carregamento das demais páginas.
  {
    path: '/simulador/resultado',
    lazy: async () => ({ Component: (await import('./pages/publico/ResultadoSimulacao.tsx')).ResultadoSimulacao }),
  },
  { path: '/metodologia', element: <Metodologia /> },
  { path: '/solucoes', element: <Solucoes /> },
  { path: '/solucoes/:slug', element: <DetalheSolucao /> },
  { path: '/projetos', element: <Projetos /> },
  { path: '/privacidade', element: <Privacidade /> },
  ...rotasPublicasDosModulos.map(comoRota),
  { path: '*', element: <NaoEncontrada /> },
];

// Telas da equipe mantidas pelo núcleo, todas sob demanda: o código da área restrita não entra no carregamento do site público.
// O acesso a cada grupo segue o nível exigido do papel. A limpeza de simulações não é uma rota: fica na própria lista.
const telasDoNucleo: RouteObject[] = [
  { path: 'clientes', lazy: async () => ({ Component: (await import('./pages/admin/Clientes.tsx')).Clientes }) },
  { path: 'clientes/:id', lazy: async () => ({ Component: (await import('./pages/admin/DetalheDoCliente.tsx')).DetalheDoCliente }) },
  { path: 'simulacoes', lazy: async () => ({ Component: (await import('./pages/admin/Simulacoes.tsx')).Simulacoes }) },
  { path: 'simulacoes/:codigo', lazy: async () => ({ Component: (await import('./pages/admin/DetalheDaSimulacao.tsx')).DetalheDaSimulacao }) },
  { path: 'minha-conta', lazy: async () => ({ Component: (await import('./pages/admin/MinhaConta.tsx')).MinhaConta }) },
  { path: 'propostas', lazy: async () => ({ Component: (await import('./pages/admin/Propostas.tsx')).Propostas }) },
  { path: 'propostas/:id', lazy: async () => ({ Component: (await import('./pages/admin/DetalheDaProposta.tsx')).DetalheDaProposta }) },
  {
    element: <RotaDoNivel nivel="gestao" />,
    children: [
      { path: 'produtos', lazy: async () => ({ Component: (await import('./pages/admin/Produtos.tsx')).Produtos }) },
      { path: 'kits', lazy: async () => ({ Component: (await import('./pages/admin/Kits.tsx')).Kits }) },
      { path: 'kits/:id', lazy: async () => ({ Component: (await import('./pages/admin/DetalheDoKit.tsx')).DetalheDoKit }) },
      { path: 'mercadologico', lazy: async () => ({ Component: (await import('./pages/admin/Mercadologico.tsx')).Mercadologico }) },
      { path: 'configuracoes', lazy: async () => ({ Component: (await import('./pages/admin/Configuracoes.tsx')).Configuracoes }) },
      { path: 'usuarios', lazy: async () => ({ Component: (await import('./pages/admin/Usuarios.tsx')).Usuarios }) },
    ],
  },
  { element: <RotaDoNivel nivel="admin" />, children: [{ path: 'importacoes', lazy: async () => ({ Component: (await import('./pages/admin/Importacoes.tsx')).Importacoes }) }] },
];

// O AuthProvider envolve apenas a área restrita, para as páginas públicas não consultarem /api/auth/me.
const rotasDoAdmin: RouteObject = {
  path: '/admin',
  element: <AuthProvider><Outlet /></AuthProvider>,
  children: [
    { path: 'login', lazy: async () => ({ Component: (await import('./pages/admin/Login.tsx')).Login }) },
    {
      element: <RotaProtegida />,
      children: [{
        lazy: async () => ({ Component: (await import('./pages/admin/LayoutAdmin.tsx')).LayoutAdmin }),
        children: [
          { index: true, lazy: async () => ({ Component: (await import('./pages/admin/Painel.tsx')).Painel }) },
          ...telasDoNucleo,
          ...rotasAdminDosModulos.map(comoRota),
          { path: '*', lazy: async () => ({ Component: (await import('./pages/admin/NaoEncontradaAdmin.tsx')).NaoEncontradaAdmin }) },
        ],
      }],
    },
  ],
};

function CarregandoPagina() {
  return <p role="status" className="p-10 text-sm text-muted-foreground">Carregando…</p>;
}

// Raiz comum às duas áreas: restaura a posição de rolagem a cada navegação.
function Raiz() {
  return (
    <>
      <ScrollRestoration />
      <Outlet />
    </>
  );
}

const roteador = createBrowserRouter([
  // HydrateFallback: exibido enquanto o código de uma rota sob demanda é carregado pela primeira vez.
  // errorElement: qualquer falha ao montar uma tela ou ao baixar o código dela mostra uma página em português, com o caminho de volta.
  { element: <Raiz />, errorElement: <ErroDaPagina />, HydrateFallback: CarregandoPagina, children: [{ element: <LayoutPublico />, children: rotasPublicas }, rotasDoAdmin] },
]);

export function App() {
  return <RouterProvider router={roteador} />;
}
