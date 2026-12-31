import * as T from 'three'
import { tau, detail, smooth, geometry, mesh } from './valley.js'
import { width, depth, spacing, bounds } from './subsoil.js'

const sun = new T.Vector3(-0.364, 0.112, -1).normalize()
const vertexShader = `
  varying vec3 point;
  void main() {
    point = (modelMatrix * vec4(position, 1.)).xyz;
    gl_Position = projectionMatrix * viewMatrix * vec4(point, 1.);
  }`

function sky(scene, { moon, grains }) {
  const material = new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    uniforms: { moon: { value: moon }, grains: { value: grains }, star: { value: sun } },
    vertexShader,
    fragmentShader: `
      uniform sampler2D moon, grains;
      uniform vec3 star;
      varying vec3 point;
      float veil(vec2 p) {
        return texture2D(grains, p).r * .52 + texture2D(grains, p * 2.13).g * .26
          + texture2D(grains, p * 4.5).b * .14 + texture2D(grains, p * 9.3).a * .08;
      }
      void main() {
        vec3 ray = normalize(point - cameraPosition);
        float h = max(ray.y, 0.);
        float d = length(ray - star);
        float day = smoothstep(.055,.5,star.y);
        float twilight = smoothstep(-.16,.075,star.y);
        float glow = exp(-2.55 * d);
        vec3 col = mix(vec3(.98,.59,.49), vec3(.29,.31,.52), smoothstep(.02,.32,h));
        col = mix(col, vec3(.085,.119,.243), smoothstep(.28,.85,h));
        col += glow * vec3(.24,.055,-.035);
        col = mix(col, vec3(1.,.575,.354), .85 * exp(-5.4*d));
        col = mix(col, mix(vec3(.76,.85,.9),vec3(.12,.35,.62),smoothstep(.02,.81,h)),day);
        col = mix(mix(vec3(.145,.196,.29),vec3(.027,.046,.115),smoothstep(.0,.65,h)),col,twilight);
        vec3 center = normalize(-star + vec3(.24,.23,-.03));
        vec3 delta = ray - center * dot(ray,center);
        float r = length(delta) / .021;
        if (r < 1. && dot(ray,center) > 0.) {
          vec3 n = delta / .021 - center * sqrt(1. - r*r);
          vec2 uv = vec2(atan(n.z,n.x)/6.2831853 + .18, asin(n.y)/3.1415926 + .5);
          float light = max(0.,dot(n, star));
          float maria = texture2D(moon, uv).r;
          float rock = clamp((maria-.39)*2.62, 0., 1.);
          vec3 disc = vec3(.23,.23,.39) + (rock*.67+.04) * vec3(1.,.76,.66) * sqrt(light);
          col = mix(col, disc, .75 * (1.-smoothstep(.983,1.,r)) * smoothstep(.04,.3,h));
        }
        vec2 p = ray.xz / (h + .04);
        float haze = veil(p * .014 + .013 * veil(p * .042));
        float cirrus = smoothstep(.52, .79, haze) * smoothstep(.015,.24,h) * (1.-smoothstep(.25,.6,h));
        col += cirrus * mix(vec3(.03,.035,.045),vec3(.18,.16,.14),twilight);
        col += (vec3(.25,.162,.06) * exp(-10.*d) + vec3(.48,.29,.16) * exp(-38.*d)) * twilight;
        col = mix(col, vec3(2.5,1.85,1.12), (1.-smoothstep(.009,.011,d))*twilight);
        col += (texture2D(grains,gl_FragCoord.xy/256.).r-.5) / 255.;
        gl_FragColor = vec4(pow(max(col,vec3(0.)), vec3(2.2)), 1.);
        #include <colorspace_fragment>
      }`,
  })
  const dome = mesh(new T.SphereGeometry(600, 36, 20), material, scene)
  dome.renderOrder = 20
}

// Quatro serras com cristas irregulares, faces voltadas para o sol e
// névoa mais quente na direção da estrela. A silhueta mantém paralaxe.
function ridgeSector(sector) {
  const vertices = [],
    indices = [],
    colors = []
  for (let k = 0; k < 4; k++) {
    const radius = [72, 108, 156, 226][k]
    const count = 90,
      rows = 15
    const first = vertices.length / 3
    for (let i = 0; i <= count; i++) {
      const a = tau * ((sector + i / count) / 12 - 0.5)
      const x = Math.sin(a),
        z = -Math.cos(a)
      const valley = smooth(0, 0.85, Math.abs(a + 0.31))
      const base = 0.019 + 0.019 * k + valley * (0.056 + 0.028 * k)
      for (let j = 0; j <= rows; j++) {
        const u = j / rows
        const r = 0.87 + u * 0.35
        const ridge = Math.abs(detail(x * 11 + k * 17 + u * 1.7, z * 11 + u * 2.5, 6, 0.55))
        const folds = 1 - Math.abs(detail(x * 16 + u * 2, z * 16 + k * 10, 5))
        const roll = detail(x * 4 + u * 1.8, z * 4 + 20 * k, 5)
        const peak = base * (0.84 - 0.33 * ridge + 0.27 * folds + 0.21 * roll)
        const h =
          u === 0
            ? -0.14
            : peak * Math.sin(Math.PI * u) + 0.013 * roll + 0.006 * detail(x * 82 + u * 7, z * 82 + u * 9, 3)
        vertices.push(x * r * radius, h * radius, z * r * radius)
        colors.push(k / 3, folds * 0.35 + 0.54, u)
        const v = first + i * (rows + 1) + j
        if (j && i) indices.push(v - rows - 2, v - 1, v, v - rows - 2, v, v - rows - 1)
      }
    }
  }
  return geometry(vertices, indices, null, colors)
}

function ranges(scene, maps) {
  const material = new T.ShaderMaterial({
    side: T.DoubleSide,
    vertexColors: true,
    uniforms: { star: { value: sun }, scree: { value: maps.stone } },
    vertexShader: `
      varying vec3 tint;
      varying vec2 slope;
      uniform vec3 star;
      void main(){
        vec3 ray = normalize(position);
        float mist = exp(-2.52 * length(star - ray));
        float depth = color.r;
        float light = clamp(dot(normal, star), 0., 1.);
        slope = vec2(position.x+.81*position.z, position.y+.27*position.x) / 31.;
        vec3 col = mix(vec3(.154,.135,.205), vec3(.56,.448,.56),depth);
        col += vec3(.32,.193,.13) * light * color.g * (1.-.38*depth);
        col += (.11 + .35*depth) * vec3(.56,.4,.32) * (1.-smoothstep(.015,.16,ray.y));
        col = mix(col, mix(vec3(.65,.355,.345),vec3(1.,.613,.474),depth),mist);
        col = mix(col, col*vec3(.83,1.,1.12),smoothstep(.08,.52,star.y));
        tint = pow(col,vec3(2.2)) * mix(.048,1.,smoothstep(-.16,.13,star.y));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec3 tint;
      varying vec2 slope;
      uniform sampler2D scree;
      void main(){
        float fault = texture2D(scree, slope).r;
        gl_FragColor = vec4(tint * (.86 + min(.34,fault*.95)),1.);
        #include <colorspace_fragment>
      }`,
  })
  for (let i = 0; i < 12; i++) mesh(ridgeSector(i), material, scene).renderOrder = 10
}

function bridge(scene, maps) {
  const p = [],
    uv = [],
    idx = [],
    c = []
  for (let i = 0; i <= 112; i++) {
    const a = ((i / 112) * 1.2 - 0.1) * Math.PI
    const dx = Math.cos(a),
      dy = Math.sin(a)
    const thick = 2.04 + 2.45 * (1 - dy) ** 3
    for (let j = 0; j <= 52; j++) {
      const b = (j / 52) * tau
      const s = Math.sin(b),
        t = Math.cos(b)
      const fissure = detail(22 * dx + 8 * dy + t * 2, s * 2.7 + 2 * dx, 5)
      const r = thick + 0.45 * fissure + 0.25 * detail(3 * dx, s, 3)
      const x = (8.1 + r * t) * dx
      const y = (8.1 + r * t) * dy - 0.6 + 0.65 * Math.sin(a * 4)
      p.push(-32 + x, y, -50 - 0.22 * x + r * s * 1.57)
      uv.push(i * 0.055, j * 0.063)
      const ao = (0.63 + 0.26 * t + 0.12 * fissure) * (0.58 + 0.42 * smooth(0, 3, y))
      c.push(ao, ao * 0.68, ao * 0.62)
      const v = p.length / 3 - 1
      if (i && j) idx.push(v - 54, v - 1, v, v - 54, v, v - 53)
    }
  }
  const rock = mesh(
    geometry(p, idx, uv, c),
    new T.MeshStandardMaterial({
      map: maps.stone,
      normalMap: maps.rockNormal,
      normalScale: new T.Vector2(1.4, 1.4),
      roughness: 0.86,
      vertexColors: true,
      side: T.DoubleSide,
    }),
    scene,
  )
  rock.receiveShadow = true
}

export function sunset(scene, renderer, maps, exterior) {
  scene.fog = new T.FogExp2(0xc08b91, 0.008)
  const key = new T.DirectionalLight(0xffba81, 4.8)
  key.target.position.set(2, 0, -3)
  key.position.copy(key.target.position).add(new T.Vector3(-12, 7.6, -25))
  key.castShadow = true
  key.shadow.mapSize.set(1536, 1536)
  Object.assign(key.shadow.camera, { left: -11, right: 11, top: 7, bottom: -7, near: 0.5, far: 54 })
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.bias = -0.00022
  key.shadow.normalBias = 0.017
  key.shadow.radius = 2
  const skyLight = new T.HemisphereLight(0xbec9ff, 0x784844, 1.17)
  scene.add(key, key.target, skyLight)
  const fill = new T.DirectionalLight(0xffc39c, 0.95)
  fill.position.set(-4, 3, 1)
  scene.add(fill)
  sky(exterior, maps)
  ranges(exterior, maps)
  bridge(exterior, maps)
  // Sonda fixa da paisagem distante. Os reflexos reagem à câmera e às ondas
  // sem uma segunda travessia da cena em todo quadro.
  const cube = new T.WebGLCubeRenderTarget(512, {
    type: T.HalfFloatType,
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  })
  const probe = new T.CubeCamera(0.2, 750, cube)
  probe.position.set(-3, 0.1, -6)
  probe.update(renderer, scene)
  scene.environment = cube.texture
  scene.environmentIntensity = 0.46
  const warm = key.color.clone(), white = new T.Color(0xfff3dd)
  const nightFog = new T.Color(0x233149), dayFog = new T.Color(0xb8d0da), dusk = scene.fog.color.clone()
  const shadowDirection = new T.Vector3()
  function daylight(pose, weather) {
    const shade = pose.shelter
    const { light, solar } = weather
    sun.fromArray(weather.sun)
    key.color.copy(warm).lerp(white, smooth(0.06, 0.5, solar))
    key.intensity = (1 - shade) * (3.1 + 1.7 * solar) * smooth(0, 0.11, solar)
    fill.intensity = (0.12 + 0.52 * light) * (1 - 0.85 * shade)
    skyLight.intensity = (0.28 + 1.31 * light) * (1 - 0.68 * shade)
    scene.environmentIntensity = (0.07 + 0.32 * light) * (1 - 0.86 * shade)
    scene.fog.color.copy(nightFog).lerp(dusk, light).lerp(dayFog, smooth(0.1, 0.5, solar))
    scene.fog.density = 0.008 + 0.022 * shade
    if (key.intensity > 0 && (key.target.position.distanceTo(pose.center) > 4 || shadowDirection.distanceToSquared(sun) > 0.00001)) {
      key.target.position.copy(pose.center)
      key.position.copy(key.target.position).addScaledVector(sun, 26)
      shadowDirection.copy(sun)
      renderer.shadowMap.needsUpdate = true
    }
  }
  return { env: cube.texture, daylight }
}

export function lake(scene, env, grains, clock, basin) {
  // Recortar o plano na margem original. Um poço isolado abaixo da
  // cota zero não pode mostrar água antes de se comunicar com o lago.
  const pixels = new Uint8Array(width * depth)
  for (const n of basin.shore) pixels[n] = 255
  const mask = new T.DataTexture(pixels, width, depth, T.RedFormat)
  mask.needsUpdate = true
  const grid = new T.Vector4(bounds.left - spacing / 2, bounds.back - spacing / 2, width * spacing, depth * spacing)
  const water = new T.ShaderMaterial({
    uniforms: { env: { value: env }, grains: { value: grains }, time: clock, star: { value: sun },
      mask: { value: mask }, grid: { value: grid } },
    vertexShader: `
      #ifdef STREAM
        attribute vec3 current;
        varying vec3 flow;
      #endif
      varying vec3 point;
      void main() {
        #ifdef STREAM
          flow = current;
        #endif
        point = (modelMatrix * vec4(position, 1.)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(point, 1.);
      }`,
    fragmentShader: `
      uniform float time;
      uniform samplerCube env;
      uniform sampler2D grains;
      uniform vec3 star;
      varying vec3 point;
      #ifdef STREAM
        varying vec3 flow;
      #else
        uniform sampler2D mask;
        uniform vec4 grid;
      #endif
      void main() {
        vec2 p = point.xz;
        #ifndef STREAM
          vec2 uv = (p-grid.xy)/grid.zw;
          if (all(greaterThanEqual(uv,vec2(0.))) && all(lessThan(uv,vec2(1.))) && texture2D(mask,uv).r<.5) discard;
        #endif
        vec2 a = texture2D(grains, p*vec2(.017,.086) + vec2(time*-.004,time*.014)).rg;
        vec2 b = texture2D(grains, p*vec2(.055,.166) + vec2(time*.008,-time*.025)).ba;
        vec3 view = normalize(cameraPosition - point);
        float wave = sin(3.8*p.y+time*1.35 + sin(p.x*2.3+time));
        vec2 noise = (a-.5) + .46*(b-.5);
        vec3 normal = normalize(vec3(noise.x*.076, 1., wave*.012+noise.y*.11));
        vec3 r = reflect(-view, normal);
        float fresnel = pow(1.-clamp(dot(view,normal),0.,1.), 4.);
        vec3 horizon = point - vec3(-3.,.1,-6.) + r * max(4.,47.-length(p));
        vec3 reflected = textureCube(env, normalize(mix(r,normalize(horizon),.83)), .25).rgb;
        vec3 deep = mix(vec3(.008,.078,.098),vec3(.07,.094,.152),smoothstep(1.,13.,length(p)));
        float daylight = smoothstep(-.16,.18,star.y);
        reflected *= mix(vec3(.84,.95,1.05),vec3(.69,1.06,1.37),smoothstep(.07,.55,star.y));
        vec3 col = mix(deep, reflected, .156+.69*fresnel) * mix(.095,1.,daylight);
        #ifdef STREAM
          float speed = min(length(flow.xy),1.);
          vec2 axis = flow.xy / max(.001,length(flow.xy));
          float ripple = sin(30.*dot(p,axis)-time*7. + noise.y*4.);
          float foam = smoothstep(.67,1.,.5*ripple+noise.x+.16)*speed;
          vec3 shallow = vec3(.025,.151,.156)*(.75+.18*ripple*speed) + vec3(.45)*foam;
          col = mix(col,shallow*mix(.10,1.,daylight),.45*(1.-smoothstep(.03,.64,flow.z)));
        #endif
        float shine = length((r - star) * vec3(1.7,.53,1.7));
        col += vec3(1.,.63,.35) * (5.2 * exp(-shine*51.) + .25*exp(-shine*8.6)) * smoothstep(0.,.08,star.y);
        gl_FragColor = vec4(col,1.);
        #include <colorspace_fragment>
      }`,
  })
  const surface = mesh(new T.PlaneGeometry(59.8, 70), water, scene)
  surface.renderOrder = 2
  surface.rotation.x = -Math.PI / 2
  surface.position.set(-26.1, 0, -10)
  return surface
}
