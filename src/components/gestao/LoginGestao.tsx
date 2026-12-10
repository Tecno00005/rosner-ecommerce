import { AlertTriangle, ArrowUpRight, FlaskConical, Lock, LogIn, LogOut } from 'lucide-react'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Botao, Campo, Card, ErroBox, Spinner } from '@/components/gestao/ui'
import Logo from '@/components/ui/Logo'
import { mensagemErro, useGestao } from '@/gestao/data/GestaoContext'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'

/**
 * Telas de acesso da gestão no modo banco na nuvem (Supabase): login, verificação da sessão,
 * erro de conexão e conta sem permissão de administrador. Mesmo visual da gestão (classes gst-).
 */

/** A gestão (inclusive a tela de login) não deve ser indexada por buscadores. */
export function useSemIndexacao(): void {
  useEffect(() => {
    const meta = document.createElement('meta')
    meta.name = 'robots'
    meta.content = 'noindex, nofollow'
    document.head.appendChild(meta)
    return () => meta.remove()
  }, [])
}

/** Link discreto para usar a demonstração local (dados só neste navegador). */
function LinkDemonstracao() {
  const { trocarConexao } = useGestao()
  // no site publicado (build de produção) o atalho para o modo local não aparece
  if (!import.meta.env.DEV) return null
  return (
    <button type="button" className="gst-link-btn gst-small" onClick={() => trocarConexao({ modo: 'local' })}>
      <FlaskConical size={13} aria-hidden /> Usar modo local de testes (dados só neste navegador)
    </button>
  )
}

/** Casca centralizada das telas de acesso (marca, título e rodapé com o link da loja). */
export function TelaAcesso({
  tituloAba,
  children,
  rodape,
}: {
  tituloAba: string
  children: ReactNode
  rodape?: ReactNode
}) {
  useDocumentTitle(tituloAba)
  useSemIndexacao()
  return (
    <div className="gst gst-acesso">
      <main id="gst-main" className="gst-acesso__main" tabIndex={-1}>
        <Card>
          <div className="gst-acesso__brand">
            <Logo variant="compact" asLink={false} />
            <span className="gst-brand__tag">Gestão</span>
          </div>
          <h1 className="gst-page-title">Área do Cliente</h1>
          <p className="gst-page-sub">Acesso restrito ao administrador da loja.</p>
          {children}
        </Card>
        <div className="gst-acesso__foot">
          {rodape}
          <Link to="/" className="gst-link-btn gst-small">
            <ArrowUpRight size={13} aria-hidden /> Ver loja
          </Link>
        </div>
      </main>
    </div>
  )
}

/** Verificando a sessão salva neste navegador. */
export function VerificandoAcesso() {
  return (
    <TelaAcesso tituloAba="Gestão">
      <Spinner rotulo="Verificando o acesso…" />
    </TelaAcesso>
  )
}

/** Não foi possível falar com o banco (ex.: sem internet): oferece tentar de novo. */
export function ErroAcesso({ mensagem, onTentar }: { mensagem: string; onTentar: () => void }) {
  return (
    <TelaAcesso tituloAba="Gestão" rodape={<LinkDemonstracao />}>
      <div className="gst-acesso__body">
        <ErroBox mensagem={mensagem} onTentar={onTentar} />
      </div>
    </TelaAcesso>
  )
}

/** Conta logada, mas sem o perfil de administrador no banco. */
export function SemPermissao({ email, onSair }: { email: string | null; onSair: () => Promise<void> }) {
  const [saindo, setSaindo] = useState(false)
  async function sair() {
    setSaindo(true)
    try {
      await onSair()
    } finally {
      setSaindo(false)
    }
  }
  return (
    <TelaAcesso tituloAba="Sem permissão · Gestão">
      <div className="gst-acesso__body">
        <div className="gst-notice" role="alert">
          <Lock size={16} aria-hidden />
          <div>
            <strong>Esta conta não tem permissão de administrador.</strong>
            <p>
              {email ? (
                <>
                  Você entrou como <strong>{email}</strong>.{' '}
                </>
              ) : null}
              Entre com a conta de administrador da loja.
            </p>
          </div>
        </div>
        <div className="gst-actions-row">
          <Botao variante="secundario" icone={<LogOut size={15} aria-hidden />} onClick={sair} carregando={saindo}>
            Sair
          </Botao>
        </div>
      </div>
    </TelaAcesso>
  )
}

/** Formulário de login (e-mail + senha) do administrador. */
export default function LoginGestao({ onEntrar }: { onEntrar: (email: string, senha: string) => Promise<unknown> }) {
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [entrando, setEntrando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  async function enviar(e: FormEvent) {
    e.preventDefault()
    if (entrando) return
    if (!email.trim() || !senha) {
      setErro('Informe o e-mail e a senha.')
      document.getElementById(email.trim() ? 'login-senha' : 'login-email')?.focus()
      return
    }
    setErro(null)
    setEntrando(true)
    try {
      await onEntrar(email, senha)
      // deu certo: a gestão substitui esta tela (o componente é desmontado)
    } catch (err) {
      setErro(mensagemErro(err))
      setSenha('')
      setEntrando(false)
      requestAnimationFrame(() => document.getElementById('login-senha')?.focus())
    }
  }

  return (
    <TelaAcesso tituloAba="Entrar · Gestão" rodape={<LinkDemonstracao />}>
      <form className="gst-acesso__body gst-acesso__form" onSubmit={enviar} noValidate>
        <Campo
          rotulo="E-mail"
          id="login-email"
          type="email"
          inputMode="email"
          autoComplete="username"
          spellCheck={false}
          autoFocus
          value={email}
          onChange={(e) => {
            setEmail(e.target.value)
            setErro(null)
          }}
          disabled={entrando}
          obrigatorio
        />
        <Campo
          rotulo="Senha"
          id="login-senha"
          type="password"
          autoComplete="current-password"
          value={senha}
          onChange={(e) => {
            setSenha(e.target.value)
            setErro(null)
          }}
          disabled={entrando}
          obrigatorio
        />
        {/* região de alerta sempre presente: o leitor de tela anuncia a mensagem quando ela aparece */}
        <div role="alert" className="gst-acesso__alerta">
          {erro && (
            <div className="gst-error">
              <AlertTriangle size={18} aria-hidden className="gst-error__icon" />
              <p className="gst-error__text">{erro}</p>
            </div>
          )}
        </div>
        <Botao type="submit" variante="primario" icone={<LogIn size={15} aria-hidden />} carregando={entrando}>
          Entrar
        </Botao>
      </form>
    </TelaAcesso>
  )
}
