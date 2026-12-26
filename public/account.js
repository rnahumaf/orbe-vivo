const $ = (id) => document.getElementById(id)
export async function account(path, data) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), data ? 25000 : 5500)
  try {
    const response = await fetch('/api/' + path, {
      cache: 'no-store', method: data ? 'POST' : 'GET', signal: controller.signal,
      headers: { 'Content-Type': 'application/json' }, body: data ? JSON.stringify(data) : null,
    })
    const body = await response.json()
    if (!response.ok) throw new Error(body.error || 'Estação indisponível.')
    return body
  } finally { clearTimeout(timer) }
}

export function personalLink(raw, origin) {
  let url
  try { url = new URL(raw.trim()) } catch { return }
  if (url.origin !== origin || url.username || url.password || url.pathname !== '/') return
  const params = new URLSearchParams(url.hash.slice(1))
  const recovery = params.get('recuperar')
  if (recovery && /^[\w-]{43}$/.test(recovery)) return { recovery }
  const match = params.get('orbe')?.match(/^([\w-]{3,24})\.([\w-]{24})$/)
  if (match) return { name: match[1], code: match[2] }
}

// O fragmento contém uma credencial de uso privado. Remova-o da URL
// antes de qualquer pedido. Só o cookie HttpOnly persiste no aparelho.
export function access(enter, world) {
  const input = $('personal'), name = $('username'), password = $('password'), form = $('account')
  const here = location.href, params = new URLSearchParams(location.hash.slice(1))
  let invite = params.get('convite')
  const incoming = personalLink(here, location.origin)
  if (location.hash) history.replaceState(null, '', location.pathname + location.search)
  window.addEventListener('hashchange', () => {
    if (personalLink(location.href, location.origin) || new URLSearchParams(location.hash.slice(1)).has('convite'))
      location.reload()
  })
  const error = document.querySelector('#entry .error')
  const title = $('entry-title'), intro = $('entry-intro'), help = $('entry-help')
  const normal = intro.textContent
  const original = world === '?mundo=original'
  const button = $('access'), change = $('lost'), loginTab = $('signin'), signupTab = $('signup')
  let mode, saved, busy = false
  $('entry').oncancel = (event) => event.preventDefault()
  function show(next, text = '') {
    mode = next
    const create = mode === 'create', set = mode === 'setup', link = mode === 'link'
    const old = link || mode === 'invite'
    const first = set || create
    document.body.classList.add('opening')
    error.textContent = text
    form.hidden = change.hidden = false
    $('created').hidden = true
    $('entry-tabs').hidden = set || old
    loginTab.ariaPressed = String(!create)
    signupTab.ariaPressed = String(create)
    input.disabled = input.parentNode.hidden = !link
    name.disabled = name.parentNode.hidden = link
    password.disabled = password.parentNode.hidden = old
    name.readOnly = set
    if (set) name.value = saved.setup
    password.value = input.value = ''
    password.autocomplete = first ? 'new-password' : 'current-password'
    password.placeholder = first ? 'Crie uma senha' : 'Sua senha'
    title.textContent = set ? 'Definir minha senha' : link ? 'Usar link pessoal' :
      mode === 'invite' ? 'Criar minha conta' : original && !create ? 'Missão original' : 'Nival'
    intro.textContent = set ? 'Use este nome e a nova senha em qualquer aparelho. Seu orbe e seu progresso continuam na conta.' :
      link ? 'Cole o link pessoal ou de recuperação da sua conta.' :
      mode === 'invite' ? 'Escolha um nome para explorar o planeta com seu orbe.' :
      original && !create ? 'Entre com a conta da missão anterior. Novos exploradores começam em Nival.' : normal
    help.textContent = first ? (create ? 'Nome com 3 a 24 letras sem acento, números, hífen ou sublinhado. ' : '') +
      'Use uma senha de 15 a 128 caracteres.' : ''
    help.hidden = !first
    button.textContent = set ? 'Salvar senha e entrar' : link ? 'Abrir meu orbe' :
      mode === 'invite' ? 'Criar conta' : create ? 'Criar conta e entrar' : original ? 'Entrar na missão' : 'Entrar em Nival'
    change.textContent = set ? 'Entrar sem definir senha' : old ? 'Voltar à entrada' : 'Já tenho um link pessoal'
    if (!$('entry').open) $('entry').showModal()
  }
  const login = (text) => show('login', text)
  function ready(result) {
    if (original && result.original === false) return location.replace('/?mundo=nival')
    if (!result.setup) return enter(result.binding)
    saved = result
    show('setup')
  }
  function showLink(result, user) {
    saved = result
    $('entry-tabs').hidden = change.hidden = form.hidden = true
    $('created').hidden = false
    $('new-link').value = location.origin + '/' + world + '#orbe=' + user + '.' + result.code
    title.textContent = 'Guarde seu link'
    intro.textContent = 'Salve este link em um lugar seguro. Quem tiver o link poderá controlar seu orbe.'
    error.textContent = ''
    $('copy-link').focus()
  }
  $('copy-link').onclick = async () => {
    const field = $('new-link')
    try {
      await navigator.clipboard.writeText(field.value)
      $('copy-link').textContent = 'Link copiado'
    } catch {
      field.type = 'text'
      field.focus()
      field.select()
      $('copy-link').textContent = 'Selecione e copie o link'
    }
  }

  $('continue').onclick = () => {
    $('new-link').value = ''
    $('new-link').type = 'password'
    $('created').hidden = true
    ready(saved)
  }
  loginTab.onclick = () => { if (mode !== 'login') login() }
  signupTab.onclick = () => { if (mode !== 'create') show('create') }
  change.onclick = () => {
    if (mode === 'setup') return enter(saved.binding)
    if (mode === 'invite' || mode === 'link') return login()
    show('link')
    input.focus()
  }
  form.onsubmit = async (event) => {
    event.preventDefault()
    if (busy) return
    const register = mode === 'create' || mode === 'invite'
    const set = mode === 'setup'
    const data = mode === 'invite' ? { name: name.value.trim(), code: invite } :
      mode === 'link' ? personalLink(input.value, location.origin) :
      { name: name.value.trim(), password: password.value, ...(set && { binding: saved.binding }) }
    if (!data) {
      error.textContent = 'Use o link pessoal completo do seu orbe ou o link de recuperação.'
      return
    }
    busy = button.disabled = change.disabled = loginTab.disabled = signupTab.disabled = true
    const label = button.textContent
    button.textContent = 'Conectando…'
    error.textContent = ''
    try {
      const result = await account(set ? 'password' : register ? 'register' : 'login', data)
      input.value = password.value = ''
      invite = null
      if (result.code) showLink(result, result.name ?? data.name)
      else ready(result)
    } catch (e) {
      error.textContent = e.name === 'AbortError' || e instanceof TypeError ? 'Não houve resposta. Verifique a conexão e tente de novo.' : e.message
    } finally {
      if (button.textContent === 'Conectando…') button.textContent = label
      busy = button.disabled = change.disabled = loginTab.disabled = signupTab.disabled = false
    }
  }
  if (incoming) {
    invite = null
    show('link')
    input.value = here
    if (incoming.recovery) {
      title.textContent = 'Recuperar meu orbe'
      intro.textContent = 'Ao entrar, você receberá um novo link pessoal. O acesso anterior será encerrado.'
      button.textContent = 'Recuperar acesso'
    }
  } else if (invite) show('invite')
  return { login, ready, prompted: Boolean(incoming || invite) }
}
