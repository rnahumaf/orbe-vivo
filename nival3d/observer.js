import { radioLimit } from './protocol.js'
import { postcard } from '../public/vida/companion.js'

const stops = {
  limite: 'Limite diário atingido. Volta às 0h UTC.',
  sessao: 'A sessão mudou.',
  inativo: 'IA indisponível.',
  saldo: 'Saldo insuficiente para outra consulta.',
  provedor: 'A IA não respondeu.',
  rede: 'Sem conexão com a IA.',
  formato: 'Resposta incompleta.',
  indisponivel: 'Conexão interrompida.',
}

export function observer(radio, explore, story) {
  const form = document.getElementById('radio')
  const input = form.querySelector('input')
  const submit = form.querySelector('button')
  const speech = document.getElementById('speech')
  const reading = document.getElementById('reading')
  const retry = document.getElementById('retry')
  const status = reading.querySelector('span')
  const log = document.getElementById('messages')
  const notice = document.getElementById('chat-status')
  const requests = new Map()
  const { life, save } = story
  const history = life.log
  document.getElementById('mode').textContent = radio ?
    'Histórico neste navegador. A IA recebe mensagens e lembranças recentes.' :
    'Sem IA · O Orbe guarda seus recados aqui e reage à sua presença, sem interpretar o texto.'
  let sequence = history.filter(row => row.id).length
  const states = {
    aceito: 'Em curso', respondido: 'Respondido', recusado: 'Recusado', anotado: 'Anotado',
    esclarecer: 'A esclarecer', concluido: 'Concluído', bloqueado: 'Bloqueado', replanejando: 'Buscando alternativa',
    interrompido: 'Envio interrompido', pendente: 'Na fila',
  }
  input.maxLength = radioLimit
  form.closest('footer').classList.add('observer')
  form.hidden = reading.hidden = false
  let clearSpeech,
    countdown,
    stopped,
    following = true
  status.textContent = 'Acordando em Nival…'

  function scroll() {
    if (!log.clientHeight) return
    following = log.scrollHeight - log.scrollTop - log.clientHeight < 6
  }
  function follow() {
    if (following && getSelection()?.isCollapsed !== false) log.scrollTop = log.scrollHeight
  }
  log.addEventListener('scroll', scroll)
  explore.onChat = follow

  function update(id, state) {
    const request = requests.get(id)
    if (!states[state]) return
    const row = request?.row ?? history.findLast(row => row.id === id)
    if (row) row.state = state
    if (request) request.label.textContent = 'Você · ' + row.number + ' · ' + states[state]
    save()
  }

  function render(row) {
    const { line, id, replyTo, number } = row
    document.getElementById('empty-chat')?.remove()
    const bubble = document.createElement('p')
    const label = document.createElement('small')
    if (id) {
      label.textContent = 'Você · ' + number + ' · ' + states[row.state]
      requests.set(id, { row, label })
      bubble.dataset.request = id
    } else {
      const number = replyTo && (requests.get(replyTo)?.row.number ?? history.findLast(row => row.id === replyTo)?.number)
      label.textContent = number ? 'Orbe · Em resposta a ' + number : 'Orbe'
    }
    bubble.className = id ? 'mine' : 'theirs'
    bubble.append(label, document.createTextNode(line))
    return bubble
  }
  let start = history.length
  const older = document.createElement('button')
  older.textContent = 'Mensagens anteriores'
  function previous() {
    const height = log.scrollHeight
    older.remove()
    const end = start
    start = Math.max(0, start - 40)
    log.prepend(...history.slice(start, end).map(render))
    if (start) log.prepend(older)
    log.scrollTop += log.scrollHeight - height
  }
  older.addEventListener('click', previous)
  previous()
  function message(line, id, replyTo) {
    const row = id ? { line, id, number: ++sequence, state: 'pendente' } : { line, replyTo }
    history.push(row)
    log.append(render(row))
    save()
    follow()
  }

  function speak(line, replyTo) {
    if (!line) return
    message(line, null, replyTo)
    explore.newSpeech()
    clearTimeout(clearSpeech)
    speech.textContent = line
    speech.hidden = false
    clearSpeech = setTimeout(() => {
      speech.hidden = true
      speech.textContent = ''
    }, Math.min(14500, Math.max(5200, 1100 + line.length * 70)))
  }

  function waiting(text, delay) {
    clearInterval(countdown)
    status.textContent = text
    if (!delay) return
    const until = performance.now() + delay
    function tick() {
      const left = Math.ceil((until - performance.now()) / 1000)
      status.textContent = left > 0 ? text + ' Nova tentativa em ' + left + ' s.' : text
      if (left <= 0) clearInterval(countdown)
    }
    tick()
    countdown = setInterval(tick, 1000)
  }

  function receive({ speech: line, stop, connecting, delay, replies, updates, replyTo }) {
    if (stop || connecting) {
      stopped = stop || 'conectando'
      reading.classList.toggle('lost', !!stop)
      retry.hidden = !stop || stop === 'inativo'
      retry.textContent = stop === 'saldo' ? 'Continuar sem IA' : stop === 'limite' ? 'Verificar' : 'Reconectar'
      waiting(connecting ? 'Reconectando…' : (stops[stop] ?? stops.indisponivel), delay)
      return
    }
    if (replies) {
      for (const reply of replies) {
        update(reply.id, reply.state)
        speak(reply.text, reply.id)
      }
      notice.textContent = ''
      stopped = null
    }
    for (const item of updates ?? []) update(item.id, item.estado)
    if (!stopped) {
      reading.classList.remove('lost')
      retry.hidden = true
      clearInterval(countdown)
    }
    speak(line, replyTo)
  }

  radio?.listen(receive)
  retry.addEventListener('click', () => stopped === 'saldo' ? location.reload() : radio?.reconnect())
  window.addEventListener('online', () => {
    if (stopped === 'rede') radio.reconnect()
  })
  input.addEventListener('input', () => {
    submit.disabled = !input.value.trim()
  })
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    if (!input.value.trim()) return
    const id = crypto.randomUUID()
    if (stopped === 'saldo') {
      notice.textContent = 'Recarregue o saldo ou continue sem IA para enviar.'
      return
    }
    if (radio && !radio.send(input.value, id)) {
      notice.textContent = 'A fila está cheia. Sua mensagem continua no campo.'
      return
    }
    message(input.value.trim(), id)
    if (!radio) {
      update(id, 'anotado')
      speak(postcard(life.bond, life.plan), id)
    }
    notice.textContent = stopped ? 'Aguardando reconexão para enviar.' : ''
    input.value = ''
    submit.disabled = true
  })
}
