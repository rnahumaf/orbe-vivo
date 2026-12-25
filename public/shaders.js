// Projeção ortográfica: as mesmas equações de project3D e unprojectGround.
const PROJECAO_SOL = `
uniform vec2 centro;
uniform vec2 sol;
uniform float alcance;
vec3 paraSol(vec3 p) {
  return vec3((p.xy - centro - p.z * sol) / alcance, 0.90 - p.z / 27.0);
}`

export const SOMBRA_VS = `#version 300 es
layout(location=0) in vec3 pos;
${PROJECAO_SOL}
void main() {
  gl_Position = vec4(paraSol(pos), 1.0);
}`
export const SOMBRA_FS = `#version 300 es
precision highp float;
void main() {}`

export const MESH3D_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 pos;
layout(location=1) in vec3 normal;
layout(location=2) in vec2 uv;
layout(location=3) in vec4 tinta;
layout(location=4) in float tipo;
${PROJECAO_SOL}
uniform vec2 tamanho;
uniform vec4 camera;
out vec3 mundo, norm, cor, sombra;
out vec2 face;
out float ao;
flat out int mat;

void main() {
  vec2 d = pos.xy - centro;
  vec2 p = vec2(dot(d,camera.xy), dot(d,vec2(-camera.y,camera.x)));
  float y = p.y * camera.z - pos.z * camera.w;
  float profundidade = p.y * camera.w + pos.z * camera.z;
  gl_Position = vec4(2.0 * vec2(p.x, -y) / tamanho, -profundidade/2048.0, 1.);
  sombra = paraSol(pos) * 0.5 + 0.5;
  mundo = pos;
  norm = normal;
  cor = tinta.rgb;
  face = uv;
  mat = int(tipo);
  ao = fract(tipo);
}`

export const MESH3D_FS = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
uniform sampler2DShadow profundidade;
uniform sampler2D u_gravel, u_asphalt;
uniform vec2 sol, tela;
uniform vec4 camera;
uniform float dia, neblina, memoria;
uniform bool silhueta;
uniform vec3 luz, atmosfera;
in vec3 mundo, norm, cor, sombra;
in vec2 face;
in float ao;
flat in int mat;
out vec4 saida;

float ruido(vec2 p) {
  vec3 a = fract(vec3(p.xyx) * 0.1031);
  a += dot(a, a.yzx + 33.33);
  return fract((a.x + a.y) * a.z);
}
float manchas(vec2 p) {
  vec2 q = floor(p), f = fract(p);
  f = f*f*(3.0 - 2.0*f);
  return mix(mix(ruido(q), ruido(q+vec2(1,0)), f.x),
             mix(ruido(q+vec2(0,1)), ruido(q+vec2(1,1)), f.x), f.y);
}
float oclusao(float incidencia) {
  vec2 uv = sombra.xy;
  if (any(greaterThan(abs(uv - 0.5), vec2(0.498)))) return 1.;
  vec3 p = vec3(uv, sombra.z - 0.002 - 0.007*(1.-incidencia));
  float soma = 0.;
  vec2 passo = 1.1 / vec2(textureSize(profundidade,0));
  for (int i=-1; i<=1; i++)
    for (int j=-1; j<=1; j++)
      soma += texture(profundidade, p + vec3(passo * vec2(float(i),float(j)), 0.));
  return soma / 9.;
}
vec3 piso(vec3 base) {
  vec2 p = mundo.xy;
  float ondulacao = manchas(p/38.) + 0.43*manchas(p/11.) - 0.71;
  float sulco = sin(p.y*2.6 + 0.37*p.x + 13.*ondulacao);
  float terra = dot(texture(u_gravel,p/56.).rgb,vec3(0.35,0.52,0.13));
  float po = texture(u_asphalt,p/45.).r;
  float fino = ruido(floor(p*5.0));
  float detalhe = (terra - 0.35) * 0.78 + (po - 0.45)*0.61 + (fino - 0.5)*0.069;
  if (mat == 7) return base * (0.97 + detalhe);
  // Faixas de sedimento e pequenas marcas deixadas pela antiga zona de triagem.
  float tinta = smoothstep(0.48,0.62, terra + 0.13*ondulacao);
  vec2 trilho = abs(mod(p+vec2(3.,31.),96.)-48.);
  float marca = (1. - smoothstep(0.7,1.15,trilho.y)) * step(4.,mod(p.x,16.));
  float aro = 1. - smoothstep(0.46,0.89,abs(length(p-vec2(160,171)) - 26.0));
  vec3 areia = base*(1. + detalhe + 0.14*ondulacao + sulco*0.017);
  return mix(areia,vec3(1.,0.86,0.57),max(marca,aro) * (1.-tinta) * 0.42);
}
void main() {
  if (silhueta) {
    if (mod(gl_FragCoord.x + gl_FragCoord.y, 5.) > 2.5) discard;
    saida = vec4(1., .79, .31, 1.);
    return;
  }
  vec3 n = normalize(norm);
  vec3 olho = vec3(-camera.y * camera.w, camera.x * camera.w, camera.z);
  if (dot(olho,n) < 0.) n = -n;
  vec3 fonte = normalize(vec3(sol, 1.0));
  float difusa = max(0.,dot(n,fonte));
  float visivel = oclusao(difusa);
  vec3 base = cor;
  float brilho = 0.;
  float reflexo = pow(max(0., dot(n,normalize(olho + fonte))), 22.);
  if (mat == 0 || mat == 7) {
    base = piso(base);
  } else if (mat == 6) {
    saida = vec4(cor * 1.18,1.);
    return;
  } else if (mat == 4) {
    brilho = reflexo*0.52 + 0.14*pow(1.-max(0.,dot(n,olho)),2.);
  } else if (mat == 5) {
    base *= 1.23;
  } else {
    vec2 uv = mundo.xy + mundo.z * vec2(0.23,0.83);
    float grao = texture(u_asphalt,uv/16.).r - 0.45;
    float mancha = texture(u_gravel,uv/28.).r;
    if (mat == 1) {
      float canto = min(min(face.x,face.y),min(1.-face.x,1.-face.y));
      float gasto = smoothstep(0.57,0.68,mancha+grao*0.32);
      base = mix(base,vec3(0.4,0.16,0.078),0.43*gasto);
      base *= 1.+grao*0.47;
      brilho = 0.19*reflexo + 0.065*(1.-smoothstep(0.,0.045,canto));
    } else {
      base *= 1.+grao*0.35+(mancha-0.42)*0.54;
    }
  }
  vec3 ambiente = mix(vec3(0.31,0.42,0.60),vec3(0.56,0.58,0.63),dia) * (0.84 + 0.16*n.z);
  vec3 direta = luz*(0.18+0.54*dia)*difusa*visivel;
  vec3 rgb = base * (ambiente + direta) * ao + brilho*(0.24 + 0.76*visivel);
  vec2 uv = gl_FragCoord.xy / tela;
  float poeira = (0.038 + neblina*.38) * (0.45 + uv.y);
  rgb = mix(rgb,atmosfera, poeira);
  rgb *= 1.04 - 0.33*dot(uv-0.5,uv-0.5);
  rgb = mix(rgb,vec3(0.68,0.94,1.)*dot(rgb,vec3(0.31,0.6,0.09)),0.39*memoria);
  saida = vec4(rgb,1.);
}`
