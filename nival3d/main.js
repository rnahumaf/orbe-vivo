import * as T from 'three'
import { materials } from './valley.js'
import { stream } from './stream.js'
import { sunset, lake } from './sky.js'
import { terrain } from './terrain.js'
import { capsule } from './capsule.js'
import { explorer } from './orbe.js'
import { specimens } from './crystal.js'
import { Fieldwork } from './fieldwork.js'
import { Optics } from './optics.js'
import { openStory } from './story.js'
import { credits } from './credit.js'
import { journey } from './journey.js'
import { autonomousRide, radio } from './autonomy.js'
import { observer } from './observer.js'
import { rig } from './camera.js'
import { cavern } from './cavern.js'
import { frames } from './frames.js'
import { sounds } from './sound.js'
import { worldMenu } from './world-menu.js'
import { climate } from './planet.js'
import { exploration } from './exploration.js'

const canvas = document.querySelector('canvas')
const action = document.getElementById('action')
const expand = document.getElementById('expand')
const guide = document.getElementById('guide')
const sound = document.getElementById('sound')
let pilot
function failed(text, reload = false) {
  pilot?.stop('indisponivel')
  action.disabled = sound.disabled = true
  action.hidden = false
  action.querySelector('span').textContent = text
  if (reload) {
    action.disabled = false
    action.addEventListener('click', () => location.reload(), { once: true })
  }
  guide.hidden = true
}
canvas.addEventListener('webglcontextlost', event => {
  event.preventDefault()
  failed('Conexão com a GPU interrompida. Aguardando recuperação…')
})
canvas.addEventListener('webglcontextrestored', () => location.reload())
async function fullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch {
    expand.title = 'Tela cheia indisponível'
  }
}
expand.hidden = !document.fullscreenEnabled
expand.addEventListener('click', fullscreen)
document.addEventListener('fullscreenchange', () => {
  const full = Boolean(document.fullscreenElement)
  expand.setAttribute('aria-pressed', String(full))
  expand.title = full ? 'Sair da tela cheia (F)' : 'Tela cheia (F)'
})

async function init({ soil, journal, decide, worlds, landing, laboratory, recover, generation, binding, credit }) {
  const story = await openStory(worlds, binding, generation)
  const { bond } = story.life
  if (!decide && story.life.position) landing = story.life.position
  if (credit) credits(credit, binding)
  const menu = document.getElementById('world-menu')
  const paused = () => menu.open || document.getElementById('wallet').open
  const visible = () => !document.hidden && !paused()
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(51, 1, 0.052, 760)
  const clock = { value: 0 }
  const maps = await materials(renderer)
  const work = new Fieldwork(soil.ground, journal, await journal.read())
  const optics = new Optics(renderer)
  const exterior = new T.Group()
  scene.add(exterior)
  const { env, daylight } = sunset(scene, renderer, maps, exterior)
  const land = terrain(scene, maps, clock, soil.ground, exterior)
  const now = laboratory?.now ?? Date.now
  let sampled = now()
  const weather = climate(sampled)
  land.weather = weather
  const ventilate = capsule(exterior, land, soil.ground)
  const light = cavern(scene, maps, soil.ground, land.blockers, land.geology, work.field.exposed())
  const surface = lake(exterior, env, maps.grains, clock, soil.water)
  const water = stream(scene, surface, soil.water)
  water()
  const { animate, body } = explorer(scene)
  const samples = specimens(scene, maps, work)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  const ride = decide
    ? autonomousRide({
        soil,
        land,
        work,
        scene,
        body,
        exterior,
        optics,
        samples,
        decide,
        landing,
        laboratory,
        visible,
        recover,
        story,
      })
    : journey(
        story,
        soil,
        land,
        work,
        pose => work.survey(optics, scene, pose, samples.objects, land.blockers, body),
        landing,
        laboratory,
      )
  const view = rig(camera, canvas, document.getElementById('camera'), soil.ground, land.blockers)
  const audio = sounds(sound)
  let lastShadow = -1,
    lastAngle,
    lastVisor,
    revision
  // Preparar também as superfícies da gruta e a ferramenta, fora da
  // primeira vista, antes de aceitar comandos e iniciar o movimento.
  let pose = ride.advance(0), explore
  await optics.prepare(scene, pose, samples.objects, body)
  await renderer.compileAsync(scene, camera)
  const stats = await frames(
    renderer,
    camera,
    () => visible() && ride.active(),
    dt => {
      if (!visible() && dt > 0) return
      clock.value += dt
      if (visible()) {
        pose = ride.advance(bond.distance >= bond.nextService ? dt * 0.8 : dt)
        story.advance(pose, dt)
      }
      water()
      view.follow(pose, dt)
      exterior.visible = view.seesOutside()
      const time = now()
      if (Math.abs(time - sampled) >= 250) {
        sampled = time
        Object.assign(weather, climate(time))
      }
      daylight(pose, weather)
      light(pose, clock.value, 1 - weather.light)
      land.track(pose)
      animate(pose, clock.value, bond)
      ventilate(clock.value)
      samples.update(pose)
      audio.mix(pose, camera)
      if (
        pose.shelter < 1 &&
        (Math.abs(lastShadow - pose.distance) > 0.014 ||
          Math.abs(lastAngle - pose.heading) > 0.04 ||
          lastVisor !== pose.visor ||
          pose.grip || revision !== soil.ground.revision)
      ) {
        lastVisor = pose.visor
        lastAngle = pose.heading
        revision = soil.ground.revision
        renderer.shadowMap.needsUpdate = true
        lastShadow = pose.distance
      }
      const offset = explore?.offset
      if (offset && !pose.visor) camera.setViewOffset(innerWidth, innerHeight, offset.x, offset.y, innerWidth, innerHeight)
      else if (camera.view?.enabled) camera.clearViewOffset()
      renderer.render(scene, camera)
      explore?.update(pose, time)
      if (visible()) ride.perceive()
    },
  )
  explore = exploration({ soil, work, land, pose, story })
  worlds.beforeSave = () => work.collector.flush(pose)
  if (decide) pilot = ride
  guide.hidden = action.hidden = true
  canvas.removeAttribute('aria-describedby')
  observer(decide ? radio : null, explore, story)
  worldMenu(worlds, () => pose)
  ride.start()
  const keys = {
    c: view.toggle,
    s: audio.toggle,
    p: stats,
    f: fullscreen,
  }
  document.addEventListener('click', event => {
    if (event.detail && !event.target.closest('[role="tab"]')) event.target.closest('button')?.blur()
  })
  document.addEventListener('keydown', event => {
    if (event.ctrlKey || event.altKey || event.metaKey || event.repeat || event.isComposing) return
    if (paused() || event.target.closest('#radio, #world-menu, #explore, #shortcuts')) return
    const key = event.key.toLowerCase()
    if (key === ' ' && event.target.matches('button:focus-visible')) return
    if (!Object.hasOwn(keys, key) || !keys[key]) return
    event.preventDefault()
    keys[key]()
  })
}
export async function start(open) {
  try {
    const campaign = await open()
    if (campaign) await init(campaign)
  } catch (error) {
    console.error(error)
    failed('Não foi possível abrir o vale. Tentar novamente', true)
  }
}
