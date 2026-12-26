// Gradiente do visor. O espalhamento na linha do horizonte converge para
// a cor que a mesma atmosfera imprime no terreno e nas ruínas distantes.
export const CEU_VS = `#version 300 es
out vec2 tela;
void main() {
  tela = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.);
  gl_Position = vec4(tela, 1., 1.);
}`
export const CEU_FS = `#version 300 es
precision highp float;
in vec2 tela;
uniform vec4 camera;
uniform vec2 sol;
uniform vec3 atmosfera;
uniform float dia, neblina, aspecto;
uniform sampler2D cordilheiras;
uniform vec3 estrela;
uniform float abertura;
out vec4 saida;
void main() {
  vec2 frente = vec2(camera.y, -camera.x);
  float fov = abertura > 0. ? abertura : 1.09131;
  float t = tela.y * aspecto * fov;
  vec3 raio = normalize(vec3(frente * (camera.w + t * camera.z) + fov * tela.x * camera.xy,
                             t * camera.w - camera.z));
  if (abertura > 0.) {
    float escala = max(1., aspecto);
    float altura = raio.z / escala;
    float azimute = atan(raio.x,-raio.y) / 6.2831853;
    vec4 rocha = texture(cordilheiras, vec2(azimute, (.18 - altura) / .28));
    if (altura < 0.) {
      saida = vec4(mix(atmosfera, rocha.rgb, rocha.a * dia * (1. - neblina)), 1.);
      return;
    }
    vec3 quente = mix(vec3(1.,.77,.54), vec3(.91,.57,.405), smoothstep(.01,.09,altura));
    vec3 noite = vec3(.045,.083,.136);
    vec3 ceu = mix(quente, noite, smoothstep(.063,.238,altura));
    ceu = mix(noite, ceu, dia);
    vec2 campo = vec2(azimute * 6.2831853, altura) * 92.;
    vec2 celula = floor(campo);
    vec3 a = fract(vec3(celula.xyx) * .1031);
    a += dot(a, a.yzx + 33.33);
    float estrelaFraca = fract((a.x + a.y) * a.z);
    float ponto = 1. - smoothstep(.01,.092,length(fract(campo)-vec2(.24,.54)));
    ceu += vec3(1.,.9,.8) * (.12 + .42 * (1.-dia)) * step(.86,estrelaFraca) * ponto;
    float d = length(raio - normalize(vec3(estrela.xy,estrela.z*escala))) / escala;
    ceu += vec3(1.,.65,.34) * dia * (.46*exp(-d*d*167.)+.34*exp(-d*d*790.));
    ceu = mix(ceu,vec3(1.,.955,.8),dia * (1. - smoothstep(.022,.024,d)));
    ceu = mix(ceu, rocha.rgb * mix(vec3(.16,.21,.34), vec3(1.), dia), rocha.a);
    saida = vec4(mix(ceu, atmosfera, neblina * .86), 1.);
    return;
  }
  float brilho = max(0., dot(raio, normalize(vec3(sol, 1.))));
  vec3 zenite = mix(vec3(.048,.082,.148),vec3(.27,.52,.68),dia);
  float ar = smoothstep(-.08,.61,raio.z) * (1.-.88*neblina);
  vec3 cor = mix(atmosfera,zenite,ar);
  cor += (1.-neblina)*dia * vec3(1.,.85,.61) * (.22*pow(brilho,8.)+.6*pow(brilho,135.));
  saida = vec4(cor * (1.04-.0825 * dot(tela,tela)), 1.);
}`

// Projeção ortográfica do mapa de sombras.
const PROJECAO_SOL = `
uniform vec2 centro;
uniform vec2 sol;
uniform float alcance;
uniform vec3 eixo, deslocamento;
mat2 rotacao() {
  float c = cos(eixo.z), s = sin(eixo.z);
  return mat2(c, s, -s, c);
}
vec3 mover(vec3 p) {
  return vec3(rotacao() * (p.xy - eixo.xy) + eixo.xy, p.z) + deslocamento;
}
vec3 paraSol(vec3 p) {
  return vec3((p.xy - centro - p.z * sol) / alcance, 0.28 - p.z / 90.0);
}`

export const SOMBRA_VS = `#version 300 es
layout(location=0) in vec3 ponto;
layout(location=5) in vec4 instancia;
${PROJECAO_SOL}
void main() {
  vec3 pos = mover(ponto * instancia.w + instancia.xyz);
  gl_Position = vec4(paraSol(pos), 1.0);
}`
export const SOMBRA_FS = `#version 300 es
precision highp float;
void main() {}`

export const MESH3D_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 ponto;
layout(location=5) in vec4 instancia;
layout(location=1) in vec3 normal;
layout(location=2) in vec2 uv;
layout(location=3) in vec4 tinta;
layout(location=4) in float tipo;
${PROJECAO_SOL}
uniform vec2 tamanho;
uniform vec4 camera;
uniform vec3 lente;
out vec3 mundo, norm, cor, sombra;
out vec2 face;
out float ao;
flat out int mat;

void main() {
  vec3 pos = mover(ponto * instancia.w + instancia.xyz);
  vec2 d = pos.xy - centro;
  vec2 p = vec2(dot(d,camera.xy), dot(d,vec2(-camera.y,camera.x)));
  float y = p.y * camera.z - (pos.z-lente.y) * camera.w;
  float profundidade = p.y * camera.w + (pos.z-lente.y) * camera.z;
  float w = (lente.z - profundidade) / lente.x;
  gl_Position = vec4(2.0 * vec2(p.x, -y) / tamanho, w - 0.8/lente.x, w);
  sombra = paraSol(pos) * 0.5 + 0.5;
  mundo = pos;
  norm = vec3(rotacao() * normal.xy, normal.z);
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
uniform sampler2D sandAlbedo, sandNormal, sandArm, rustAlbedo, rustNormal, rustArm;

uniform vec2 sol, tela;
uniform vec4 camera;
uniform vec3 lente;
uniform vec2 centro;
uniform float dia, neblina, memoria;
uniform bool silhueta, panorama;
uniform vec3 luz, atmosfera, sensor;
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
  // O mapa móvel já tem filtragem linear de comparação (2 × 2).
  // Quatro centros intercalados cobrem o filtro com menos leituras.
  if (textureSize(profundidade,0).x <= 768) {
    vec2 a = vec2(.55, 1.32) / vec2(textureSize(profundidade,0));
    vec2 b = vec2(a.y, -a.x);
    return .25 * (texture(profundidade,p+vec3(a,0.)) + texture(profundidade,p-vec3(a,0.)) +
                  texture(profundidade,p+vec3(b,0.)) + texture(profundidade,p-vec3(b,0.)));
  }
  float soma = 0.;
  vec2 passo = 1.7 / vec2(textureSize(profundidade,0));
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
  vec3 areia = base * (0.98 + detalhe * 0.52 + 0.09 * ondulacao + sulco * 0.018);
  vec3 color = texture(sandAlbedo,p/45.0).rgb;
  return areia * mix(vec3(1.),color * vec3(1.60,1.86,2.24),0.66);
}
void main() {
  if (silhueta) {
    if (mod(gl_FragCoord.x + gl_FragCoord.y, 5.) > 2.5) discard;
    saida = vec4(1., .79, .31, 1.);
    return;
  }
  vec3 n = normalize(norm);
  // No visor, cada fragmento enxerga a objetiva de um ângulo diferente.
  // O eixo do chassi não determina qual lado de uma face recebe luz.
  vec3 olho = lente.z == 0. ? normalize(vec3(centro, lente.y) - mundo)
                           : vec3(-camera.y * camera.w, camera.x * camera.w, camera.z);
  float visao = lente.z == 0. ? 1. :
    1. - .5 * smoothstep(sensor.z, sensor.z + 16., distance(mundo.xy, sensor.xy));
  if (dot(olho,n) < 0.) n = -n;
  vec3 arm = vec3(1.,.72,0.);
  vec3 patina = vec3(0.);
  float desgaste = 0.;
  if (mat == 0 || mat == 7) {
    vec2 uv = mundo.xy / 45.0;
    vec3 normal = texture(sandNormal,uv).rgb*2.-1.;
    arm = texture(sandArm,uv).rgb;
    n = normalize(n + vec3(normal.xy * .68, 0.));
    arm.g = clamp(arm.g-(1.-ao)*1.35,0.24,1.);
  } else if (mat == 1) {
    vec3 eixo = abs(n);
    vec2 uv = (eixo.z>.75 ? mundo.xy : eixo.x > eixo.y ? mundo.yz : mundo.xz)/38.;
    vec3 delta = texture(rustNormal,uv).rgb * 2. - 1.;
    vec3 t = normalize(cross(n, eixo.z>.75 ? vec3(0.,1.,0.) : vec3(0.,0.,1.)));
    n = normalize(n + .55*(t*delta.x + cross(n,t)*delta.y));
    arm = texture(rustArm,uv).rgb;
    patina = texture(rustAlbedo,uv).rgb;
    desgaste = min(.82,(.15 + .63*smoothstep(.35,.85,arm.g))*(1.-.60*arm.b));
  }
  vec3 fonte = normalize(vec3(sol, 1.0));
  float difusa = max(0.,dot(n,fonte));
  float visivel = .10 + .90*oclusao(difusa);
  vec3 base = mix(cor, patina, desgaste);
  float brilho = 0.;
  float reflexo = pow(max(0., dot(n,normalize(olho + fonte))), 22.);
  if (mat == 0 || mat == 7) {
    base = piso(base);
  } else if (mat == 6) {
    saida = vec4(cor * 1.18 * visao,1.);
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
  // Distribuição GGX e Fresnel de Schlick. ARM contém oclusão, rugosidade e metalicidade.
  vec3 H = normalize(olho+fonte);
  float NoH = max(.001,dot(n,H)), NoV = max(.001,dot(n,olho)), VoH = max(0.,dot(olho,H));
  float r = max(.26,arm.g);
  float a2 = r*r*r*r;
  float d = NoH*NoH*(a2-1.)+1.;
  float D = a2 / (3.14159 * d*d);
  float k = (arm.g+1.)*(arm.g+1.)/8.;
  vec3 F0 = mix(vec3(.04),base,arm.b);
  float f = 1. - min(VoH, 1.);
  vec3 F = F0+(1.-F0)*(f*f*f*f*f);
  vec3 spec = D*F/(4.*mix(k,1.,NoV)*mix(k,1.,difusa));
  vec3 rgb = (base*(ambiente*mix(.5,1.,arm.r)+direta*(1.-arm.b*.45))+direta*min(vec3(.75),spec))*ao;
  rgb += brilho*(.24+.76*visivel)*.68;
  rgb = pow(max(vec3(0.),rgb),vec3(1.04));
  vec2 uv = gl_FragCoord.xy / tela;
  if (panorama) {
    float frente = dot(mundo.xy-centro,vec2(camera.y,-camera.x));
    float distancia = max(0.,frente) / (lente.z == 0. ? 190. : 156.);
    float bruma = smoothstep(.05,1.,distancia) + neblina * .76;
    if (mat == 0 || mat == 7) {
      // O solo escurece no primeiro plano. O limite da malha converge para
      // a mesma névoa da faixa distante, sem divulgar relevo não amostrado.
      float valor = dot(rgb,vec3(.32,.54,.14));
      vec3 cinza = mix(vec3(.105,.14,.18), vec3(.49,.33,.32), smoothstep(0.,.42,uv.y));
      rgb = mix(cinza * (.42 + 1.2*valor), rgb * vec3(1.18,.9,.88), smoothstep(.08,.86,uv.y));
      rgb *= .87 + .18*dia;
    } else if (mat == 8) {
      rgb = mix(rgb, cor * (0.52 + dia * .53), .68);
    }
    rgb *= 1.04 - .34 * dot(uv-.5,uv-.5);
    saida = vec4(mix(rgb,atmosfera,min(1.,bruma)),1.);
    return;
  }
  float poeira = (0.038 + neblina*.38) * (0.45 + uv.y);
  float longe = length(mundo.xy-centro)/mix(lente.z==0.?190.:321.,63.,neblina);
  if(lente.z>0.) longe *= .8;
  rgb = mix(rgb, atmosfera, 1.0 - (1.0-poeira)*exp(-longe*longe*2.3));
  rgb *= 1.04 - 0.33*dot(uv-0.5,uv-0.5);
  rgb = mix(rgb,vec3(0.68,0.94,1.)*dot(rgb,vec3(0.31,0.6,0.09)),0.39*memoria);
  saida = vec4(rgb * visao,1.);
}`
