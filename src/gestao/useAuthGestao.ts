import { useCallback, useEffect, useRef, useState } from 'react'
import {
  entrar as entrarNaNuvem,
  lerEstadoAuth,
  ouvirAuth,
  sair as sairDaNuvem,
  type EstadoAuth,
} from '@/gestao/data/authGestao'
import { mensagemErro, useGestao } from '@/gestao/data/GestaoContext'

const SEM_SESSAO: EstadoAuth = { sessao: false, email: null, admin: false }

export interface AuthGestao {
  /** Lendo a sessão (1ª leitura ou "tentar de novo"); renovações em segundo plano não mostram carregando. */
  carregando: boolean
  estado: EstadoAuth
  /** Falha ao falar com o banco (ex.: sem internet): a tela oferece "tentar de novo". */
  erro: string | null
  /** Entra com e-mail e senha. Lança ErroGestao (mensagem pronta para a tela). */
  entrar: (email: string, senha: string) => Promise<EstadoAuth>
  sair: () => Promise<void>
  recarregar: () => void
}

/**
 * Login da gestão no modo banco na nuvem (Supabase Auth). Só fica ativo quando a conexão é
 * 'supabase'; nos outros modos devolve "sem sessão" sem carregar a biblioteca do Supabase.
 * Acompanha login/logout/renovação de token (inclusive em outras abas) via ouvirAuth.
 */
export function useAuthGestao(): AuthGestao {
  const { conexao } = useGestao()
  const ativo = conexao.modo === 'supabase'
  const [estado, setEstado] = useState<EstadoAuth>(SEM_SESSAO)
  const [carregando, setCarregando] = useState(ativo)
  const [erro, setErro] = useState<string | null>(null)
  const [pedido, setPedido] = useState(0)
  /** Só a leitura mais recente pode atualizar o estado (descarta respostas antigas). */
  const sequencia = useRef(0)
  /**
   * Há uma leitura em primeiro plano (tela "Verificando o acesso…") ainda sem resposta. Se uma
   * leitura em segundo plano a substituir, é ela que precisa encerrar o carregando (inclusive com
   * erro + "tentar de novo"), senão a tela ficaria presa.
   */
  const primeiroPlanoPendente = useRef(false)

  useEffect(() => {
    if (!ativo) {
      sequencia.current++
      primeiroPlanoPendente.current = false
      setEstado(SEM_SESSAO)
      setErro(null)
      setCarregando(false)
      return
    }
    let vigente = true

    const ler = (primeiroPlano: boolean) => {
      const n = ++sequencia.current
      if (primeiroPlano) {
        primeiroPlanoPendente.current = true
        setCarregando(true)
        setErro(null)
      }
      lerEstadoAuth().then(
        (e) => {
          if (!vigente || n !== sequencia.current) return
          primeiroPlanoPendente.current = false
          setEstado(e)
          setErro(null)
          setCarregando(false)
        },
        (e: unknown) => {
          if (!vigente || n !== sequencia.current) return
          const emPrimeiroPlano = primeiroPlano || primeiroPlanoPendente.current
          primeiroPlanoPendente.current = false
          if (emPrimeiroPlano) {
            setErro(mensagemErro(e))
            setCarregando(false)
          } else {
            // renovação em segundo plano sem internet: mantém a tela atual
            console.warn('[ROSNER] Não foi possível conferir o login no banco na nuvem:', e)
          }
        },
      )
    }

    ler(true)
    // INITIAL_SESSION é emitido logo ao assinar e repete o que ler(true) já está conferindo
    const cancelar = ouvirAuth((evento) => {
      if (evento !== 'INITIAL_SESSION') ler(false)
    })
    return () => {
      vigente = false
      cancelar()
    }
  }, [ativo, pedido])

  const entrar = useCallback(async (email: string, senha: string) => {
    const e = await entrarNaNuvem(email, senha)
    sequencia.current++
    primeiroPlanoPendente.current = false
    setEstado(e)
    setErro(null)
    setCarregando(false)
    return e
  }, [])

  const sair = useCallback(async () => {
    await sairDaNuvem()
    sequencia.current++
    primeiroPlanoPendente.current = false
    setEstado(SEM_SESSAO)
    setErro(null)
    setCarregando(false)
  }, [])

  const recarregar = useCallback(() => setPedido((n) => n + 1), [])

  return { carregando, estado, erro, entrar, sair, recarregar }
}
