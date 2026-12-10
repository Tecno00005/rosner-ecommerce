import type { CheckoutData, DeliveryMethod, PaymentMethod } from '@/types'

export const onlyDigits = (value: string): string => value.replace(/\D/g, '')

export function maskPhone(value: string): string {
  const d = onlyDigits(value).slice(0, 11)
  if (d.length === 0) return ''
  if (d.length <= 2) return `(${d}`
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
}

export function maskCep(value: string): string {
  const d = onlyDigits(value).slice(0, 8)
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d
}

/** Escolhas do checkout que não são campos de texto ('' = ainda não escolhido). */
export interface CheckoutChoices {
  payment: PaymentMethod | ''
  delivery: DeliveryMethod | ''
}

export type CheckoutField = keyof CheckoutData | keyof CheckoutChoices

/** Erros por campo, na ordem em que os campos aparecem no formulário. */
export type CheckoutErrors = Partial<Record<CheckoutField, string>>

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

export function validateCheckout(data: CheckoutData, choices: CheckoutChoices): CheckoutErrors {
  const errors: CheckoutErrors = {}

  const name = data.name.trim()
  if (name.length < 3) errors.name = 'Informe seu nome completo.'
  else if (name.split(/\s+/).filter((p) => p.length > 1).length < 2)
    errors.name = 'Informe nome e sobrenome.'

  const phone = onlyDigits(data.phone)
  if (!phone) errors.phone = 'Informe seu WhatsApp ou telefone.'
  else if (phone.length < 10 || phone.length > 11) errors.phone = 'Telefone inválido. Use DDD + número.'
  else if (phone.length === 11 && phone[2] !== '9') errors.phone = 'Celulares começam com 9 após o DDD.'

  const email = data.email.trim()
  if (!email) errors.email = 'Informe seu e-mail.'
  else if (!EMAIL_RE.test(email)) errors.email = 'E-mail inválido.'

  if (!choices.delivery) errors.delivery = 'Escolha como quer receber o pedido.'
  else if (choices.delivery === 'entrega') {
    const cep = onlyDigits(data.cep)
    if (!cep) errors.cep = 'Informe o CEP.'
    else if (cep.length !== 8) errors.cep = 'O CEP deve ter 8 dígitos.'

    if (data.address.trim().length < 3) errors.address = 'Informe a rua.'
    if (!data.number.trim()) errors.number = 'Informe o número (ou S/N).'
    if ((data.district ?? '').trim().length < 2) errors.district = 'Informe o bairro.'
  }

  if (!choices.payment) errors.payment = 'Escolha a forma de pagamento.'

  return errors
}
