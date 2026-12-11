import { AnimatePresence, motion, useIsPresent } from 'framer-motion'
import { ArrowLeft, MessageCircle, ShoppingBag, Store, Truck } from 'lucide-react'
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type InputHTMLAttributes,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { Link, useNavigate } from 'react-router-dom'
import { SITE } from '@/config/site'
import { recarregarCatalogo } from '@/catalog/loader'
import { useCart } from '@/context/CartContext'
import { useCoupon } from '@/context/CouponContext'
import { lerConexao } from '@/gestao/data/conexao'
import { ErroGestao } from '@/gestao/data/types'
import { registrarPedidoNaNuvem, registrarVendaDoSite } from '@/gestao/data/vendaSite'
import type { CheckoutData, DeliveryMethod, Order, PaymentMethod } from '@/types'
import { cx, formatBRL, installmentText } from '@/utils/format'
import { generateOrderNumber, imageForColor } from '@/utils/products'
import { writeJSON } from '@/utils/storage'
import {
  maskCep,
  maskPhone,
  validateCheckout,
  type CheckoutChoices,
  type CheckoutErrors,
  type CheckoutField,
} from '@/utils/validators'
import { DELIVERY_LABELS, PAYMENT_LABELS, PICKUP_ADDRESS, whatsappOrderUrl } from '@/utils/whatsapp'
import Button from '@/components/ui/Button'
import CouponField from '@/components/ui/CouponField'
import SmartImage from '@/components/ui/SmartImage'

const EMPTY: CheckoutData = {
  name: '',
  phone: '',
  email: '',
  // Imbituva tem CEP único; o cliente pode corrigir
  cep: '84430-000',
  address: '',
  number: '',
  district: '',
  complement: '',
}

/** Pix já vem marcado: aprovação na hora e o produto fica reservado (estímulo ao Pix). */
const NO_CHOICES: CheckoutChoices = { payment: 'pix', delivery: '' }

const PAYMENT_OPTIONS: PaymentMethod[] = ['pix', 'credito', 'debito', 'dinheiro']

type Touched = Partial<Record<CheckoutField, boolean>>

/**
 * Leva o cliente ao WhatsApp da loja com o pedido pronto. Usa location.href (window.open depois
 * de um await é bloqueado). Pequeno atraso para a confirmação já estar no histórico: ao voltar do
 * WhatsApp, o cliente cai nela e tem o botão "Enviar pedido pelo WhatsApp".
 * `antes`: registro ainda em andamento (modos local/CRM); sair da página antes dele terminar
 * cancelaria a requisição e o pedido não chegaria à gestão.
 */
function abrirWhatsApp(order: Order, antes: Promise<unknown> = Promise.resolve()): void {
  const url = whatsappOrderUrl(order)
  const atraso = new Promise<void>((ok) => window.setTimeout(ok, 350))
  void Promise.all([antes.catch(() => undefined), atraso]).then(() => {
    window.location.href = url
  })
}

/* ───────────── Banco na nuvem: pedido pendente (reaproveitamento do número) ───────────── */

/** Tentativas de sortear um número que ainda não pertença a outro pedido. */
const MAX_TENTATIVAS_NUMERO = 5
const CHAVE_PEDIDO_PENDENTE = 'rosner:pedido-pendente'

/**
 * Último envio à nuvem que não deu certo. `incerto` = falha de conexão/tempo esgotado (o banco pode
 * ter gravado mesmo assim): o número é reaproveitado no próximo envio MESMO que o formulário ou a
 * sacola mudem, para nunca gerar um pedido duplicado. Recusa definitiva do banco (4xx): só reaproveita
 * com os mesmos dados. Fica na sessionStorage para sobreviver a sair e voltar ao checkout.
 */
interface PedidoPendente {
  id: string
  signature: string
  incerto: boolean
}

let pendenteMemoria: PedidoPendente | null = null

function lerPendente(): PedidoPendente | null {
  try {
    const bruto = window.sessionStorage.getItem(CHAVE_PEDIDO_PENDENTE)
    if (bruto) {
      const p = JSON.parse(bruto) as Partial<PedidoPendente> | null
      if (p && typeof p.id === 'string' && /^RSN-\d{4}-\d{6}$/.test(p.id) && typeof p.signature === 'string') {
        return { id: p.id, signature: p.signature, incerto: p.incerto === true }
      }
    }
  } catch {
    /* sessionStorage indisponível: usa a cópia em memória */
  }
  return pendenteMemoria
}

function salvarPendente(p: PedidoPendente): void {
  pendenteMemoria = p
  try {
    window.sessionStorage.setItem(CHAVE_PEDIDO_PENDENTE, JSON.stringify(p))
  } catch {
    /* fica só em memória */
  }
}

function limparPendente(): void {
  pendenteMemoria = null
  try {
    window.sessionStorage.removeItem(CHAVE_PEDIDO_PENDENTE)
  } catch {
    /* nada a fazer */
  }
}

interface FieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange'> {
  name: keyof CheckoutData
  label: string
  value: string
  error?: string
  optional?: boolean
  onChange: (e: ChangeEvent<HTMLInputElement>) => void
  className?: string
}

function Field({ name, label, value, error, optional, onChange, className, ...rest }: FieldProps) {
  const uid = useId()
  const id = `f-${name}`
  return (
    <div className={cx('field', error && 'has-error', className)}>
      <label htmlFor={id} className="field__label">
        {label}
        {optional && <em>opcional</em>}
      </label>
      <input
        id={id}
        name={name}
        value={value}
        onChange={onChange}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${uid}-err` : undefined}
        className="field__input"
        {...rest}
      />
      <AnimatePresence initial={false}>
        {error && (
          <motion.span
            id={`${uid}-err`}
            className="field__error"
            role="alert"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2 }}
          >
            {error}
          </motion.span>
        )}
      </AnimatePresence>
    </div>
  )
}

interface ChoiceGroupProps<T extends string> {
  name: 'payment' | 'delivery'
  legend: string
  value: T | ''
  options: Array<{ value: T; label: string; hint?: string; icon?: ReactNode; badge?: string }>
  error?: string
  onChange: (value: T) => void
  className?: string
}

/** Grupo de opções (rádio) em cartões; o primeiro rádio recebe o id `f-<name>` para o foco de erro. */
function ChoiceGroup<T extends string>({ name, legend, value, options, error, onChange, className }: ChoiceGroupProps<T>) {
  const uid = useId()
  return (
    <div
      className={cx('choice', error && 'has-error', className)}
      role="radiogroup"
      aria-labelledby={`${uid}-legend`}
      aria-describedby={error ? `${uid}-err` : undefined}
      aria-invalid={error ? true : undefined}
    >
      <span id={`${uid}-legend`} className="sr-only">
        {legend}
      </span>
      {options.map((o, i) => (
        <label key={o.value} className={cx('choice__opt', value === o.value && 'is-selected')}>
          <input
            type="radio"
            id={i === 0 ? `f-${name}` : undefined}
            name={name}
            value={o.value}
            checked={value === o.value}
            onChange={() => onChange(o.value)}
          />
          {o.icon && (
            <span className="choice__icon" aria-hidden>
              {o.icon}
            </span>
          )}
          <span className="choice__text">
            <span className="choice__label">
              {o.label}
              {o.badge && <span className="pay-seal">{o.badge}</span>}
            </span>
            {o.hint && <span className="choice__hint">{o.hint}</span>}
          </span>
        </label>
      ))}
      <AnimatePresence initial={false}>
        {error && (
          <motion.span
            id={`${uid}-err`}
            className="field__error choice__error"
            role="alert"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2 }}
          >
            {error}
          </motion.span>
        )}
      </AnimatePresence>
    </div>
  )
}

export default function Checkout() {
  const navigate = useNavigate()
  const { lines, subtotal, savings, count, clear } = useCart()
  const coupon = useCoupon()
  const [form, setForm] = useState<CheckoutData>(EMPTY)
  const [choices, setChoices] = useState<CheckoutChoices>(NO_CHOICES)
  const [touched, setTouched] = useState<Touched>({})
  const [submitting, setSubmitting] = useState(false)
  /** Modo banco na nuvem: erro ao registrar o pedido (estoque, conexão…), exibido junto ao botão. */
  const [orderError, setOrderError] = useState<string | null>(null)

  // "Processando": se o usuário sair (ex.: botão Voltar) antes do fim, o pedido NÃO é gerado,
  // ninguém é levado à confirmação e a sacola continua intacta.
  const timerRef = useRef<number | undefined>(undefined)
  const activeRef = useRef(true)
  const isPresent = useIsPresent()
  useEffect(() => {
    activeRef.current = isPresent
    if (!isPresent) window.clearTimeout(timerRef.current)
  }, [isPresent])
  useEffect(() => {
    activeRef.current = true
    return () => {
      activeRef.current = false
      window.clearTimeout(timerRef.current)
    }
  }, [])

  // Erros derivados do estado atual: nunca ficam "velhos", mesmo com autofill do navegador.
  const errors: CheckoutErrors = useMemo(() => validateCheckout(form, choices), [form, choices])

  const delivery = choices.delivery
  const isDelivery = delivery === 'entrega'
  /** A loja não cobra frete: entrega só em Imbituva, sem custo, ou retirada na loja. */
  const shipping = 0
  /** Cupom de desconto: o banco confere e recalcula no pedido. */
  const couponDiscount = coupon.cupom ? coupon.desconto : 0
  const total = Math.max(0, Math.round((subtotal - couponDiscount + shipping) * 100) / 100)

  const set =
    (key: keyof CheckoutData, mask?: (v: string) => string) => (e: ChangeEvent<HTMLInputElement>) => {
      const raw = e.target.value
      const value = mask ? mask(raw) : raw
      setForm((prev) => ({ ...prev, [key]: value }))
    }

  const choose = <K extends keyof CheckoutChoices>(key: K) => (value: CheckoutChoices[K]) => {
    setChoices((prev) => ({ ...prev, [key]: value }))
    setTouched((t) => ({ ...t, [key]: true }))
  }

  const blur = (key: keyof CheckoutData) => () => setTouched((t) => ({ ...t, [key]: true }))

  const visibleError = (key: CheckoutField) => (touched[key] ? errors[key] : undefined)

  /** Conclui o pedido: guarda, mostra a confirmação, esvazia a sacola e leva ao WhatsApp da loja. */
  const concluir = (order: Order, registro?: Promise<unknown>) => {
    writeJSON(SITE.storage.lastOrder, order)
    // cupom usado neste pedido: sai da sacola
    if (order.coupon) coupon.remover()
    // só navega/redireciona se o checkout ainda estiver aberto (o usuário pode ter saído)
    if (activeRef.current) {
      navigate(`/pedido/${order.id}`, { replace: true })
      abrirWhatsApp(order, registro)
    }
    clear()
  }

  /** Modo banco na nuvem: envia o pedido e só conclui (confirmação + sacola vazia) se o banco gravar. */
  const enviarParaNuvem = async (inicial: Order, signature: string, pendente: PedidoPendente | null) => {
    let order = inicial
    const falhar = (mensagem: string) => {
      if (!activeRef.current) return
      setSubmitting(false)
      setOrderError(mensagem)
    }
    try {
      for (let tentativa = 1; ; tentativa++) {
        const { repetido } = await registrarPedidoNaNuvem(order)
        if (!repetido) break
        if (pendente && order.id === pendente.id) {
          // número reaproveitado de um envio anterior que falhou/expirou mas foi gravado
          if (pendente.signature === signature) break
          // ...gravado com outros dados (o cliente mudou o formulário/sacola depois do erro)
          limparPendente()
          falhar(
            `O pedido ${order.id} já tinha sido registrado com os dados enviados antes. ` +
              'Para fazer um novo pedido com os dados atuais, envie novamente.',
          )
          return
        }
        // número recém-sorteado que já pertence ao pedido de outra pessoa: nada foi gravado, sorteia outro
        if (tentativa >= MAX_TENTATIVAS_NUMERO) {
          falhar('Não foi possível gerar o número do pedido. Tente novamente.')
          return
        }
        order = { ...order, id: generateOrderNumber() }
      }
    } catch (err) {
      const status = err instanceof ErroGestao ? err.status : 0
      // sem resposta definitiva do banco (conexão/tempo esgotado/5xx): ele pode ter gravado
      const incerto = status === 0 || status >= 500
      // duas tentativas incertas do mesmo número com dados diferentes: não dá para saber qual foi
      // gravada, então nenhuma assinatura conta como "mesmos dados" num próximo `repetido`
      const ambiguo = incerto && pendente?.incerto === true && pendente.id === order.id && pendente.signature !== signature
      salvarPendente({ id: order.id, signature: ambiguo ? '' : signature, incerto })
      // recusa por estoque/produto indisponível: atualiza o catálogo para a sacola se ajustar
      if (status === 400 || status === 404 || status === 409) void recarregarCatalogo()
      // recusa por causa do cupom (expirou, esgotou...): confere de novo e o tira se não vale mais
      if (order.coupon && err instanceof Error && /cupom/i.test(err.message)) void coupon.revalidar()
      falhar(err instanceof Error && err.message ? err.message : 'Não foi possível registrar o pedido. Tente novamente.')
      return
    }
    limparPendente()
    // o pedido já está no banco: guarda e esvazia a sacola mesmo se o usuário saiu da página
    // (evita um pedido duplicado), mas só navega se o checkout ainda estiver aberto
    concluir(order)
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (submitting) return
    const found = errors
    setTouched({
      name: true,
      phone: true,
      email: true,
      delivery: true,
      cep: true,
      address: true,
      number: true,
      district: true,
      complement: true,
      payment: true,
    })
    const first = (Object.keys(found) as CheckoutField[])[0]
    if (first) {
      document.getElementById(`f-${first}`)?.focus()
      return
    }
    // a validação garante as duas escolhas
    const payment = choices.payment as PaymentMethod
    const deliveryMethod = choices.delivery as DeliveryMethod

    setSubmitting(true)
    setOrderError(null)
    window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => {
      timerRef.current = undefined
      if (!activeRef.current) return
      const cloud = lerConexao().modo === 'supabase'
      const entrega = deliveryMethod === 'entrega'
      const customer: CheckoutData = {
        name: form.name.trim(),
        phone: form.phone,
        email: form.email.trim(),
        // retirada na loja: nenhum endereço é guardado
        cep: entrega ? form.cep : '',
        address: entrega ? form.address.trim() : '',
        number: entrega ? form.number.trim() : '',
        district: entrega ? (form.district ?? '').trim() : '',
        complement: entrega ? form.complement.trim() : '',
      }
      const signature = cloud
        ? JSON.stringify([
            customer,
            payment,
            deliveryMethod,
            couponDiscount > 0 ? coupon.cupom?.codigo : '',
            lines.map((l) => [l.product.id, l.size, l.color, l.quantity, l.unitPrice]),
          ])
        : ''
      const salvo = cloud ? lerPendente() : null
      const pendente = salvo && (salvo.incerto || salvo.signature === signature) ? salvo : null
      const order: Order = {
        id: pendente?.id ?? generateOrderNumber(),
        createdAt: new Date().toISOString(),
        customer,
        lines: lines.map((l) => ({
          productId: l.product.id,
          slug: l.product.slug,
          name: l.product.name,
          brand: l.product.brand,
          image: imageForColor(l.product, l.color),
          size: l.size,
          color: l.color,
          quantity: l.quantity,
          unitPrice: l.unitPrice,
        })),
        subtotal,
        savings,
        shipping,
        total,
        payment,
        delivery: deliveryMethod,
        ...(coupon.cupom && couponDiscount > 0 ? { coupon: { code: coupon.cupom.codigo, discount: couponDiscount } } : {}),
      }
      if (cloud) {
        // Banco na nuvem: o pedido só é concluído depois que o banco confirmar (estoque, preço).
        void enviarParaNuvem(order, signature, pendente)
        return
      }
      // Registra a venda na gestão em segundo plano (nunca lança, no máximo 6 s). A confirmação
      // aparece na hora; só a ida ao WhatsApp (que sai da página) espera o registro terminar.
      concluir(order, registrarVendaDoSite(order))
    }, 900)
  }

  if (lines.length === 0 && !submitting) {
    return (
      <div className="empty-state">
        <span className="empty-state__icon">
          <ShoppingBag size={36} strokeWidth={1.2} aria-hidden />
        </span>
        <h1 className="empty-state__title">Sua sacola está vazia</h1>
        <p className="empty-state__text">Adicione peças à sacola para fazer seu pedido.</p>
        <Button to="/loja" variant="gold" size="lg" arrow>
          VER A LOJA
        </Button>
      </div>
    )
  }

  const deliveryHint = 'Somente em Imbituva - PR. Sem custo de entrega'

  return (
    <div className="checkout">
      <div className="checkout__top">
        <Link to="/loja" className="back-link">
          <ArrowLeft size={16} aria-hidden /> Continuar comprando
        </Link>
        <ol className="steps" aria-label="Etapas do pedido">
          <li className="is-done">
            <span>1</span> Sacola
          </li>
          <li className="is-current" aria-current="step">
            <span>2</span> Dados
          </li>
          <li>
            <span>3</span> Confirmação
          </li>
        </ol>
      </div>

      <div className="checkout__grid">
        <form className="checkout__form" onSubmit={onSubmit} noValidate>
          <div className="checkout__head">
            <span className="eyebrow">
              <span className="eyebrow__line" aria-hidden />
              Finalização
            </span>
            <h1 className="checkout__title">Seus dados</h1>
          </div>

          <fieldset className="fset">
            <legend>Contato</legend>
            <Field
              name="name"
              label="Nome completo"
              value={form.name}
              error={visibleError('name')}
              onChange={set('name')}
              onBlur={blur('name')}
              autoComplete="name"
              placeholder="Nome e sobrenome"
            />
            <div className="field-row">
              <Field
                name="phone"
                label="WhatsApp"
                value={form.phone}
                error={visibleError('phone')}
                onChange={set('phone', maskPhone)}
                onBlur={blur('phone')}
                autoComplete="tel"
                inputMode="tel"
                placeholder="(42) 99999-9999"
              />
              <Field
                name="email"
                label="E-mail"
                type="email"
                value={form.email}
                error={visibleError('email')}
                onChange={set('email')}
                onBlur={blur('email')}
                autoComplete="email"
                placeholder="voce@exemplo.com"
              />
            </div>
          </fieldset>

          <fieldset className="fset">
            <legend>Recebimento</legend>
            <ChoiceGroup<DeliveryMethod>
              name="delivery"
              legend="Como você quer receber o pedido"
              className="choice--2"
              value={choices.delivery}
              error={visibleError('delivery')}
              onChange={choose('delivery')}
              options={[
                {
                  value: 'retirada',
                  label: DELIVERY_LABELS.retirada,
                  hint: PICKUP_ADDRESS,
                  icon: <Store size={20} strokeWidth={1.6} />,
                },
                {
                  value: 'entrega',
                  label: DELIVERY_LABELS.entrega,
                  hint: deliveryHint,
                  icon: <Truck size={20} strokeWidth={1.6} />,
                },
              ]}
            />
            <AnimatePresence initial={false}>
              {isDelivery && (
                <motion.div
                  key="endereco"
                  className="checkout__address"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.25 }}
                >
                  <p className="field-hint field-hint--block">Entregamos somente em Imbituva - PR.</p>
                  <div className="field-row field-row--cep">
                    <Field
                      name="cep"
                      label="CEP"
                      value={form.cep}
                      error={visibleError('cep')}
                      onChange={set('cep', maskCep)}
                      onBlur={blur('cep')}
                      autoComplete="postal-code"
                      inputMode="numeric"
                      placeholder="84430-000"
                    />
                    <Field
                      name="address"
                      label="Rua"
                      value={form.address}
                      error={visibleError('address')}
                      onChange={set('address')}
                      onBlur={blur('address')}
                      autoComplete="address-line1"
                      placeholder="Rua, avenida…"
                    />
                  </div>
                  <div className="field-row field-row--num">
                    <Field
                      name="number"
                      label="Número"
                      value={form.number}
                      error={visibleError('number')}
                      onChange={set('number')}
                      onBlur={blur('number')}
                      autoComplete="off"
                      placeholder="123"
                    />
                    <Field
                      name="district"
                      label="Bairro"
                      value={form.district ?? ''}
                      error={visibleError('district')}
                      onChange={set('district')}
                      onBlur={blur('district')}
                      autoComplete="address-level3"
                      placeholder="Centro"
                    />
                  </div>
                  <Field
                    name="complement"
                    label="Complemento"
                    optional
                    value={form.complement}
                    error={visibleError('complement')}
                    onChange={set('complement')}
                    onBlur={blur('complement')}
                    autoComplete="address-line2"
                    placeholder="Apto, bloco, ponto de referência"
                  />
                </motion.div>
              )}
            </AnimatePresence>
          </fieldset>

          <fieldset className="fset">
            <legend>Pagamento</legend>
            <p className="field-hint field-hint--block checkout__pay-note">
              Você não paga nada agora: o pagamento é combinado pelo WhatsApp da loja, logo depois do pedido.
            </p>
            <ChoiceGroup<PaymentMethod>
              name="payment"
              legend="Forma de pagamento"
              className="choice--4 choice--pay"
              value={choices.payment}
              error={visibleError('payment')}
              onChange={choose('payment')}
              options={PAYMENT_OPTIONS.map((p) => ({
                value: p,
                label: PAYMENT_LABELS[p],
                ...(p === 'pix'
                  ? { badge: 'Aprovação imediata', hint: 'Aprovado na hora: o produto já fica reservado para você.' }
                  : p === 'credito'
                    ? { hint: `${installmentText(total, SITE.maxInstallments).replace(/^ou /, '')}.` }
                    : {}),
              }))}
            />
          </fieldset>

          <div className="checkout__submit">
            <Button
              type="submit"
              variant="gold"
              size="lg"
              full
              icon={<MessageCircle size={17} aria-hidden />}
              disabled={submitting}
            >
              {submitting ? 'Enviando…' : 'Finalizar pedido'}
            </Button>
            {orderError && (
              <p className="field__error checkout__error" role="alert">
                {orderError}
              </p>
            )}
            <p className="checkout__legal">
              Ao finalizar, o WhatsApp da loja abre com o resumo do pedido para você enviar.
            </p>
          </div>
        </form>

        <aside className="checkout__summary" aria-label="Resumo do pedido">
          <h2 className="summary__title">
            Resumo do pedido <span>({count} {count === 1 ? 'item' : 'itens'})</span>
          </h2>
          <ul className="summary__lines">
            {lines.map((l) => (
              <li key={l.key} className="sline">
                <span className="sline__thumb">
                  <SmartImage src={imageForColor(l.product, l.color)} alt="" maxWidth={200} sizes="64px" label={l.product.brand} />
                  <b>{l.quantity}</b>
                </span>
                <span className="sline__text">
                  <span className="sline__name">{l.product.name}</span>
                  <span className="sline__var">{[l.size, l.color].filter(Boolean).join(' · ') || l.product.brand}</span>
                </span>
                <span className="sline__price">{formatBRL(l.lineTotal)}</span>
              </li>
            ))}
          </ul>
          <dl className="totals">
            <div>
              <dt>Subtotal</dt>
              <dd>{formatBRL(subtotal + savings)}</dd>
            </div>
            {savings > 0 && (
              <div className="totals__save">
                <dt>Promoções</dt>
                <dd>− {formatBRL(savings)}</dd>
              </div>
            )}
            {coupon.cupom && couponDiscount > 0 && (
              <div className="totals__save">
                <dt>Cupom {coupon.cupom.codigo}</dt>
                <dd>− {formatBRL(couponDiscount)}</dd>
              </div>
            )}
            <div className="totals__total">
              <dt>Total</dt>
              <dd>{formatBRL(total)}</dd>
            </div>
          </dl>
          <CouponField className="summary__coupon" />
          <p className="summary__installments">
            {choices.payment === 'pix'
              ? 'Pix: aprovação imediata e produto reservado'
              : installmentText(total, SITE.maxInstallments)}
          </p>
          <p className="summary__note">
            <MessageCircle size={13} aria-hidden /> Pagamento combinado pelo WhatsApp {SITE.social.whatsapp}.
          </p>
        </aside>
      </div>

      {/* Portal no <body>: o .route ganha transform/opacity nas transições e re-ancoraria o fixed. */}
      {createPortal(
        <AnimatePresence>
          {submitting && isPresent && (
            <motion.div
              className="processing"
              role="status"
              aria-live="polite"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              <span className="processing__ring" aria-hidden />
              <p>Registrando seu pedido…</p>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </div>
  )
}
