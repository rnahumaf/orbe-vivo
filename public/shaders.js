// Shaders GLSL ES 3.00 (WebGL2) do motor urbano e natural fotorrealista do Orbe Vivo.
// Inclui malha urbana completa (asfalto, faixas de pedestres, calçada portuguesa, praças),
// grama orgânica por lâminas rotacionadas, água escura reflexiva com ondas multidirecionais,
// campo de vento turbulento coerente, chuva fina com poças reflexivas e iluminação PBR fosca sem plástico.

const COMMON_NOISE = /* glsl */ `
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x),
    mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm3(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 3; i++) {
    v += a * vnoise(p);
    p = rot * p * 2.04 + vec2(17.3, 9.1);
    a *= 0.5;
  }
  return v;
}

float fbm4(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += a * vnoise(p);
    p = rot * p * 2.03 + vec2(13.7, 29.3);
    a *= 0.5;
  }
  return v;
}

// Primitivas procedurais estilo gokayfem (glsl-studies / shader-skills):
// ridgedFbm (fraturas e cristas rochosas), warpedFbm (estratos e veios minerais), voronoiEdge (grãos e juntas)
float ridgedFbm(vec2 p) {
  float v = 0.0;
  float a = 0.55;
  float weight = 1.0;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 3; i++) {
    float n = 1.0 - abs(vnoise(p) * 2.0 - 1.0);
    n = n * n * weight;
    weight = clamp(n * 1.8, 0.2, 1.0);
    v += n * a;
    p = rot * p * 2.12 + vec2(19.1, 7.3);
    a *= 0.5;
  }
  return v;
}

float warpedFbm(vec2 p) {
  vec2 q = vec2(fbm3(p), fbm3(p + vec2(5.2, 1.3)));
  return fbm3(p + 1.85 * q);
}

// Voronoi com distância real à borda de largura constante + ID da célula (grãos de granito, fissuras de basalto)
vec2 voronoiEdge(vec2 p) {
  vec2 n = floor(p);
  vec2 f = fract(p);
  vec2 mg = vec2(0.0), mr = vec2(0.0);
  float md = 8.0;
  float id = 0.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = hash22(n + g);
      vec2 r = g + o - f;
      float d = dot(r, r);
      if (d < md) {
        md = d;
        mr = r;
        mg = g;
        id = o.x;
      }
    }
  }
  float edge = 8.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = mg + vec2(float(i), float(j));
      vec2 o = hash22(n + g);
      vec2 r = g + o - f;
      if (dot(mr - r, mr - r) > 0.0001) {
        edge = min(edge, dot(0.5 * (mr + r), normalize(r - mr)));
      }
    }
  }
  return vec2(edge, id);
}

// Campo 2D de rajadas de vento coerentes e turbulentas (nunca pêndulo senoidal uniforme!)
vec2 windField(vec2 w, float t, float storm) {
  vec2 dir = vec2(0.86, 0.51);
  vec2 perp = vec2(-0.51, 0.86);
  float front = fbm3(w * 0.0095 - dir * t * (0.34 + storm * 0.52));
  float gust = smoothstep(0.36, 0.84, front) * (0.32 + 0.95 * storm);
  float eddy = fbm3(w * 0.032 - dir * t * (0.95 + storm * 0.7) + vec2(front * 2.8, 4.1)) - 0.5;
  return dir * (0.08 + gust) + perp * eddy * (0.24 + 0.42 * storm);
}

// Hash inteiro exato de land.js (sombras das nuvens sincronizadas com a física térmica)
float jsNoise(vec2 ij, int seed) {
  uint x = uint(int(ij.x) + seed);
  uint y = uint(int(ij.y) - seed);
  uint n = x * 374761393u + y * 668265263u;
  n = (n ^ (n >> 13u)) * 1274126177u;
  return float(n ^ (n >> 16u)) / 4294967296.0;
}

float cloudShade(vec2 w, vec2 skyPos, float cover, int seed, float sunAmt) {
  if (sunAmt <= 0.001) return 0.0;
  vec2 warp = vec2(fbm3(w * 0.014 - skyPos * 0.004), fbm3(w * 0.014 + vec2(31.4, 17.2) - skyPos * 0.004)) - 0.5;
  vec2 p = w + warp * 24.0;
  vec2 uv = (p - skyPos) / vec2(192.0, 138.0);
  vec2 ij = floor(uv);
  float s = 0.0;
  for (int dy = -1; dy <= 1; dy++) {
    for (int dx = -1; dx <= 1; dx++) {
      vec2 c = ij + vec2(float(dx), float(dy));
      float n = jsNoise(c, seed + 101);
      if (n > cover) continue;
      vec2 d = (uv - c - 0.5 + vec2(0.14 * (n - 0.5), 0.2 * (jsNoise(c.yx, seed) - 0.5))) / max(0.25, cover);
      float edge = min(
        dot(d, d) / 0.11,
        min(
          dot(d + vec2(0.22, -0.045), d + vec2(0.22, -0.045)) / 0.038,
          dot(d + vec2(-0.21, 0.03), d + vec2(-0.21, 0.03)) / 0.052
        )
      );
      s = max(s, 1.0 - smoothstep(0.04, 1.82, edge));
    }
  }
  return clamp(s, 0.0, 1.0);
}
`

// Câmera orbital 3D (rotação 360° em yaw + inclinação fina em pitch):
// Projeção ortogonal rígida R_x(pitch) * R_z(yaw) com profundidade exata ao longo do raio da câmera.
const CAMERA_GLSL = /* glsl */ `
uniform vec2 u_camFocus;
uniform vec2 u_camRot;
uniform vec2 u_camPitch; // (sin(pitch), cos(pitch))

vec2 worldToCamFlat(vec2 p) {
  vec2 d = p - u_camFocus;
  return vec2(d.x * u_camRot.x + d.y * u_camRot.y,
             -d.x * u_camRot.y + d.y * u_camRot.x);
}

vec2 worldToCam(vec2 p) {
  vec2 r = worldToCamFlat(p);
  return u_camFocus + vec2(r.x, r.y * u_camPitch.x);
}

vec2 worldToCam3D(vec3 p) {
  vec2 r = worldToCamFlat(p.xy);
  return u_camFocus + vec2(r.x, r.y * u_camPitch.x - p.z * u_camPitch.y);
}

vec2 camToWorld(vec2 p) {
  vec2 d = p - u_camFocus;
  d.y /= max(0.25, u_camPitch.x);
  return u_camFocus + vec2(d.x * u_camRot.x - d.y * u_camRot.y,
                           d.x * u_camRot.y + d.y * u_camRot.x);
}

vec2 worldToCamDir(vec2 d) {
  return vec2(d.x * u_camRot.x + d.y * u_camRot.y,
              -d.x * u_camRot.y + d.y * u_camRot.x);
}

vec2 camToWorldDir(vec2 d) {
  return vec2(d.x * u_camRot.x - d.y * u_camRot.y,
              d.x * u_camRot.y + d.y * u_camRot.x);
}

// Profundidade 3D ortogonal exata para qualquer (yaw, pitch) em 360°
float camDist3D(vec2 flatXY, float z) {
  return flatXY.y * u_camPitch.y + z * u_camPitch.x;
}

float depthFor3D(vec2 flatXY, float z) {
  return clamp(-camDist3D(flatXY, z) / 1400.0, -0.992, 0.992);
}
`

// =========================================================================
// 1. TERRAIN, CITY STREETS, PLAZAS, NATURAL GRASS & REALISTIC WATER SHADER
// =========================================================================
export const TERRAIN_VS = /* glsl */ `#version 300 es
precision highp float;
const vec2 POS[4] = vec2[4](vec2(-1.0, -1.0), vec2(1.0, -1.0), vec2(-1.0, 1.0), vec2(1.0, 1.0));
out vec2 v_uv;
void main() {
  vec2 p = POS[gl_VertexID];
  v_uv = vec2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5);
  gl_Position = vec4(p, 0.0, 1.0);
}
`

export const TERRAIN_FS = /* glsl */ `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 outColor;

uniform vec4 u_viewRect;    // x0, y0, w, h
uniform vec4 u_fieldRect;   // x0, y0, w, h
uniform sampler2D u_fieldA; // R: explored, G: moisture, B: bareWear, A: pathSand
uniform sampler2D u_reflection;
uniform sampler2D u_turf;
uniform sampler2D u_gravel;
uniform sampler2D u_asphalt;
uniform sampler2D u_fieldB; // R: grassSpecies, G: grassStage, B: roofShade, A: knownLevel/32
uniform sampler2D u_fieldC; // R: flooded canal water, G: dry canal trench

uniform float u_time;
uniform int u_seedInt;
uniform float u_seedMod5;
uniform float u_level;
uniform float u_rain;
uniform float u_sunAmt;
uniform float u_cloudCover;
uniform vec2 u_skyPos;
uniform vec3 u_sunDir;
uniform vec3 u_sunCol;
uniform vec3 u_skyCol;
uniform vec3 u_groundCol;
uniform vec3 u_fogCol;
uniform float u_knownMode;
uniform vec3 u_bodyPos;
uniform vec2 u_bodyVel;
uniform float u_bodyGlow;
uniform int u_lightCount;
uniform vec4 u_lights[12];
uniform vec3 u_lightCols[12];

${COMMON_NOISE}
${CAMERA_GLSL}

float streamCenter(float wx) {
  return 117.0 + 9.0 * sin(wx / 34.0 + u_seedMod5) + 4.0 * cos(wx / 13.0);
}

float streamSlope(float wx) {
  return (9.0 / 34.0) * cos(wx / 34.0 + u_seedMod5) - (4.0 / 13.0) * sin(wx / 13.0);
}

// =========================================================================
// GEOMETRIA URBANA (espelho exato de public/city.js na GPU por pixel!)
// =========================================================================
float distToAvenue(float x) {
  float k = floor((x - 226.0) / 192.0 + 0.5);
  return abs(x - (226.0 + k * 192.0));
}

float distToStreetY(float y) {
  if (y < 24.0) {
    float k = floor((24.0 - y) / 144.0 + 0.5);
    return abs(y - (24.0 - k * 144.0));
  }
  if (y > 234.0) {
    float k = floor((y - 234.0) / 144.0 + 0.5);
    return abs(y - (234.0 + k * 144.0));
  }
  return min(abs(y - 24.0), abs(y - 234.0));
}

vec2 blockCoords(vec2 w) {
  float bx = floor((w.x - 226.0) / 192.0);
  float by = w.y < 24.0 ? -1.0 - floor((24.0 - w.y) / 144.0) : (w.y > 234.0 ? 1.0 + floor((w.y - 234.0) / 144.0) : 0.0);
  return vec2(bx, by);
}

bool isParkBlock(vec2 blk) {
  if (abs(blk.y) < 0.5) return true;
  return jsNoise(vec2(blk.x * 13.0 + 7.0, blk.y * 17.0 + 3.0), u_seedInt + 809) < 0.24;
}

// =========================================================================
// ÁGUA REALISTA: turbulência orgânica multi-oitava (zero listras periódicas!)
// =========================================================================
float waterHeightW(vec2 p, vec2 warp, float t, float windMag) {
  vec2 q1 = p * vec2(0.14, 0.22) - vec2(t * 0.58, t * 0.08);
  vec2 q2 = p * vec2(0.29, 0.42) - vec2(t * 0.96, -t * 0.16) + vec2(17.4, 9.2);
  float h1 = fbm3(q1 + warp * 1.15);
  float h2 = fbm3(q2 + warp * 0.85) * 0.52;
  float chop = vnoise(p * 0.85 - vec2(t * 1.85, t * 0.35)) * (0.14 + 0.18 * windMag);
  return h1 + h2 + chop;
}

vec3 waterNormal(vec2 w, vec2 flowDir, float t, float windMag) {
  vec2 fPerp = vec2(-flowDir.y, flowDir.x);
  // A coordenada transversal segue a curva do rio sem girar o mundo em torno da origem.
  vec2 p = vec2(w.x * 0.74, (w.y - streamCenter(w.x)) * 1.26);
  vec2 q1 = p * vec2(0.14, 0.22) - vec2(t * 0.58, t * 0.08);
  vec2 warp = vec2(fbm3(q1), fbm3(q1 + vec2(5.2, 1.3))) - 0.5;
  float eps = 0.42;
  float h0 = waterHeightW(p, warp, t, windMag);
  float hx = waterHeightW(p + vec2(eps, 0.0), warp, t, windMag);
  float hy = waterHeightW(p + vec2(0.0, eps), warp, t, windMag);
  vec2 grad = vec2(h0 - hx, h0 - hy) * (1.25 + 0.55 * windMag);
  vec2 worldG = flowDir * grad.x + fPerp * grad.y;
  return normalize(vec3(worldG * 0.55, 1.0));
}

// Gotas de chuva formando anéis finos realistas na água e nas poças de asfalto
float rainRipples(vec2 w, float t) {
  if (u_rain < 0.04) return 0.0;
  float total = 0.0;
  for (int layer = 0; layer < 2; layer++) {
    float scale = layer == 0 ? 0.22 : 0.34;
    vec2 cell = floor(w * scale);
    vec2 local = fract(w * scale);
    vec2 rnd = hash22(cell + float(layer) * 41.0);
    float speed = 1.65 + rnd.x * 0.7;
    float cycle = fract(t * speed + rnd.y);
    vec2 center = 0.22 + 0.56 * hash22(cell + floor(t * speed + rnd.y) * 19.0);
    float d = length(local - center);
    float ring = sin((d - cycle * 0.42) * 52.0) * exp(-abs(d - cycle * 0.42) * 26.0);
    float fade = (1.0 - cycle) * smoothstep(0.0, 0.06, cycle);
    total += ring * fade;
  }
  return total * u_rain;
}

// Seixos submersos do leito do rio
vec2 riverbedPebbles(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  float d1 = 8.0, d2 = 8.0, id = 0.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      vec2 o = hash22(i + g);
      vec2 r = g + o - f;
      float d = dot(r, r);
      if (d < d1) { d2 = d1; d1 = d; id = o.x; }
      else if (d < d2) { d2 = d; }
    }
  }
  return vec2(sqrt(d2) - sqrt(d1), id);
}

// =========================================================================
// SDFs DE ESQUINAS ARREDONDADAS (ZERO CANTOS PONTIAGUDOS NOS QUARTEIRÕES!)
// =========================================================================
float sdRoundedBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + vec2(r);
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}

float sdCornerFillet(float dxIn, float dyIn, float r) {
  vec2 q = vec2(r - dxIn, r - dyIn);
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}

float sminPoly(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

float sdSegment(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / max(1e-5, dot(ba, ba)), 0.0, 1.0);
  return length(pa - ba * h);
}

// =========================================================================
// GRAMA FOTOREALISTA DE ALTA NITIDEZ (otimizada: 2 camadas rotacionadas = 3x mais rápida!)
// Retorna vec4(coberturaNítida, alturaNaLâmina, variaçãoCor, normalX)
// =========================================================================
vec4 grassBladeLayer(vec2 p, vec2 windShift, float scale, float seedOff, float aaW) {
  vec2 g = p * scale;
  vec2 cell = floor(g);
  vec2 f = fract(g);
  float bestCov = 0.0;
  float bestH = 0.0;
  float bestTint = 0.5;
  float bestNx = 0.0;
  for (int dy = -1; dy <= 1; dy++) {
    for (int dx = -1; dx <= 1; dx++) {
      vec2 c = cell + vec2(float(dx), float(dy));
      vec2 r = hash22(c + seedOff);
      vec2 root = vec2(float(dx), float(dy)) + 0.12 + 0.76 * r;
      float ang = (r.x - 0.5) * 3.14159 + windShift.x * 0.78;
      float len = 0.62 + r.y * 0.58;
      vec2 dir = vec2(cos(ang), sin(ang)) + windShift * 0.54;
      vec2 d = f - root;
      float dirLen2 = max(0.2, dot(dir, dir));
      float along = dot(d, dir) / dirLen2;
      if (along < -0.04 || along > len) continue;
      float t = clamp(along / len, 0.0, 1.0);
      vec2 perp = d - dir * along;
      float perpSign = perp.x * (-dir.y) + perp.y * dir.x;
      float curve = perpSign - 0.095 * t * t * (r.x - 0.5);
      float halfW = (0.138 + 0.052 * r.y) * pow(1.0 - t, 0.68);
      float wDist = abs(curve) / sqrt(dirLen2);
      float cov = smoothstep(halfW + aaW, max(0.0, halfW - aaW), wDist) * smoothstep(0.0, 0.08, t);
      if (cov > 0.02) {
        float h = t * (0.68 + 0.32 * cov);
        if (h > bestH) {
          bestCov = max(bestCov, cov);
          bestH = h;
          bestTint = r.y;
          bestNx = clamp((curve / max(0.015, halfW)) * 0.85, -1.0, 1.0);
        }
      }
    }
  }
  return vec4(bestCov, bestH, bestTint, bestNx);
}

void main() {
  vec2 w = camToWorld(u_viewRect.xy + v_uv * u_viewRect.zw);
  vec2 fuv = (w - u_fieldRect.xy) / u_fieldRect.zw;
  vec4 fA = texture(u_fieldA, clamp(fuv, 0.001, 0.999));

  vec2 bioWarp = (vec2(fbm3(w * 0.032), fbm3(w * 0.032 + vec2(23.1, 14.7))) - 0.5) * 18.0;
  vec2 fuvBio = ((w + bioWarp) - u_fieldRect.xy) / u_fieldRect.zw;
  vec4 fB = texture(u_fieldB, clamp(fuvBio, 0.001, 0.999));
  vec4 fBExact = texture(u_fieldB, clamp(fuv, 0.001, 0.999));

  float inField = step(0.0, fuv.x) * step(fuv.x, 1.0) * step(0.0, fuv.y) * step(fuv.y, 1.0);
  float exploredRaw = fA.r * inField;
  float moist = fA.g;
  float bareWear = fA.b;
  float pathSand = fA.a;
  vec2 canalSample = texture(u_fieldC, clamp(fuv, 0.001, 0.999)).rg * inField;
  float grassSp = fB.r * 2.0;
  float grassStage = fB.g * 2.0;
  float roofShade = fBExact.b;
  float level = (u_knownMode > 0.5 && fBExact.a > 0.02) ? fBExact.a * 32.0 : u_level;

  // Névoa atmosférica orgânica na fronteira inexplorada
  float mistNoise = fbm4(w * 0.016 + vec2(u_time * 0.05, -u_time * 0.025));
  float mistDetail = fbm3(w * 0.042 - vec2(u_time * 0.1, u_time * 0.04));
  float mistLayer = mistNoise * 0.65 + mistDetail * 0.35;
  float explored = u_knownMode > 0.5
    ? smoothstep(0.14, 0.78, exploredRaw + (mistLayer - 0.5) * 0.26)
    : smoothstep(0.22, 0.88, exploredRaw + (mistLayer - 0.5) * 0.42);

  // Sombra de nuvens + abrigos
  float cShade = cloudShade(w, u_skyPos, u_cloudCover, u_seedInt, u_sunAmt);
  float totalShade = clamp(max(cShade * 0.60, roofShade), 0.0, 1.0);
  float sunVis = (1.0 - totalShade * 0.82) * (1.0 - u_rain * 0.58);

  // Vento turbulento real nesta posição
  vec2 wGust = windField(w, u_time, u_rain);
  float windMag = length(wGust);

  // Geometria do rio e da ponte
  float ry = streamCenter(w.x);
  float rSlope = streamSlope(w.x);
  float dAv = distToAvenue(w.x);
  float dSt = distToStreetY(w.y);
  vec2 blk = blockCoords(w);
  bool parkBlk = isParkBlock(blk);
  float distToRiver = abs(w.y - ry);
  bool urbanEmbankment = abs(w.x - 226.0) < 130.0;
  float bankJitter = (fbm3(w * 0.14 + vec2(u_seedMod5 * 3.7)) - 0.5) * (urbanEmbankment ? 0.85 : 3.2);
  float riverDepth = level - distToRiver + bankJitter * 0.65;
  float canalDepth = (canalSample.r - 0.24) * 9.5 + bankJitter * 0.35;
  float waterDepth = max(riverDepth, canalDepth);
  if (canalSample.g > 0.14 && waterDepth <= 0.0) {
    bareWear = max(bareWear, smoothstep(0.14, 0.52, canalSample.g) * 0.96);
  }

  // Ponte urbana de pedra e asfalto/madeira em x = 226
  float bridgeX = abs(w.x - 226.0);
  float bridgeHalfLen = level + 5.2;
  bool onBridge = bridgeX < 11.4 && distToRiver < bridgeHalfLen;

  vec2 bridgeCast = w + u_sunDir.xy / max(0.38, u_sunDir.z) * 5.8;
  float castEdge = max(abs(bridgeCast.x - 226.0) - 11.4, abs(bridgeCast.y - streamCenter(bridgeCast.x)) - bridgeHalfLen);
  float bridgeShadow = waterDepth > 0.0 && !onBridge
    ? (1.0 - smoothstep(-1.4, 1.4, castEdge)) * 0.60 * sunVis : 0.0;

  // Classificação urbana por pixel com cantos arredondados realistas (espelho exato de public/city.js!)
  bool inBy0 = abs(blk.y) < 0.5;
  bool isRoad = false;
  bool isWalk = false;
  bool isPlaza = false;
  bool isUrbanLot = false;
  float dBlock = 999.0;
  float dInnerEdge = 999.0;
  vec2 plazaCenter = vec2(142.0, 194.0);

  if (!onBridge && waterDepth <= 0.0) {
    if (inBy0) {
      float dxBridge = abs(w.x - 226.0) - 11.0;
      float dyMarg = 94.0 - abs(w.y - 129.0);
      float dCurb = sdCornerFillet(dxBridge, dyMarg, 13.0);
      dBlock = dCurb;
      if (dCurb > 0.0) {
        isRoad = true;
      } else if (dCurb > -7.0 && (dxBridge > 7.0 || distToRiver >= level + 5.0)) {
        isWalk = true;
        dInnerEdge = abs(dCurb + 7.0);
      } else if (length(w - vec2(142.0, 194.0)) < 21.0) {
        isPlaza = true;
      } else {
        float dPathV = sdSegment(w, vec2(142.0, 194.0), vec2(142.0, 223.0)) - 4.5;
        float dPathH = sdSegment(w, vec2(142.0, 194.0), vec2(215.0, 194.0)) - 4.5;
        float dWalkPark = sminPoly(-(dCurb + 7.0), sminPoly(dPathV, dPathH, 4.0), 4.0);
        if (dWalkPark < 0.0) {
          isWalk = true;
          dInnerEdge = -dWalkPark;
        } else if (distToRiver < level + 6.5 && urbanEmbankment) {
          isWalk = true;
          dInnerEdge = (level + 6.5) - distToRiver;
        }
      }
    } else {
      vec2 bCenter = vec2(
        226.0 + (blk.x + 0.5) * 192.0,
        blk.y < 0.0 ? 24.0 + (blk.y + 0.5) * 144.0 : 234.0 + (blk.y - 0.5) * 144.0
      );
      dBlock = sdRoundedBox(w - bCenter, vec2(85.0, 61.0), 13.0);
      if (dBlock > 0.0) {
        isRoad = true;
      } else if (dBlock > -7.0) {
        isWalk = true;
        dInnerEdge = abs(dBlock + 7.0);
      } else if (parkBlk) {
        plazaCenter = bCenter;
        if (length(w - plazaCenter) < 22.0) isPlaza = true;
      } else {
        isUrbanLot = true;
      }
    }
  }

  // Texturas em coordenadas do mundo. As derivadas são calculadas antes
  // das ramificações para estabilizar o nível de detalhe junto à margem.
  vec2 dx = dFdx(w), dy = dFdy(w);
  vec3 grit = textureGrad(u_gravel, w / 78.0, dx / 78.0, dy / 78.0).rgb;
  vec3 pavement = textureGrad(u_asphalt, w / 104.0, dx / 104.0, dy / 104.0).rgb;
  float mineral = clamp(dot(grit, vec3(0.66, 1.35, 0.54)), 0.34, 1.72);
  float aggregate = clamp(dot(pavement, vec3(0.56, 1.1, 0.63)), 0.44, 1.4);

  vec3 albedo = vec3(0.0);
  vec3 N = vec3(0.0, 0.0, 1.0);
  float rough = 0.88;
  float specBoost = 0.03;
  float puddleMask = 0.0;
  float waterMask = 0.0;
  vec3 waterEmission = vec3(0.0);

  if (onBridge && bridgeX > 8.2) {
    // Calçadinha elevada e parapeito de granito da ponte
    float stone = fbm3(w * 0.75);
    float blockSeam = smoothstep(0.0, 0.08, fract(w.y * 0.22));
    albedo = mix(vec3(0.24, 0.23, 0.21), vec3(0.36, 0.34, 0.31), stone) * (0.76 + 0.24 * blockSeam);
    albedo *= 0.58 + 0.42 * mineral;
    float joint = abs(bridgeX - 10.1);
    albedo *= 0.67 + 0.33 * smoothstep(0.02, 0.28, joint);
    if (bridgeX > 10.1) {
      float bevel = smoothstep(0.25, 0.65, abs(bridgeX - 10.75));
      albedo *= 1.08 - bevel * 0.29;
      N = normalize(vec3(sign(w.x - 226.0) * sign(bridgeX - 10.75) * bevel * 0.62, 0.0, 0.82));
    } else {
      N = normalize(vec3((stone - 0.5) * 0.35, (blockSeam - 0.5) * 0.25, 1.0));
    }
    rough = mix(0.84, 0.22, u_rain * 0.75);
  } else if (!onBridge && waterDepth > 0.0) {
    // =====================================================================
    // Leito, correnteza e reflexos da margem
    // =====================================================================
    waterMask = 1.0;
    float z = clamp(waterDepth, 0.0, 15.0);
    vec2 flowDir = normalize(vec2(1.0, rSlope));
    vec3 wN = waterNormal(w, flowDir, u_time, windMag);
    float rRip = rainRipples(w, u_time);
    N = normalize(wN + vec3(rRip * 0.13, rRip * 0.12, 0.0));

    // Correnteza refrata o cascalho. A água absorve primeiro os tons quentes.
    vec2 bedPos = w + N.xy * (1.8 + z * 0.28);
    vec3 rock = textureGrad(u_gravel, bedPos / 78.0, dx / 78.0, dy / 78.0).rgb;
    vec3 bed = rock * rock * vec3(0.78, 0.84, 0.69);
    float caustic = smoothstep(0.055, 0.18, abs(N.y) + 0.28 * abs(N.x));
    bed *= 1.0 + caustic * u_sunAmt * sunVis * 0.65;
    float channel = fbm3(w * vec2(0.042, 0.13) - flowDir * u_time * 0.16);
    float depth = z * (0.62 + 0.76 * channel);
    vec3 trans = exp(-depth * vec3(0.46, 0.28, 0.22));
    vec3 waterBody = vec3(0.009, 0.058, 0.052) * (0.64 + channel * 0.68);
    vec3 under = mix(waterBody, bed, trans);

    // A superfície ondulada mistura o céu com o reflexo da outra margem (calibrado para qualquer pitch 3D).
    vec3 V = normalize(vec3(camToWorldDir(vec2(0.0, u_camPitch.y)), u_camPitch.x));
    float NdotV = clamp(dot(N, V), 0.0, 1.0);
    float oblique = smoothstep(0.10, 0.82, u_camPitch.y);
    float fresnel = 0.024 + (0.38 + 0.46 * oblique) * pow(1.0 - NdotV, 3.6);
    vec2 offset = worldToCamDir(N.xy * vec2(12.0, 38.0));
    vec2 reflectedUV = v_uv + offset / u_viewRect.zw;
    vec4 mirrored = textureLod(u_reflection, vec2(reflectedUV.x, 1.0 - reflectedUV.y), 0.0);
    vec2 nView = worldToCamDir(N.xy);
    float facet = smoothstep(-0.14, 0.17, -nView.y - 0.25 * nView.x);
    vec3 skyRefl = u_skyCol * mix(0.22, 0.18 + 0.64 * facet, oblique);
    vec3 envRefl = skyRefl * (1.0 - mirrored.a) + mirrored.rgb;
    float rim = exp(-z * 0.78);
    envRefl *= 1.0 - rim * 0.78;

    // Cintilação pontual nítida do sol nas ondas (sem estouro prateado na vista zenital)
    vec3 H = normalize(u_sunDir + V);
    float NdotH = max(0.0, dot(N, H));
    float glint = (pow(NdotH, 320.0) * 1.45 + pow(NdotH, 64.0) * 0.07) * (0.18 + 0.82 * oblique);

    // Espuma natural sutil apenas rente à muralha/margem e pilares da ponte
    float fNoise = fbm3(w * 0.45 - flowDir * u_time * 1.4);
    float edgeFoam = (1.0 - smoothstep(0.08, 1.15, z)) * smoothstep(0.56, 0.84, fNoise) * 0.42;
    float pierWake = exp(-pow(abs(w.x - 238.5) / 6.5, 2.0)) * smoothstep(0.58, 0.86, fNoise) * step(226.0, w.x) * 0.35;
    float foam = clamp(edgeFoam + pierWake, 0.0, 0.55);

    vec3 wLit = mix(
      under * (u_skyCol * 0.28 + u_sunCol * max(0.0, u_sunDir.z) * sunVis * 0.88 + vec3(0.03)),
      envRefl,
      clamp(fresnel + 0.05 * oblique + 0.115 * mirrored.a, 0.04, 0.58)
    );
    wLit += u_sunCol * glint * sunVis;
    wLit = mix(wLit, vec3(0.58, 0.64, 0.62) * (u_skyCol * 0.4 + u_sunCol * sunVis * 0.55 + vec3(0.06)), foam);
    wLit *= (1.0 - bridgeShadow) * (1.0 - rim * 0.62);
    wLit *= 0.64 + 0.36 * smoothstep(11.0, 14.0, bridgeX);

    albedo = wLit;
    waterEmission = wLit;
  } else if (isRoad || onBridge) {
    // =====================================================================
    // RUAS E AVENIDAS DE ASFALTO URBANO (agregado, faixas, faixa de pedestres, poças)
    // =====================================================================
    float agg = fbm4(w * 1.6);
    float micro = vnoise(w * 5.2);
    float aggDx = fbm4((w + vec2(0.22, 0.0)) * 1.6);
    float aggDy = fbm4((w + vec2(0.0, 0.22)) * 1.6);
    float patchWear = fbm3(w * 0.065);

    // Asfalto realista cinza-carvão escuro com variação mineral e marcas de pneu
    albedo = mix(vec3(0.048, 0.050, 0.054), vec3(0.086, 0.089, 0.094), agg * 0.65 + micro * 0.35);
    albedo *= (0.78 + 0.36 * patchWear) * aggregate * aggregate;

    // Trincas finas de asfalto envelhecido
    float crack = smoothstep(0.022, 0.0, abs(fbm3(w * 0.14 + 3.1) - 0.5));
    albedo *= (1.0 - crack * 0.38);

    // Sarjeta curva acompanhando fielmente o raio arredondado de cada esquina
    float gutter = onBridge ? smoothstep(7.2, 8.2, bridgeX) : (1.0 - smoothstep(0.0, 2.4, dBlock));
    float wheel = abs(min(dAv, dSt) - 3.6);
    albedo *= (1.0 - gutter * 0.30) * (1.0 - 0.12 * exp(-wheel * wheel * 0.28));

    // Pintura viária desgastada: linha central tracejada e faixas de pedestres após a curva da esquina!
    bool hasNSRoadHere = !inBy0 || abs(w.x - 226.0) <= 18.0;
    bool inCross = dAv < 17.5 && dSt < 17.5 && (hasNSRoadHere || dSt < 11.2);
    float paintWear = (0.62 + 0.38 * smoothstep(0.25, 0.75, agg)) * smoothstep(0.48, 1.12, aggregate);
    if (!inCross) {
      if (hasNSRoadHere && dAv < 0.55 && dSt > 22.0 && fract(w.y * 0.075) < 0.52) {
        albedo = mix(albedo, vec3(0.48, 0.37, 0.11), 0.72 * paintWear);
      } else if (dSt < 0.55 && dAv > 22.0 && fract(w.x * 0.075) < 0.52) {
        albedo = mix(albedo, vec3(0.48, 0.37, 0.11), 0.72 * paintWear);
      }
      // Faixas de pedestres (zebra) recuadas logo após a tangente do meio-fio arredondado!
      bool zebraNS = hasNSRoadHere && dAv < 8.4 && dSt >= 17.6 && dSt <= 22.2 && fract((w.x - 226.0) * 0.38) < 0.52;
      bool zebraEW = dSt < 8.4 && dAv >= 17.6 && dAv <= 22.2 && fract((w.y - 24.0) * 0.38) < 0.52;
      if (zebraNS || zebraEW) {
        albedo = mix(albedo, vec3(0.56, 0.56, 0.53), 0.68 * paintWear);
      }
    }

    N = normalize(vec3((agg - aggDx) * 1.4, (agg - aggDy) * 1.4, 1.0));
    // Asfalto molhado na chuva forma poças escuras espelhadas com ondículas!
    // A ponte recebe a chuva diretamente. A umidade do leito só afeta o terreno nas margens.
    float groundWet = smoothstep(-2.0, 6.0, distToRiver - bridgeHalfLen) * smoothstep(0.65, 0.95, moist);
    float wet = max(u_rain * 0.82, groundWet * 0.35);
    puddleMask = smoothstep(0.43, 0.73, wet - patchWear * 0.50 - agg * 0.12);
    albedo *= mix(1.0, 0.42, wet);
    if (puddleMask > 0.05) {
      float pRip = rainRipples(w * 1.15, u_time) * 0.15;
      N = normalize(mix(N, vec3(pRip, pRip * 0.85, 1.0), puddleMask * 0.92));
    }
    rough = mix(0.86, mix(0.28, 0.06, puddleMask), wet);
    specBoost = mix(0.03, mix(0.08, 0.21, puddleMask), wet);
  } else if (isWalk || isPlaza) {
    // =====================================================================
    // CALÇADA PORTUGUESA (PETIT-PAVÉ) E PRAÇAS PAVIMENTADAS EM PEDRA
    // =====================================================================
    float stoneScale = isPlaza ? 0.42 : 0.36;
    vec2 stonePos = w * stoneScale + (pavement.rg - 0.45) * 0.14;
    stonePos.x += mod(floor(stonePos.y), 2.0) * 0.5;
    vec2 tileUV = fract(stonePos);
    vec2 tileId = floor(stonePos);
    vec2 border = min(tileUV, 1.0 - tileUV);
    float seam = smoothstep(0.0, 0.075, min(border.x, border.y));
    float stoneVar = hash12(tileId + 7.3);
    float grime = fbm3(w * 0.14);

    // Calçada portuguesa radial clássica em praças com guia de granito perimetral (zero bolinhas!)
    float pDist = length(w - plazaCenter);
    bool plazaRing = isPlaza && (abs(pDist - 19.6) < 1.3 || abs(pDist - 13.5) < 0.9);
    bool darkMosaic = isPlaza && (plazaRing || (pDist < 19.0 && fract(atan(w.y - plazaCenter.y, w.x - plazaCenter.x) * 2.546) < 0.14 && pDist > 11.0));
    vec3 lightStone = mix(vec3(0.24, 0.235, 0.218), vec3(0.32, 0.31, 0.288), stoneVar);
    vec3 darkStone = mix(vec3(0.11, 0.115, 0.12), vec3(0.15, 0.155, 0.16), stoneVar);
    albedo = darkMosaic ? darkStone : lightStone;
    albedo *= (0.74 + 0.26 * seam) * (0.82 + 0.24 * grime);

    // Meio-fio curvo de granito lavrado acompanhando exatamente o arco de cada esquina + guia interna junto à grama!
    bool curb = (dBlock > -1.75 && dBlock <= 0.0) || (distToRiver < level + 2.2 && urbanEmbankment);
    bool lawnEdging = !isPlaza && dInnerEdge < 0.95;
    if (curb) {
      float curbBevel = smoothstep(0.0, 0.45, -dBlock) * smoothstep(-1.75, -1.3, dBlock);
      albedo = mix(vec3(0.20, 0.20, 0.19), vec3(0.34, 0.33, 0.31), stoneVar * 0.5 + curbBevel * 0.5);
    } else if (lawnEdging) {
      albedo *= 0.86 + 0.14 * smoothstep(0.0, 0.95, dInnerEdge);
    }

    albedo *= vec3(0.78, 0.77, 0.70) * mix(aggregate, mineral, 0.45);
    if (urbanEmbankment && waterDepth > -6.5) {
      float face = w.y < ry ? 1.9 : 0.6;
      float seamX = abs(fract(w.x * 0.16) - 0.5);
      float wall = 1.0 - smoothstep(face - 0.2, face, -waterDepth);
      albedo *= mix(1.0, 0.28 + 0.20 * mineral, wall) * (0.80 + 0.20 * smoothstep(0.0, 0.055, seamX));
      albedo += vec3(0.11) * (1.0 - smoothstep(0.05, 0.38, abs(-waterDepth - face)));
      float moss = smoothstep(0.40, 0.69, grime + (mineral - 1.0) * 0.26);
      albedo = mix(albedo, vec3(0.049, 0.091, 0.023) * mineral, moss * smoothstep(1.4, 6.2, -waterDepth));
    }
    float wet = clamp(u_rain * 0.78 + smoothstep(0.68, 0.95, moist) * 0.3, 0.0, 0.9);
    albedo *= mix(1.0, 0.55, wet);
    N = normalize(vec3((tileUV - 0.5) * (1.0 - seam) * 0.76, 1.0));
    rough = mix(0.84, 0.18, wet);
    specBoost = mix(0.03, 0.32, wet);
  } else {
    // =====================================================================
    // PARQUES, PRAÇAS E QUINTAIS: GRAMA POR LÂMINAS REAIS, TRILHAS E BARRO
    // =====================================================================
    float macroElev = fbm4(w * 0.015 + vec2(u_seedMod5 * 2.3));
    float mesoPatch = fbm3(w * 0.055 + vec2(11.3, 5.7));
    float cloverPatch = fbm3(w * 0.15 + vec2(41.2, 8.9));

    // Deslocamento físico da grama sob o corpo rolante do Orbe!
    vec2 toBody = w - u_bodyPos.xy;
    float dBody = length(toBody);
    float pressZone = (1.0 - smoothstep(1.0, 5.8, dBody)) * (1.0 - smoothstep(0.0, 7.0, u_bodyPos.z));
    vec2 bodyPush = dBody > 0.01 ? (toBody / dBody) * pressZone * 1.15 : vec2(0.0);

    vec2 grassP = w - bodyPush;

    // 2 camadas rotacionadas de lâminas individuais nítidas (18 iterações/px = 3x mais fluido!)
    vec2 wBend = wGust * (0.68 + 0.35 * grassStage * 0.5);
    float pxWorld = length(dx);
    float detail = 1.0 - smoothstep(0.20, 0.72, pxWorld);
    float bladeCov = 0.55;
    float bladeH = 0.38 + 0.24 * mesoPatch;
    float bladeTint = cloverPatch;
    float bladeNx = 0.0;
    if (detail > 0.02) {
      mat2 rot1 = mat2(0.766, 0.643, -0.643, 0.766);
      vec4 L1 = grassBladeLayer(grassP, wBend, 2.35, 11.0, clamp(pxWorld * 2.5, 0.015, 0.22));
      vec4 L2 = grassBladeLayer(rot1 * grassP, rot1 * wBend, 4.05, 43.0, clamp(pxWorld * 4.3, 0.016, 0.25));
      bladeCov = max(L1.x, L2.x * 0.92);
      bladeH = max(L1.y, L2.y * 0.94);
      bladeTint = L2.y >= L1.y ? L2.z : L1.z;
      bladeNx = L2.y >= L1.y ? L2.w : L1.w;
    }

    // A espécie, o solo entre touceiras e a umidade modulam a cor com nitidez real!
    vec3 g0 = vec3(0.056, 0.118, 0.026); // grama-batatais
    vec3 g1 = vec3(0.086, 0.128, 0.032); // capim-fino
    vec3 g2 = vec3(0.042, 0.106, 0.034); // grama-esmeralda
    vec3 grassBase = grassSp < 1.0 ? mix(g0, g1, grassSp) : mix(g1, g2, grassSp - 1.0);
    if (isUrbanLot) grassBase = mix(grassBase, vec3(0.064, 0.112, 0.036), 0.42);

    vec3 dryStraw = vec3(0.178, 0.162, 0.058);
    vec3 deepClover = vec3(0.028, 0.078, 0.022);
    vec3 rootEarth = vec3(0.036, 0.034, 0.018);

    vec3 grassCol = mix(grassBase, dryStraw, clamp((0.36 - moist) * 1.15 + (1.0 - macroElev) * 0.20 + (bladeTint > 0.86 ? 0.26 : 0.0), 0.0, 0.52));
    grassCol = mix(grassCol, deepClover, clamp((moist - 0.30) * 0.82 + cloverPatch * 0.34, 0.0, 0.48));

    // Textura macro suave apenas para variação de relevo/cor (0.28 em vez de 0.84 borrado!)
    float windSheen = clamp(windMag * 0.16, 0.0, 0.18);
    vec2 turfPos = grassP + bioWarp * 0.28 + wBend * 0.22;
    vec3 turf = textureGrad(u_turf, turfPos / 96.0, dx / 96.0, dy / 96.0).rgb;
    float tufts = smoothstep(0.22, 0.74, cloverPatch * 0.45 + mesoPatch * 0.55);
    float vitality = clamp(0.38 * tufts + moist * 0.52 + grassStage * 0.14, 0.0, 1.0);
    vec3 stain = mix(vec3(0.68, 0.96, 0.44), vec3(0.28, 1.06, 0.56), vitality);
    grassCol = mix(grassCol, turf * turf * stain, 0.28);

    // Contraste nítido entre frestas escuras da raiz e pontas de lâminas iluminadas pelo sol!
    float rootAo = mix(0.46, 1.0, smoothstep(0.04, 0.58, bladeCov) * (0.52 + 0.48 * bladeH));
    float tips = smoothstep(0.46, 0.92, bladeH) * bladeCov * detail;
    grassCol = mix(rootEarth, grassCol, mix(0.62, 1.0, clamp(bladeCov * detail + (1.0 - detail), 0.0, 1.0)));
    grassCol *= mix(0.84 + tufts * 0.28, rootAo * (0.80 + tufts * 0.26 + bladeH * 0.42 + windSheen), detail);
    grassCol += vec3(0.068, 0.095, 0.014) * tips * (0.55 + 0.75 * bladeTint);

    // Micro-flores silvestres nítidas (margaridinhas e botõezinhos-de-ouro) esparsas em parques!
    if (!isUrbanLot && detail > 0.12 && cloverPatch > 0.44) {
      vec2 fc = floor(grassP * 0.72);
      vec2 fl = fract(grassP * 0.72);
      vec2 fr = hash22(fc + 91.3);
      if (fr.x > 0.87) {
        vec2 fp = fl - (0.25 + 0.5 * hash22(fc + 47.1));
        float fd = length(fp);
        float fang = atan(fp.y, fp.x) + fr.y * 6.28;
        float petals = 0.075 + 0.042 * pow(0.5 + 0.5 * cos(fang * 5.0), 0.8);
        float bloom = (1.0 - smoothstep(petals - 0.02, petals + 0.015, fd)) * detail;
        if (bloom > 0.02) {
          vec3 petalCol = fr.y > 0.62 ? vec3(0.88, 0.72, 0.14) : (fr.y > 0.30 ? vec3(0.92, 0.90, 0.82) : vec3(0.76, 0.56, 0.88));
          vec3 flCol = mix(vec3(0.92, 0.68, 0.10), petalCol, smoothstep(0.025, 0.055, fd));
          grassCol = mix(grassCol, flCol, bloom * 0.92);
        }
      }
    }

    float fringe = 1.0 - smoothstep(0.0, 2.4, abs(distToRiver - level - 6.5));
    if (urbanEmbankment) grassCol *= 1.0 - fringe * (0.44 - mineral * 0.16);
    grassCol *= (1.0 - pressZone * 0.26);
    vec3 grassN = normalize(vec3(
      bladeNx * 0.52 * detail - wBend.x * 0.12 - bodyPush.x * 0.18,
      (bladeH - 0.35) * 0.34 * detail - wBend.y * 0.10 - bodyPush.y * 0.18,
      1.0
    ));

    // Margem natural de pedras e terra úmida fora da mureta urbana
    float bankT = urbanEmbankment ? 0.0 : smoothstep(-3.8, -0.15, waterDepth + (mesoPatch - 0.5) * 1.8);
    float sandGrain = fbm3(w * 1.4);
    float sandDx = fbm3((w + vec2(0.28, 0.0)) * 1.4);
    float sandDy = fbm3((w + vec2(0.0, 0.28)) * 1.4);
    vec2 bankPeb = riverbedPebbles(w * 0.55);
    vec3 sandCol = mix(vec3(0.18, 0.145, 0.095), vec3(0.29, 0.235, 0.155), sandGrain);
    sandCol = mix(sandCol, vec3(0.11, 0.105, 0.088), smoothstep(0.06, 0.22, bankPeb.x) * 0.48);
    float wetBank = smoothstep(-2.4, -0.05, waterDepth);
    sandCol = mix(sandCol, grit * grit, 0.82) * mix(1.0, 0.42, wetBank);
    vec3 sandN = normalize(vec3((sandGrain - sandDx) * 1.4, (sandGrain - sandDy) * 1.4, 1.0));

    albedo = mix(grassCol, sandCol, bankT);
    N = normalize(mix(grassN, sandN, bankT));
    rough = mix(0.90, mix(0.82, 0.16, wetBank), bankT);
    specBoost = mix(0.02, mix(0.04, 0.30, wetBank), bankT);

    // Quintais e pátios orgânicos dentro dos quarteirões urbanos (sem malha repetitiva!)
    if (isUrbanLot) {
      float yardNoise = fbm3(w * 0.045 + vec2(u_seedMod5 * 4.1, 13.7));
      float patioMask = smoothstep(0.46, 0.64, yardNoise);
      if (patioMask > 0.02) {
        vec2 puv = fract(w * 0.52);
        float pseam = smoothstep(0.0, 0.1, puv.x) * smoothstep(1.0, 0.9, puv.x) * smoothstep(0.0, 0.1, puv.y) * smoothstep(1.0, 0.9, puv.y);
        float pvar = hash12(floor(w * 0.52) + 3.1);
        vec3 courtyard = mix(vec3(0.18, 0.175, 0.162), vec3(0.24, 0.232, 0.214), pvar) * (0.78 + 0.22 * pseam);
        albedo = mix(albedo, courtyard * mix(1.0, 0.58, u_rain * 0.7), patioMask * 0.72);
        rough = mix(rough, mix(0.84, 0.22, u_rain * 0.7), patioMask * 0.72);
      }
    }
    float wearNoise = fbm3(w * 0.19 + 7.1);
    float dirtMask = smoothstep(0.08, 0.62, bareWear + (wearNoise - 0.5) * 0.28) * (1.0 - bankT * 0.75);
    if (dirtMask > 0.005) {
      float clod = fbm4(w * 0.72);
      float clodDx = fbm4((w + vec2(0.32, 0.0)) * 0.72);
      float clodDy = fbm4((w + vec2(0.0, 0.32)) * 0.72);
      vec3 loamDry = mix(vec3(0.14, 0.095, 0.055), vec3(0.23, 0.155, 0.09), clod);
      vec3 pathCol = mix(vec3(0.24, 0.18, 0.11), vec3(0.34, 0.26, 0.16), clod);
      vec3 soilCol = mix(loamDry, pathCol, clamp(pathSand * 1.3, 0.0, 1.0));

      float mudWet = smoothstep(0.34, 0.78, moist + u_rain * 0.22);
      float puddle = smoothstep(0.54, 0.82, moist + u_rain * 0.25 - clod * 0.22);
      soilCol *= mix(1.0, 0.36, mudWet) * mineral * (1.0 - smoothstep(0.18, 0.62, canalSample.g) * 0.38);
      vec3 soilN = normalize(vec3((clod - clodDx) * 1.8, (clod - clodDy) * 1.8, 1.0));
      float pRip = puddle > 0.05 ? rainRipples(w * 1.3, u_time) * 0.38 : 0.0;
      soilN = normalize(mix(soilN, vec3(pRip, pRip * 0.8, 1.0), puddle * 0.88));

      albedo = mix(albedo, soilCol, dirtMask);
      N = normalize(mix(N, soilN, dirtMask));
      puddleMask = max(puddleMask, puddle * dirtMask);
      rough = mix(rough, mix(0.88, 0.08, puddle), dirtMask);
      specBoost = mix(specBoost, mix(0.03, 0.50, puddle), dirtMask);
    }

    float rainWet = clamp(u_rain * 0.75 + smoothstep(0.70, 0.96, moist) * 0.30, 0.0, 0.85);
    albedo *= mix(1.0, 0.70, rainWet * (1.0 - bankT));
    rough = mix(rough, 0.36, rainWet * 0.45);
    specBoost = max(specBoost, rainWet * 0.12);

    float eDx = fbm4((w + vec2(1.5, 0.0)) * 0.015 + vec2(u_seedMod5 * 2.3)) - macroElev;
    float eDy = fbm4((w + vec2(0.0, 1.5)) * 0.015 + vec2(u_seedMod5 * 2.3)) - macroElev;
    N = normalize(N + vec3(-eDx * 0.75, -eDy * 0.75, 0.0));
  }

  // =====================================================================
  // ILUMINAÇÃO PBR UNIFICADA + REFLEXOS DE POSTES NAS POÇAS DE CHUVA
  // =====================================================================
  vec3 color;
  if (waterMask > 0.5) {
    color = waterEmission;
  } else {
    vec3 V = normalize(vec3(camToWorldDir(vec2(0.0, u_camPitch.y)), u_camPitch.x));
    float NdotL = max(0.0, dot(N, u_sunDir));
    vec3 direct = u_sunCol * NdotL * sunVis;
    float hemi = clamp(N.z * 0.65 - N.y * 0.35, 0.0, 1.0);
    vec3 ambient = mix(u_groundCol, u_skyCol, hemi) * (0.34 + 0.12 * (1.0 - totalShade) + u_rain * 0.18);

    vec3 H = normalize(u_sunDir + V);
    float shininess = mix(160.0, 8.0, rough);
    float spec = pow(max(0.0, dot(N, H)), shininess) * specBoost * (1.0 - rough * 0.72) * sunVis;
    float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 4.2) * (1.0 - rough) * (0.18 + 0.45 * puddleMask);

    color = albedo * (direct + ambient) + u_sunCol * spec + u_skyCol * fres;
    if (u_rain > 0.0 && puddleMask > 0.02) {
      vec2 jitter = worldToCamDir(N.xy * 7.5) / u_viewRect.zw;
      vec4 reflected = textureLod(u_reflection, vec2(v_uv.x, 1.0 - v_uv.y) + jitter, 0.0);
      vec3 wetSky = u_skyCol * 0.36 * (1.0 - reflected.a) + reflected.rgb;
      color = mix(color, wetSky, 0.28 * u_rain * puddleMask);
    }
  }

  // Cáustica e bioluminescência do Orbe no chão
  vec2 bodyShadowOff = u_sunDir.xy / max(0.35, u_sunDir.z) * (u_bodyPos.z * 0.55 + 0.8);
  float dOrbeGround = length(w - (u_bodyPos.xy - bodyShadowOff));
  float orbeCaustic = exp(-pow(dOrbeGround / 2.2, 2.0)) * sunVis * u_sunAmt * 0.18 * (1.0 - waterMask);
  color += vec3(0.55, 0.88, 0.58) * orbeCaustic;
  if (u_bodyGlow > 0.01) {
    float dGlow = length(w - u_bodyPos.xy);
    float att = exp(-dGlow * dGlow / (17.0 * 17.0));
    color += (waterMask > 0.5 ? vec3(0.3, 0.55, 0.48) : albedo * 2.0 + vec3(0.035)) * vec3(0.50, 0.92, 0.72) * att * u_bodyGlow * 0.88;
  }

  // Postes de iluminação pública e vitrines (reflexos dourados naturais no asfalto molhado sem estourar branco!)
  for (int i = 0; i < 12; i++) {
    if (i >= u_lightCount) break;
    vec4 L = u_lights[i];
    vec2 dv = w - L.xy;
    float d2 = dot(dv, dv);
    float r2 = L.z * L.z;
    if (d2 < r2) {
      float falloff = pow(1.0 - d2 / r2, 2.4) * L.w;
      vec3 lDir = normalize(vec3(-dv, 18.0));
      float ndl = max(0.20, dot(N, lDir));
      // Reflexo sutil quebrado pela micro-textura das poças de chuva e da água do rio
      float puddleShimmer = puddleMask * (0.06 + 0.12 * clamp(N.x * 2.5 + N.y * 2.5 + 0.5, 0.0, 1.0));
      float streak = abs(dv.x + N.x * 18.0 + N.y * 4.0);
      float waterShimmer = 0.12 + exp(-streak * streak * 0.07) * (0.55 + 1.4 * smoothstep(0.02, 0.18, abs(N.y)));
      vec3 surf = waterMask > 0.5 ? vec3(waterShimmer) : (albedo * 1.18 + vec3(0.012 + puddleShimmer));
      color += surf * u_lightCols[i] * falloff * ndl;
    }
  }

  if (u_knownMode > 0.5) {
    float luma = dot(color, vec3(0.299, 0.587, 0.114));
    color = mix(color, vec3(luma) * vec3(0.92, 0.96, 1.02), 0.22);
  }

  vec3 mistBg = u_knownMode > 0.5
    ? mix(vec3(0.022, 0.042, 0.048), vec3(0.045, 0.075, 0.082), mistDetail)
    : mix(u_fogCol * 0.88, u_fogCol * 1.12, mistNoise * 0.6 + mistDetail * 0.4);
  float edgeMist = smoothstep(0.05, 0.55, explored) * (1.0 - smoothstep(0.45, 0.98, explored));
  color = mix(mistBg, color, explored);
  color += mistBg * edgeMist * 0.18;

  outColor = vec4(color, 1.0);
}
`

// =========================================================================
// 2. DIRECTIONAL CAST SHADOW SHADER (vento turbulento coerente + fade na névoa)
// =========================================================================
export const SHADOW_VS = /* glsl */ `#version 300 es
precision highp float;

const vec2 CORNER[4] = vec2[4](vec2(0.0, 0.0), vec2(1.0, 0.0), vec2(0.0, 1.0), vec2(1.0, 1.0));

layout(location = 0) in vec4 a_posScale;
layout(location = 1) in vec4 a_uvRect;
layout(location = 2) in vec4 a_meta;

uniform vec4 u_viewRect;
uniform vec2 u_castVec;
uniform float u_time;
uniform float u_rain;

out vec2 v_uv;
out float v_heightFrac;
out vec2 v_worldBase;
out vec2 v_worldPos;

${COMMON_NOISE}
${CAMERA_GLSL}

void main() {
  vec2 c = CORNER[gl_VertexID];
  float flip = a_meta.w < 0.0 ? -1.0 : 1.0;
  float alt = abs(a_meta.w);
  float lx = (c.x - a_meta.x) * a_posScale.z * flip;
  float hAbove = (a_meta.y - c.y) * a_posScale.w;

  vec2 gust = a_meta.z > 0.01 ? windField(a_posScale.xy, u_time, u_rain) : vec2(0.0);
  float flutter = sin(u_time * 5.2 + a_posScale.x * 0.17 + c.x * 4.0) * length(gust) * 0.22;
  vec2 sway = (gust + vec2(flutter, 0.0)) * a_meta.z * max(0.0, hAbove) * 0.095;

  // A projeção continua abaixo da âncora para manter o pé na mesma posição.
  // A largura do sprite e a altura projetada acompanham o billboard ereto,
  // enquanto a direção da sombra gira junto com o mundo.
  vec2 swayCam = worldToCamDir(vec2(sway.x, sway.y * 0.3));
  vec2 castCam = worldToCamDir(u_castVec);
  vec2 local = vec2(lx, 0.0) + swayCam + castCam * (hAbove + alt * 1.55);
  vec2 worldShadow = a_posScale.xy + camToWorldDir(local);
  vec2 viewPos = worldToCam(worldShadow);
  vec2 ndc = ((viewPos - u_viewRect.xy) / u_viewRect.zw) * 2.0 - 1.0;
  gl_Position = vec4(ndc.x, -ndc.y, 0.0, 1.0);
  v_uv = mix(a_uvRect.xy, a_uvRect.zw, c);
  v_heightFrac = clamp(hAbove / max(1.0, a_posScale.w), 0.0, 1.0);
  v_worldBase = a_posScale.xy;
  v_worldPos = worldShadow;
}
`

export const SHADOW_FS = /* glsl */ `#version 300 es
precision highp float;

in vec2 v_uv;
in float v_heightFrac;
in vec2 v_worldBase;
in vec2 v_worldPos;
out vec4 outColor;

uniform sampler2D u_albedo;
uniform sampler2D u_fieldA;
uniform vec4 u_fieldRect;
uniform float u_skipExplore;
uniform float u_shadowAlpha;
uniform vec3 u_shadowTint;
uniform vec2 u_skyPos;
uniform float u_cloudCover;
uniform int u_seedInt;
uniform float u_sunAmt;
uniform float u_rain;

${COMMON_NOISE}

void main() {
  float a = texture(u_albedo, v_uv, 0.8 + v_heightFrac * 1.7).a;
  if (a < 0.14) discard;
  vec2 fuv = (v_worldPos - u_fieldRect.xy) / u_fieldRect.zw;
  float expMask = smoothstep(0.24, 0.78, texture(u_fieldA, clamp(fuv, 0.001, 0.999)).r);
  float cShade = cloudShade(v_worldBase, u_skyPos, u_cloudCover, u_seedInt, u_sunAmt);
  float att = mix(1.0, 0.28, cShade) * (1.0 - u_rain * 0.45) * (1.0 - v_heightFrac * 0.26) * expMask;
  float alpha = smoothstep(0.09, 0.92, a) * u_shadowAlpha * att;
  if (alpha < 0.005) discard;
  outColor = vec4(u_shadowTint, alpha);
}
`

// =========================================================================
// 3. PBR LIT SPRITE SHADER (ZERO PLÁSTICO EM FOLHAS/FRUTOS + VENTO TURBULENTO!)
// =========================================================================
export const SPRITE_VS = /* glsl */ `#version 300 es
precision highp float;

const vec2 CORNER[4] = vec2[4](vec2(0.0, 0.0), vec2(1.0, 0.0), vec2(0.0, 1.0), vec2(1.0, 1.0));

layout(location = 0) in vec4 a_posScale;
layout(location = 1) in vec4 a_uvRect;
layout(location = 2) in vec4 a_meta;

uniform vec4 u_viewRect;
uniform float u_time;
uniform float u_rain;

out vec2 v_uv;
out vec2 v_world;
out float v_flip;
out float v_heightFrac;
out float v_windMag;
uniform float u_mirror;

${COMMON_NOISE}
${CAMERA_GLSL}

void main() {
  vec2 c = CORNER[gl_VertexID];
  float flip = a_meta.w < 0.0 ? -1.0 : 1.0;
  float alt = abs(a_meta.w);
  float hFrac = clamp(a_meta.y - c.y, 0.0, 1.0);

  // Vento turbulento real: inclinação assimétrica durante rajadas + leve tremor nas extremidades das folhas
  vec2 gust = a_meta.z > 0.01 ? windField(a_posScale.xy + vec2(c.x * 8.0, 0.0), u_time, u_rain) : vec2(0.0);
  float gMag = length(gust);
  float flutter = sin(u_time * 6.4 + a_posScale.x * 0.21 + c.x * 5.2) * gMag * 0.35;
  float bend = hFrac * hFrac * a_meta.z;
  float swayX = (gust.x * 2.1 + flutter) * bend;
  float swayY = (gust.y * 0.55 + abs(gust.x) * 0.22) * bend;

  vec2 swayCam = worldToCamDir(vec2(swayX, swayY));
  vec2 flatXY = worldToCamFlat(a_posScale.xy);
  float altZ = alt / 0.88;
  vec2 camAnchor = u_camFocus + vec2(flatXY.x, flatXY.y * u_camPitch.x);
  vec2 local = vec2(
    (c.x - a_meta.x) * a_posScale.z * flip + swayCam.x,
    (c.y - a_meta.y) * a_posScale.w - altZ * u_camPitch.y + swayCam.y
  );
  vec2 viewPos = camAnchor + local;
  if (u_mirror > 0.5) viewPos.y = camAnchor.y - local.y * 1.35;
  vec2 ndc = ((viewPos - u_viewRect.xy) / u_viewRect.zw) * 2.0 - 1.0;
  float liftZ = max(0.0, (a_meta.y - c.y) * a_posScale.w) / max(0.32, u_camPitch.y) + altZ;
  float zDepth = u_mirror > 0.5 ? 0.0 : depthFor3D(flatXY, liftZ);
  gl_Position = vec4(ndc.x, -ndc.y, zDepth, 1.0);

  v_uv = mix(a_uvRect.xy, a_uvRect.zw, c);
  v_world = a_posScale.xy + camToWorldDir(vec2(local.x, local.y * 0.32));
  v_flip = flip;
  v_heightFrac = hFrac;
  v_windMag = gMag;
}
`

export const SPRITE_FS = /* glsl */ `#version 300 es
precision highp float;

in vec2 v_uv;
in vec2 v_world;
in float v_flip;
in float v_heightFrac;
in float v_windMag;
out vec4 outColor;

uniform sampler2D u_albedo;
uniform sampler2D u_normal;
uniform sampler2D u_fieldA;
uniform vec4 u_fieldRect;
uniform float u_skipExplore;

uniform vec3 u_sunDir;
uniform vec3 u_sunCol;
uniform vec3 u_skyCol;
uniform vec3 u_groundCol;
uniform vec3 u_fogCol;
uniform float u_sunAmt;
uniform float u_rain;
uniform float u_nightAmt;
uniform float u_cloudCover;
uniform int u_seedInt;
uniform vec2 u_skyPos;
uniform float u_time;
uniform float u_knownMode;
uniform vec3 u_bodyPos;
uniform float u_bodyGlow;
uniform int u_lightCount;
uniform vec4 u_lights[12];
uniform vec3 u_lightCols[12];
uniform float u_mask;

${COMMON_NOISE}
${CAMERA_GLSL}

void main() {
  vec4 texA = texture(u_albedo, v_uv);
  if (texA.a < 0.04) discard;
  vec2 fuv = (v_world - u_fieldRect.xy) / u_fieldRect.zw;
  float expMask = texture(u_fieldA, clamp(fuv, 0.001, 0.999)).r;
  float mistMask = smoothstep(0.02, 0.25, expMask);
  if (u_mask > 0.5) {
    outColor = vec4(0.0, smoothstep(0.04, 0.38, texA.a) * mistMask, 0.0, 0.0);
    return;
  }
  vec4 texN = texture(u_normal, v_uv);

  vec3 albedo = pow(texA.rgb, vec3(2.2));
  vec2 nxy = texN.rg * 2.0 - 1.0;
  nxy.x *= v_flip;
  vec3 N = normalize(vec3(nxy, sqrt(max(0.04, 1.0 - dot(nxy, nxy)))));
  float ao = texN.b;
  float mat = texN.a;
  // Faixas de material calibradas (zero brilho plástico em orgânicos!):
  // 0.00..0.19 = fosco mineral/madeira/fruto/telha/reboco
  // 0.20..0.34 = folhagem botânica (difuso fosco + leve translucidez nas bordas)
  // 0.38..0.50 = vidro, quartzo, água de chafariz, olho, pele molhada de anfíbio
  // > 0.52     = janelas iluminadas, vitrines comerciais e postes de luz à noite!

  float isEmissive = smoothstep(0.51, 0.62, mat);
  float emissiveStr = clamp((mat - 0.51) / 0.49, 0.0, 1.0) * isEmissive;
  float isFoliage = smoothstep(0.19, 0.23, mat) * (1.0 - smoothstep(0.32, 0.36, mat));
  float isGlossy = smoothstep(0.36, 0.43, mat) * (1.0 - isEmissive);

  float cShade = cloudShade(v_world, u_skyPos, u_cloudCover, u_seedInt, u_sunAmt);
  float sunVis = (1.0 - cShade * 0.80) * (1.0 - u_rain * 0.56);
  vec3 sunDir = vec3(worldToCamDir(u_sunDir.xy), u_sunDir.z);

  vec3 V = normalize(vec3(0.0, 0.24, 0.97));
  float wrapDiff = max(0.0, (dot(N, sunDir) + 0.18 * isFoliage) / (1.0 + 0.18 * isFoliage));

  // Translucidez botânica sutil (nunca lavada ou neon)
  float rimBack = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.8) * max(0.0, dot(N, sunDir) * 0.5 + 0.5);
  vec3 sss = albedo * vec3(1.05, 1.15, 0.45) * u_sunCol * rimBack * isFoliage * sunVis * ao * 0.32;

  // Especular rigorosamente restrito a vidro/cristal/olhos — ou chuva molhando superfícies!
  vec3 H = normalize(sunDir + V);
  float NdotH = max(0.0, dot(N, H));
  float specDry = isGlossy * pow(NdotH, 96.0) * 0.24;
  float specRain = u_rain * pow(NdotH, 64.0) * 0.10;
  float spec = (specDry + specRain) * sunVis * ao;

  vec3 wetAlbedo = albedo * mix(1.0, 0.74, u_rain * 0.65);

  float hemi = clamp(N.z * 0.55 - N.y * 0.45 + 0.15, 0.0, 1.0);
  vec3 ambient = mix(u_groundCol * 0.70, u_skyCol * 0.74, hemi) * (0.28 + 0.72 * ao) * (0.76 + 0.24 * v_heightFrac);

  vec3 color = wetAlbedo * (u_sunCol * wrapDiff * sunVis * (0.42 + 0.58 * ao) + ambient) + sss + u_sunCol * spec;

  // Iluminação local (bioluminescência do Orbe + postes de luz + vitrines)
  if (u_bodyGlow > 0.01) {
    vec2 dv = v_world - u_bodyPos.xy;
    float d2 = dot(dv, dv);
    if (d2 < 34.0 * 34.0) {
      float att = exp(-d2 / (22.0 * 22.0)) * u_bodyGlow;
      vec3 lDir = normalize(vec3(-worldToCamDir(dv), 10.0));
      color += wetAlbedo * vec3(0.50, 0.92, 0.72) * max(0.2, dot(N, lDir)) * att * 0.85;
    }
  }
  for (int i = 0; i < 12; i++) {
    if (i >= u_lightCount) break;
    vec4 L = u_lights[i];
    vec2 dv = v_world - L.xy;
    float d2 = dot(dv, dv);
    float r2 = L.z * L.z;
    if (d2 < r2) {
      float att = pow(1.0 - d2 / r2, 2.0) * L.w;
      vec3 lDir = normalize(vec3(-worldToCamDir(dv), 14.0));
      color += wetAlbedo * u_lightCols[i] * max(0.25, dot(N, lDir)) * att * 1.1;
    }
  }

  // Janelas acesas, vitrines e postes de luz acendendo ao anoitecer / chuva
  if (emissiveStr > 0.01) {
    float lampOn = mix(0.04, 1.35, clamp(u_nightAmt * 1.35 + u_rain * 0.35, 0.0, 1.0));
    // De dia, janelas refletem o céu escuro discretamente em vez de parecerem amarelas acesas
    float trees = smoothstep(0.35, 0.72, fbm3(v_world * vec2(0.54, 1.85)));
    vec3 dayGlass = mix(u_skyCol * 0.23, vec3(0.012, 0.027, 0.018), trees) * ao + u_sunCol * pow(NdotH, 90.0) * 0.15 * sunVis;
    float on = clamp(u_nightAmt * 1.4 + u_rain * 0.4 + (mat > 0.90 ? 0.5 : 0.0), 0.0, 1.0);
    vec3 litGlass = color * 0.38 + albedo * emissiveStr * lampOn * ao;
    color = mix(color, mix(dayGlass, litGlass, on), isEmissive);
  }

  if (u_knownMode > 0.5) {
    float luma = dot(color, vec3(0.299, 0.587, 0.114));
    color = mix(color, vec3(luma) * vec3(0.92, 0.96, 1.02), 0.22);
  }

  if (u_skipExplore < 0.5) {
    float mist = smoothstep(0.08, 0.65, expMask);
    vec3 mistCol = u_knownMode > 0.5 ? vec3(0.03, 0.055, 0.062) : u_fogCol;
    color = mix(mistCol, color, mist);
  }

  outColor = vec4(color, texA.a * mistMask);
}
`

// =========================================================================
// 4. ANALYTICAL 3D LIVING ORBE SHADER
// =========================================================================
export const ORBE_VS = /* glsl */ `#version 300 es
precision highp float;

const vec2 CORNER[4] = vec2[4](vec2(-1.0, -1.0), vec2(1.0, -1.0), vec2(-1.0, 1.0), vec2(1.0, 1.0));

uniform vec4 u_viewRect;
uniform vec2 u_center;
uniform float u_quadRadius;
uniform float u_bodyZ;
uniform float u_zScale;
uniform float u_height;

${CAMERA_GLSL}

out vec2 v_local;

void main() {
  vec2 c = CORNER[gl_VertexID];
  v_local = c * u_quadRadius;
  vec2 flatXY = worldToCamFlat(u_center);
  vec2 viewPos = u_camFocus + vec2(flatXY.x, flatXY.y * u_camPitch.x - u_bodyZ * u_camPitch.y) + v_local;
  vec2 ndc = ((viewPos - u_viewRect.xy) / u_viewRect.zw) * 2.0 - 1.0;
  float zDepth = depthFor3D(flatXY, u_bodyZ + u_height + 2.6);
  gl_Position = vec4(ndc.x, -ndc.y, zDepth, 1.0);
}
`

export const ORBE_FS = /* glsl */ `#version 300 es
precision highp float;

in vec2 v_local;
out vec4 outColor;

uniform float u_time;
uniform float u_height;
uniform vec2 u_squash;
uniform float u_sleep;
uniform float u_ill;
uniform float u_held;
uniform float u_wet;
uniform float u_energy;
uniform float u_pulse;
uniform float u_blink;
uniform float u_happy;
uniform float u_bliss;
uniform float u_wiggle;
uniform vec2 u_gaze;
uniform mat3 u_rotMat;
uniform vec3 u_sunDir;
uniform vec3 u_sunCol;
uniform vec3 u_skyCol;
uniform vec3 u_groundCol;
uniform float u_rain;
uniform float u_cloudShade;
uniform float u_nightAmt;
uniform float u_mask;

${COMMON_NOISE}
${CAMERA_GLSL}

vec3 cameraSunDir() {
  return vec3(worldToCamDir(u_sunDir.xy), u_sunDir.z);
}

float falloff(vec2 p) { return exp(-dot(p, p)); }

// A pupila acompanha o alvo. Os reflexos da córnea continuam presos à luz.
vec3 cornea(vec2 e, float aa, vec3 sky, vec3 light, vec3 H) {
  vec2 axis = e - u_gaze * vec2(0.24, 0.21);
  float radius = length(axis);
  float pupil = 0.59 + 0.18 * u_nightAmt + 0.10 * u_rain;
  float fibers = vnoise(axis * (23.0 / max(0.001, radius)));
  float iris = smoothstep(pupil - aa, pupil + aa, radius) * (1.0 - smoothstep(0.70, 0.96, radius));
  vec3 color = vec3(0.002, 0.004, 0.0035);
  color += iris * mix(vec3(0.26, 0.115, 0.023), vec3(0.52, 0.41, 0.12), fibers)
    * (0.36 + 0.34 * e.y) * (light * 0.67 + sky * 0.46);
  float reflectSky = smoothstep(0.18, 0.61, -e.y + 0.15 * e.x) * (1.0 - smoothstep(0.68, 1.0, length(e)));
  color += sky * reflectSky * 0.14;
  vec2 spark = e - H.xy * 0.70 - vec2(-0.08, 0.016);
  color += (0.4 * sky + light) * falloff(spark / (0.12 + aa * 0.42)) * 0.80;
  color += sky * falloff((e + vec2(0.39, 0.40)) / (0.078 + aa * 0.34)) * 0.83;
  return color;
}

vec3 expression(vec3 lit, vec2 face, vec3 shell, vec3 sky, vec3 light, vec3 H, float px) {
  float closed = max(u_blink, u_sleep);
  float happyEye = clamp(u_bliss * 0.95 + u_wiggle * 0.65, 0.0, 1.0) * (1.0 - u_sleep) * (1.0 - u_ill);
  float opening = 1.0 - closed;
  for (float side = -1.0; side <= 1.0; side += 2.0) {
    vec2 eye = vec2(side * 0.38, -0.078);
    vec2 radii = 0.17 * vec2(1.0 - side * u_gaze.x * 0.15, 1.16);
    vec2 e = (face - eye) / radii;
    float aa = clamp(px / radii.x * 0.6, 0.02, 0.42);
    float arch = mix(0.11, 0.42, happyEye);
    float lid = abs(e.y - arch * (e.x * e.x - 0.38) * closed);
    // As pálpebras cobrem a íris sem comprimir o globo ocular.
    float cut = length(vec2(e.x, lid / max(0.012, opening)));
    float mask = (1.0 - smoothstep(0.95 - aa, 0.95 + aa, cut)) * smoothstep(0.0, 0.1, opening);
    float socket = falloff((e + vec2(0.0, 0.18)) * 0.81);
    lit *= 1.0 - 0.73 * socket;
    float lower = 1.0 - smoothstep(0.035, 0.23 + aa, abs(length(e) - 1.03));
    lit += shell * (light + sky) * lower * 0.24 * max(0.0, e.y) * opening;
    if (mask > 0.0) lit = mix(lit, cornea(e, aa, sky, light, H), mask);
    float seam = 1.0 - smoothstep(0.044, 0.14 + aa, lid);
    lit = mix(lit, vec3(0.005, 0.012, 0.009), closed * seam * (1.0 - smoothstep(0.68, 1.01, abs(e.x))));
    float blush = falloff((face - vec2(side * 0.47, 0.11)) / vec2(0.20, 0.12));
    lit = mix(lit, lit + vec3(0.32, 0.10, 0.09) * (light * 0.45 + sky * 0.4 + 0.18), blush * u_happy * (1.0 - u_ill) * (1.0 - u_sleep) * 0.62);
  }
  vec2 mouth = face - vec2(0.0, 0.21);
  float width = mix(0.136, 0.195, clamp(u_happy * 0.7 + u_wiggle * 0.5, 0.0, 1.0) * (1.0 - u_ill));
  float curve = (0.021 + 0.052 * u_happy + 0.028 * u_wiggle - 0.05 * u_ill) * (1.0 - smoothstep(0.0, width, abs(mouth.x)));
  float line = 1.0 - smoothstep(0.009, 0.022 + px * 0.55, abs(mouth.y - curve));
  return mix(lit, vec3(0.006, 0.017, 0.010), line * 0.88 * (1.0 - smoothstep(width * 0.48, width, abs(mouth.x))));
}

// Misture as três projeções pelo ângulo da superfície para que as manchas
// mantenham a escala quando a lateral do Orbe gira para a frente.
vec3 pigmentation(vec3 p, float px) {
  vec3 weight = p * p;
  weight = weight * weight * weight;
  weight /= dot(weight, vec3(1.0));
  vec2 skew = vec2(0.33, -0.24);
  vec2 a = p.yz + p.x * skew;
  vec2 b = p.zx + p.y * skew;
  vec2 c = p.xy + p.z * skew;
  float blotch = dot(weight, vec3(fbm4(a * 4.6 + 1.4), fbm4(b * 4.6 + 1.4), fbm4(c * 4.6 + 1.4)));
  float fleck = dot(weight, vec3(vnoise(a * 24.0), vnoise(b * 24.0), vnoise(c * 24.0)));
  float grain = dot(weight, vec3(vnoise(a * 75.0), vnoise(b * 75.0), vnoise(c * 75.0)));
  return vec3(blotch, fleck, mix(grain, 0.5, smoothstep(0.014, 0.043, px)));
}

vec3 moss(vec2 q, float px, float down, vec3 light) {
  float z = sqrt(max(0.0001, 1.0 - dot(q, q)));
  // Transformação inversa da rotação. O mesmo ponto de pele acompanha o rolamento.
  vec3 local = vec3(q, z) * u_rotMat;
  vec3 tint = pigmentation(local, px);
  float blotch = tint.x, fleck = tint.y, grain = tint.z;
  float m = (fleck - 0.5) + 0.4 * (grain - 0.5);
  float detail = 1.0 - smoothstep(0.024, 0.11, px);
  vec2 face = q - u_gaze * vec2(0.205, 0.154) * (1.0 - u_sleep);
  float front = falloff(face * vec2(1.2, 1.8));
  float belly = smoothstep(-0.5, 0.50, q.y + (blotch - 0.48) * 0.65);
  vec3 shell = mix(vec3(0.006, 0.036, 0.018), vec3(0.13, 0.235, 0.051), smoothstep(0.24, 0.71, blotch));
  shell = mix(shell, vec3(0.24, 0.26, 0.12), belly * 0.64);
  shell *= 1.0 + (0.53 * m + 0.27 * (grain - 0.5)) * detail;
  float freckles = smoothstep(0.73, 0.92, fleck) * (1.0 - front);
  shell = mix(shell, vec3(0.88, 0.64, 0.16), freckles * 0.43 * detail);
  shell = mix(shell, shell.brg * vec3(1.4, 1.1, 0.4), u_ill * 0.84);

  vec3 N = normalize(vec3(q / u_squash, z) + vec3(m, grain - 0.5, 0.0) * 0.092 * detail);
  vec3 V = vec3(0.0, 0.0, 1.0);
  vec3 sunDir = cameraSunDir();
  vec3 H = normalize(sunDir + V);
  float nl = dot(N, sunDir);
  vec3 sky = mix(u_skyCol, vec3(0.65, 0.78, 0.92), 0.27 * (1.0 - u_nightAmt));
  vec3 hemi = mix(u_groundCol, sky, clamp(0.46 - 0.52 * N.y, 0.0, 1.0));
  vec3 lit = shell * (hemi * 0.64 + light * max(0.0, nl * 0.82 + 0.18));
  vec3 core = vec3(0.76, 0.78, 0.28);
  float rim = 1.0 - z;
  lit += core * light * (0.10 * rim * max(0.0, nl + 0.4) + 0.004);
  float scatter = falloff((q - vec2(-0.02, 0.18)) * 1.46);
  float glow = (0.73 + 0.27 * u_energy) * u_pulse;
  lit += core * glow * (scatter * (0.009 + 0.105 * u_nightAmt) + 0.035 * rim);
  float careGlow = clamp(u_bliss * 0.75 + u_wiggle * 0.65, 0.0, 1.0);
  if (careGlow > 0.01) {
    vec3 warmTint = mix(vec3(0.55, 0.96, 0.72), vec3(1.0, 0.72, 0.58), u_bliss);
    lit += warmTint * (0.08 * rim + 0.045 * scatter) * careGlow;
  }

  float wet = max(u_wet, u_rain * 0.74);
  float source = clamp(dot(N, H), 0.0, 1.0);
  float spec = pow(source, 290.0) * (0.35 + 1.25 * wet) + pow(source, 34.0) * 0.042;
  float horizon = smoothstep(0.14, 0.55, -reflect(-V, N).y + (blotch - 0.5) * 0.44);
  float gleam = rim * rim * rim;
  lit += light * spec + sky * (0.016 + 0.27 * gleam) * horizon * (0.78 + wet);
  lit += sky * 0.10 * gleam;
  lit *= 1.0 - 0.62 * smoothstep(0.54, 1.0, q.y) * down;
  return expression(lit, face, shell, sky, light, H, px);
}

void main() {
  float clear = (1.0 - u_cloudShade * 0.78) * (1.0 - u_rain * 0.62);
  // Raio compacto (~5,3 px de diâmetro vs portas simples de ~9,0 px e duplas de ~11–14 px)
  vec2 rad = vec2(2.65, 2.48) * u_squash;
  // A base fica ancorada ao chão quando o tórax se expande ou o corpo cede.
  vec2 center = vec2(0.0, mix(2.20 - rad.y, -0.25, smoothstep(0.0, 2.0, u_height)) - u_height);
  vec2 q = (v_local - center) / rad;
  float down = 1.0 - smoothstep(0.0, 3.0, u_height);
  q.y += smoothstep(0.58, 1.0, q.y) * 0.055 * down;
  float px = max(0.001, length(fwidth(q)) * 0.66);
  vec2 floorP = v_local - vec2(0.0, 2.05);
  vec3 sunDir = cameraSunDir();
  vec2 proj = sunDir.xy / max(0.42, sunDir.z) * vec2(0.90, 0.65) * (2.1 + u_height);
  vec2 projected = (floorP + proj) / (vec2(3.15, 1.50) + u_height * 0.20);
  float contact = falloff(floorP / vec2(1.95 * u_squash.x, 0.64)) * down;
  float shadow = (1.0 - smoothstep(0.32, 1.32 + u_height * 0.06, length(projected))) * clear;
  float shadeA = contact * 0.90 + shadow * mix(0.59, 0.18, u_nightAmt) * (1.0 - u_height * 0.045);
  vec4 result = vec4(0.003, 0.007, 0.006, min(0.93, shadeA));
  if (u_held > 0.0) {
    float ringD = (length(v_local - center) - 3.85 - sin(u_time * 5.0) * 0.35) / 0.95;
    float ring = exp(-ringD * ringD);
    result.rgb = mix(result.rgb, vec3(0.34, 0.83, 0.69), 0.58 * ring);
    result.a = max(result.a, ring * 0.42);
  }
  float alpha = 1.0 - smoothstep(1.0 - px, 1.0 + px, dot(q, q));
  if (u_mask > 0.5) {
    outColor = vec4(alpha, 0.0, 0.0, 1.0);
    return;
  }
  if (alpha > 0.0) {
    result.a = alpha + result.a * (1.0 - alpha);
    result.rgb = mix(result.rgb, moss(q, px, down, u_sunCol * clear), alpha / result.a);
  }
  if (result.a < 0.003) discard;
  outColor = result;
}
`

// =========================================================================
// 5. ATMOSPHERIC & RAIN FILAMENT PARTICLES SHADER
// =========================================================================
export const PARTICLE_VS = /* glsl */ `#version 300 es
precision highp float;

const vec2 CORNER[4] = vec2[4](vec2(-1.0, -1.0), vec2(1.0, -1.0), vec2(-1.0, 1.0), vec2(1.0, 1.0));

layout(location = 0) in vec4 a_posSize;
layout(location = 1) in vec4 a_color;
layout(location = 2) in vec2 a_rotKind;

uniform vec4 u_viewRect;
uniform vec2 u_rainWind;

${CAMERA_GLSL}

out vec2 v_local;
out vec4 v_color;
out float v_kind;

void main() {
  vec2 c = CORNER[gl_VertexID];
  vec2 viewPos;
  if (a_rotKind.y > 1.5 && a_rotKind.y < 2.5) {
    // Chuva 3D verdadeira: cai sempre do céu (-Z) até o chão (z = 0) em QUALQUER ângulo 360° da câmera!
    vec2 base = worldToCam3D(vec3(a_posSize.xy, a_rotKind.x));
    vec2 wDir = worldToCamDir(u_rainWind);
    vec2 sDir = normalize(vec2(wDir.x, wDir.y * u_camPitch.x + max(0.32, u_camPitch.y)));
    vec2 sPerp = vec2(-sDir.y, sDir.x);
    float len = a_posSize.w * clamp(u_camPitch.y * 1.12, 0.34, 1.05);
    viewPos = base + sPerp * (c.x * a_posSize.z) + sDir * (c.y * len);
  } else {
    float cs = cos(a_rotKind.x), sn = sin(a_rotKind.x);
    vec2 p = vec2(c.x * a_posSize.z, c.y * a_posSize.w);
    vec2 r = vec2(p.x * cs - p.y * sn, p.x * sn + p.y * cs);
    viewPos = worldToCam(a_posSize.xy + r);
  }
  vec2 ndc = ((viewPos - u_viewRect.xy) / u_viewRect.zw) * 2.0 - 1.0;
  gl_Position = vec4(ndc.x, -ndc.y, 0.0, 1.0);
  v_local = c;
  v_color = a_color;
  v_kind = a_rotKind.y;
}
`

export const PARTICLE_FS = /* glsl */ `#version 300 es
precision highp float;

in vec2 v_local;
in vec4 v_color;
in float v_kind;
out vec4 outColor;

void main() {
  float d = length(v_local);
  float a = 0.0;
  if (v_kind < 0.5) {
    a = exp(-d * d * 3.8);
  } else if (v_kind < 1.5) {
    float petal = length(vec2(v_local.x, v_local.y * 1.45));
    a = smoothstep(1.0, 0.45, petal);
  } else if (v_kind < 2.5) {
    // Filamento fino translúcido de gota de chuva em alta velocidade (motion blur real)
    float across = exp(-v_local.x * v_local.x * 7.5);
    float along = smoothstep(1.0, 0.15, abs(v_local.y)) * smoothstep(-1.0, 0.75, v_local.y);
    a = across * along;
  } else {
    // Micro-névoa de impacto de chuva fina no asfalto e na água
    a = exp(-pow((d - 0.75) * 9.0, 2.0)) * smoothstep(1.0, 0.85, d) * 0.7;
  }
  a *= v_color.a;
  if (a < 0.004) discard;
  outColor = vec4(v_color.rgb, a);
}
`

// =========================================================================
// 5B. REAL-TIME 3D ARCHITECTURAL & FURNITURE PBR MESH SHADER
// =========================================================================
export const MESH3D_VS = /* glsl */ `#version 300 es
precision highp float;

layout(location = 0) in vec3 a_pos;
layout(location = 1) in vec3 a_norm;
layout(location = 2) in vec2 a_uv;
layout(location = 3) in vec4 a_color;
layout(location = 4) in float a_matAo;

uniform vec4 u_viewRect;
uniform float u_zScale;
uniform float u_shadowPass;
uniform vec2 u_castVec;
uniform float u_mirror;
uniform vec2 u_skyPos;
uniform float u_cloudCover;
uniform int u_seedInt;
uniform float u_sunAmt;

${COMMON_NOISE}
${CAMERA_GLSL}

out vec3 v_pos;
out vec3 v_norm;
out vec2 v_uv;
out vec4 v_color;
out float v_mat;
out float v_ao;
out float v_camDist;
out float v_cShade;

void main() {
  v_pos = a_pos;
  v_norm = a_norm;
  v_uv = a_uv;
  v_color = a_color;
  v_mat = floor(a_matAo + 0.001);
  v_ao = clamp(fract(a_matAo) / 0.99, 0.05, 1.0);

  if (u_shadowPass > 0.5) {
    vec2 sw = a_pos.xy + u_castVec * (a_pos.z * u_zScale);
    vec2 viewPos = worldToCam(sw);
    vec2 ndc = ((viewPos - u_viewRect.xy) / u_viewRect.zw) * 2.0 - 1.0;
    v_pos = vec3(sw, a_pos.z);
    v_cShade = cloudShade(sw, u_skyPos, u_cloudCover, u_seedInt, u_sunAmt);
    v_camDist = 0.0;
    gl_Position = vec4(ndc.x, -ndc.y, 0.0, 1.0);
    return;
  }

  v_cShade = cloudShade(a_pos.xy, u_skyPos, u_cloudCover, u_seedInt, u_sunAmt);

  vec2 flatXY = worldToCamFlat(a_pos.xy);
  if (u_mirror > 0.5) {
    vec2 viewPos = u_camFocus + vec2(flatXY.x, flatXY.y * u_camPitch.x + a_pos.z * u_camPitch.y * 1.05);
    vec2 ndc = ((viewPos - u_viewRect.xy) / u_viewRect.zw) * 2.0 - 1.0;
    v_camDist = flatXY.y * u_camPitch.y - a_pos.z * u_camPitch.x;
    float zDepth = clamp(-v_camDist / 1400.0, -0.992, 0.992);
    gl_Position = vec4(ndc.x, -ndc.y, zDepth, 1.0);
    return;
  }

  vec2 viewPos = u_camFocus + vec2(flatXY.x, flatXY.y * u_camPitch.x - a_pos.z * u_camPitch.y);
  vec2 ndc = ((viewPos - u_viewRect.xy) / u_viewRect.zw) * 2.0 - 1.0;
  v_camDist = camDist3D(flatXY, a_pos.z);
  float zDepth = depthFor3D(flatXY, a_pos.z);
  gl_Position = vec4(ndc.x, -ndc.y, zDepth, 1.0);
}
`

export const MESH3D_FS = /* glsl */ `#version 300 es
precision highp float;

in vec3 v_pos;
in vec3 v_norm;
in vec2 v_uv;
in vec4 v_color;
in float v_mat;
in float v_ao;
in float v_camDist;
in float v_cShade;
out vec4 outColor;

uniform sampler2D u_fieldA;
uniform vec4 u_fieldRect;
uniform float u_skipExplore;

uniform vec3 u_sunDir;
uniform vec3 u_sunCol;
uniform vec3 u_skyCol;
uniform vec3 u_groundCol;
uniform vec3 u_fogCol;
uniform float u_sunAmt;
uniform float u_rain;
uniform float u_nightAmt;
uniform float u_cloudCover;
uniform int u_seedInt;
uniform vec2 u_skyPos;
uniform float u_time;
uniform float u_knownMode;
uniform vec3 u_bodyPos;
uniform float u_bodyGlow;
uniform int u_lightCount;
uniform vec4 u_lights[12];
uniform vec3 u_lightCols[12];

uniform float u_shadowPass;
uniform float u_shadowAlpha;
uniform vec3 u_shadowTint;
uniform float u_mirror;
uniform float u_mask;
uniform float u_bodyCamDist;

${COMMON_NOISE}
${CAMERA_GLSL}

// Perturbação de normal por micro-relevo em espaço de tela (cotangent bump mapping sem custo extra de ruído!)
vec3 perturbNormal(vec3 N, vec3 pos, float h, float strength) {
  vec3 dpdx = dFdx(pos);
  vec3 dpdy = dFdy(pos);
  float dhdx = dFdx(h);
  float dhdy = dFdy(h);
  vec3 r1 = cross(dpdy, N);
  vec3 r2 = cross(N, dpdx);
  float det = dot(dpdx, r1);
  if (abs(det) < 1e-6) return N;
  vec3 surfGrad = sign(det) * (dhdx * r1 + dhdy * r2);
  return normalize(abs(det) * N - surfGrad * strength);
}

// Microfacet PBR GGX + Visibilidade Smith Height-Correlated + Schlick Fresnel (gokayfem/shader-skills!)
vec3 ggxSpecular(vec3 N, vec3 V, vec3 L, float rough, vec3 F0) {
  vec3 H = normalize(L + V);
  float NdotV = max(0.001, dot(N, V));
  float NdotL = max(0.0, dot(N, L));
  float NdotH = max(0.0, dot(N, H));
  float VdotH = max(0.0, dot(V, H));
  float a = max(0.045, rough * rough);
  float a2 = a * a;
  float denom = NdotH * NdotH * (a2 - 1.0) + 1.0;
  float D = a2 / (3.14159265 * denom * denom + 1e-5);
  float gv = NdotL * sqrt(NdotV * NdotV * (1.0 - a2) + a2);
  float gl = NdotV * sqrt(NdotL * NdotL * (1.0 - a2) + a2);
  float Vis = 0.5 / max(0.001, gv + gl);
  vec3 F = F0 + (1.0 - F0) * pow(1.0 - VdotH, 5.0);
  return D * Vis * F * NdotL;
}

void main() {
  float expMask = 1.0;
  if (u_skipExplore < 0.5) {
    vec2 fuv = (v_pos.xy - u_fieldRect.xy) / u_fieldRect.zw;
    expMask = texture(u_fieldA, clamp(fuv, 0.001, 0.999)).r;
  }
  float mistMask = smoothstep(0.03, 0.28, expMask);
  if (mistMask < 0.02) discard;

  if (u_shadowPass > 0.5) {
    float att = mix(1.0, 0.28, v_cShade) * (1.0 - u_rain * 0.45) * smoothstep(0.24, 0.78, expMask);
    float alpha = u_shadowAlpha * att * 0.90;
    if (alpha < 0.006) discard;
    outColor = vec4(u_shadowTint, alpha);
    return;
  }

  if (u_mask > 1.5) {
    outColor = vec4(1.0, 0.0, 0.0, 1.0);
    return;
  }
  if (u_mask > 0.5) {
    if (v_camDist <= u_bodyCamDist + 1.5) discard;
    outColor = vec4(0.0, mistMask, 0.0, 0.0);
    return;
  }

  vec3 N = normalize(v_norm);
  int matId = int(v_mat + 0.5);
  vec3 albedo = v_color.rgb;
  float rough = 0.85;
  float metallic = 0.0;
  float specF0 = 0.04;
  float emissive = 0.0;
  float sheen = 0.0;
  float iridStr = 0.0;
  float sparkle = 0.0;
  float ao = v_ao;
  float bumpH = 0.0;
  float bumpStr = 0.0;

  // Biblioteca procedural PBR + micro-relevo estilo gokayfem/glsl-studies (17 materiais reais!)
  if (matId == 0) {
    // Reboco / caiação artesanal com marcas sutis de desempenadeira e intemperismo capilar na base
    float g1 = fbm3(v_uv * 0.35 + v_pos.xy * 0.03);
    float g2 = vnoise(v_uv * 2.4);
    float trowel = fbm3(vec2(v_uv.x * 0.18, v_uv.y * 0.55) + v_pos.xy * 0.02);
    float baseStain = 1.0 - smoothstep(0.0, 5.5, v_pos.z) * 0.14;
    albedo *= (0.87 + 0.18 * g1 + 0.08 * (trowel - 0.5) + 0.06 * (g2 - 0.5)) * baseStain;
    bumpH = g1 * 0.6 + g2 * 0.4;
    bumpStr = 0.08;
    rough = 0.90;
  } else if (matId == 1) {
    // Tijolinho aparente em amarração corrida com argamassa rebaixada em relevo real
    float row = floor(v_uv.y * 0.82);
    float stagger = mod(row, 2.0) * 0.5;
    vec2 cellUv = vec2(v_uv.x * 0.38 + stagger, v_uv.y * 0.82);
    vec2 brickId = floor(cellUv);
    vec2 f = fract(cellUv);
    float mortar = 1.0 - smoothstep(0.04, 0.11, f.x) * smoothstep(0.04, 0.11, 1.0 - f.x)
                       * smoothstep(0.06, 0.15, f.y) * smoothstep(0.06, 0.15, 1.0 - f.y);
    float tint = hash12(brickId + vec2(3.1, 7.7));
    float clay = vnoise(v_uv * 3.1);
    vec3 brickCol = albedo * (0.78 + 0.38 * tint + 0.08 * (clay - 0.5));
    vec3 mortarCol = vec3(0.28, 0.26, 0.23);
    albedo = mix(brickCol, mortarCol, mortar * 0.84);
    ao *= mix(1.0, 0.70, mortar);
    bumpH = (1.0 - mortar) * (0.75 + 0.25 * clay);
    bumpStr = 0.24;
    rough = 0.91;
  } else if (matId == 2) {
    // Telha cerâmica colonial / ardósia: variação real de queima por telha individual, calhas 3D, escorrimento e musgo!
    vec2 tileGrid = vec2(v_uv.x * 0.48, v_uv.y * 0.34);
    vec2 tileId = floor(tileGrid);
    vec2 tf = fract(tileGrid);
    float tileSeed = hash12(tileId + vec2(11.7, 23.3));
    float tileSeed2 = hash12(tileId * 1.7 + vec2(5.1, 19.9));
    // Cada telha tem leve variação de cor de forno (oclusão, ocre queimado, sienna escura, argila desbotada)
    vec3 kilnShift = mix(vec3(0.78, 0.72, 0.68), vec3(1.20, 1.08, 0.94), tileSeed);
    kilnShift = mix(kilnShift, vec3(0.64, 0.56, 0.52), smoothstep(0.84, 0.97, tileSeed2) * 0.55);
    float ridge = sin(tf.x * 3.14159);
    float groove = smoothstep(0.0, 0.14, tf.x) * smoothstep(1.0, 0.86, tf.x);
    float lip = smoothstep(0.84, 0.99, tf.y);
    float streak = fbm3(vec2(v_uv.x * 0.35, v_uv.y * 0.08) + v_pos.xy * 0.04);
    float moss = smoothstep(0.66, 0.90, fbm3(v_uv * 0.24 + v_pos.xy * 0.06)) * (0.45 + 0.55 * (1.0 - smoothstep(0.0, 16.0, v_uv.y)));
    albedo *= kilnShift * (0.80 + 0.22 * ridge) * (0.86 + 0.14 * groove) * (1.0 - 0.24 * lip) * (0.88 + 0.20 * streak);
    albedo = mix(albedo, vec3(0.07, 0.13, 0.05), moss * 0.42);
    ao *= (0.82 + 0.18 * groove) * (1.0 - 0.24 * lip);
    bumpH = ridge * 0.72 * groove - lip * 0.65 + (tileSeed - 0.5) * 0.14;
    bumpStr = 0.28;
    rough = mix(0.68, 0.90, moss + (1.0 - groove) * 0.3);
    specF0 = 0.05;
  } else if (matId == 3) {
    // Madeira nobre acetinada (veios longos suaves + poros sutis + bisel discreto entre tábuas)
    vec2 wp = vec2(v_uv.x * 0.16, v_uv.y * 0.72) + v_pos.xy * 0.018;
    float warp = fbm3(wp * 0.55) * 1.45;
    float rings = sin((wp.y * 2.3 + warp * 2.4) * 3.14159) * 0.5 + 0.5;
    float fineFiber = vnoise(vec2(v_uv.x * 0.9, v_uv.y * 5.2));
    float plank = smoothstep(0.93, 0.99, fract(v_uv.y * 0.36));
    albedo *= (0.85 + 0.16 * rings + 0.07 * (fineFiber - 0.5)) * (1.0 - 0.24 * plank);
    ao *= 1.0 - 0.14 * plank;
    bumpH = rings * 0.22 + fineFiber * 0.15 - plank * 0.65;
    bumpStr = 0.08;
    rough = mix(0.42, 0.62, rings * 0.5 + plank * 0.5);
    specF0 = 0.05;
  } else if (matId == 4) {
    // Pedra lavrada / granito arquitetônico / meio-fio (triplanar limpo sem estrias!)
    vec3 wN = abs(N);
    vec2 tp = wN.z > 0.6 ? v_pos.xy : (wN.x > wN.y ? v_pos.yz : v_pos.xz);
    float speck = vnoise(tp * 2.8);
    float macro = fbm3(tp * 0.32 + vec2(3.1, 7.4));
    float joint = max(smoothstep(0.95, 0.99, fract(v_uv.x * 0.18)), smoothstep(0.95, 0.99, fract(v_uv.y * 0.24)));
    albedo *= (0.86 + 0.18 * macro + 0.08 * (speck - 0.5)) * (1.0 - 0.18 * joint);
    bumpH = macro * 0.45 + speck * 0.28 - joint * 0.65;
    bumpStr = 0.12;
    rough = 0.80;
  } else if (matId == 5) {
    // Vidro arquitetônico / jarras de vidro / cristal com reflexo Fresnel do céu
    vec2 pane = fract(v_uv * 0.40);
    float mullion = v_pos.z > 4.5 ? max(1.0 - smoothstep(0.04, 0.085, pane.x), 1.0 - smoothstep(0.04, 0.085, pane.y)) : 0.0;
    float refl = fbm3(v_pos.xy * 0.08 + v_uv * 0.45);
    vec3 skyRefl = mix(u_skyCol * 0.34, vec3(0.03, 0.065, 0.058), refl);
    albedo = mix(mix(albedo * 0.62, skyRefl, 0.58), vec3(0.06, 0.06, 0.07), mullion * 0.70);
    rough = 0.10;
    specF0 = 0.08;
  } else if (matId == 6) {
    // Ferro forjado martelado e latão escovado (shader-studies: metal condutor real com micro-martelado!)
    vec2 hammer = voronoiEdge(v_uv * 1.45 + v_pos.xy * 0.18);
    float brushed = vnoise(vec2(v_uv.x * 5.2, v_uv.y * 1.4));
    float dimple = smoothstep(0.0, 0.48, hammer.x);
    albedo *= 0.84 + 0.18 * dimple + 0.12 * brushed;
    bumpH = dimple * 0.55 + brushed * 0.25;
    bumpStr = 0.12;
    metallic = 0.86;
    rough = mix(0.24, 0.42, 1.0 - dimple * 0.6);
  } else if (matId == 7) {
    // Cerâmica esmaltada / pisos / louças torneadas
    vec2 tileUv = fract(v_uv * 0.24);
    float isFloor = step(0.92, N.z);
    float grout = isFloor * max(smoothstep(0.93, 0.99, tileUv.x), smoothstep(0.93, 0.99, tileUv.y));
    float var = hash12(floor(v_uv * 0.24));
    float glaze = vnoise(v_uv * 2.2) * 0.06;
    albedo *= (0.93 + 0.11 * var * isFloor + glaze) * (1.0 - 0.26 * grout);
    bumpH = glaze * 2.0 - grout * 0.7;
    bumpStr = 0.14;
    rough = isFloor > 0.5 ? 0.36 : 0.18;
    specF0 = 0.06;
  } else if (matId == 8) {
    // Tecido tramado (gokayfem/glsl-studies/textiles: urdidura + trama cruzada + brilho aveludado rasante!)
    vec2 tp = v_uv * 3.8;
    vec2 cell = floor(tp);
    vec2 f = fract(tp);
    float checker = mod(cell.x + cell.y, 2.0);
    float warpThread = sin(f.x * 3.14159) * (0.55 + 0.45 * sin(f.y * 3.14159));
    float weftThread = sin(f.y * 3.14159) * (0.55 + 0.45 * sin(f.x * 3.14159));
    float weave = mix(warpThread, weftThread, checker);
    float fiber = vnoise(v_uv * 11.0);
    float stripe = smoothstep(0.45, 0.55, fract(v_uv.x * 0.28));
    albedo *= (0.86 + 0.16 * weave + 0.06 * (fiber - 0.5)) + (N.z > 0.2 && v_pos.z > 12.0 ? 0.12 * stripe : 0.0);
    ao *= 0.88 + 0.12 * weave;
    bumpH = weave * 0.75 + fiber * 0.25;
    bumpStr = 0.15;
    rough = 0.92;
    sheen = 0.28;
  } else if (matId == 9) {
    // Emissivo quente (janelas acesas à noite, postes, fogão, luminária em qualquer andar, vela, cruz)
    bool isHotEmberOrSign = v_color.r > v_color.g * 2.2;
    bool isIndoorLampOrMat = (v_color.r > 0.94) || (N.z > 0.95);
    bool alwaysOn = isHotEmberOrSign || isIndoorLampOrMat;
    float nightOn = clamp(u_nightAmt * 1.45 + u_rain * 0.38, 0.0, 1.0);
    emissive = alwaysOn ? mix(0.85, 1.45, nightOn) : mix(0.06, 1.38, nightOn);
    if (!alwaysOn && nightOn < 0.4) {
      vec3 dayGlass = mix(u_skyCol * 0.26, vec3(0.03, 0.05, 0.06), fbm3(v_pos.xy * 0.08 + v_uv * 0.5));
      albedo = mix(dayGlass, albedo, nightOn / 0.4);
      rough = mix(0.14, 0.52, nightOn / 0.4);
      specF0 = 0.08;
    } else {
      rough = 0.42;
    }
  } else if (matId == 10) {
    // Casca de árvore profundamente fissurada com micro-relevo real
    float furrow = fbm4(vec2(v_uv.x * 1.85, v_uv.y * 0.28) + v_pos.xy * 0.08);
    float ridge = smoothstep(0.30, 0.72, furrow);
    float lichen = smoothstep(0.74, 0.92, fbm3(v_uv * 0.45 + v_pos.xy * 0.12));
    albedo *= 0.60 + 0.54 * ridge;
    albedo = mix(albedo, vec3(0.14, 0.19, 0.11), lichen * 0.22);
    ao *= 0.76 + 0.24 * ridge;
    bumpH = ridge;
    bumpStr = 0.30;
    rough = 0.94;
  } else if (matId == 11) {
    // Casca lisa descamante rajada (pitangueira e goiabeira autênticas!)
    float patchN = fbm3(vec2(v_uv.x * 0.92, v_uv.y * 0.34) + v_pos.xy * 0.07);
    float peel = smoothstep(0.44, 0.56, patchN);
    float fine = vnoise(v_uv * 2.4);
    vec3 underBark = albedo * vec3(1.24, 1.06, 0.88);
    vec3 outerBark = albedo * vec3(0.74, 0.76, 0.78);
    albedo = mix(outerBark, underBark, peel) * (0.90 + 0.18 * fine);
    bumpH = (1.0 - peel) * 0.55 + fine * 0.2;
    bumpStr = 0.16;
    rough = 0.76;
  } else if (matId == 12) {
    // BASALTO VULCÂNICO (gokayfem/glsl-studies: fraturas ridgedFbm + clivagem Voronoi + líquen no topo!)
    vec2 rp = v_pos.xy * 0.22 + vec2(v_pos.z * 0.28, -v_pos.z * 0.16);
    float crag = ridgedFbm(rp * 1.35);
    vec2 crack = voronoiEdge(rp * 1.15);
    float seam = 1.0 - smoothstep(0.02, 0.11, crack.x);
    float pores = vnoise(rp * 7.5);
    float moss = smoothstep(0.48, 0.86, N.z) * smoothstep(0.54, 0.82, fbm3(v_pos.xy * 0.32 + 4.1));
    albedo *= 0.68 + 0.42 * crag + 0.12 * (pores - 0.5);
    albedo *= 1.0 - seam * 0.48;
    albedo = mix(albedo, vec3(0.08, 0.14, 0.06), moss * 0.55);
    ao *= (0.76 + 0.24 * crag) * (1.0 - seam * 0.35);
    bumpH = crag * 0.68 - seam * 0.85 + pores * 0.18;
    bumpStr = 0.34;
    rough = mix(0.72, 0.92, moss);
    specF0 = 0.05;
  } else if (matId == 13) {
    // ARENITO ESTRATIFICADO (03_bedded_canyon.glsl: estratos sedimentares warpedFbm + verniz de óxido!)
    float strataWarp = fbm3(v_pos.xy * 0.11 + vec2(v_pos.z * 0.06, 2.3)) * 1.8;
    float bed = v_pos.z * 1.15 + strataWarp;
    float bands = sin(bed * 3.14159) * 0.5 + 0.5;
    float fineBed = sin(bed * 9.5 + warpedFbm(v_pos.xy * 0.25) * 2.5) * 0.5 + 0.5;
    float groove = smoothstep(0.86, 0.98, fract(bed * 0.55));
    float sandGrit = vnoise(v_pos.xy * 4.8 + v_pos.z * 3.2);
    vec3 ochre = albedo * vec3(1.16, 0.96, 0.76);
    vec3 ironBand = albedo * vec3(0.82, 0.52, 0.36);
    vec3 creamBand = albedo * vec3(1.24, 1.14, 0.94);
    albedo = mix(ironBand, ochre, smoothstep(0.2, 0.8, bands));
    albedo = mix(albedo, creamBand, smoothstep(0.65, 0.95, fineBed) * 0.45);
    albedo *= (0.86 + 0.22 * sandGrit) * (1.0 - groove * 0.34);
    ao *= 1.0 - groove * 0.28;
    bumpH = bands * 0.45 + fineBed * 0.28 - groove * 0.90 + sandGrit * 0.16;
    bumpStr = 0.32;
    rough = 0.86;
  } else if (matId == 14) {
    // QUARTZO CRISTALINO (minerals: núcleo glacial translúcido + contraste de facetas + brilho prismático!)
    float stria = sin(v_uv.y * 12.0 + vnoise(v_uv * 1.8) * 1.6) * 0.5 + 0.5;
    float internalCloud = warpedFbm(v_pos.xy * 0.38 + v_pos.z * 0.28);
    float tipClear = clamp((v_pos.z - 1.2) / 5.2, 0.0, 1.0);
    vec3 rootMilky = vec3(0.64, 0.68, 0.72);
    vec3 crystalCore = mix(vec3(0.28, 0.44, 0.56), vec3(0.58, 0.74, 0.84), internalCloud);
    albedo = mix(rootMilky, crystalCore, 0.32 + 0.58 * tipClear) * (0.90 + 0.14 * stria);
    bumpH = stria * 0.28 + internalCloud * 0.18;
    bumpStr = 0.08;
    rough = 0.07;
    specF0 = 0.14;
    sheen = 0.72;
  } else if (matId == 15) {
    // GRANITO NATURAL TRIPLANAR (66_inselberg_pediment.glsl: grãos minerais finos + mica cintilante, sem listras!)
    vec3 wN = abs(N);
    vec2 gp = wN.z > 0.58 ? v_pos.xy : (wN.x > wN.y ? v_pos.yz : v_pos.xz);
    vec2 g1 = voronoiEdge(gp * 2.2);
    float grainFine = vnoise(gp * 7.8);
    float macroWeather = fbm3(gp * 0.28 + vec2(4.3, 9.1));
    float feldspar = smoothstep(0.22, 0.78, g1.y);
    float biotite = smoothstep(0.74, 0.86, grainFine);
    float quartzFlecks = smoothstep(0.62, 0.82, vnoise(gp * 11.5 + 3.7));
    vec3 granCol = albedo * (0.86 + 0.22 * macroWeather);
    granCol = mix(granCol * 0.90, granCol * vec3(1.10, 1.07, 1.02), feldspar * 0.65);
    granCol = mix(granCol, vec3(0.14, 0.15, 0.16), biotite * 0.48);
    granCol = mix(granCol, vec3(0.68, 0.70, 0.72), quartzFlecks * 0.24);
    float fissure = 1.0 - smoothstep(0.015, 0.065, voronoiEdge(gp * 0.38 + 1.9).x);
    float moss = smoothstep(0.58, 0.90, N.z) * smoothstep(0.56, 0.84, fbm3(v_pos.xy * 0.26 + 9.3));
    albedo = mix(granCol * (1.0 - fissure * 0.28), vec3(0.09, 0.15, 0.06), moss * 0.48);
    ao *= (0.88 + 0.12 * smoothstep(0.0, 0.32, g1.x)) * (1.0 - fissure * 0.22);
    bumpH = macroWeather * 0.45 + g1.x * 0.28 + grainFine * 0.18 - fissure * 0.65;
    bumpStr = 0.15;
    rough = mix(0.72, 0.92, moss);
    sparkle = step(0.935, hash12(floor(gp * 9.5))) * (1.0 - moss);
  } else if (matId == 16) {
    // ÁGUA REALISTA DE CHAFARIZ (ondas concêntricas reais a partir do centro + profundidade esmeralda + espuma central!)
    float rDist = length(v_uv);
    float rip1 = sin(rDist * 2.4 - u_time * 4.8) * 0.5 + 0.5;
    float rip2 = fbm3(v_pos.xy * 0.45 - vec2(u_time * 0.65, u_time * 0.48));
    float centerFoam = smoothstep(4.6, 2.2, rDist) * smoothstep(0.45, 0.82, rip2) * 0.48;
    float edgeDeep = smoothstep(11.6, 5.2, rDist);
    vec3 shallowCol = vec3(0.032, 0.115, 0.125);
    vec3 deepCol = vec3(0.012, 0.068, 0.082);
    albedo = mix(shallowCol, deepCol, edgeDeep) * (0.85 + 0.30 * (rip1 * 0.5 + rip2 * 0.5));
    albedo = mix(albedo, vec3(0.54, 0.62, 0.64), centerFoam);
    bumpH = rip1 * 0.52 + rip2 * 0.48;
    bumpStr = 0.18;
    rough = 0.09;
    specF0 = 0.09;
  } else if (matId == 17) {
    // PENAS DE AVES (bárbulas estriadas + camadas sobrepostas + brilho sedoso da plumagem!)
    float barb = sin(v_uv.x * 16.0 + v_uv.y * 8.0 + fbm3(v_uv * 2.5) * 2.2) * 0.5 + 0.5;
    float layer = smoothstep(0.76, 0.98, fract(v_uv.y * 1.8 + vnoise(v_uv * 2.0) * 0.3));
    albedo *= (0.86 + 0.22 * barb) * (1.0 - layer * 0.20);
    bumpH = barb * 0.55 - layer * 0.45;
    bumpStr = 0.14;
    rough = 0.54;
    sheen = 0.34;
    iridStr = 0.18;
  } else if (matId == 18) {
    // ASAS DE BORBOLETA (nervuras de quitina escura + ocelos + iridescência estrutural tipo Morpho!)
    vec2 wp = v_uv;
    float rim = smoothstep(0.76, 0.98, wp.x);
    float veins = 1.0 - smoothstep(0.03, 0.11, abs(fract(wp.y * 5.2 + wp.x * 0.5) - 0.5));
    float ocellus = 1.0 - smoothstep(0.06, 0.17, length(wp - vec2(0.68, 0.48)));
    float spotWhite = smoothstep(0.84, 0.93, wp.x) * step(0.62, sin(wp.y * 28.0));
    float scales = vnoise(wp * 24.0);
    albedo *= 0.88 + 0.22 * scales;
    albedo = mix(albedo, vec3(0.015, 0.014, 0.018), clamp(rim * 0.88 + veins * 0.62, 0.0, 0.94));
    albedo = mix(albedo, vec3(0.92, 0.84, 0.56), ocellus * 0.45 + spotWhite * 0.55);
    bumpH = scales * 0.35 + veins * 0.5;
    bumpStr = 0.10;
    rough = 0.26;
    specF0 = 0.08;
    sheen = 0.36;
    iridStr = 0.42 * (1.0 - rim * 0.75);
  } else if (matId == 19) {
    // PELE ÚMIDA DE ANFÍBIO (brilho mucoso clearcoat + micro-glândulas + manchas dorsais orgânicas!)
    vec2 ap = v_pos.xy * 1.4 + vec2(v_pos.z * 1.2, 0.0);
    float glands = vnoise(ap * 6.5);
    float mottle = smoothstep(0.42, 0.72, warpedFbm(ap * 0.95));
    albedo *= (0.82 + 0.30 * mottle) * (0.94 + 0.12 * glands);
    bumpH = glands * 0.65 + mottle * 0.25;
    bumpStr = 0.14;
    rough = 0.12;
    specF0 = 0.08;
  } else if (matId == 20) {
    // ESCAMAS DE RÉPTIL / LAGARTO (mosaico Voronoi hexagonal/losangular em relevo real + queratina acetinada!)
    vec2 sp = vec2(v_uv.x * 2.8, v_uv.y * 3.4);
    vec2 sc = voronoiEdge(sp);
    float scaleLip = smoothstep(0.02, 0.18, sc.x);
    float band = sin(v_uv.y * 2.6 + fbm3(sp * 0.25) * 1.6) * 0.5 + 0.5;
    albedo *= (0.76 + 0.32 * scaleLip) * mix(0.82, 1.18, band);
    ao *= 0.80 + 0.20 * scaleLip;
    bumpH = scaleLip * 0.85 + sc.y * 0.15;
    bumpStr = 0.26;
    rough = 0.36;
    specF0 = 0.06;
  } else if (matId == 21) {
    // PELAGEM DE ROEDOR (gokayfem/glsl-studies/fur: fios direcionais + pontas agouti + halo aveludado!)
    vec2 fp = vec2(v_uv.x * 9.5, v_uv.y * 2.4);
    float hairs = vnoise(fp + vec2(fbm3(v_uv * 2.5) * 1.4, 0.0));
    float guardTips = smoothstep(0.58, 0.88, vnoise(fp * 1.8 + 4.3));
    albedo *= 0.76 + 0.32 * hairs + 0.20 * guardTips;
    bumpH = hairs * 0.75 + guardTips * 0.25;
    bumpStr = 0.20;
    rough = 0.88;
    sheen = 0.56;
  } else if (matId == 22) {
    // PELE ORGÂNICA AVELUDADA DO ORGANISMO (triplanar sem estiramento + manchas musgosas + penugem fina!)
    vec3 wN = abs(N);
    vec2 sp = wN.z > 0.58 ? v_pos.xy : (wN.x > wN.y ? v_pos.yz : v_pos.xz);
    float blotch = fbm3(sp * 0.65 + vec2(3.7, 9.1));
    float velour = vnoise(sp * 4.8);
    float pores = vnoise(sp * 11.5);
    float freckle = smoothstep(0.76, 0.93, velour) * smoothstep(0.15, 0.75, N.z);
    albedo *= 0.82 + 0.30 * smoothstep(0.22, 0.76, blotch) + 0.08 * (pores - 0.5);
    albedo = mix(albedo, albedo * vec3(1.32, 1.18, 0.72), freckle * 0.34);
    bumpH = blotch * 0.35 + velour * 0.45 + pores * 0.20;
    bumpStr = 0.14;
    rough = 0.62;
    specF0 = 0.045;
    sheen = 0.46;
  } else if (matId == 23) {
    // PELE MACIA DA BARRIGA / BOCHECHAS / FRUTOS ESPRITANDO (aveludado quente translúcido)
    vec3 wN = abs(N);
    vec2 sp = wN.z > 0.58 ? v_pos.xy : (wN.x > wN.y ? v_pos.yz : v_pos.xz);
    float soft = fbm3(sp * 0.9 + vec2(1.4, 5.2));
    float fine = vnoise(sp * 6.5);
    albedo *= 0.90 + 0.16 * soft + 0.06 * (fine - 0.5);
    bumpH = fine * 0.55 + soft * 0.25;
    bumpStr = 0.08;
    rough = 0.54;
    specF0 = 0.05;
    sheen = 0.38;
  } else if (matId == 24) {
    // LONA PESADA TRAMADA DA MALA DE EXPLORADOR (sarja cruzada + pátina de viagem + costuras!)
    vec2 cp = v_uv * 2.9;
    float twill = sin((cp.x + cp.y) * 3.14159) * 0.5 + 0.5;
    float crossW = sin((cp.x - cp.y) * 3.14159) * 0.5 + 0.5;
    float weave = twill * 0.65 + crossW * 0.35;
    float patina = fbm3(v_uv * 0.48 + v_pos.xy * 0.12);
    float grit = vnoise(v_uv * 8.5);
    albedo *= (0.80 + 0.26 * patina) * (0.90 + 0.16 * weave + 0.06 * (grit - 0.5));
    ao *= 0.88 + 0.12 * weave;
    bumpH = weave * 0.68 + grit * 0.32;
    bumpStr = 0.22;
    rough = 0.88;
    sheen = 0.22;
  }

  // Aplica micro-relevo real à normal 3D (faz sulcos, tramas, estratos e grãos reagirem à luz solar!)
  if (bumpStr > 0.001) {
    N = perturbNormal(N, v_pos, bumpH, bumpStr);
  }

  float cShade = v_cShade;
  float sunVis = (1.0 - cShade * 0.78) * (1.0 - u_rain * 0.54);

  // Luz solar arquitetônica + GGX PBR calibrado para todas as fachadas, rochas e objetos em 360°
  vec3 sunKey = normalize(vec3(u_sunDir.x, abs(u_sunDir.y) * 0.55 + 0.22, u_sunDir.z));
  vec3 V = normalize(vec3(camToWorldDir(vec2(0.0, u_camPitch.y)), u_camPitch.x));
  float ndl = max(0.0, dot(N, sunKey));
  float wrap = max(0.0, (dot(N, sunKey) + 0.26) / 1.26);
  vec3 direct = u_sunCol * mix(ndl, wrap, 0.20) * sunVis;

  // Hemisfério céu/chão com distinção sutil de orientação para leitura 3D impecável
  float hemi = clamp(N.z * 0.55 + 0.45, 0.0, 1.0);
  float sideContrast = 0.88 + 0.12 * clamp(dot(N.xy, vec2(0.45, 0.85)) * 0.5 + 0.5, 0.0, 1.0);
  vec3 ambient = mix(u_groundCol * 0.85, u_skyCol * 0.92, hemi) * (0.40 + 0.60 * ao) * sideContrast;

  vec3 wetAlbedo = albedo * mix(1.0, 0.76, u_rain * (0.25 + 0.65 * max(0.0, N.z)));
  float effRough = mix(rough, min(rough, 0.22), u_rain * 0.55 * max(0.0, N.z));
  vec3 F0 = mix(vec3(specF0), wetAlbedo, metallic);
  vec3 diffAlbedo = wetAlbedo * (1.0 - metallic * 0.82);

  vec3 specCol = ggxSpecular(N, V, sunKey, effRough, F0) * u_sunCol * sunVis * (0.35 + 0.65 * ao);
  // Reflexo ambiental Fresnel em metais, vidro, quartzo e água de chafariz
  float NdotV = clamp(dot(N, V), 0.0, 1.0);
  float envFres = pow(1.0 - NdotV, 4.0);
  vec3 envSpec = mix(F0, vec3(1.0), envFres) * u_skyCol * (1.0 - effRough) * (0.22 + 0.42 * metallic + 0.35 * step(13.5, v_mat) * step(v_mat, 14.5)) * ao;

  // Brilho aveludado rasante em tecidos/pelagem (sheen), iridescência estrutural em asas e cintilação de mica!
  vec3 sheenCol = vec3(0.0);
  if (sheen > 0.01) {
    vec3 rimTint = matId == 14 ? vec3(0.72, 0.90, 1.0) : mix(wetAlbedo, vec3(1.0), 0.35);
    sheenCol = rimTint * pow(1.0 - NdotV, 2.8) * sheen * (u_skyCol * 0.5 + u_sunCol * sunVis * 0.4) * ao;
  }
  if (iridStr > 0.01) {
    // Iridescência estrutural de interferência óptica (gokayfem: deslocamento espectral pelo ângulo de visão!)
    vec3 irid = 0.5 + 0.5 * cos(6.28318 * (NdotV * 1.35 + dot(N, sunKey) * 0.45 + vec3(0.0, 0.33, 0.67)));
    sheenCol += irid * mix(wetAlbedo, vec3(0.85, 0.95, 1.0), 0.45) * pow(1.0 - NdotV * 0.65, 2.2) * iridStr * (0.45 + 0.55 * sunVis) * 0.72;
  }
  if (sparkle > 0.5) {
    vec3 H = normalize(sunKey + V);
    float micaGlint = pow(max(0.0, dot(N, H)), 18.0) * (0.5 + 0.5 * sin(dot(v_pos.xy, vec2(17.3, 29.1)) + V.x * 18.0));
    specCol += u_sunCol * micaGlint * sunVis * 0.85;
  }

  vec3 color = diffAlbedo * (direct * (0.42 + 0.58 * ao) + ambient) + specCol + envSpec + sheenCol;

  // Emissão própria de lâmpadas, lareiras, fogões, velas e janelas acesas
  if (emissive > 0.01) {
    color += albedo * emissive * (0.75 + 0.25 * ao);
  }

  // Bioluminescência do Orbe iluminando paredes, escadas e móveis próximos
  if (u_bodyGlow > 0.01) {
    vec2 dv = v_pos.xy - u_bodyPos.xy;
    float d2 = dot(dv, dv);
    if (d2 < 36.0 * 36.0) {
      float att = exp(-d2 / (22.0 * 22.0)) * u_bodyGlow;
      vec3 lDir = normalize(vec3(-dv, max(4.0, 10.0 - v_pos.z * 0.2)));
      color += wetAlbedo * vec3(0.50, 0.92, 0.72) * max(0.28, dot(N, lDir) * 0.6 + 0.4) * att * 0.95;
    }
  }

  // Postes, vitrines, luminárias e fogões acesos
  for (int i = 0; i < 12; i++) {
    if (i >= u_lightCount) break;
    vec4 L = u_lights[i];
    vec2 dv = v_pos.xy - L.xy;
    float d2 = dot(dv, dv);
    float r2 = L.z * L.z;
    if (d2 < r2) {
      float att = pow(1.0 - d2 / r2, 2.0) * L.w;
      vec3 lDir = normalize(vec3(-dv, 14.0));
      color += wetAlbedo * u_lightCols[i] * max(0.28, dot(N, lDir) * 0.6 + 0.4) * att * 1.15;
    }
  }

  if (u_knownMode > 0.5) {
    float luma = dot(color, vec3(0.299, 0.587, 0.114));
    color = mix(color, vec3(luma) * vec3(0.92, 0.96, 1.02), 0.22);
  }

  if (u_skipExplore < 0.5) {
    float mist = smoothstep(0.08, 0.65, expMask);
    vec3 mistCol = u_knownMode > 0.5 ? vec3(0.03, 0.055, 0.062) : u_fogCol;
    color = mix(mistCol, color, mist);
  }

  outColor = vec4(color, v_color.a * mistMask);
}
`

// =========================================================================
// 5C. RESOLUTION-INDEPENDENT PROCEDURAL 3D BOTANICAL FOLIAGE SHADER
// =========================================================================
export const FOLIAGE_VS = /* glsl */ `#version 300 es
precision highp float;

const vec2 CORNER[4] = vec2[4](vec2(-1.0, -1.0), vec2(1.0, -1.0), vec2(-1.0, 1.0), vec2(1.0, 1.0));

layout(location = 0) in vec4 a_posSize;   // x, y, z, radius
layout(location = 1) in vec4 a_colSeed;   // r, g, b, seed
layout(location = 2) in vec2 a_shapeAo;   // shape(0..4), ao

uniform vec4 u_viewRect;
uniform float u_zScale;
uniform float u_time;
uniform float u_rain;
uniform float u_shadowPass;
uniform vec2 u_castVec;
uniform float u_mirror;
uniform vec2 u_skyPos;
uniform float u_cloudCover;
uniform int u_seedInt;
uniform float u_sunAmt;

${COMMON_NOISE}
${CAMERA_GLSL}

out vec2 v_local;
out vec3 v_worldPos;
out vec3 v_color;
out float v_seed;
out float v_shape;
out float v_ao;
out float v_camDist;
out float v_cShade;

void main() {
  vec2 c = CORNER[gl_VertexID];
  v_local = c;
  v_color = a_colSeed.rgb;
  v_seed = a_colSeed.w;
  v_shape = a_shapeAo.x;
  v_ao = a_shapeAo.y;

  // Vento turbulento orgânico nos galhos e folhas proporcionais à altura z
  vec2 gust = windField(a_posSize.xy + vec2(a_posSize.z * 0.5, 0.0), u_time, u_rain);
  float flutter = sin(u_time * 4.8 + v_seed * 0.13 + c.x * 2.1) * (0.18 + length(gust) * 0.35);
  float heightBend = clamp(a_posSize.z / 32.0, 0.1, 1.4);
  vec2 windOff = (gust * 1.45 + vec2(flutter, flutter * 0.4)) * heightBend;
  vec3 pos = vec3(a_posSize.xy + windOff, a_posSize.z);
  v_worldPos = pos;

  if (u_shadowPass > 0.5) {
    vec2 sw = pos.xy + u_castVec * (pos.z * u_zScale) + c * a_posSize.w * vec2(1.05, 0.72);
    vec2 viewPos = worldToCam(sw);
    vec2 ndc = ((viewPos - u_viewRect.xy) / u_viewRect.zw) * 2.0 - 1.0;
    v_worldPos = vec3(sw, pos.z);
    v_cShade = cloudShade(sw, u_skyPos, u_cloudCover, u_seedInt, u_sunAmt);
    v_camDist = 0.0;
    gl_Position = vec4(ndc.x, -ndc.y, 0.0, 1.0);
    return;
  }

  v_cShade = cloudShade(pos.xy, u_skyPos, u_cloudCover, u_seedInt, u_sunAmt);

  vec2 flatXY = worldToCamFlat(pos.xy);
  float rad = a_posSize.w;
  if (u_mirror > 0.5) {
    vec2 viewPos = u_camFocus + vec2(flatXY.x, flatXY.y * u_camPitch.x + pos.z * u_camPitch.y * 1.05) + c * rad;
    vec2 ndc = ((viewPos - u_viewRect.xy) / u_viewRect.zw) * 2.0 - 1.0;
    v_camDist = flatXY.y * u_camPitch.y - pos.z * u_camPitch.x;
    float zDepth = clamp(-v_camDist / 1400.0, -0.992, 0.992);
    gl_Position = vec4(ndc.x, -ndc.y, zDepth, 1.0);
    return;
  }

  // Profundidade 3D real do tufo no topo do galho (permite galhos e troncos atravessarem a copa!)
  vec2 viewPos = u_camFocus + vec2(flatXY.x, flatXY.y * u_camPitch.x - pos.z * u_camPitch.y) + c * rad;
  vec2 ndc = ((viewPos - u_viewRect.xy) / u_viewRect.zw) * 2.0 - 1.0;
  float leafZ = pos.z - c.y * rad * 0.45 + (1.0 - dot(c, c) * 0.35) * rad * 0.45;
  v_camDist = camDist3D(flatXY, leafZ);
  float zDepth = depthFor3D(flatXY, leafZ);
  gl_Position = vec4(ndc.x, -ndc.y, zDepth, 1.0);
}
`

export const FOLIAGE_FS = /* glsl */ `#version 300 es
precision highp float;

in vec2 v_local;
in vec3 v_worldPos;
in vec3 v_color;
in float v_seed;
in float v_shape;
in float v_ao;
in float v_camDist;
in float v_cShade;
out vec4 outColor;

uniform sampler2D u_fieldA;
uniform vec4 u_fieldRect;
uniform float u_skipExplore;

uniform vec3 u_sunDir;
uniform vec3 u_sunCol;
uniform vec3 u_skyCol;
uniform vec3 u_groundCol;
uniform vec3 u_fogCol;
uniform float u_sunAmt;
uniform float u_rain;
uniform float u_nightAmt;
uniform float u_cloudCover;
uniform int u_seedInt;
uniform vec2 u_skyPos;
uniform float u_time;
uniform float u_knownMode;
uniform vec3 u_bodyPos;
uniform float u_bodyGlow;
uniform int u_lightCount;
uniform vec4 u_lights[12];
uniform vec3 u_lightCols[12];

uniform float u_shadowPass;
uniform float u_shadowAlpha;
uniform vec3 u_shadowTint;
uniform float u_mirror;
uniform float u_mask;
uniform float u_bodyCamDist;

${COMMON_NOISE}
${CAMERA_GLSL}

// Forma analítica botânica de alta nitidez (resolução infinita, nítida até 800% de zoom!)
// Retorna vec4(coverage, veinOrThroat, longitudinalPos, vFoldSign)
vec4 leafShape(vec2 p, int shapeId, float seed) {
  if (shapeId == 3) {
    // Araucária: grimpas verdadeiras de acículas pontiagudas irradiando em taça (ZERO bolinhas verdes!)
    vec2 q = vec2(p.x, p.y + 0.14);
    float r = length(q);
    if (r > 1.02) return vec4(0.0);
    float ang = atan(q.y, q.x);
    float bestCov = 0.0;
    float bestTip = 0.0;
    float bestVein = 0.0;
    float bestFold = 0.0;
    for (int n = 0; n < 9; n++) {
      float fn = float(n);
      float a = -2.35 + (fn / 8.0) * 4.7 + (fract(seed * 0.37 + fn * 0.29) - 0.5) * 0.22;
      vec2 dir = vec2(cos(a), sin(a));
      float len = 0.62 + 0.36 * fract(seed * 0.71 + fn * 0.43);
      float along = dot(q, dir);
      if (along < 0.02 || along > len) continue;
      float t = along / len;
      float perp = abs(q.x * (-dir.y) + q.y * dir.x);
      float halfW = 0.11 * (1.0 - t * 0.88);
      float aa = max(0.018, fwidth(perp) * 1.1);
      float cov = smoothstep(halfW + aa, max(0.0, halfW - aa), perp);
      if (cov > bestCov) {
        bestCov = cov;
        bestTip = t;
        bestVein = exp(-perp * 26.0);
        bestFold = sign(q.x * (-dir.y) + q.y * dir.x);
      }
    }
    return vec4(bestCov, bestVein, bestTip, bestFold);
  }
  if (shapeId == 4 || shapeId == 6) {
    // Flor botânica nítida de 5 pétalas (shape 4: cacho de Ipê-Roxo; shape 6: flores de arbustos!)
    float r = length(p);
    if (r > 1.04) return vec4(0.0);
    float ang = atan(p.y, p.x) + seed * 1.7;
    float wave5 = cos(ang * 5.0);
    float petal = pow(0.5 + 0.5 * wave5, shapeId == 6 ? 0.78 : 0.92);
    float notch = (shapeId == 6 ? 0.045 : 0.065) * cos(ang * 10.0);
    float edge = (shapeId == 6 ? 0.34 : 0.38) + (shapeId == 6 ? 0.58 : 0.50) * petal - notch;
    float dEdge = r - edge;
    float aa = max(0.024, fwidth(dEdge) * 1.15);
    float cov = 1.0 - smoothstep(-aa, aa, dEdge);
    float radialVein = pow(0.5 + 0.5 * cos(ang * 15.0), 3.0) * smoothstep(0.18, 0.85, r);
    float throat = smoothstep(0.14, 0.42, r);
    return vec4(cov, clamp(throat + radialVein * 0.18, 0.0, 1.0), clamp(r / max(0.1, edge), 0.0, 1.0), sin(ang * 5.0));
  }
  // Folhas botânicas de árvores (0=pitangueira/goiabeira, 1=amoreira/laranjeira, 2=mangueira) e arbustos (5)
  float aspect = shapeId == 2 ? 2.45 : shapeId == 0 ? 1.66 : shapeId == 5 ? 1.50 : 1.32;
  vec2 q = vec2(p.x * aspect, p.y);
  // Curvatura orgânica natural da lâmina foliar
  q.x += 0.18 * q.y * q.y * (fract(seed) - 0.5) * 2.0;
  float t = clamp(q.y * 0.5 + 0.5, 0.0, 1.0);
  // Perfil botânico: pecíolo estreito, barriga natural e ponta acuminada nítida
  float halfW = sin(pow(t, 0.74) * 3.14159) * (shapeId == 1 ? 0.64 : shapeId == 5 ? 0.58 : 0.52);
  // Margens finamente serrilhadas em amoreira, citros e arbustos ornamentais!
  if (shapeId == 1 || shapeId == 5) {
    halfW *= 0.90 + 0.10 * sin(t * (shapeId == 5 ? 24.0 : 18.0));
  }
  float dEdge = abs(q.x) - halfW;
  float inLen = step(-0.98, q.y) * step(q.y, 0.98);
  float aa = max(0.022, fwidth(dEdge) * 1.15);
  float cov = (1.0 - smoothstep(-aa, aa, dEdge)) * inLen * smoothstep(1.0, 0.92, abs(q.y));
  // Nervura central marcante + espinha-de-peixe lateral nítida!
  float midrib = exp(-abs(q.x) * 22.0) * (1.0 - t * 0.35);
  float herr = pow(0.5 + 0.5 * sin(q.y * 16.0 - abs(q.x) * 14.0), 4.0) * smoothstep(0.05, 0.45, abs(q.x)) * (1.0 - t * 0.4);
  float fold = clamp(q.x / max(0.08, halfW), -1.0, 1.0);
  return vec4(cov, clamp(midrib * 0.72 + herr * 0.28, 0.0, 1.0), t, fold);
}

void main() {
  float r2Local = dot(v_local, v_local);
  if (r2Local > 1.06) discard;

  float expMask = 1.0;
  if (u_skipExplore < 0.5) {
    vec2 fuv = (v_worldPos.xy - u_fieldRect.xy) / u_fieldRect.zw;
    expMask = texture(u_fieldA, clamp(fuv, 0.001, 0.999)).r;
  }
  float mistMask = smoothstep(0.03, 0.28, expMask);
  if (mistMask < 0.02) discard;

  // Caminho ultra-rápido na GPU para sombras e máscara de silhueta (3x-4x mais leve sem perder recorte orgânico!)
  if (u_shadowPass > 0.5 || u_mask > 0.5) {
    if (u_mask > 0.5 && v_camDist <= u_bodyCamDist + 1.5) discard;
    float ang = atan(v_local.y, v_local.x);
    float scallop = 0.72 + 0.24 * sin(ang * 7.0 + v_seed) + 0.12 * cos(ang * 13.0 - v_seed * 1.7);
    float fastAlpha = 1.0 - smoothstep(scallop - 0.16, scallop + 0.04, sqrt(r2Local));
    if (fastAlpha < 0.22) discard;
    if (u_mask > 0.5) {
      outColor = vec4(0.0, fastAlpha * mistMask, 0.0, 0.0);
      return;
    }
    float att = mix(1.0, 0.28, v_cShade) * (1.0 - u_rain * 0.45) * smoothstep(0.24, 0.78, expMask);
    float alpha = fastAlpha * u_shadowAlpha * att * 0.70;
    if (alpha < 0.006) discard;
    outColor = vec4(u_shadowTint, alpha);
    return;
  }

  int shapeId = int(v_shape + 0.5);
  // Percorre de FRENTE para TRÁS (16 folhas/flores em espiral áurea!) com early-break no 1º acerto!
  float bestAlpha = 0.0;
  float bestLayer = -1.0;
  vec3 bestLeafNorm = vec3(0.0, 0.0, 1.0);
  float bestTint = 0.5;
  float bestVein = 0.0;
  float bestTip = 0.5;
  float bestFold = 0.0;

  // Flores de arbusto (shapeId == 6) desenham 4 flores bem definidas e nítidas por buquê!
  int nCards = shapeId == 6 ? 4 : (shapeId == 3 ? 10 : 16);
  int topIdx = u_mirror > 0.5 ? min(nCards - 1, 5) : nCards - 1;
  for (int i = 15; i >= 0; i--) {
    if (i > topIdx) continue;
    float fi = float(i);
    vec2 h1 = hash22(vec2(v_seed + fi * 13.7, fi * 7.3 + 1.9));
    vec2 h2 = hash22(vec2(v_seed * 0.37 + fi * 5.1, fi * 19.3 + 4.2));
    // Distribuição espiral áurea orgânica (filotaxia natural!)
    float ang = fi * 2.39996 + v_seed * 0.7 + (h1.x - 0.5) * 0.44;
    float rad = (i == 0 ? 0.08 : sqrt((fi + 0.35) / float(nCards)) * (shapeId == 6 ? 0.52 : 0.66)) * (0.82 + 0.34 * h1.y);
    vec2 center = vec2(cos(ang), sin(ang)) * rad;
    if (shapeId == 3) center.y *= 0.62;
    float leafScale = (shapeId == 6 ? 0.46 : shapeId == 3 ? 0.52 : shapeId == 4 ? 0.33 : shapeId == 5 ? 0.39 : 0.36) * (0.80 + 0.40 * h2.y);
    vec2 dLoc = v_local - center;
    if (dot(dLoc, dLoc) > leafScale * leafScale * 1.24) continue;

    float leafRot = shapeId == 2
      ? 1.5708 + (h2.x - 0.5) * 1.05
      : ang - 1.5708 + (h2.x - 0.5) * 0.85;
    float cs = cos(leafRot), sn = sin(leafRot);
    vec2 lp = dLoc / leafScale;
    lp = vec2(lp.x * cs + lp.y * sn, -lp.x * sn + lp.y * cs);

    vec4 lf = leafShape(lp, shapeId, v_seed + fi * 3.1);
    if (lf.x > 0.36) {
      float layerZ = fi / float(nCards);
      bestLayer = layerZ;
      bestAlpha = lf.x;
      // Normal 3D real com dobra em V ao longo da nervura central + curvatura para a ponta!
      vec2 tilt = normalize(center + vec2(0.001)) * 0.48 + vec2(lf.w * 0.42 + lp.x * 0.18, (lf.z - 0.45) * 0.32);
      bestLeafNorm = normalize(vec3(tilt.x, tilt.y, 0.74 + 0.28 * layerZ));
      bestTint = h2.y;
      bestVein = lf.y;
      bestTip = lf.z;
      bestFold = lf.w;
      break;
    }
  }

  if (bestAlpha < 0.36) discard;

  // Sombreamento botânico PBR (dobra em V nas nervuras, oclusão inter-camadas, SSS e zero plástico!)
  vec3 N = bestLeafNorm;
  vec3 Nw = normalize(vec3(camToWorldDir(N.xy), N.z));
  float selfAo = v_ao * (0.42 + 0.58 * bestLayer);

  vec3 albedo = v_color * (0.72 + 0.52 * bestTint);
  if (shapeId == 6) {
    // Flor de arbusto: miolo dourado vivo de pólen no centro + pétalas com nervuras e borda luminosa!
    float stamen = 1.0 - smoothstep(0.14, 0.28, bestTip);
    albedo *= 0.88 + 0.26 * bestVein + 0.14 * bestTip;
    albedo = mix(albedo, vec3(0.95, 0.72, 0.08), stamen * 0.92);
  } else if (shapeId == 4) {
    // Ipê: garganta creme-dourada profunda + pétalas magenta luminosas na borda!
    float throat = 1.0 - smoothstep(0.12, 0.34, bestTip);
    albedo *= mix(vec3(0.76, 0.52, 0.84), vec3(1.22, 1.14, 1.18), bestVein);
    albedo = mix(albedo, vec3(0.88, 0.72, 0.24), throat * 0.65);
  } else {
    // Folhas de árvores e arbustos: contraste sutil frio/quente da clorofila + nervuras nítidas!
    vec3 sunChloro = albedo * vec3(1.14, 1.12, 0.84);
    vec3 shadeChloro = albedo * vec3(0.74, 0.88, 0.92);
    albedo = mix(shadeChloro, sunChloro, clamp(bestLayer * 0.65 + bestTip * 0.35, 0.0, 1.0));
    albedo *= 0.88 + 0.24 * bestVein + 0.12 * bestTip - 0.08 * abs(bestFold);
  }
  albedo *= mix(1.0, 0.76, u_rain * 0.65);

  float cShade = v_cShade;
  float sunVis = (1.0 - cShade * 0.80) * (1.0 - u_rain * 0.56);
  vec3 sunKey = normalize(vec3(u_sunDir.x, abs(u_sunDir.y) * 0.45 + 0.18, u_sunDir.z));
  vec3 V = normalize(vec3(camToWorldDir(vec2(0.0, u_camPitch.y)), u_camPitch.x));

  float ndl = max(0.0, dot(Nw, sunKey));
  float wrapDiff = max(0.0, (dot(Nw, sunKey) + 0.22) / 1.22);
  float rimBack = pow(1.0 - clamp(dot(Nw, V), 0.0, 1.0), 2.3) * (0.38 + 0.62 * max(0.0, dot(Nw, sunKey) * 0.5 + 0.5));
  vec3 sssTint = shapeId == 4 ? vec3(1.25, 0.65, 1.05) : shapeId == 6 ? vec3(1.22, 1.08, 0.95) : vec3(1.08, 1.26, 0.38);
  vec3 sss = albedo * sssTint * u_sunCol * rimBack * sunVis * selfAo * 0.42;

  float hemi = clamp(Nw.z * 0.6 + 0.4, 0.0, 1.0);
  vec3 ambient = mix(u_groundCol * 0.68, u_skyCol * 0.84, hemi) * (0.28 + 0.72 * selfAo);

  // Leve brilho acetinado na cutícula só na chuva (folha seca permanece 100% botânica fosca!)
  vec3 H = normalize(sunKey + V);
  float spec = (u_rain * 0.12 + 0.018 * bestVein) * pow(max(0.0, dot(Nw, H)), 48.0) * sunVis * selfAo;

  vec3 color = albedo * (u_sunCol * mix(ndl, wrapDiff, 0.45) * sunVis * (0.36 + 0.64 * selfAo) + ambient) + sss + u_sunCol * spec;

  if (u_bodyGlow > 0.01) {
    vec2 dv = v_worldPos.xy - u_bodyPos.xy;
    float d2 = dot(dv, dv);
    if (d2 < 34.0 * 34.0) {
      float att = exp(-d2 / (22.0 * 22.0)) * u_bodyGlow;
      color += albedo * vec3(0.50, 0.92, 0.72) * att * 0.75;
    }
  }
  for (int i = 0; i < 12; i++) {
    if (i >= u_lightCount) break;
    vec4 L = u_lights[i];
    vec2 dv = v_worldPos.xy - L.xy;
    float d2 = dot(dv, dv);
    float r2 = L.z * L.z;
    if (d2 < r2) {
      float att = pow(1.0 - d2 / r2, 2.0) * L.w;
      color += albedo * u_lightCols[i] * att * 0.95;
    }
  }

  if (u_knownMode > 0.5) {
    float luma = dot(color, vec3(0.299, 0.587, 0.114));
    color = mix(color, vec3(luma) * vec3(0.92, 0.96, 1.02), 0.22);
  }
  if (u_skipExplore < 0.5) {
    float mist = smoothstep(0.08, 0.65, expMask);
    vec3 mistCol = u_knownMode > 0.5 ? vec3(0.03, 0.055, 0.062) : u_fogCol;
    color = mix(mistCol, color, mist);
  }

  outColor = vec4(color, mistMask);
}
`

// =========================================================================
// 6. FILMIC POST-PROCESSING SHADER
// =========================================================================
export const POST_VS = TERRAIN_VS

export const POST_FS = /* glsl */ `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_scene;
uniform sampler2D u_mask;
uniform vec2 u_texel;
uniform vec3 u_sunCol;
uniform float u_golden;
uniform float u_rain;
uniform float u_nightAmt;
uniform float u_lightning;
uniform float u_time;

// Curva fílmica estilo AgX (gokayfem/shader-skills): preserva matiz e saturação orgânica sem estourar!
vec3 agxFilm(vec3 val) {
  val = max(val, vec3(0.0));
  const mat3 agxMat = mat3(
    0.84247906, 0.04232824, 0.04237565,
    0.07843360, 0.87846864, 0.07843360,
    0.07922375, 0.07916613, 0.87914297
  );
  const mat3 agxInv = mat3(
    1.19687900, -0.05289685, -0.05297163,
    -0.09802088, 1.15190313, -0.09804345,
    -0.09902975, -0.09896118, 1.15107367
  );
  vec3 x = agxMat * val;
  x = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
  return clamp(agxInv * x, 0.0, 1.0);
}

void main() {
  vec2 uv = vec2(v_uv.x, 1.0 - v_uv.y);
  vec3 col = texture(u_scene, uv).rgb;

  vec3 bloom = vec3(0.0);
  const vec2 OFF[8] = vec2[8](
    vec2(2.2, 0.0), vec2(-2.2, 0.0), vec2(0.0, 2.2), vec2(0.0, -2.2),
    vec2(3.8, 3.8), vec2(-3.8, 3.8), vec2(3.8, -3.8), vec2(-3.8, -3.8)
  );
  for (int i = 0; i < 8; i++) {
    vec3 s = texture(u_scene, clamp(uv + OFF[i] * u_texel, 0.001, 0.999)).rgb;
    float lum = dot(s, vec3(0.2126, 0.7152, 0.0722));
    bloom += s * max(0.0, lum - 0.90) * (i < 4 ? 0.13 : 0.07);
  }
  col += bloom * (0.36 + 0.42 * u_nightAmt + 0.24 * u_golden);

  if (u_golden > 0.01) {
    float sunGlow = smoothstep(1.25, 0.0, length(v_uv - vec2(0.18, 0.12)));
    col += u_sunCol * sunGlow * u_golden * 0.006;
  }

  if (u_rain > 0.01) {
    col = mix(col, vec3(0.14, 0.19, 0.23) * (0.32 + 0.68 * (1.0 - u_nightAmt)), u_rain * 0.10);
    col += vec3(0.55, 0.68, 0.88) * u_lightning * 0.25;
  }

  vec2 centered = v_uv - 0.5;
  float vig = 1.0 - dot(centered, centered) * (0.28 + 0.14 * u_nightAmt);
  col *= clamp(vig, 0.72, 1.0);

  col *= vec3(1.05, 1.05, 0.99);
  col = agxFilm(col);
  col = pow(col, vec3(1.0 / 2.2));

  // Silhueta do Orbe quando ele está atrás de um sprite opaco: fica visível
  // através do objeto, preenchida com uma cor quente contrastante.
  vec2 mask = texture(u_mask, clamp(uv, 0.001, 0.999)).rg;
  float occluded = smoothstep(0.16, 0.52, mask.r) * smoothstep(0.10, 0.48, mask.g);
  if (occluded > 0.001) {
    vec3 silhouette = vec3(1.0, 0.74, 0.14);
    col = mix(col, silhouette, occluded * 0.97);
  }

  float dither = (fract(sin(dot(gl_FragCoord.xy + fract(u_time), vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  col = clamp(col + dither, 0.0, 1.0);

  outColor = vec4(col, 1.0);
}
`
