import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { CHAVE_CONEXAO, chaveConexao, EVENTO_CONEXAO, lerConexao, salvarConexao, type Conexao } from './conexao'
import { EVENTO_GESTAO_ALTERADA, notificarAlteracao, obterFontePara } from './index'
import { CHAVE_LOCAL } from './localSource'
import type { GestaoDataSource } from './types'

interface GestaoContextValue {
  fonte: GestaoDataSource
  conexao: Conexao
  /** Incrementa a cada alteração: telas usam como dependência para recarregar */
  versao: number
  /** Chama notificarAlteracao() e incrementa `versao` */
  alterou: () => void
  trocarConexao: (c: Conexao) => void
}

const GestaoContext = createContext<GestaoContextValue | null>(null)

/** Mensagem de erro exibível (ErroGestao já vem amigável). */
export function mensagemErro(e: unknown): string {
  if (e instanceof Error && e.message) return e.message
  if (typeof e === 'string' && e) return e
  return 'Algo deu errado. Tente novamente.'
}

export function GestaoProvider({ children }: { children: ReactNode }) {
  const [conexao, setConexao] = useState<Conexao>(lerConexao)
  const [versao, setVersao] = useState(0)
  const chave = chaveConexao(conexao)

  // Só troca o objeto de conexão quando o conteúdo muda (evita recargas à toa)
  const sincronizarConexao = useCallback(() => {
    const atual = lerConexao()
    setConexao((anterior) => (chaveConexao(anterior) === chaveConexao(atual) ? anterior : atual))
  }, [])

  useEffect(() => {
    const aoAlterar = () => setVersao((v) => v + 1)
    const aoStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === CHAVE_CONEXAO) sincronizarConexao()
      if (e.key === null || e.key === CHAVE_LOCAL) aoAlterar() // outra aba mexeu nos dados locais
    }
    window.addEventListener(EVENTO_CONEXAO, sincronizarConexao)
    window.addEventListener(EVENTO_GESTAO_ALTERADA, aoAlterar)
    window.addEventListener('storage', aoStorage)
    return () => {
      window.removeEventListener(EVENTO_CONEXAO, sincronizarConexao)
      window.removeEventListener(EVENTO_GESTAO_ALTERADA, aoAlterar)
      window.removeEventListener('storage', aoStorage)
    }
  }, [sincronizarConexao])

  // eslint-disable-next-line react-hooks/exhaustive-deps -- `chave` resume a conexão
  const fonte = useMemo(() => obterFontePara(conexao), [chave])

  // O evento 'rosner:gestao-alterada' disparado por notificarAlteracao() incrementa `versao`
  // (o ouvinte acima), então o mesmo caminho vale para alterações feitas fora da gestão.
  const alterou = useCallback(() => notificarAlteracao(), [])

  const trocarConexao = useCallback(
    (c: Conexao) => {
      salvarConexao(c) // dispara 'rosner:conexao' (sincroniza) e o loader recarrega a vitrine
      sincronizarConexao()
      setVersao((v) => v + 1)
    },
    [sincronizarConexao],
  )

  const value = useMemo<GestaoContextValue>(
    () => ({ fonte, conexao, versao, alterou, trocarConexao }),
    [fonte, conexao, versao, alterou, trocarConexao],
  )

  return <GestaoContext.Provider value={value}>{children}</GestaoContext.Provider>
}

export function useGestao(): GestaoContextValue {
  const ctx = useContext(GestaoContext)
  if (!ctx) throw new Error('useGestao deve ser usado dentro de <GestaoProvider>')
  return ctx
}

interface EstadoDados<T> {
  dados: T | undefined
  erro: string | null
  carregando: boolean
}

/**
 * Carrega dados da fonte ativa. Recarrega quando `versao`, a conexão, `deps` mudam ou ao chamar
 * `recarregar()`. Respostas antigas são descartadas e nada é atualizado após desmontar.
 */
export function useDadosGestao<T>(
  carregar: (f: GestaoDataSource) => Promise<T>,
  deps: unknown[] = [],
): { dados: T | undefined; erro: string | null; carregando: boolean; recarregar: () => void } {
  const { fonte, versao } = useGestao()
  const [estado, setEstado] = useState<EstadoDados<T>>({ dados: undefined, erro: null, carregando: true })
  const [pedido, setPedido] = useState(0)
  const carregarRef = useRef(carregar)
  const fonteDosDados = useRef<GestaoDataSource | null>(null)

  // sempre a versão mais recente da função (sem precisar estar nas dependências)
  useLayoutEffect(() => {
    carregarRef.current = carregar
  })

  useEffect(() => {
    let vigente = true
    const trocouFonte = fonteDosDados.current !== fonte
    // dados de outra fonte (ex.: trocou local → CRM) não podem aparecer enquanto carrega
    setEstado((s) => ({ dados: trocouFonte ? undefined : s.dados, erro: null, carregando: true }))
    Promise.resolve()
      .then(() => carregarRef.current(fonte))
      .then(
        (dados) => {
          if (!vigente) return
          fonteDosDados.current = fonte
          setEstado({ dados, erro: null, carregando: false })
        },
        (e: unknown) => {
          if (!vigente) return
          setEstado((s) => ({
            dados: trocouFonte ? undefined : s.dados,
            erro: mensagemErro(e),
            carregando: false,
          }))
        },
      )
    return () => {
      vigente = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- deps fornecidas pelo chamador
  }, [fonte, versao, pedido, ...deps])

  const recarregar = useCallback(() => setPedido((n) => n + 1), [])

  return { ...estado, recarregar }
}
