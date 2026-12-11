import {
  ArrowLeftRight,
  ArrowUpRight,
  BarChart3,
  Database,
  Cloud,
  FlaskConical,
  LogOut,
  Menu,
  Package,
  PlusCircle,
  Receipt,
  RotateCcw,
  Settings,
  TicketPercent,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import LoginGestao, { ErroAcesso, SemPermissao, useSemIndexacao, VerificandoAcesso } from '@/components/gestao/LoginGestao'
import ToastNotifications from '@/components/ToastNotifications'
import Logo from '@/components/ui/Logo'
import { useDadosGestao, useGestao } from '@/gestao/data/GestaoContext'
import { hostSupabase } from '@/gestao/data/supabaseConfig'
import { useAuthGestao } from '@/gestao/useAuthGestao'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { cx } from '@/utils/format'

interface ItemNav {
  rotulo: string
  to: string
  icone: LucideIcon
  /** Só ativo na rota exata (Dashboard e Vendas, para não acender junto com subrotas). */
  exato?: boolean
}

const NAV: ItemNav[] = [
  { rotulo: 'Dashboard', to: '/gestao', icone: BarChart3, exato: true },
  { rotulo: 'Vendas', to: '/gestao/vendas', icone: Receipt, exato: true },
  { rotulo: 'Nova venda', to: '/gestao/vendas/nova', icone: PlusCircle },
  { rotulo: 'Trocas e devoluções', to: '/gestao/trocas', icone: ArrowLeftRight },
  { rotulo: 'Cupons', to: '/gestao/cupons', icone: TicketPercent },
  { rotulo: 'Produtos', to: '/gestao/produtos', icone: Package },
  { rotulo: 'Clientes', to: '/gestao/clientes', icone: Users },
  { rotulo: 'Configurações', to: '/gestao/configuracoes', icone: Settings },
]

/** Título da aba conforme a rota (definido aqui para não depender de cada página). */
function tituloDaRota(pathname: string): string {
  const p = pathname.replace(/\/+$/, '')
  if (p === '/gestao') return 'Dashboard · Gestão'
  if (p === '/gestao/vendas') return 'Vendas · Gestão'
  if (p === '/gestao/vendas/nova') return 'Nova venda · Gestão'
  if (p === '/gestao/trocas') return 'Trocas e devoluções · Gestão'
  if (p === '/gestao/cupons') return 'Cupons · Gestão'
  if (p === '/gestao/produtos') return 'Produtos · Gestão'
  if (p === '/gestao/produtos/novo') return 'Novo produto · Gestão'
  if (p.startsWith('/gestao/produtos/')) return 'Editar produto · Gestão'
  if (p === '/gestao/clientes') return 'Clientes · Gestão'
  if (p === '/gestao/configuracoes') return 'Configurações · Gestão'
  return 'Gestão'
}

/** Conta logada no modo banco na nuvem (e-mail + Sair, no rodapé da barra lateral). */
interface ContaGestao {
  email: string | null
  sair: () => Promise<void>
}

/** Selo do modo de dados no topo (demonstração local × CRM/nuvem conectado/sem conexão). */
function SeloModo() {
  const { conexao } = useGestao()
  const { dados: status, carregando, recarregar } = useDadosGestao((f) => f.status())

  if (conexao.modo === 'local') {
    return (
      <div className="gst-mode gst-mode--local" role="status">
        <FlaskConical size={15} aria-hidden />
        <span>
          <strong>Modo demonstração</strong>
          <span className="gst-mode__sep"> · </span>
          <span className="gst-mode__desc">dados salvos apenas neste navegador</span>
        </span>
        <Link to="/gestao/configuracoes" className="gst-mode__link">
          Configurar
        </Link>
      </div>
    )
  }

  if (conexao.modo === 'supabase') {
    if (!status && carregando) {
      return (
        <div className="gst-mode" role="status">
          <span className="gst-spin gst-spin--btn" aria-hidden />
          <span>Conectando ao banco na nuvem…</span>
        </div>
      )
    }
    if (status && !status.conectado) {
      return (
        <div className="gst-mode gst-mode--erro" role="alert">
          <Cloud size={15} aria-hidden />
          <span>
            <strong>
              {/sem acesso/i.test(status.titulo) ? 'Sem acesso ao banco na nuvem' : 'Sem conexão com o banco na nuvem'}
            </strong>
            <span className="gst-mode__sep"> · </span>
            <span className="gst-mode__desc">{status.descricao}</span>
          </span>
          <button type="button" className="gst-mode__link" onClick={recarregar} disabled={carregando}>
            <RotateCcw size={13} aria-hidden /> {carregando ? 'Verificando…' : 'Tentar de novo'}
          </button>
        </div>
      )
    }
    return (
      <div className="gst-mode gst-mode--crm" role="status">
        <span className="gst-mode__dot" aria-hidden />
        <span>
          <strong>Conectado ao banco na nuvem</strong>
          {hostSupabase() && (
            <>
              <span className="gst-mode__sep"> · </span>
              <span className="gst-mode__desc">{hostSupabase()}</span>
            </>
          )}
        </span>
      </div>
    )
  }

  if (!status && carregando) {
    return (
      <div className="gst-mode" role="status">
        <span className="gst-spin gst-spin--btn" aria-hidden />
        <span>Conectando ao CRM local…</span>
      </div>
    )
  }

  if (status && !status.conectado) {
    return (
      <div className="gst-mode gst-mode--erro" role="alert">
        <Database size={15} aria-hidden />
        <span>
          <strong>Sem conexão com o CRM</strong>
          <span className="gst-mode__sep"> · </span>
          <span className="gst-mode__desc">{status.descricao}</span>
        </span>
        <button type="button" className="gst-mode__link" onClick={recarregar} disabled={carregando}>
          <RotateCcw size={13} aria-hidden /> {carregando ? 'Verificando…' : 'Tentar de novo'}
        </button>
        <Link to="/gestao/configuracoes" className="gst-mode__link">
          Configurar
        </Link>
      </div>
    )
  }

  return (
    <div className="gst-mode gst-mode--crm" role="status">
      <span className="gst-mode__dot" aria-hidden />
      <span>
        <strong>Conectado ao CRM local (TXT)</strong>
        <span className="gst-mode__sep"> · </span>
        <span className="gst-mode__desc">{status?.url ?? conexao.url}</span>
      </span>
    </div>
  )
}

function Navegacao({ onNavegar, conta }: { onNavegar?: () => void; conta?: ContaGestao }) {
  const [saindo, setSaindo] = useState(false)
  async function sair() {
    if (!conta) return
    setSaindo(true)
    try {
      await conta.sair()
    } finally {
      setSaindo(false)
    }
  }
  return (
    <nav className="gst-nav" aria-label="Gestão">
      <ul>
        {NAV.map(({ rotulo, to, icone: Icone, exato }) => (
          <li key={to}>
            <NavLink
              to={to}
              end={exato}
              className={({ isActive }) => cx('gst-nav__link', isActive && 'is-active')}
              onClick={onNavegar}
            >
              <Icone size={17} aria-hidden />
              <span>{rotulo}</span>
            </NavLink>
          </li>
        ))}
      </ul>
      <div className="gst-nav__foot">
        <Link to="/" className="gst-nav__link gst-nav__link--loja" onClick={onNavegar}>
          <ArrowUpRight size={17} aria-hidden />
          <span>Ver loja</span>
        </Link>
        {conta && (
          <div className="gst-nav__conta">
            {conta.email && (
              <span className="gst-nav__email" title={conta.email}>
                {conta.email}
              </span>
            )}
            <button
              type="button"
              className="gst-nav__link gst-nav__link--sair"
              onClick={() => void sair()}
              disabled={saindo}
              aria-busy={saindo || undefined}
            >
              {saindo ? <span className="gst-spin gst-spin--btn" aria-hidden /> : <LogOut size={17} aria-hidden />}
              <span>Sair</span>
            </button>
          </div>
        )}
      </div>
    </nav>
  )
}

/**
 * Gestão: no modo banco na nuvem exige login de administrador antes de mostrar a casca;
 * nos outros modos (demonstração local, CRM) mostra a casca direto, como sempre.
 */
export default function GestaoLayout({ children }: { children: ReactNode }) {
  const { conexao } = useGestao()
  const auth = useAuthGestao()

  if (conexao.modo !== 'supabase') return <CascaGestao>{children}</CascaGestao>

  const { estado } = auth
  if (estado.sessao && estado.admin) {
    return <CascaGestao conta={{ email: estado.email, sair: auth.sair }}>{children}</CascaGestao>
  }
  if (auth.carregando) return <VerificandoAcesso />
  if (auth.erro) return <ErroAcesso mensagem={auth.erro} onTentar={auth.recarregar} />
  if (!estado.sessao) return <LoginGestao onEntrar={auth.entrar} />
  return <SemPermissao email={estado.email} onSair={auth.sair} />
}

/**
 * Casca da gestão: barra lateral (gaveta em telas ≤ 900 px), topo com o selo do modo,
 * skip link, landmarks e foco no conteúdo a cada troca de página.
 */
function CascaGestao({ children, conta }: { children: ReactNode; conta?: ContaGestao }) {
  const { pathname } = useLocation()
  const [gaveta, setGaveta] = useState(false)
  const botaoMenu = useRef<HTMLButtonElement>(null)
  const painel = useRef<HTMLDivElement>(null)
  const main = useRef<HTMLElement>(null)
  const primeira = useRef(true)

  useDocumentTitle(tituloDaRota(pathname))

  // A gestão não deve ser indexada por buscadores.
  useSemIndexacao()

  // Troca de página: volta ao topo, fecha a gaveta e leva o foco ao conteúdo (não no 1º render).
  useLayoutEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior })
    setGaveta(false)
    if (primeira.current) {
      primeira.current = false
      return
    }
    main.current?.focus({ preventScroll: true })
  }, [pathname])

  // Gaveta aberta: Esc fecha, foco vai para o primeiro link e volta ao botão ao fechar.
  useEffect(() => {
    if (!gaveta) return
    const anterior = botaoMenu.current
    painel.current?.querySelector<HTMLElement>('a, button')?.focus()
    document.documentElement.classList.add('is-locked')
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setGaveta(false)
        return
      }
      // foco preso na gaveta enquanto ela estiver aberta
      const el = painel.current
      if (e.key !== 'Tab' || !el) return
      const itens = Array.from(el.querySelectorAll<HTMLElement>('a[href], button:not([disabled])'))
      if (!itens.length) return
      const primeiro = itens[0]
      const ultimo = itens[itens.length - 1]
      if (e.shiftKey && (document.activeElement === primeiro || !el.contains(document.activeElement))) {
        e.preventDefault()
        ultimo.focus()
      } else if (!e.shiftKey && (document.activeElement === ultimo || !el.contains(document.activeElement))) {
        e.preventDefault()
        primeiro.focus()
      }
    }
    // Em telas largas a gaveta não existe: fecha se a janela crescer.
    const mq = window.matchMedia('(min-width: 901px)')
    const onMq = () => mq.matches && setGaveta(false)
    window.addEventListener('keydown', onKey)
    mq.addEventListener('change', onMq)
    return () => {
      window.removeEventListener('keydown', onKey)
      mq.removeEventListener('change', onMq)
      document.documentElement.classList.remove('is-locked')
      // navegou pela gaveta: o foco já foi para o conteúdo (efeito da troca de rota)
      if (!main.current?.contains(document.activeElement)) anterior?.focus({ preventScroll: true })
    }
  }, [gaveta])

  return (
    <div className="gst">
      <a href="#gst-main" className="skip-link">
        Pular para o conteúdo
      </a>

      <div
        ref={painel}
        id="gst-sidebar"
        className={cx('gst-side', gaveta && 'is-open')}
        aria-label={gaveta ? 'Menu da gestão' : undefined}
        role={gaveta ? 'dialog' : undefined}
        aria-modal={gaveta || undefined}
      >
        <div className="gst-side__brand">
          <Link to="/gestao" className="gst-brand" aria-label="Gestão ROSNER, ir para o Dashboard">
            <Logo variant="compact" asLink={false} />
            <span className="gst-brand__tag">Gestão</span>
          </Link>
          <button
            type="button"
            className="gst-btn gst-btn--fantasma gst-btn--icone gst-side__close"
            onClick={() => setGaveta(false)}
            aria-label="Fechar menu"
          >
            <X size={18} aria-hidden />
          </button>
        </div>
        <Navegacao onNavegar={() => setGaveta(false)} conta={conta} />
      </div>
      {gaveta && <div className="gst-backdrop" onClick={() => setGaveta(false)} aria-hidden />}

      <div className="gst-shell">
        <header className="gst-top">
          <button
            ref={botaoMenu}
            type="button"
            className="gst-btn gst-btn--fantasma gst-btn--icone gst-top__menu"
            onClick={() => setGaveta(true)}
            aria-label="Abrir menu"
            aria-expanded={gaveta}
            aria-controls="gst-sidebar"
          >
            <Menu size={20} aria-hidden />
          </button>
          <Link to="/gestao" className="gst-top__brand" aria-label="Gestão ROSNER, ir para o Dashboard">
            <Logo variant="compact" asLink={false} />
          </Link>
          <SeloModo />
        </header>

        <main id="gst-main" ref={main} className="gst-main" tabIndex={-1}>
          {children}
        </main>
      </div>

      <ToastNotifications />
    </div>
  )
}
