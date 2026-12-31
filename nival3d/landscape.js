import * as T from 'three'
import { detail, geometry, mesh, mix, smooth, trailDistance } from './valley.js'
import { bounds, width, depth, spacing, surface } from './subsoil.js'
import { sectionCount, Sections } from './sections.js'

// A mesma rocha reveste as paredes, o teto e os afloramentos. Projetar
// pelas três faces evita esticar a textura nas superfícies verticais.
function earth(maps, contact) {
  const material = new T.MeshStandardMaterial({
    map: maps.soil,
    normalMap: maps.sandNormal,
    roughnessMap: maps.sandArm,
    roughness: 0.95,
    normalScale: new T.Vector2(1.15, 1.15),
    vertexColors: true,
  })
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, {
      gravel: { value: maps.gravel },
      stone: { value: maps.stone },
      basaltNormal: { value: maps.rockNormal },
    })
    shader.uniforms.contact = contact
    const varyings = 'varying vec3 site, faceAxis, deposit;\n'
    shader.vertexShader =
      'attribute vec3 mineralTint;\n' +
      varyings +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
     #include <begin_vertex>
     site=position;
     faceAxis=normal;
     deposit=mineralTint;
   `,
      )
    shader.fragmentShader =
      varyings +
      `
     uniform sampler2D gravel, stone, basaltNormal;
     uniform vec3 contact;
     vec3 projected(sampler2D tex,vec3 p,vec3 w){
       return texture2D(tex,p.zy).rgb*w.x+texture2D(tex,p.xz).rgb*w.y+texture2D(tex,p.xy).rgb*w.z;
     }
   ` +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
       vec3 weights=pow(abs(faceAxis),vec3(5.));
       weights/=max(dot(weights,vec3(1.)),.001);
       vec3 rockUV=site*.46;
       float rock=vColor.b;
       vec3 debris=texture2D(gravel,vMapUv*1.52).rgb;
       vec3 grit=diffuseColor.rgb*(.38+4.1*min(debris.r,.44));
       vec3 strata=grit;
       if(rock>.001) {
         strata=projected(stone,rockUV,weights);
         vec3 flecks=projected(gravel,rockUV*1.89,weights);
         strata*=(.44+min(1.24,flecks.r*4.1));
       }
       vec3 offset=(site-contact)*vec3(1.,2.,1.);
       float shade=.24+.76*smoothstep(.015,.45,dot(offset,offset));
       vec3 textureColor=mix(grit,strata,rock);
       float detailGrit=texture2D(gravel,vec2(site.x+site.y*.7,site.z-site.y*.53)*5.3).g;
       textureColor *= mix(1.,.53 + min(.97,detailGrit*2.85),1.-smoothstep(.68,2.25,distance(site,cameraPosition)));
       float value=dot(textureColor,vec3(.2126,.7152,.0722));
       diffuseColor.rgb=deposit*mix(vec3(value),textureColor,.32)*mix(3.1,5.2,rock)*vColor.r*shade;
     `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
       #include <normal_fragment_maps>
       if(rock>.001){
         vec3 sx=texture2D(basaltNormal,rockUV.zy).xyz*2.-1.;
         vec3 sy=texture2D(basaltNormal,rockUV.xz).xyz*2.-1.;
         vec3 sz=texture2D(basaltNormal,rockUV.xy).xyz*2.-1.;
         vec3 relief=vec3(0.,sx.y,sx.x)*weights.x+vec3(sy.x,0.,sy.y)*weights.y+vec3(sz.x,sz.y,0.)*weights.z;
         vec3 wall=normalize(mat3(viewMatrix)*(faceAxis+relief*1.28));
         normal=normalize(mix(normal,wall,rock));
       }
     `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `
       #include <roughnessmap_fragment>
       roughnessFactor=mix(roughnessFactor*(.48+.52*smoothstep(.01,.2,site.y)),.81,max(vColor.g,rock));
     `,
        )
  }
  return material
}

const border = 27
function grid(low, count) {
  const out = []
  for (let i = -border; i < count + border; i++) {
    const extra = Math.max(-i, i - count + 1, 0)
    out.push(low + i * spacing + Math.sign(i) * extra * extra * 0.065)
  }
  return out
}

// Calcular o tom do solo e as sombras de contato uma vez, fora da escavação.
function profiles(stones, geology) {
  const xs = grid(bounds.left, width),
    zs = grid(bounds.back, depth)
  const size = xs.length * zs.length
  const heights = new Float32Array(size),
    tints = new Float32Array(size),
    warp = new Float32Array(size)
  for (let k = 0; k < zs.length; k++) {
    for (let i = 0; i < xs.length; i++) {
      const x = xs[i],
        z = zs[k],
        v = k * xs.length + i
      const y = surface(x, z)
      heights[v] = y
      const sand = (0.65 + 0.35 * smooth(-0.03, 0.21, y)) * (1 - 0.39 * smooth(0.48, 1.46, trailDistance(x, z)))
      tints[v] = (0.9 + 0.2 * detail(x * 0.6 + 41, z * 0.6, 4)) * sand
      warp[v] = 0.05 * detail(x * 0.52, z * 0.52, 3)
    }
  }
  const shade = new Float32Array(size).fill(1)
  for (const { x, z, size } of stones) {
    const width = size * 1.38
    for (let k = 0; k < zs.length; k++) {
      const dz = (zs[k] - z) / width
      if (Math.abs(dz) > 1) continue
      for (let i = 0; i < xs.length; i++) {
        const dx = (xs[i] - x) / width
        if (Math.abs(dx) > 1) continue
        const v = k * xs.length + i
        shade[v] = Math.min(shade[v], 0.27 + 0.73 * smooth(0.02, 1, dx * dx + dz * dz))
      }
    }
  }
  for (let i = 0; i < size; i++) tints[i] *= shade[i]
  return { xs, zs, tints, warp, heights, geology }
}

function outskirts(scene, mat, { xs, zs, tints, warp, heights, geology }) {
  const tint = new Float32Array(heights.length * 3)
  const p = [],
    idx = [],
    uv = [],
    color = []
  for (const [k, z] of zs.entries()) {
    for (const [i, x] of xs.entries()) {
      const v = k * xs.length + i
      p.push(x, heights[v], z)
      uv.push(x * 0.5 + warp[v], z * 0.5 + warp[v])
      const column = geology.at(x, z)
      const rock = 1 - smooth(0, 0.054, column.mantle)
      column.rock
        .clone()
        .lerp(column.cover, 1 - rock)
        .toArray(tint, v * 3)
      color.push(tints[v], 0, rock)
      if (!i || !k || (i > border && i < border + width && k > border && k < border + depth)) continue
      const u = v - xs.length
      idx.push(u - 1, v - 1, u, u, v - 1, v)
    }
  }
  const geo = geometry(p, idx, uv, color)
  geo.setAttribute('mineralTint', new T.BufferAttribute(tint, 3))
  mesh(geo, mat, scene).receiveShadow = true
}

function chunk(data, profile) {
  const { positions: p, normals: n, indices } = data
  const { xs, tints, warp, heights, geology } = profile
  const tint = new Float32Array(p.length)
  const shade = new T.Color()
  const uv = new Float32Array((p.length / 3) * 2),
    color = new Float32Array(p.length)
  for (let i = 0, j = 0; i < p.length; i += 3, j += 2) {
    const x = p[i],
      y = p[i + 1],
      z = p[i + 2]
    const id =
      (border + Math.round((z - bounds.back) / spacing)) * xs.length +
      border +
      Math.round((x - bounds.left) / spacing)
    const underground = smooth(0.08, 0.64, heights[id] - y)
    const column = geology.at(x, z)
    const remaining = column.mantle - Math.max(0, column.height - y)
    const cover = smooth(0, 0.054, remaining) * smooth(0.25, 0.78, n[i + 1])
    shade.copy(column.rock).lerp(column.cover, cover).toArray(tint, i)
    uv[j] = x * 0.5 + warp[id]
    uv[j + 1] = z * 0.5 + warp[id]
    color[i] = mix(tints[id], 0.9 + 0.14 * n[i + 1], underground)
    color[i + 1] = underground
    color[i + 2] = 1 - cover
  }
  const g = new T.BufferGeometry()
  g.setIndex(new T.BufferAttribute(indices, 1))
  g.setAttribute('position', new T.BufferAttribute(p, 3))
  g.setAttribute('normal', new T.BufferAttribute(n, 3))
  g.setAttribute('uv', new T.BufferAttribute(uv, 2))
  g.setAttribute('color', new T.BufferAttribute(color, 3))
  g.setAttribute('mineralTint', new T.BufferAttribute(tint, 3))
  return g
}

// Duas marcas por avanço. O anel reaproveita os mesmos buffers e segue
// a posição real das rodas, inclusive no piso inferior de uma galeria.
function treads(scene, ground) {
  const count = 1600
  const marks = new T.InstancedMesh(
    new T.PlaneGeometry(0.095, 0.042).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({
      color: 0x28141a,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
    count,
  )
  marks.frustumCulled = false
  marks.count = 0
  scene.add(marks)
  const stamp = new T.Object3D()
  let last = 0,
    index = 0
  return pose => {
    if (pose.distance < last) {
      last = index = marks.count = 0
    }
    if (pose.distance - last < 0.069) return
    last = pose.distance
    stamp.quaternion.copy(pose.orientation)
    for (const offset of [-0.283, 0.283]) {
      const p = stamp.position.set(offset, 0, -0.075).applyQuaternion(stamp.quaternion).add(pose.center)
      const y = ground.support(p.x, p.z, p.y)
      if (!Number.isFinite(y)) continue
      p.y = y + 0.009
      stamp.updateMatrix()
      marks.setMatrixAt(index, stamp.matrix)
      marks.instanceMatrix.addUpdateRange(index * 16, 16)
      index = (index + 1) % count
      marks.count = Math.min(count, marks.count + 1)
    }
    marks.instanceMatrix.needsUpdate = true
  }
}

export function landscape(scene, maps, stones, ground, exterior, geology) {
  const contact = { value: new T.Vector3() }
  const profile = profiles(stones, geology),
    mat = earth(maps, contact)
  const sections = new Sections(ground)
  outskirts(exterior, mat, profile)
  const build = id => chunk(sections.build(id), profile)
  const tiles = Array.from({ length: sectionCount }, (_, id) => {
    const tile = mesh(build(id), mat, scene)
    tile.receiveShadow = tile.castShadow = true
    return tile
  })
  function rebuild(dirty) {
    for (const id of dirty) {
      const old = tiles[id].geometry
      tiles[id].geometry = build(id)
      old.dispose()
    }
  }
  const mark = treads(scene, ground)
  return {
    rebuild,
    track(pose) {
      contact.value.copy(pose.center)
      mark(pose)
    },
  }
}
