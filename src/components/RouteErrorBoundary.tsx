import { Component, type ErrorInfo, type ReactNode } from 'react'
import Button from '@/components/ui/Button'

interface Props {
  children: ReactNode
}

interface State {
  hasError: boolean
}

/**
 * Isola falhas de uma rota (ex.: chunk que não carregou após um novo deploy ou queda de rede):
 * em vez de deixar o app inteiro em branco, mostra um aviso com a opção de recarregar.
 * Fica dentro do contêiner com `key` da rota, então volta ao normal ao trocar de página.
 */
export default class RouteErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false }

  static getDerivedStateFromError(): State {
    return { hasError: true }
  }

  componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error('[ROSNER] Falha ao renderizar a rota:', error, info.componentStack)
  }

  render() {
    if (!this.state.hasError) return this.props.children
    return (
      <div className="page-fallback page-error" role="alert">
        <div className="page-error__box">
          <p className="page-error__text">Não foi possível carregar esta página.</p>
          <Button variant="gold" onClick={() => window.location.reload()}>
            RECARREGAR
          </Button>
        </div>
      </div>
    )
  }
}
