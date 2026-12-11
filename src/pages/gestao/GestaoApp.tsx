import { SearchX } from 'lucide-react'
import { lazy, Suspense } from 'react'
import { Route, Routes, useLocation } from 'react-router-dom'
import GestaoLayout from '@/components/gestao/GestaoLayout'
import { Botao, EmptyState, Spinner } from '@/components/gestao/ui'
import RouteErrorBoundary from '@/components/RouteErrorBoundary'
import { GestaoProvider } from '@/gestao/data/GestaoContext'

/** Uma nova tentativa antes de desistir (oscilação de rede); se falhar de novo, o boundary assume. */
const comRetentativa =
  <T,>(carregar: () => Promise<T>) =>
  () =>
    carregar().catch(() => carregar())

// Cada tela da gestão vem em um chunk separado (a vitrine não paga por elas).
const DashboardPage = lazy(comRetentativa(() => import('./DashboardPage')))
const VendasPage = lazy(comRetentativa(() => import('./VendasPage')))
const NovaVendaPage = lazy(comRetentativa(() => import('./NovaVendaPage')))
const TrocasPage = lazy(comRetentativa(() => import('./TrocasPage')))
const CuponsPage = lazy(comRetentativa(() => import('./CuponsPage')))
const ProdutosPage = lazy(comRetentativa(() => import('./ProdutosPage')))
const ProdutoFormPage = lazy(comRetentativa(() => import('./ProdutoFormPage')))
const ClientesPage = lazy(comRetentativa(() => import('./ClientesPage')))
const ConfiguracoesPage = lazy(comRetentativa(() => import('./ConfiguracoesPage')))

function NaoEncontrada() {
  return (
    <EmptyState
      icone={<SearchX size={22} />}
      titulo="Página da gestão não encontrada"
      texto="O endereço pode ter mudado. Use o menu ou volte ao Dashboard."
      acoes={
        <Botao variante="primario" to="/gestao">
          Ir para o Dashboard
        </Botao>
      }
    />
  )
}

/**
 * Área do Cliente (gestão): montada em App.tsx como `/gestao/*`, fora do Layout da vitrine.
 * Rotas relativas a /gestao.
 */
export default function GestaoApp() {
  const { pathname } = useLocation()
  return (
    <GestaoProvider>
      <GestaoLayout>
        {/* key: uma falha numa tela não "prende" as outras — trocar de página reseta o boundary */}
        <RouteErrorBoundary key={pathname}>
          <Suspense fallback={<Spinner rotulo="Carregando a página…" />}>
            <Routes>
              <Route index element={<DashboardPage />} />
              <Route path="vendas" element={<VendasPage />} />
              <Route path="vendas/nova" element={<NovaVendaPage />} />
              <Route path="trocas" element={<TrocasPage />} />
              <Route path="cupons" element={<CuponsPage />} />
              <Route path="produtos" element={<ProdutosPage />} />
              <Route path="produtos/novo" element={<ProdutoFormPage />} />
              <Route path="produtos/:id" element={<ProdutoFormPage />} />
              <Route path="clientes" element={<ClientesPage />} />
              <Route path="configuracoes" element={<ConfiguracoesPage />} />
              <Route path="*" element={<NaoEncontrada />} />
            </Routes>
          </Suspense>
        </RouteErrorBoundary>
      </GestaoLayout>
    </GestaoProvider>
  )
}
