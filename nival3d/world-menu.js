import { checkpointName, locationOf, nameLimit } from './checkpoints.js'

function timestamp(value) {
  const date = new Date(value)
  const today = new Date()
  const yesterday = new Date()
  yesterday.setDate(today.getDate() - 1)
  const day =
    date.toDateString() === today.toDateString()
      ? 'Hoje'
      : date.toDateString() === yesterday.toDateString()
        ? 'Ontem'
        : date.toLocaleDateString('pt-BR')
  return day + ', ' + date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }).replace(':', 'h')
}

const labels = {
  save: ['Salvar progresso', 'Salvar'],
  new: ['Iniciar um novo mundo', 'Iniciar'],
  load: ['Carregar checkpoint', 'Carregar'],
  delete: ['Excluir checkpoint', 'Excluir'],
}

export function worldMenu(worlds, currentPose) {
  const open = document.getElementById('worlds')
  const dialog = document.getElementById('world-menu')
  const title = dialog.querySelector('h2')
  const list = dialog.querySelector('section')
  const rows = list.querySelector('ul')
  const template = dialog.querySelector('template')
  const close = dialog.querySelector('#close-worlds')
  const form = dialog.querySelector('form')
  const name = form.querySelector('input')
  const question = form.querySelector('p')
  const submit = form.querySelector('[type=submit]')
  const cancel = form.querySelector('[type=button]')
  const status = dialog.querySelector('[role=status]')
  const world = 'Mundo ' + worlds.world
  let op,
    item,
    source,
    busy = false
  open.disabled = false
  name.maxLength = nameLimit
  list.querySelector('strong').textContent = world

  function render(message = '') {
    op = item = null
    title.textContent = 'Mundos'
    form.hidden = true
    list.hidden = false
    list.querySelector('span').textContent = document.querySelector('#camera span').textContent
    rows.replaceChildren()
    for (const checkpoint of worlds.checkpoints) {
      const { name, world, savedAt } = checkpoint
      const row = template.content.firstElementChild.cloneNode(true)
      row.querySelector('b').textContent = name
      row.querySelector('small').textContent = 'Mundo ' + world + ' · ' + timestamp(savedAt)
      for (const [selector, action] of [
        ['.load', 'load'],
        ['.trash', 'delete'],
      ]) {
        const button = row.querySelector(selector)
        button.setAttribute('aria-label', labels[action][1] + ' ' + name + ', Mundo ' + world)
        button.addEventListener('click', () => ask(action, button, checkpoint))
      }
      rows.append(row)
    }
    list.querySelector('.world-empty').hidden = rows.childElementCount > 0
    rows.scrollTop = 0
    status.textContent = message
    if (dialog.open) title.focus()
  }

  function ask(action, from, checkpoint) {
    source = from
    op = action
    item = checkpoint
    list.hidden = true
    form.hidden = false
    status.textContent = ''
    title.textContent = labels[op][0]
    submit.textContent = labels[op][1]
    submit.classList.toggle('danger', op === 'delete')
    name.disabled = name.parentElement.hidden = op !== 'save'
    question.hidden = op === 'save'
    submit.disabled = false
    if (op === 'save') {
      const area = list.querySelector('span').textContent
      const names = new Set(worlds.checkpoints.filter(c => c.world === worlds.world).map(c => c.name))
      let number = 1
      while (names.has(area + ' ' + number)) number++
      name.value = area + ' ' + number
      name.focus()
      name.select()
      return
    }
    const target = item && '“' + item.name + '” do Mundo ' + item.world
    if (op === 'delete') {
      question.textContent =
        'Excluir ' + target + '? A partida em andamento continua intacta. Esta exclusão é permanente.'
    } else {
      question.textContent =
        (op === 'load'
          ? 'Voltar a ' + target + '?'
          : 'Recomeçar no Lago Espelhado com o terreno intacto e o orbe sem lembranças?') +
        ' Você perderá o progresso atual que não salvou em um checkpoint.'
    }
    cancel.focus()
  }

  function back() {
    op = item = null
    title.textContent = 'Mundos'
    form.hidden = true
    list.hidden = false
    status.textContent = ''
    source.focus()
  }
  function lock(value) {
    busy = value
    close.disabled = cancel.disabled = submit.disabled = value
    name.disabled = value || op !== 'save'
    dialog.setAttribute('aria-busy', String(value))
  }

  form.addEventListener('submit', async event => {
    event.preventDefault()
    if (busy || !op) return
    const command = { op }
    if (op === 'save') {
      command.name = checkpointName(name.value)
      if (!command.name) {
        name.focus()
        status.textContent = 'Digite um nome para o checkpoint.'
        return
      }
      command.landing = locationOf(currentPose())
    } else {
      command.confirm = true
      if (item) command.id = item.id
    }
    lock(true)
    status.textContent = op === 'save' ? 'Salvando…' : op === 'delete' ? 'Excluindo…' : 'Abrindo o mundo…'
    try {
      if (await worlds.apply(command)) {
        location.reload()
        return
      }
      lock(false)
      render(op === 'save' ? 'Checkpoint salvo.' : 'Checkpoint excluído.')
    } catch (error) {
      lock(false)
      status.textContent =
        error.message === 'A expedição mudou. Reabra o lago.'
          ? error.message
          : 'Não foi possível confirmar a alteração. Reabra o lago para conferir a partida.'
      cancel.focus()
    }
  })
  name.addEventListener('input', () => {
    submit.disabled = !checkpointName(name.value)
    status.textContent = ''
  })
  open.addEventListener('click', () => {
    render()
    dialog.showModal()
    title.focus()
    fit()
  })
  close.addEventListener('click', () => dialog.close())
  list.querySelector('#save-world').addEventListener('click', e => ask('save', e.currentTarget))
  list.querySelector('#new-world').addEventListener('click', e => ask('new', e.currentTarget))
  cancel.addEventListener('click', back)
  dialog.addEventListener('cancel', e => {
    if (busy || op) e.preventDefault()
    if (!busy && op) back()
  })
  const viewport = window.visualViewport
  function fit() {
    if (!viewport || !dialog.open) return
    dialog.style.setProperty('--keyboard', Math.max(0, innerHeight - viewport.offsetTop - viewport.height) + 'px')
    dialog.style.setProperty('--visible', viewport.height + 'px')
  }
  viewport?.addEventListener('resize', fit)
  viewport?.addEventListener('scroll', fit)
}
