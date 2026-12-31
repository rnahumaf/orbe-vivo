const money = (micro, digits = 2) => (micro / 1000000).toLocaleString('pt-BR', {
  style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: digits,
})

export function credits(credit, binding) {
  const get = id => document.getElementById(id)
  const button = get('balance'), dialog = get('wallet')
  const form = dialog.querySelector('form'), notice = form.querySelector('p')
  const submit = form.querySelector('button')
  for (const [i, value] of credit.amounts.entries()) {
    const label = document.createElement('label'), choice = document.createElement('input')
    choice.type = 'radio'
    choice.name = 'amount'
    choice.value = value
    choice.checked = i === 0
    label.append(choice, document.createTextNode('R$ ' + value))
    form.querySelector('fieldset').append(label)
  }
  function show() {
    button.textContent = money(credit.available, 4) + ' ＋'
    button.setAttribute('aria-label', 'Créditos de IA · ' + money(credit.available, 6) + ' · Adicionar crédito')
    get('available').textContent = money(credit.available, 6)
    get('rate').textContent = 'US$ 1 custa ' + money(credit.rate * 1000000)
    get('cost').textContent = 'O Orbe consulta a IA enquanto a partida está aberta. Cada decisão reserva ' +
      money(credit.hold, 3) + ' até o recibo confirmar o custo. A diferença volta ao saldo.'
    get('last-credit').textContent = credit.last ? 'Última recarga  + ' + money(credit.last, 6) : 'Nenhuma recarga recebida.'
  }
  button.hidden = false
  show()
  document.addEventListener('credit-change', show)
  submit.disabled = !credit.checkout
  if (!credit.checkout) notice.textContent = 'Recargas pelo Mercado Pago ainda indisponíveis.'
  button.addEventListener('click', () => dialog.showModal())
  dialog.querySelector('button').addEventListener('click', () => dialog.close())
  form.addEventListener('submit', async event => {
    event.preventDefault()
    if (submit.disabled) return
    submit.disabled = true
    notice.textContent = 'Abrindo o pagamento…'
    try {
      const response = await fetch('/api/credit', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ binding, amount: Number(form.elements.amount.value) }),
        signal: AbortSignal.timeout(15000),
      })
      if (!response.ok) throw new Error()
      const { checkout } = await response.json()
      if (new URL(checkout).origin !== 'https://www.mercadopago.com.br') throw new Error()
      location.assign(checkout)
    } catch {
      notice.textContent = 'Não foi possível abrir o pagamento. Tente de novo.'
      submit.disabled = false
    }
  })
}
