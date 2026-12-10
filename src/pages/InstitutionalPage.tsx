import { useReducedMotionConfig } from 'framer-motion'
import { useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { SITE } from '@/config/site'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { cx, pad } from '@/utils/format'
import '@/styles/institutional.css'

/** Bloco de conteúdo de uma seção: parágrafo, subtítulo, lista ou cartão com os dados da loja. */
type InstBlock =
  | { kind: 'p'; text: string }
  | { kind: 'h'; text: string }
  | { kind: 'ul'; items: string[] }
  | { kind: 'contact' }

interface InstSection {
  id: string
  index: string
  title: string
  /** Parte do título destacada em dourado (itálico). */
  accent: string
  blocks: InstBlock[]
  /** Data da última atualização (exibida ao fim da seção). */
  updated?: string
}

const p = (text: string): InstBlock => ({ kind: 'p', text })
const h = (text: string): InstBlock => ({ kind: 'h', text })
const ul = (...items: string[]): InstBlock => ({ kind: 'ul', items })
const CONTACT: InstBlock = { kind: 'contact' }

const { contact: C, social: S } = SITE
const WHATSAPP_URL = `https://wa.me/${S.whatsappDigits}`
const UPDATED = 'dezembro de 2026'

const SECTIONS: InstSection[] = [
  {
    id: 'sobre',
    index: 'Sobre a ROSNER',
    title: 'Sobre a',
    accent: 'ROSNER',
    blocks: [
      p(
        'A ROSNER é streetwear premium com essência urbana. Uma curadoria exclusiva de roupas de primeira linha, acessórios, correntes, óculos, relógios e perfumes árabes das marcas mais desejadas do mundo.',
      ),
      p(
        'Mais do que estilo, acreditamos em atitude, autenticidade e personalidade. Cada detalhe representa uma forma de expressão para quem não segue tendências, mas constrói sua própria identidade.',
      ),
    ],
  },
  {
    id: 'trocas',
    index: 'Trocas e devoluções',
    title: 'Trocas e',
    accent: 'devoluções',
    updated: UPDATED,
    blocks: [
      h('Prazo e condições'),
      p(
        `Você pode pedir a troca ou a devolução em até ${SITE.exchangeDays} dias corridos a partir do recebimento do produto. Para isso, a peça precisa estar:`,
      ),
      ul('sem marcas de uso;', 'sem avarias.'),
      p('Essas condições valem para trocas por tamanho, cor ou gosto e não limitam o direito de arrependimento descrito abaixo.'),
      h('Troca por outro produto'),
      p(
        'Na troca por um produto de valor maior, você paga só a diferença. Se o novo produto custar menos, a diferença vira um vale-presente para a próxima compra.',
      ),
      h('Direito de arrependimento'),
      p(
        'Nas compras feitas pelo site, você pode desistir da compra em até 7 dias corridos a contar do recebimento, sem precisar justificar, conforme o art. 49 do Código de Defesa do Consumidor (Lei 8.078/1990). Nesse caso, você escolhe entre o reembolso do valor pago ou a troca por outro produto ou vale-compra.',
      ),
      h('Produto com defeito'),
      p(
        'Se o produto apresentar defeito, você pode reclamar nos prazos do art. 26 do CDC: 30 dias para produtos não duráveis (como perfumes) e 90 dias para produtos duráveis (como relógios e óculos). O prazo conta a partir da entrega ou, no caso de defeito oculto, a partir do momento em que ele aparecer.',
      ),
      p(
        'Depois da análise, o problema é resolvido em até 30 dias com reparo ou troca do produto. Se isso não for possível, você pode escolher entre as alternativas do art. 18 do CDC: outro produto, devolução do valor ou abatimento no preço.',
      ),
      h('Como solicitar'),
      ul(
        `Fale com a gente pelo WhatsApp ${S.whatsapp} ou pelo e-mail ${C.email}.`,
        'Informe o número do pedido, o produto e o motivo da troca ou devolução.',
        'Nossa equipe orienta como entregar a peça de volta.',
      ),
      h('Reembolso'),
      p(
        'O reembolso é feito pela mesma forma de pagamento usada na compra. Nos casos de arrependimento, você também pode optar pela troca por outro produto ou por um vale-compra.',
      ),
    ],
  },
  {
    id: 'privacidade',
    index: 'Política de privacidade',
    title: 'Política de',
    accent: 'privacidade',
    updated: UPDATED,
    blocks: [
      p(
        `Esta política explica como a ${C.legalName} trata os seus dados pessoais, de acordo com a Lei Geral de Proteção de Dados Pessoais (LGPD, Lei 13.709/2018).`,
      ),
      h('Controlador dos dados'),
      p(`O controlador é a ${C.legalName}. Canal de privacidade: e-mail ${C.email}.`),
      CONTACT,
      h('Dados que coletamos'),
      p('Quando você faz um pedido no site, coletamos:'),
      ul(
        'nome;',
        'e-mail;',
        'telefone;',
        'endereço (CEP, rua, número, bairro e complemento), somente quando há entrega;',
        'itens do pedido, com tamanhos, cores, quantidades e valores;',
        'forma de pagamento e forma de recebimento escolhidas (entrega ou retirada).',
      ),
      p('O site não pede nem armazena dados de cartão. O pagamento é combinado no atendimento.'),
      h('Para que usamos e com qual base legal'),
      ul(
        'Registrar e atender o seu pedido, confirmar pagamento, entrega ou retirada: execução de contrato (art. 7º, V, da LGPD).',
        'Emitir documentos fiscais e guardar registros exigidos por lei: cumprimento de obrigação legal (art. 7º, II).',
        'Melhorar o atendimento, prevenir fraudes e manter o site seguro: legítimo interesse (art. 7º, IX), sempre respeitando os seus direitos.',
      ),
      h('Com quem compartilhamos'),
      ul(
        'Provedores de hospedagem do site e de banco de dados na nuvem, que armazenam as informações do pedido.',
        'WhatsApp (Meta), usado no atendimento: ao finalizar, o resumo do pedido é enviado ao WhatsApp da loja.',
        'Autoridades públicas, quando houver obrigação legal ou ordem judicial.',
      ),
      p('Não vendemos nem alugamos os seus dados.'),
      h('Armazenamento no seu navegador'),
      p(
        'A sacola, os favoritos e o resumo do último pedido ficam salvos no armazenamento local do seu navegador (localStorage), no seu próprio aparelho. O site não usa cookies de publicidade nem ferramentas de rastreamento de terceiros. Você pode apagar esses dados a qualquer momento limpando os dados do site nas configurações do navegador.',
      ),
      h('Por quanto tempo guardamos'),
      p(
        'Mantemos os dados do pedido pelo tempo necessário para atender você e cumprir obrigações legais e fiscais, ou para defesa em eventual processo. Depois disso, os dados são excluídos ou anonimizados.',
      ),
      h('Segurança'),
      p(
        'Usamos medidas técnicas e administrativas para proteger os seus dados, como conexão criptografada (HTTPS) e acesso restrito ao sistema da loja. Se ocorrer um incidente de segurança relevante, avisaremos você e a Autoridade Nacional de Proteção de Dados (ANPD), como determina a lei.',
      ),
      h('Seus direitos'),
      p('Pelo art. 18 da LGPD, você pode pedir a qualquer momento:'),
      ul(
        'confirmação de que tratamos os seus dados e acesso a eles;',
        'correção de dados incompletos, inexatos ou desatualizados;',
        'anonimização, bloqueio ou eliminação de dados desnecessários, excessivos ou tratados em desacordo com a lei;',
        'portabilidade dos dados a outro fornecedor;',
        'informação sobre com quem compartilhamos os seus dados;',
        'revogação do consentimento e eliminação dos dados tratados com base nele, quando for o caso.',
      ),
      p(
        `Para exercer esses direitos, envie um e-mail para ${C.email} com o seu nome e, se possível, o número do pedido. Respondemos no prazo da LGPD. Você também pode apresentar reclamação à ANPD.`,
      ),
      h('Atualizações desta política'),
      p(
        'Podemos atualizar esta política para acompanhar mudanças no site ou na lei. A versão em vigor fica sempre nesta página, com a data da última atualização.',
      ),
    ],
  },
  {
    id: 'termos',
    index: 'Termos de uso',
    title: 'Termos de',
    accent: 'uso',
    updated: UPDATED,
    blocks: [
      p(
        'Estes termos regulam o uso do site e as compras feitas por ele, de acordo com o Código de Defesa do Consumidor (CDC, Lei 8.078/1990), o Decreto 7.962/2013, que trata do comércio eletrônico, e o Marco Civil da Internet (Lei 12.965/2014). Ao usar o site, você concorda com estas condições.',
      ),
      h('Quem somos'),
      CONTACT,
      h('Uso do site'),
      p(
        'O site serve para conhecer os produtos e fazer pedidos. Não é permitido usá-lo para fins ilegais, tentar acessar áreas restritas, prejudicar o seu funcionamento ou copiar o conteúdo de forma automatizada.',
      ),
      h('Dados do pedido'),
      p(
        'Ao fazer um pedido, informe dados corretos e atualizados: nome, telefone, e-mail e, se houver entrega, endereço. Dados errados podem atrasar ou impedir o atendimento. O uso dos dados segue a nossa Política de privacidade.',
      ),
      h('Preços e disponibilidade'),
      ul(
        'Preços e condições valem enquanto estiverem publicados no site.',
        'O estoque está sujeito a confirmação no atendimento. Se um item não estiver disponível, avisamos e você pode escolher outro produto ou cancelar sem custo.',
        'Em caso de erro evidente de preço, como um valor muito abaixo do normal por falha de digitação ou de sistema, o pedido pode ser cancelado. Nesse caso, avisamos você e devolvemos qualquer valor pago.',
      ),
      h('Como funciona o pedido'),
      ul(
        'Você escolhe os produtos e finaliza o pedido no site.',
        'O resumo do pedido é enviado ao WhatsApp da loja.',
        'No atendimento, confirmamos com você o estoque, o valor final, a forma de pagamento e se será entrega ou retirada.',
        'O pedido é confirmado depois da confirmação do pagamento.',
      ),
      h('Pagamento'),
      p(
        'As formas de pagamento são combinadas no atendimento pelo WhatsApp. O site não processa pagamentos e não pede dados de cartão.',
      ),
      h('Entrega e retirada'),
      p(
        `Fazemos entregas em ${C.city}. Você também pode retirar o pedido na loja, no endereço acima, dentro do horário de atendimento. A entrega é feita somente em Imbituva - PR, sem custo, e a retirada na loja também não tem custo. O prazo é combinado no atendimento.`,
      ),
      h('Trocas e devoluções'),
      p(
        'As regras de troca, devolução, arrependimento e produto com defeito estão na seção Trocas e devoluções desta página.',
      ),
      h('Propriedade intelectual'),
      p(
        'Textos, fotos, logotipo, layout e demais conteúdos do site pertencem à ROSNER ou são usados com autorização, e não podem ser copiados sem permissão. As marcas dos produtos vendidos pertencem aos seus respectivos donos.',
      ),
      h('Limitação de responsabilidade'),
      p(
        'Trabalhamos para manter o site no ar e com informações corretas, mas podem ocorrer interrupções, falhas técnicas ou erros de digitação. Não respondemos por danos causados por mau uso do site, por falhas na conexão do usuário ou por sites de terceiros acessados por links. Esta limitação não afasta os direitos garantidos ao consumidor pelo CDC.',
      ),
      h('Alterações destes termos'),
      p(
        'Podemos alterar estes termos a qualquer momento. A versão em vigor fica nesta página, com a data da última atualização. Pedidos já feitos seguem os termos válidos na data da compra.',
      ),
      h('Foro'),
      p(
        'Fica eleito o foro da comarca de Imbituva - PR para resolver eventuais conflitos, ressalvado o direito do consumidor de propor a ação no foro do seu domicílio.',
      ),
    ],
  },
]

/** Cartão com a identificação do fornecedor (Decreto 7.962/2013, art. 2º) e os canais de contato. */
function StoreContact() {
  return (
    <dl className="inst__contact">
      <div>
        <dt>Loja</dt>
        <dd>{C.legalName}</dd>
      </div>
      <div>
        <dt>CNPJ</dt>
        <dd>{C.cnpj}</dd>
      </div>
      <div>
        <dt>Endereço</dt>
        <dd>
          <a href={C.mapsUrl} target="_blank" rel="noopener noreferrer">
            {C.address}
          </a>
        </dd>
      </div>
      <div>
        <dt>WhatsApp</dt>
        <dd>
          <a href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer">
            {S.whatsapp}
          </a>
        </dd>
      </div>
      <div>
        <dt>E-mail</dt>
        <dd>
          <a href={`mailto:${C.email}`}>{C.email}</a>
        </dd>
      </div>
      <div>
        <dt>Horário</dt>
        <dd>{C.hours.join(' | ')}</dd>
      </div>
    </dl>
  )
}

function renderBlock(b: InstBlock, key: number) {
  switch (b.kind) {
    case 'p':
      return (
        <p key={key} className="inst__text">
          {b.text}
        </p>
      )
    case 'h':
      return (
        <h3 key={key} className="inst__subtitle">
          {b.text}
        </h3>
      )
    case 'ul':
      return (
        <ul key={key} className="inst__list">
          {b.items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      )
    case 'contact':
      return <StoreContact key={key} />
  }
}

/** Soma dos offsetTop até o documento — ignora transforms (a rota entra com y: 16px). */
function documentTop(el: HTMLElement): number {
  let y = 0
  let node: HTMLElement | null = el
  while (node) {
    y += node.offsetTop
    node = node.offsetParent as HTMLElement | null
  }
  return y
}

export default function InstitutionalPage() {
  useDocumentTitle('Institucional')
  const location = useLocation()
  const reduce = useReducedMotionConfig()
  const activeId = (() => {
    try {
      return decodeURIComponent(location.hash.slice(1))
    } catch {
      return location.hash.slice(1) // hash malformado (ex.: #%E0) não pode derrubar a página
    }
  })()

  // Rola até a seção do hash ao montar e a cada clique (location.key muda mesmo no mesmo hash).
  // O alvo respeita o header fixo: scroll-padding-top do <html> + scroll-margin-top da seção.
  useEffect(() => {
    if (!activeId) return
    let frame = requestAnimationFrame(() => {
      // 2º quadro: depois do scrollToTop da troca de rota e do layout da página nova.
      frame = requestAnimationFrame(() => {
        const el = document.getElementById(activeId)
        if (!el) return
        const padTop = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0
        const marginTop = parseFloat(getComputedStyle(el).scrollMarginTop) || 0
        window.scrollTo({
          top: Math.max(0, documentTop(el) - padTop - marginTop),
          behavior: reduce ? 'auto' : 'smooth',
        })
      })
    })
    return () => cancelAnimationFrame(frame)
  }, [activeId, location.key, reduce])

  return (
    <div className="page inst">
      <header className="shop__hero">
        <div className="container-wide">
          <span className="eyebrow">
            <span className="eyebrow__line" aria-hidden />
            Institucional
          </span>
          <h1 className="shop__title">A ROSNER</h1>
          <p className="shop__lead">Quem somos e as regras de compra, privacidade e trocas da loja.</p>
        </div>
      </header>

      <div className="container-wide inst__layout">
        <nav className="inst__index" aria-label="Nesta página">
          <span className="inst__index-title">Nesta página</span>
          <ol>
            {SECTIONS.map((s, i) => (
              <li key={s.id}>
                <Link
                  to={`/institucional#${s.id}`}
                  className={cx('inst__index-link', activeId === s.id && 'is-active')}
                  aria-current={activeId === s.id ? 'location' : undefined}
                >
                  <span className="inst__index-num">{pad(i + 1)}</span>
                  {s.index}
                </Link>
              </li>
            ))}
          </ol>
        </nav>

        <div className="inst__content">
          {SECTIONS.map((s, i) => (
            <section key={s.id} id={s.id} className="inst__sec" aria-labelledby={`${s.id}-title`}>
              <span className="inst__num" aria-hidden>
                {pad(i + 1)}
              </span>
              <h2 className="inst__title" id={`${s.id}-title`}>
                {s.title} <em>{s.accent}</em>
              </h2>
              <div className="inst__body">{s.blocks.map(renderBlock)}</div>
              {s.updated && <p className="inst__updated">Última atualização: {s.updated}.</p>}
            </section>
          ))}
        </div>
      </div>
    </div>
  )
}
