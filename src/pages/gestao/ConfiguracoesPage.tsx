import {
  CheckCircle2,
  Cloud,
  Database,
  Eye,
  EyeOff,
  FlaskConical,
  PlugZap,
  Save,
  ShieldCheck,
  Trash2,
  UploadCloud,
  Wand2,
  XCircle,
} from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import {
  Botao,
  Campo,
  Card,
  ConfirmModal,
  ErroBox,
  Interruptor,
  PageHeader,
  Spinner,
  StatusBadge,
} from '@/components/gestao/ui'
import { useToast } from '@/context/ToastContext'
import {
  supabaseConfigurado,
  testarCrm,
  URL_CRM_PADRAO,
  type ModoFonte,
  type ResultadoPublicacao,
} from '@/gestao/data'
import { mensagemErro, useDadosGestao, useGestao } from '@/gestao/data/GestaoContext'
import { formatarDataHoraBR } from '@/gestao/data/format'
import { cx } from '@/utils/format'

type ResultadoTeste = { ok: boolean; produtos?: number; erro?: string }

/* ───────────── Fonte de dados ───────────── */

function FonteDados() {
  const { conexao, trocarConexao } = useGestao()
  const { show } = useToast()
  const { dados: status, carregando: carregandoStatus } = useDadosGestao((f) => f.status())

  const [modo, setModo] = useState<ModoFonte>(conexao.modo)
  const [url, setUrl] = useState(conexao.modo === 'crm' ? conexao.url : URL_CRM_PADRAO)
  const [token, setToken] = useState(conexao.modo === 'crm' ? conexao.token : '')
  const [mostrarToken, setMostrarToken] = useState(false)
  const [testando, setTestando] = useState(false)
  const [teste, setTeste] = useState<ResultadoTeste | null>(null)

  // Conexão trocada em outra aba/tela: o formulário acompanha.
  useEffect(() => {
    setModo(conexao.modo)
    if (conexao.modo === 'crm') {
      setUrl(conexao.url)
      setToken(conexao.token)
    }
    setTeste(null)
  }, [conexao])

  const mudou =
    modo !== conexao.modo ||
    (modo === 'crm' && conexao.modo === 'crm' && (url.trim() !== conexao.url || token.trim() !== conexao.token))

  async function testar(): Promise<ResultadoTeste> {
    setTestando(true)
    setTeste(null)
    try {
      const r = await testarCrm(url.trim(), token.trim())
      setTeste(r)
      return r
    } catch (e) {
      const r = { ok: false, erro: mensagemErro(e) }
      setTeste(r)
      return r
    } finally {
      setTestando(false)
    }
  }

  function aplicar() {
    if (modo === 'local') {
      trocarConexao({ modo: 'local' })
      show({ title: 'Modo demonstração ativado', message: 'Os dados agora ficam apenas neste navegador.', tone: 'info' })
    } else if (modo === 'supabase') {
      trocarConexao({ modo: 'supabase' })
      show({ title: 'Banco na nuvem ativado', message: 'A gestão e a vitrine agora usam o banco na nuvem.' })
    } else {
      trocarConexao({ modo: 'crm', url: url.trim() || URL_CRM_PADRAO, token: token.trim() })
      show({ title: 'Conectado ao CRM local', message: url.trim() || URL_CRM_PADRAO })
    }
  }

  async function salvar(e: FormEvent) {
    e.preventDefault()
    if (modo === 'local' || modo === 'supabase') return aplicar()
    const r = await testar()
    if (r.ok) aplicar()
  }

  const salvarMesmoAssim = () => {
    aplicar()
    show({ title: 'Configuração salva sem teste', message: 'A gestão mostrará o erro de conexão até o CRM responder.', tone: 'info' })
  }

  return (
    <Card
      titulo="Fonte de dados"
      subtitulo="De onde a gestão e a vitrine deste navegador leem produtos, vendas e clientes."
    >
      {status && (
        <p className={cx('gst-status-line', status.conectado ? 'is-ok' : 'is-erro')} role="status">
          {status.conectado ? <CheckCircle2 size={16} aria-hidden /> : <XCircle size={16} aria-hidden />}
          <span>
            <strong>Agora: {status.titulo}.</strong> {status.descricao}
          </span>
        </p>
      )}
      {!status && carregandoStatus && <Spinner inline rotulo="Verificando a conexão atual…" />}

      <form onSubmit={salvar} noValidate>
        <fieldset className="gst-choice-group">
          <legend className="gst-label">Usar</legend>
          <div className="gst-choices">
            <label className={cx('gst-choice', modo === 'local' && 'is-selected')}>
              <input type="radio" name="modo" value="local" checked={modo === 'local'} onChange={() => setModo('local')} />
              <FlaskConical size={18} aria-hidden className="gst-choice__icon" />
              <span>
                <strong>Demonstração local</strong>
                <span className="gst-choice__desc">
                  Catálogo publicado + produtos demonstrativos. Edições, vendas e clientes ficam salvos só neste navegador.
                  Sem login e sem servidor.
                </span>
              </span>
            </label>
            <label className={cx('gst-choice', modo === 'crm' && 'is-selected')}>
              <input type="radio" name="modo" value="crm" checked={modo === 'crm'} onChange={() => setModo('crm')} />
              <Database size={18} aria-hidden className="gst-choice__icon" />
              <span>
                <strong>CRM local (TXT)</strong>
                <span className="gst-choice__desc">
                  Usa o CRM que roda neste computador (pasta C:\CRM_ECOMMERCE). Os dados ficam nos arquivos TXT do CRM.
                </span>
              </span>
            </label>
            {supabaseConfigurado && (
              <label className={cx('gst-choice', modo === 'supabase' && 'is-selected')}>
                <input
                  type="radio"
                  name="modo"
                  value="supabase"
                  checked={modo === 'supabase'}
                  onChange={() => setModo('supabase')}
                />
                <Cloud size={18} aria-hidden className="gst-choice__icon" />
                <span>
                  <strong>Banco na nuvem (Supabase)</strong>
                  <span className="gst-choice__desc">
                    Produtos, vendas e clientes ficam no banco online da loja e valem para todos os visitantes, em
                    qualquer computador. Exige login de administrador.
                  </span>
                </span>
              </label>
            )}
          </div>
        </fieldset>

        {modo === 'crm' && (
          <div className="gst-crm-config">
            <div className="gst-grid">
              <Campo
                rotulo="Endereço do CRM"
                id="cfg-url"
                value={url}
                onChange={(e) => {
                  setUrl(e.target.value)
                  setTeste(null)
                }}
                placeholder={URL_CRM_PADRAO}
                inputMode="url"
                autoComplete="off"
                spellCheck={false}
                dica={`Padrão: ${URL_CRM_PADRAO}`}
              />
              <Campo
                rotulo="Código de acesso"
                obrigatorio
                dica="Fica salvo apenas neste navegador."
              >
                <div className="gst-input-group">
                  <input
                    id="cfg-token"
                    className="gst-input"
                    type={mostrarToken ? 'text' : 'password'}
                    value={token}
                    onChange={(e) => {
                      setToken(e.target.value)
                      setTeste(null)
                    }}
                    autoComplete="off"
                    spellCheck={false}
                  />
                  <button
                    type="button"
                    className="gst-btn gst-btn--fantasma gst-btn--icone"
                    onClick={() => setMostrarToken((v) => !v)}
                    aria-label={mostrarToken ? 'Ocultar código' : 'Mostrar código'}
                    aria-pressed={mostrarToken}
                  >
                    {mostrarToken ? <EyeOff size={16} aria-hidden /> : <Eye size={16} aria-hidden />}
                  </button>
                </div>
              </Campo>
            </div>

            <div className="gst-help">
              <p>
                <strong>Onde encontrar o código de acesso:</strong>
              </p>
              <ol>
                <li>
                  Abra <code>C:\CRM_ECOMMERCE\INICIAR_SERVIDOR.bat</code>. Na janela preta que abrir, procure a linha{' '}
                  <em>“Código de acesso para a Gestão do site”</em> — o código está logo abaixo.
                </li>
                <li>
                  Ou abra o painel do CRM em{' '}
                  <a href={URL_CRM_PADRAO} target="_blank" rel="noopener noreferrer">
                    {URL_CRM_PADRAO}
                  </a>
                  : o código aparece no topo, no quadro <em>“Código de acesso para a Gestão do site”</em>, com o botão
                  Copiar.
                </li>
                <li>Cole aqui, clique em “Testar conexão” e depois em “Salvar e conectar”.</li>
              </ol>
              <p className="gst-muted">
                O código fica no arquivo <code>C:\CRM_ECOMMERCE\token_acesso.txt</code>. Para gerar um novo, feche o
                servidor, apague esse arquivo e abra o INICIAR_SERVIDOR.bat de novo (depois atualize o código aqui).
                A janela do INICIAR_SERVIDOR.bat precisa ficar aberta enquanto você usa a gestão. No site publicado, o
                navegador pode pedir permissão para acessar a rede local — permita.
              </p>
            </div>

            {teste && (
              <div className={cx('gst-test', teste.ok ? 'is-ok' : 'is-erro')} role={teste.ok ? 'status' : 'alert'}>
                {teste.ok ? <CheckCircle2 size={16} aria-hidden /> : <XCircle size={16} aria-hidden />}
                <span>
                  {teste.ok
                    ? `Conexão OK${typeof teste.produtos === 'number' ? ` — ${teste.produtos} produto(s) no CRM` : ''}.`
                    : teste.erro || 'Não foi possível conectar.'}
                </span>
                {!teste.ok && (
                  <button type="button" className="gst-link-btn" onClick={salvarMesmoAssim}>
                    Salvar mesmo assim
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        <div className="gst-actions-row">
          {modo === 'crm' && (
            <Botao
              variante="secundario"
              icone={<PlugZap size={15} aria-hidden />}
              onClick={() => void testar()}
              carregando={testando}
            >
              Testar conexão
            </Botao>
          )}
          <Botao
            type="submit"
            variante="primario"
            icone={<Save size={15} aria-hidden />}
            disabled={!mudou || testando}
          >
            {modo === 'crm' ? 'Salvar e conectar' : modo === 'supabase' ? 'Usar banco na nuvem' : 'Usar demonstração local'}
          </Botao>
          {!mudou && (
            <span className="gst-muted gst-small">
              {conexao.modo === 'crm'
                ? 'Esta é a conexão atual.'
                : conexao.modo === 'supabase'
                  ? 'Este navegador já usa o banco na nuvem.'
                  : 'Este navegador já está no modo demonstração.'}
            </span>
          )}
        </div>
      </form>
    </Card>
  )
}

/* ───────────── Vitrine ───────────── */

function Vitrine() {
  const { fonte, alterou } = useGestao()
  const { show } = useToast()
  const { dados, erro, carregando, recarregar } = useDadosGestao((f) => f.obterConfiguracoes())
  const [mostrarDemos, setMostrarDemos] = useState(true)
  const [minimo, setMinimo] = useState('5')
  const [erroMinimo, setErroMinimo] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    if (!dados) return
    setMostrarDemos(dados.mostrarDemonstrativos)
    setMinimo(String(dados.estoqueMinimo))
  }, [dados])

  const mudou = !!dados && (mostrarDemos !== dados.mostrarDemonstrativos || minimo !== String(dados.estoqueMinimo))

  async function salvar(e: FormEvent) {
    e.preventDefault()
    const n = Number(minimo)
    if (!/^\d+$/.test(minimo) || n > 9999) {
      setErroMinimo('Use um número inteiro de 0 a 9999.')
      document.getElementById('cfg-minimo')?.focus()
      return
    }
    setErroMinimo(null)
    setSalvando(true)
    try {
      await fonte.salvarConfiguracoes({ mostrarDemonstrativos: mostrarDemos, estoqueMinimo: n })
      alterou()
      show({ title: 'Configurações salvas', message: 'A vitrine já foi atualizada.' })
    } catch (err) {
      show({ title: 'Não foi possível salvar', message: mensagemErro(err), tone: 'error' })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Card titulo="Vitrine e estoque">
      {erro && !dados && <ErroBox mensagem={erro} onTentar={recarregar} />}
      {!dados && carregando && <Spinner inline />}
      {dados && (
        <form onSubmit={salvar} noValidate>
          <div className="gst-switches">
            <Interruptor
              rotulo="Exibir produtos demonstrativos"
              descricao="Mostra os produtos de exemplo da ROSNER junto dos cadastrados. Desligue quando o catálogo real estiver completo."
              checked={mostrarDemos}
              onChange={setMostrarDemos}
              disabled={salvando}
            />
          </div>
          <div className="gst-grid gst-mt">
            <Campo
              rotulo="Estoque mínimo (alerta)"
              id="cfg-minimo"
              inputMode="numeric"
              value={minimo}
              onChange={(e) => {
                setMinimo(e.target.value.replace(/[^\d]/g, ''))
                setErroMinimo(null)
              }}
              erro={erroMinimo}
              dica="Produtos com estoque igual ou abaixo deste número aparecem como “estoque baixo”."
              disabled={salvando}
            />
          </div>
          <div className="gst-actions-row">
            <Botao type="submit" variante="primario" icone={<Save size={15} aria-hidden />} carregando={salvando} disabled={!mudou}>
              Salvar
            </Botao>
            {fonte.modo === 'local' && <span className="gst-muted gst-small">No modo demonstração vale só para este navegador.</span>}
            {fonte.modo === 'supabase' && (
              <span className="gst-muted gst-small">No banco na nuvem vale para todos os visitantes da loja.</span>
            )}
          </div>
        </form>
      )}
    </Card>
  )
}

/* ───────────── Publicação (só CRM) ───────────── */

function Publicacao() {
  const { fonte, alterou } = useGestao()
  const { show } = useToast()
  const { dados: status, recarregar } = useDadosGestao((f) => f.status())
  const [publicando, setPublicando] = useState(false)
  const [resultado, setResultado] = useState<ResultadoPublicacao | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  const disponivel = fonte.modo === 'crm' && !!fonte.publicarCatalogo

  async function publicar() {
    if (!fonte.publicarCatalogo) return
    setPublicando(true)
    setErro(null)
    setResultado(null)
    try {
      const r = await fonte.publicarCatalogo()
      setResultado(r)
      alterou()
      recarregar()
      show({ title: 'Catálogo gerado', message: `${r.produtos} produto(s) e ${r.imagens} imagem(ns).` })
    } catch (e) {
      setErro(mensagemErro(e))
    } finally {
      setPublicando(false)
    }
  }

  return (
    <Card
      titulo="Publicação no site"
      subtitulo={
        fonte.modo === 'supabase'
          ? 'No banco na nuvem, a vitrine lê os produtos ATIVOS direto do banco. Clientes e vendas nunca aparecem no site.'
          : 'Leva os produtos ATIVOS do CRM para o site publicado no GitHub Pages. Clientes e vendas nunca são publicados.'
      }
    >
      {fonte.modo === 'supabase' ? (
        <p className="gst-muted">
          Não é preciso publicar: no modo <strong>banco na nuvem</strong>, produtos, preços, estoque, imagens e a opção
          de produtos demonstrativos alterados aqui aparecem na hora para todos os visitantes da loja.
        </p>
      ) : !disponivel ? (
        <p className="gst-muted">
          Disponível somente no modo <strong>CRM local (TXT)</strong>. No modo demonstração, o site mostra o último
          catálogo publicado
          {status?.ultimaPublicacao ? ` (gerado em ${formatarDataHoraBR(status.ultimaPublicacao)})` : ''}.
        </p>
      ) : (
        <>
          <p>
            Última publicação:{' '}
            <strong>{status?.ultimaPublicacao ? formatarDataHoraBR(status.ultimaPublicacao) : 'nunca'}</strong>
          </p>
          <ol className="gst-steps">
            <li>
              Clique em <strong>Publicar catálogo no site</strong>: o CRM gera <code>public\catalogo\catalogo.json</code> e
              copia as imagens dos produtos ativos para a pasta do site.
            </li>
            <li>
              Depois execute <code>PUBLICAR_SITE.bat</code> na pasta <code>C:\CRM_ECOMMERCE</code> para enviar ao GitHub.
              O site é atualizado em alguns minutos.
            </li>
          </ol>
          {status && !status.conectado && <ErroBox mensagem={status.descricao} onTentar={recarregar} />}
          {erro && <ErroBox mensagem={erro} />}
          {resultado && (
            <div className="gst-test is-ok" role="status">
              <CheckCircle2 size={16} aria-hidden />
              <span>
                Catálogo gerado em {formatarDataHoraBR(resultado.geradoEm)}: {resultado.produtos} produto(s),{' '}
                {resultado.imagens} imagem(ns). Arquivo: <code>{resultado.arquivo}</code>.
                <br />
                {!!resultado.avisos?.length && (
                  <>
                    Avisos do CRM:
                    <ul>
                      {resultado.avisos.map((aviso) => (
                        <li key={aviso}>{aviso}</li>
                      ))}
                    </ul>
                  </>
                )}
                <strong>
                  Agora execute PUBLICAR_SITE.bat na pasta C:\CRM_ECOMMERCE para enviar ao GitHub.
                </strong>
              </span>
            </div>
          )}
          <div className="gst-actions-row">
            <Botao
              variante="primario"
              icone={<UploadCloud size={15} aria-hidden />}
              onClick={publicar}
              carregando={publicando}
              disabled={!!status && (!status.conectado || !status.podePublicar)}
            >
              Publicar catálogo no site
            </Botao>
            {status?.conectado && !status.podePublicar && (
              <span className="gst-muted gst-small">Esta versão do CRM não oferece publicação. Atualize o servidor.js.</span>
            )}
          </div>
        </>
      )}
    </Card>
  )
}

/* ───────────── Dados de demonstração (só local) ───────────── */

function DadosDemonstracao() {
  const { fonte, alterou } = useGestao()
  const { show } = useToast()
  const [gerando, setGerando] = useState(false)
  const [confirmarLimpar, setConfirmarLimpar] = useState(false)
  const [limpando, setLimpando] = useState(false)

  if (fonte.modo !== 'local') return null

  async function gerar() {
    if (!fonte.gerarDadosExemplo) return
    setGerando(true)
    try {
      const r = await fonte.gerarDadosExemplo()
      alterou()
      show({
        title: 'Dados de exemplo gerados',
        message: `${r.vendas} vendas e ${r.clientes} clientes fictícios (marcados como “Dado de exemplo”).`,
      })
    } catch (e) {
      show({ title: 'Não foi possível gerar', message: mensagemErro(e), tone: 'error' })
    } finally {
      setGerando(false)
    }
  }

  async function limpar() {
    if (!fonte.limparDadosLocais) return
    setLimpando(true)
    try {
      await fonte.limparDadosLocais()
      alterou()
      setConfirmarLimpar(false)
      show({ title: 'Dados locais apagados', message: 'A demonstração voltou ao estado original.', tone: 'info' })
    } catch (e) {
      show({ title: 'Não foi possível apagar', message: mensagemErro(e), tone: 'error' })
    } finally {
      setLimpando(false)
    }
  }

  return (
    <Card titulo="Dados de demonstração" subtitulo="Somente no modo demonstração local.">
      <p>
        Gere vendas e clientes fictícios (últimos 180 dias) para ver o dashboard funcionando. Eles não baixam o estoque e
        ficam marcados como <em>“Dado de exemplo”</em>.
      </p>
      <div className="gst-actions-row">
        <Botao
          variante="secundario"
          icone={<Wand2 size={15} aria-hidden />}
          onClick={gerar}
          carregando={gerando}
          disabled={!fonte.gerarDadosExemplo}
        >
          Gerar dados de exemplo
        </Botao>
        <Botao
          variante="perigo"
          icone={<Trash2 size={15} aria-hidden />}
          onClick={() => setConfirmarLimpar(true)}
          disabled={!fonte.limparDadosLocais}
        >
          Apagar dados locais
        </Botao>
      </div>

      <ConfirmModal
        aberto={confirmarLimpar}
        titulo="Apagar dados locais?"
        perigo
        rotuloConfirmar="Apagar tudo"
        ocupado={limpando}
        onFechar={() => setConfirmarLimpar(false)}
        onConfirmar={limpar}
        mensagem={
          <>
            <p>
              Serão apagados deste navegador: produtos criados ou alterados, clientes, vendas e configurações da
              demonstração. O catálogo publicado e os produtos demonstrativos voltam ao original.
            </p>
            <p>
              <strong>Esta ação não pode ser desfeita.</strong> Nada é apagado do CRM nem do site publicado.
            </p>
          </>
        }
      />
    </Card>
  )
}

/* ───────────── Segurança ───────────── */

function Seguranca() {
  const { conexao } = useGestao()
  return (
    <Card titulo="Segurança e acesso">
      <ul className="gst-security">
        <li>
          <StatusBadge tom={conexao.modo === 'local' ? 'ouro' : 'neutro'}>Demonstração local</StatusBadge>
          <span>
            Não há login: qualquer pessoa que abrir esta página neste navegador vê e altera os dados da demonstração.
            Os dados ficam só neste navegador (localStorage) e nada é enviado a servidores.
          </span>
        </li>
        <li>
          <StatusBadge tom={conexao.modo === 'crm' ? 'ouro' : 'neutro'}>CRM local (TXT)</StatusBadge>
          <span>
            O CRM só aceita conexões deste computador, e leituras e gravações feitas pelo site exigem o código de acesso.
            Quem não tem o código não consegue ler clientes e vendas nem alterar nada. O código fica salvo apenas neste
            navegador; não o compartilhe.
          </span>
        </li>
        {supabaseConfigurado ? (
          <li>
            <StatusBadge tom={conexao.modo === 'supabase' ? 'ouro' : 'neutro'}>Banco na nuvem</StatusBadge>
            <span>
              A gestão exige login com e-mail e senha (Supabase Auth), e só contas marcadas como administrador no banco
              leem clientes e vendas ou alteram dados. Visitantes da loja só leem produtos ativos e registram pedidos
              pelo checkout. A chave usada pelo site é pública e não dá acesso aos dados protegidos.
            </span>
          </li>
        ) : (
          <li>
            <StatusBadge tom="info">Planejado</StatusBadge>
            <span>
              Login com usuário e senha (Supabase Auth) e banco de dados online estão planejados para uma próxima etapa;
              ainda não estão ativos.
            </span>
          </li>
        )}
      </ul>
      <p className="gst-muted gst-small gst-mt">
        <ShieldCheck size={13} aria-hidden className="gst-inline-icon" /> O catálogo publicado no GitHub contém somente
        produtos ativos — nunca clientes, vendas ou o código de acesso.
      </p>
    </Card>
  )
}

export default function ConfiguracoesPage() {
  return (
    <>
      <PageHeader titulo="Configurações" subtitulo="Fonte de dados, vitrine, publicação e segurança da gestão." />
      <div className="gst-stack-lg">
        <FonteDados />
        <Vitrine />
        <Publicacao />
        <DadosDemonstracao />
        <Seguranca />
      </div>
    </>
  )
}
