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
      s = max(s, smoothstep(1.22, 0.42, edge));
    }
  }
  return clamp(s, 0.0, 1.0);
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
uniform sampler2D u_fieldB; // R: grassSpecies, G: grassStage, B: roofShade, A: knownLevel/32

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
float waterHeight(vec2 p, float t, float windMag) {
  // Duas camadas contra-rotacionadas de fBm advectado geram ondulação líquida orgânica
  vec2 q1 = p * vec2(0.14, 0.22) - vec2(t * 0.58, t * 0.08);
  vec2 q2 = p * vec2(0.29, 0.42) - vec2(t * 0.96, -t * 0.16) + vec2(17.4, 9.2);
  vec2 warp = vec2(fbm3(q1), fbm3(q1 + vec2(5.2, 1.3))) - 0.5;
  float h1 = fbm3(q1 + warp * 1.15);
  float h2 = fbm3(q2 + warp * 0.85) * 0.52;
  float chop = vnoise(p * 0.85 - vec2(t * 1.85, t * 0.35)) * (0.14 + 0.18 * windMag);
  return h1 + h2 + chop;
}

vec3 waterNormal(vec2 w, vec2 flowDir, float t, float windMag) {
  vec2 fPerp = vec2(-flowDir.y, flowDir.x);
  vec2 p = vec2(dot(w, flowDir), dot(w, fPerp));
  float eps = 0.42;
  float h0 = waterHeight(p, t, windMag);
  float hx = waterHeight(p + vec2(eps, 0.0), t, windMag);
  float hy = waterHeight(p + vec2(0.0, eps), t, windMag);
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
// GRAMA FOTOREALISTA: 3 camadas de lâminas individuais rotacionadas (sem padrão de carpete!)
// =========================================================================
vec3 grassBladeLayer(vec2 p, vec2 windShift, float scale, float seedOff) {
  vec2 g = p * scale;
  vec2 cell = floor(g);
  vec2 f = fract(g);
  float bestH = 0.0;
  float bestTint = 0.5;
  float nx = 0.0;
  for (int dy = -1; dy <= 1; dy++) {
    for (int dx = -1; dx <= 1; dx++) {
      vec2 c = cell + vec2(float(dx), float(dy));
      vec2 r = hash22(c + seedOff);
      vec2 root = vec2(float(dx), float(dy)) + 0.15 + 0.7 * r;
      float ang = (r.x - 0.5) * 3.14159 + windShift.x * 0.85;
      float len = 0.52 + r.y * 0.55;
      vec2 dir = vec2(cos(ang), sin(ang)) + windShift * 0.55;
      vec2 d = f - root;
      float along = dot(d, dir) / max(0.2, dot(dir, dir));
      if (along < 0.0 || along > len) continue;
      vec2 perp = d - dir * along;
      float halfW = (0.16 + 0.06 * r.y) * (1.0 - along / len * 0.85);
      float wDist = length(perp);
      if (wDist < halfW) {
        float h = (along / len) * (1.0 - (wDist / halfW) * 0.45);
        if (h > bestH) {
          bestH = h;
          bestTint = r.y;
          nx = (perp.x / max(0.01, halfW)) * 0.5;
        }
      }
    }
  }
  return vec3(bestH, bestTint, nx);
}

void main() {
  vec2 w = u_viewRect.xy + v_uv * u_viewRect.zw;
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
  float totalShade = clamp(max(cShade, roofShade), 0.0, 1.0);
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
  float waterDepth = level - distToRiver + bankJitter * 0.65;

  // Ponte urbana de pedra e asfalto/madeira em x = 226
  float bridgeX = abs(w.x - 226.0);
  float bridgeHalfLen = level + 5.2;
  bool onBridge = bridgeX < 11.4 && distToRiver < bridgeHalfLen;

  vec2 bridgeCast = w + u_sunDir.xy / max(0.38, u_sunDir.z) * 5.8;
  float bridgeShadow = (abs(bridgeCast.x - 226.0) < 12.2 && abs(bridgeCast.y - streamCenter(bridgeCast.x)) < bridgeHalfLen) ? 0.62 * sunVis : 0.0;

  // Classificação urbana por pixel (espelhando public/city.js)
  bool inBy0 = abs(blk.y) < 0.5;
  bool isRoad = false;
  bool isWalk = false;
  bool isPlaza = false;
  bool isUrbanLot = false;
  vec2 plazaCenter = vec2(142.0, 194.0);

  if (!onBridge && waterDepth <= 0.0) {
    if (inBy0) {
      if (dSt <= 11.0 || (dAv <= 11.0 && (abs(w.x - 226.0) < 20.0 || distToRiver > level + 5.0))) isRoad = true;
      else if (dSt <= 18.0 || (dAv <= 18.0 && (abs(w.x - 226.0) < 24.0 || distToRiver > level + 4.0))) isWalk = true;
      else if (length(w - vec2(142.0, 194.0)) < 21.0) isPlaza = true;
      else if ((abs(w.x - 142.0) < 4.5 && w.y >= 194.0 && w.y <= 220.0) || (abs(w.y - 194.0) < 4.5 && w.x >= 142.0 && w.x <= 212.0)) isWalk = true;
      else if (distToRiver < level + 6.5 && urbanEmbankment) isWalk = true;
    } else {
      if (dAv <= 11.0 || dSt <= 11.0) isRoad = true;
      else if (dAv <= 18.0 || dSt <= 18.0) isWalk = true;
      else if (parkBlk) {
        plazaCenter = vec2(226.0 + (blk.x + 0.5) * 192.0, blk.y < 0.0 ? 24.0 + (blk.y + 0.5) * 144.0 : 234.0 + (blk.y - 0.5) * 144.0);
        if (length(w - plazaCenter) < 21.0) isPlaza = true;
      } else {
        isUrbanLot = true;
      }
    }
  }

  vec3 albedo = vec3(0.0);
  vec3 N = vec3(0.0, 0.0, 1.0);
  float rough = 0.88;
  float specBoost = 0.03;
  float puddleMask = 0.0;
  float waterMask = 0.0;
  vec3 waterEmission = vec3(0.0);

  if (onBridge) {
    // =====================================================================
    // PONTE URBANA COM PISTA DE PARALELEPÍPEDO, CALÇADAS E GUARDA-CORPO DE PEDRA
    // =====================================================================
    if (bridgeX > 8.2) {
      // Calçadinha elevada e parapeito de granito da ponte
      float stone = fbm3(w * 0.75);
      float blockSeam = smoothstep(0.0, 0.08, fract(w.y * 0.22));
      albedo = mix(vec3(0.24, 0.23, 0.21), vec3(0.36, 0.34, 0.31), stone) * (0.76 + 0.24 * blockSeam);
      if (bridgeX > 10.1) {
        albedo *= 0.72;
        N = normalize(vec3(sign(w.x - 226.0) * 0.65, 0.0, 0.76));
      } else {
        N = normalize(vec3((stone - 0.5) * 0.35, (blockSeam - 0.5) * 0.25, 1.0));
      }
      rough = mix(0.84, 0.22, u_rain * 0.75);
    } else {
      // Pista de pedra/asfalto da ponte com sulcos de rodagem
      float agg = fbm4(w * 1.4);
      float aggDx = fbm4((w + vec2(0.25, 0.0)) * 1.4);
      float aggDy = fbm4((w + vec2(0.0, 0.25)) * 1.4);
      float tire = exp(-pow((abs(bridgeX - 3.6)) / 2.2, 2.0)) * 0.16;
      albedo = mix(vec3(0.055, 0.058, 0.062), vec3(0.095, 0.098, 0.102), agg) * (1.0 - tire);
      // Faixa central amarela sutil desgastada
      if (bridgeX < 0.55 && fract(w.y * 0.08) < 0.52) {
        albedo = mix(albedo, vec3(0.46, 0.36, 0.12), 0.72 * (0.65 + 0.35 * agg));
      }
      N = normalize(vec3((agg - aggDx) * 1.6, (agg - aggDy) * 1.6, 1.0));
      puddleMask = smoothstep(0.42, 0.72, u_rain - agg * 0.35) * 0.7;
      rough = mix(0.84, 0.10, max(u_rain * 0.55, puddleMask));
      specBoost = mix(0.04, 0.45, max(u_rain * 0.5, puddleMask));
      albedo *= mix(1.0, 0.48, u_rain * 0.7);
    }
  } else if (waterDepth > 0.0) {
    // =====================================================================
    // ÁGUA REALISTA ESCURA E REFLEXIVA (6 ONDAS CAPILARES + REFLEXO DE MARGEM)
    // =====================================================================
    waterMask = 1.0;
    float z = clamp(waterDepth, 0.0, 15.0);
    vec2 flowDir = normalize(vec2(1.0, rSlope));
    vec3 wN = waterNormal(w, flowDir, u_time, windMag);
    float rRip = rainRipples(w, u_time);
    N = normalize(wN + vec3(rRip * 0.34, rRip * 0.30, 0.0));

    // Leito submerso escuro com pedras molhadas visíveis apenas nas bordas rasas
    vec2 bedPos = w + N.xy * (1.1 + z * 0.38);
    vec2 peb = riverbedPebbles(bedPos * 0.44);
    float silt = fbm3(bedPos * 0.18);
    vec3 bed = mix(vec3(0.09, 0.082, 0.052), vec3(0.18, 0.155, 0.098), silt);
    bed = mix(bed, vec3(0.045, 0.052, 0.046), smoothstep(0.04, 0.2, peb.x) * 0.78);
    bed *= exp(-z * 0.24);

    // Absorção natural de rio urbano/fluvial (esmeralda-oliva escuro profundo, sem azul neon!)
    vec3 trans = exp(-z * vec3(0.46, 0.25, 0.21));
    vec3 waterBody = vec3(0.011, 0.032, 0.034) * (0.25 + 0.75 * (u_sunAmt * sunVis + 0.18));
    vec3 under = bed * trans + waterBody * (1.0 - trans);

    // Reflexo Fresnel realista de céu + vegetação/edifícios escuros nas margens
    vec3 V = normalize(vec3(0.0, 0.26, 0.965));
    float NdotV = max(0.02, dot(N, V));
    float fresnel = 0.035 + 0.90 * pow(1.0 - NdotV, 4.6);
    float bankDarkRefl = smoothstep(7.5, 0.4, z);
    vec3 skyRefl = u_skyCol * 0.62;
    vec3 foliageRefl = vec3(0.018, 0.036, 0.020) * (0.3 + 0.7 * u_sunAmt);
    vec3 envRefl = mix(skyRefl, foliageRefl, bankDarkRefl * 0.68);

    // Estrelas muito sutis à noite sem chuva
    if (u_sunAmt < 0.06 && u_rain < 0.15) {
      float star = pow(hash12(floor((w + N.xy * 14.0) * 1.1)), 42.0);
      envRefl += vec3(0.65, 0.76, 0.95) * star * 1.2;
    }

    // Cintilação pontual nítida do sol apenas nas facetas inclinadas das ondas
    vec3 H = normalize(u_sunDir + V);
    float NdotH = max(0.0, dot(N, H));
    float glint = pow(NdotH, 320.0) * 5.2 + pow(NdotH, 42.0) * 0.14;

    // Espuma natural sutil apenas rente à muralha/margem e pilares da ponte
    float fNoise = fbm3(w * 0.45 - flowDir * u_time * 1.4);
    float edgeFoam = smoothstep(1.15, 0.08, z) * smoothstep(0.56, 0.84, fNoise) * 0.42;
    float pierWake = exp(-pow((w.x - 238.5) / 6.5, 2.0)) * smoothstep(0.58, 0.86, fNoise) * step(226.0, w.x) * 0.35;
    float foam = clamp(edgeFoam + pierWake, 0.0, 0.55);

    vec3 wLit = mix(
      under * (u_skyCol * 0.28 + u_sunCol * max(0.0, u_sunDir.z) * sunVis * 0.88 + vec3(0.03)),
      envRefl,
      clamp(fresnel * 0.72 + 0.04, 0.04, 0.52)
    );
    wLit += u_sunCol * glint * sunVis;
    wLit = mix(wLit, vec3(0.58, 0.64, 0.62) * (u_skyCol * 0.4 + u_sunCol * sunVis * 0.55 + vec3(0.06)), foam);
    wLit *= (1.0 - bridgeShadow);

    albedo = wLit;
    waterEmission = wLit;
  } else if (isRoad) {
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
    albedo *= 0.86 + 0.26 * patchWear;

    // Trincas finas de asfalto envelhecido
    float crack = smoothstep(0.022, 0.0, abs(fbm3(w * 0.14 + 3.1) - 0.5));
    albedo *= (1.0 - crack * 0.38);

    // Sarjeta levemente escurecida junto ao meio-fio
    float gutter = smoothstep(9.2, 11.0, max(dAv <= 11.0 ? dAv : 0.0, dSt <= 11.0 ? dSt : 0.0));
    albedo *= (1.0 - gutter * 0.28);

    // Pintura viária desgastada: linha central tracejada e faixas de pedestres nos cruzamentos!
    bool inCross = dAv < 13.5 && dSt < 13.5;
    float paintWear = 0.62 + 0.38 * smoothstep(0.25, 0.75, agg);
    if (!inCross) {
      if (dAv < 0.55 && dSt > 17.5 && fract(w.y * 0.075) < 0.52) {
        albedo = mix(albedo, vec3(0.48, 0.37, 0.11), 0.72 * paintWear);
      } else if (dSt < 0.55 && dAv > 17.5 && fract(w.x * 0.075) < 0.52) {
        albedo = mix(albedo, vec3(0.48, 0.37, 0.11), 0.72 * paintWear);
      }
      // Faixas de pedestres (zebra) antes das esquinas
      bool zebraNS = dAv < 8.6 && dSt >= 12.2 && dSt <= 17.2 && fract((w.x - 226.0) * 0.38) < 0.52;
      bool zebraEW = dSt < 8.6 && dAv >= 12.2 && dAv <= 17.2 && fract((w.y - 24.0) * 0.38) < 0.52;
      if (zebraNS || zebraEW) {
        albedo = mix(albedo, vec3(0.56, 0.56, 0.53), 0.68 * paintWear);
      }
    }

    N = normalize(vec3((agg - aggDx) * 1.4, (agg - aggDy) * 1.4, 1.0));
    // Asfalto molhado na chuva forma poças escuras espelhadas com ondículas!
    float wet = clamp(u_rain * 0.85 + smoothstep(0.65, 0.95, moist) * 0.35, 0.0, 1.0);
    puddleMask = smoothstep(0.36, 0.72, wet - patchWear * 0.35);
    albedo *= mix(1.0, 0.42, wet);
    if (puddleMask > 0.05) {
      float pRip = rainRipples(w * 1.15, u_time) * 0.38;
      N = normalize(mix(N, vec3(pRip, pRip * 0.85, 1.0), puddleMask * 0.92));
    }
    rough = mix(0.86, mix(0.28, 0.06, puddleMask), wet);
    specBoost = mix(0.03, mix(0.18, 0.62, puddleMask), wet);
  } else if (isWalk || isPlaza) {
    // =====================================================================
    // CALÇADA PORTUGUESA (PETIT-PAVÉ) E PRAÇAS PAVIMENTADAS EM PEDRA
    // =====================================================================
    float stoneScale = isPlaza ? 0.52 : 0.72;
    vec2 tileUV = fract(w * stoneScale);
    vec2 tileId = floor(w * stoneScale);
    float seam = smoothstep(0.0, 0.10, tileUV.x) * smoothstep(1.0, 0.90, tileUV.x)
               * smoothstep(0.0, 0.10, tileUV.y) * smoothstep(1.0, 0.90, tileUV.y);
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

    // Meio-fio de granito nítido na borda entre calçada e asfalto (ou muralha na beira-rio)
    bool curb = (dAv > 10.6 && dAv < 12.6) || (dSt > 10.6 && dSt < 12.6) || (distToRiver < level + 2.2 && urbanEmbankment);
    if (curb) {
      albedo = mix(vec3(0.22, 0.22, 0.21), vec3(0.32, 0.31, 0.29), stoneVar);
    }

    float wet = clamp(u_rain * 0.78 + smoothstep(0.68, 0.95, moist) * 0.3, 0.0, 0.9);
    albedo *= mix(1.0, 0.55, wet);
    N = normalize(vec3((tileUV.x - 0.5) * (1.0 - seam) * 1.4, (tileUV.y - 0.5) * (1.0 - seam) * 1.4, 1.0));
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
    float pressZone = smoothstep(13.5, 2.2, dBody) * smoothstep(9.0, 0.0, u_bodyPos.z);
    vec2 bodyPush = dBody > 0.01 ? (toBody / dBody) * pressZone * 2.0 : vec2(0.0);

    vec2 grassP = w - bodyPush;

    // 3 camadas rotacionadas de lâminas individuais reais curvadas pelo vento turbulento!
    vec2 wBend = wGust * (0.65 + 0.35 * grassStage * 0.5);
    mat2 rot1 = mat2(0.819, 0.574, -0.574, 0.819);
    mat2 rot2 = mat2(0.616, -0.788, 0.788, 0.616);
    vec3 L1 = grassBladeLayer(grassP, wBend, 1.25, 11.0);
    vec3 L2 = grassBladeLayer(rot1 * grassP, rot1 * wBend, 1.65, 37.0);
    vec3 L3 = grassBladeLayer(rot2 * grassP, rot2 * wBend, 2.15, 73.0);

    float bladeH = max(L1.x, max(L2.x * 0.92, L3.x * 0.82));
    float bladeTint = L1.x >= L2.x ? L1.y : L2.y;
    float bladeNx = (L1.z + L2.z * 0.7 + L3.z * 0.5) * 0.55;

    // Paleta fotográfica natural (verdes-oliva / mata / palha seca realista, sem verde plástico)
    vec3 g0 = vec3(0.072, 0.128, 0.036); // grama-batatais
    vec3 g1 = vec3(0.102, 0.134, 0.042); // capim-fino
    vec3 g2 = vec3(0.052, 0.118, 0.044); // grama-esmeralda
    vec3 grassBase = grassSp < 1.0 ? mix(g0, g1, grassSp) : mix(g1, g2, grassSp - 1.0);
    // Quintais dentro dos quarteirões urbanos têm grama aparada mais uniforme e caminhos de pedra
    if (isUrbanLot) grassBase = mix(grassBase, vec3(0.076, 0.118, 0.044), 0.45);

    vec3 rootSoil = vec3(0.042, 0.036, 0.022);
    vec3 dryStraw = vec3(0.175, 0.165, 0.068);
    vec3 deepClover = vec3(0.036, 0.088, 0.028);

    vec3 grassCol = mix(grassBase, dryStraw, clamp((0.36 - moist) * 1.25 + (1.0 - macroElev) * 0.24 + (bladeTint > 0.84 ? 0.22 : 0.0), 0.0, 0.55));
    grassCol = mix(grassCol, deepClover, clamp((moist - 0.30) * 0.85 + cloverPatch * 0.36, 0.0, 0.52));

    // Oclusão profunda na raiz + iluminação natural apenas nas pontas das lâminas dobradas pelo vento
    float windSheen = clamp(windMag * 0.14, 0.0, 0.16);
    grassCol = mix(rootSoil, grassCol * (0.72 + 0.62 * bladeH + windSheen), 0.32 + 0.68 * smoothstep(0.02, 0.55, bladeH));
    grassCol *= (1.0 - pressZone * 0.22);

    vec3 grassN = normalize(vec3(bladeNx - wBend.x * 0.32 - bodyPush.x * 0.28, (bladeH - 0.45) * 0.45 - wBend.y * 0.25 - bodyPush.y * 0.28, 1.0));

    // Margem natural de pedras e terra úmida fora da mureta urbana
    float bankT = urbanEmbankment ? 0.0 : smoothstep(-3.8, -0.15, waterDepth + (mesoPatch - 0.5) * 1.8);
    float sandGrain = fbm3(w * 1.4);
    float sandDx = fbm3((w + vec2(0.28, 0.0)) * 1.4);
    float sandDy = fbm3((w + vec2(0.0, 0.28)) * 1.4);
    vec2 bankPeb = riverbedPebbles(w * 0.55);
    vec3 sandCol = mix(vec3(0.18, 0.145, 0.095), vec3(0.29, 0.235, 0.155), sandGrain);
    sandCol = mix(sandCol, vec3(0.11, 0.105, 0.088), smoothstep(0.06, 0.22, bankPeb.x) * 0.48);
    float wetBank = smoothstep(-2.4, -0.05, waterDepth);
    sandCol *= mix(1.0, 0.42, wetBank);
    vec3 sandN = normalize(vec3((sandGrain - sandDx) * 1.4, (sandGrain - sandDy) * 1.4, 1.0));

    albedo = mix(grassCol, sandCol, bankT);
    N = normalize(mix(grassN, sandN, bankT));
    rough = mix(0.90, mix(0.82, 0.16, wetBank), bankT);
    specBoost = mix(0.02, mix(0.04, 0.30, wetBank), bankT);

    // Quintais e pátios pavimentados dentro dos quarteirões urbanos (calçadinhas e jardins privados)
    if (isUrbanLot) {
      float lotX = fract((w.x - 18.0) / 38.0);
      float lotY = fract((w.y - 18.0) / 36.0);
      bool patio = (lotX > 0.12 && lotX < 0.88 && lotY > 0.18 && lotY < 0.78);
      if (patio) {
        vec2 puv = fract(w * 0.58);
        float pseam = smoothstep(0.0, 0.1, puv.x) * smoothstep(1.0, 0.9, puv.x) * smoothstep(0.0, 0.1, puv.y) * smoothstep(1.0, 0.9, puv.y);
        float pvar = hash12(floor(w * 0.58) + 3.1);
        vec3 courtyard = mix(vec3(0.19, 0.185, 0.172), vec3(0.25, 0.242, 0.224), pvar) * (0.78 + 0.22 * pseam);
        float edgeBlend = smoothstep(0.12, 0.18, lotX) * smoothstep(0.88, 0.82, lotX) * smoothstep(0.18, 0.24, lotY) * smoothstep(0.78, 0.72, lotY);
        albedo = mix(albedo, courtyard * mix(1.0, 0.58, u_rain * 0.7), edgeBlend * 0.78);
        rough = mix(rough, mix(0.84, 0.22, u_rain * 0.7), edgeBlend * 0.78);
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
      soilCol *= mix(1.0, 0.36, mudWet);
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
    vec3 V = normalize(vec3(0.0, 0.22, 0.975));
    float NdotL = max(0.0, dot(N, u_sunDir));
    vec3 direct = u_sunCol * NdotL * sunVis * (1.0 - bridgeShadow);
    float hemi = clamp(N.z * 0.65 - N.y * 0.35, 0.0, 1.0);
    vec3 ambient = mix(u_groundCol, u_skyCol, hemi) * (0.34 + 0.12 * (1.0 - totalShade));

    vec3 H = normalize(u_sunDir + V);
    float shininess = mix(160.0, 8.0, rough);
    float spec = pow(max(0.0, dot(N, H)), shininess) * specBoost * (1.0 - rough * 0.72) * sunVis;
    float fres = pow(1.0 - max(0.0, dot(N, V)), 4.2) * (1.0 - rough) * (0.18 + 0.45 * puddleMask);

    color = albedo * (direct + ambient) + u_sunCol * spec + u_skyCol * fres;
  }

  // Cáustica e bioluminescência do Orbe no chão
  vec2 bodyShadowOff = u_sunDir.xy / max(0.35, u_sunDir.z) * (u_bodyPos.z * 0.65 + 1.5);
  float dOrbeGround = length(w - (u_bodyPos.xy - bodyShadowOff));
  float orbeCaustic = exp(-pow(dOrbeGround / 4.2, 2.0)) * sunVis * u_sunAmt * 0.18 * (1.0 - waterMask);
  color += vec3(0.55, 0.88, 0.58) * orbeCaustic;
  if (u_bodyGlow > 0.01) {
    float dGlow = length(w - u_bodyPos.xy);
    float att = exp(-dGlow * dGlow / (28.0 * 28.0));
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
      float puddleShimmer = puddleMask * (0.14 + 0.18 * clamp(N.x * 2.5 + N.y * 2.5 + 0.5, 0.0, 1.0));
      float waterShimmer = waterMask * (0.16 + 0.26 * pow(max(0.0, dot(N, normalize(lDir + vec3(0.0, 0.22, 0.97)))), 18.0));
      vec3 surf = waterMask > 0.5 ? vec3(waterShimmer) : (albedo * 1.45 + vec3(0.015 + puddleShimmer));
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

void main() {
  vec2 c = CORNER[gl_VertexID];
  float flip = a_meta.w < 0.0 ? -1.0 : 1.0;
  float alt = abs(a_meta.w);
  float lx = (c.x - a_meta.x) * a_posScale.z * flip;
  float hAbove = (a_meta.y - c.y) * a_posScale.w;

  vec2 gust = a_meta.z > 0.01 ? windField(a_posScale.xy, u_time, u_rain) : vec2(0.0);
  float flutter = sin(u_time * 5.2 + a_posScale.x * 0.17 + c.x * 4.0) * length(gust) * 0.22;
  vec2 sway = (gust + vec2(flutter, 0.0)) * a_meta.z * max(0.0, hAbove) * 0.095;

  float belowBase = max(0.0, c.y - a_meta.y) * a_posScale.w * 0.45;
  vec2 worldPos = a_posScale.xy
    + vec2(lx + sway.x, belowBase + sway.y * 0.3)
    + u_castVec * (max(0.0, hAbove) + alt * 1.55);

  vec2 ndc = ((worldPos - u_viewRect.xy) / u_viewRect.zw) * 2.0 - 1.0;
  gl_Position = vec4(ndc.x, -ndc.y, 0.0, 1.0);
  v_uv = mix(a_uvRect.xy, a_uvRect.zw, c);
  v_heightFrac = clamp(hAbove / max(1.0, a_posScale.w), 0.0, 1.0);
  v_worldBase = a_posScale.xy;
  v_worldPos = worldPos;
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
uniform float u_shadowAlpha;
uniform vec3 u_shadowTint;
uniform vec2 u_skyPos;
uniform float u_cloudCover;
uniform int u_seedInt;
uniform float u_sunAmt;
uniform float u_rain;

${COMMON_NOISE}

void main() {
  float a = texture(u_albedo, v_uv).a;
  if (a < 0.14) discard;
  vec2 fuv = (v_worldPos - u_fieldRect.xy) / u_fieldRect.zw;
  float expMask = smoothstep(0.24, 0.78, texture(u_fieldA, clamp(fuv, 0.001, 0.999)).r);
  float cShade = cloudShade(v_worldBase, u_skyPos, u_cloudCover, u_seedInt, u_sunAmt);
  float att = mix(1.0, 0.28, cShade) * (1.0 - u_rain * 0.45) * (1.0 - v_heightFrac * 0.26) * expMask;
  float alpha = smoothstep(0.14, 0.58, a) * u_shadowAlpha * att;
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

${COMMON_NOISE}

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

  vec2 local = vec2(
    (c.x - a_meta.x) * a_posScale.z * flip + swayX,
    (c.y - a_meta.y) * a_posScale.w - alt + swayY
  );
  vec2 worldPos = a_posScale.xy + local;
  vec2 ndc = ((worldPos - u_viewRect.xy) / u_viewRect.zw) * 2.0 - 1.0;
  gl_Position = vec4(ndc.x, -ndc.y, 0.0, 1.0);

  v_uv = mix(a_uvRect.xy, a_uvRect.zw, c);
  v_world = a_posScale.xy;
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

${COMMON_NOISE}

void main() {
  vec4 texA = texture(u_albedo, v_uv);
  if (texA.a < 0.04) discard;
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

  float isEmissive = smoothstep(0.51, 0.56, mat);
  float emissiveStr = clamp((mat - 0.51) / 0.49, 0.0, 1.0) * isEmissive;
  float isFoliage = smoothstep(0.19, 0.23, mat) * (1.0 - smoothstep(0.32, 0.36, mat));
  float isGlossy = smoothstep(0.36, 0.43, mat) * (1.0 - isEmissive);

  float cShade = cloudShade(v_world, u_skyPos, u_cloudCover, u_seedInt, u_sunAmt);
  float sunVis = (1.0 - cShade * 0.80) * (1.0 - u_rain * 0.56);

  vec3 V = normalize(vec3(0.0, 0.24, 0.97));
  float wrapDiff = max(0.0, (dot(N, u_sunDir) + 0.18 * isFoliage) / (1.0 + 0.18 * isFoliage));

  // Translucidez botânica sutil (nunca lavada ou neon)
  float rimBack = pow(1.0 - max(0.0, dot(N, V)), 2.8) * max(0.0, dot(N, u_sunDir) * 0.5 + 0.5);
  vec3 sss = albedo * vec3(1.05, 1.15, 0.45) * u_sunCol * rimBack * isFoliage * sunVis * ao * 0.32;

  // Especular rigorosamente restrito a vidro/cristal/olhos — ou chuva molhando superfícies!
  vec3 H = normalize(u_sunDir + V);
  float NdotH = max(0.0, dot(N, H));
  float specDry = isGlossy * pow(NdotH, 96.0) * 0.48;
  float specRain = u_rain * pow(NdotH, 64.0) * 0.18;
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
      vec3 lDir = normalize(vec3(-dv, 10.0));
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
      vec3 lDir = normalize(vec3(-dv, 14.0));
      color += wetAlbedo * u_lightCols[i] * max(0.25, dot(N, lDir)) * att * 1.1;
    }
  }

  // Janelas acesas, vitrines e postes de luz acendendo ao anoitecer / chuva
  if (emissiveStr > 0.01) {
    float lampOn = mix(0.06, 2.2, clamp(u_nightAmt * 1.35 + u_rain * 0.35, 0.0, 1.0));
    // De dia, janelas refletem o céu escuro discretamente em vez de parecerem amarelas acesas
    vec3 dayGlass = mix(vec3(0.05, 0.08, 0.11), u_skyCol * 0.42, 0.45) + u_sunCol * pow(NdotH, 90.0) * 0.35 * sunVis;
    color = mix(dayGlass, color + albedo * emissiveStr * lampOn, clamp(u_nightAmt * 1.4 + u_rain * 0.4 + (mat > 0.90 ? 0.5 : 0.0), 0.0, 1.0));
  }

  if (u_knownMode > 0.5) {
    float luma = dot(color, vec3(0.299, 0.587, 0.114));
    color = mix(color, vec3(luma) * vec3(0.92, 0.96, 1.02), 0.22);
  }

  vec2 fuv = (v_world - u_fieldRect.xy) / u_fieldRect.zw;
  float expMask = texture(u_fieldA, clamp(fuv, 0.001, 0.999)).r;
  float mist = smoothstep(0.08, 0.65, expMask);
  vec3 mistCol = u_knownMode > 0.5 ? vec3(0.03, 0.055, 0.062) : u_fogCol;
  color = mix(mistCol, color, mist);

  outColor = vec4(color, texA.a * smoothstep(0.02, 0.25, expMask));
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

out vec2 v_local;

void main() {
  vec2 c = CORNER[gl_VertexID];
  v_local = c * u_quadRadius;
  vec2 worldPos = u_center + v_local;
  vec2 ndc = ((worldPos - u_viewRect.xy) / u_viewRect.zw) * 2.0 - 1.0;
  gl_Position = vec4(ndc.x, -ndc.y, 0.0, 1.0);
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
uniform float u_blink;
uniform vec2 u_gaze;
uniform mat3 u_rotMat;
uniform vec3 u_sunDir;
uniform vec3 u_sunCol;
uniform vec3 u_skyCol;
uniform vec3 u_groundCol;
uniform float u_sunAmt;
uniform float u_rain;
uniform float u_cloudShade;
uniform float u_nightAmt;
uniform vec2 u_worldPos;

${COMMON_NOISE}

void main() {
  float sunVis = (1.0 - u_cloudShade * 0.78) * (1.0 - u_rain * 0.55);

  vec2 shOff = u_sunDir.xy / max(0.38, u_sunDir.z) * (u_height * 0.65 + 2.2);
  vec2 shP = (v_local - vec2(0.0, 5.4) + shOff) / vec2(10.2 + u_height * 0.25, 4.1 + u_height * 0.14);
  float shD = dot(shP, shP);
  float contactD = dot((v_local - vec2(0.0, 5.2)) / vec2(7.6, 2.8), (v_local - vec2(0.0, 5.2)) / vec2(7.6, 2.8));
  float shadowA = (exp(-shD * 1.9) * (0.48 - u_height * 0.015) * (0.4 + 0.6 * sunVis))
    + exp(-contactD * 2.4) * 0.36 * clamp(1.0 - u_height * 0.12, 0.0, 1.0);
  vec4 result = vec4(vec3(0.018, 0.044, 0.036), clamp(shadowA, 0.0, 0.64));

  if (u_held > 0.01) {
    float rT = length(v_local - vec2(0.0, -u_height * 0.9));
    float ring = exp(-pow((rT - 11.2 - sin(u_time * 5.0) * 0.8) / 2.2, 2.0)) * u_held;
    vec3 tkCol = vec3(0.45, 0.95, 0.88) * (0.8 + 0.2 * sin(u_time * 8.0 + rT));
    result.rgb = mix(result.rgb, tkCol, clamp(ring * 0.55, 0.0, 0.6));
    result.a = max(result.a, ring * 0.42);
  }

  float breath = sin(u_time * (u_sleep > 0.5 ? 1.35 : 2.6)) * 0.022;
  vec2 rad = vec2(8.85 * u_squash.x * (1.0 + breath), 8.25 * u_squash.y * (1.0 - breath));
  vec2 bodyCenter = vec2(0.0, -u_height - (u_sleep > 0.5 ? -1.4 : 0.8));
  vec2 q = (v_local - bodyCenter) / rad;
  float r2 = dot(q, q);

  if (r2 < 1.04) {
    float edgeAlpha = smoothstep(1.03, 0.91, r2);
    float z = sqrt(max(0.001, 1.0 - min(0.999, r2)));
    vec3 N = normalize(vec3(q.x / u_squash.x, q.y / u_squash.y, z));

    vec3 pBody = u_rotMat * vec3(q.x, q.y, z);
    float cellTex = fbm3(pBody.xy * 3.8 + vec2(pBody.z * 2.4, u_time * 0.08));
    float microBump = (fbm3(pBody.xy * 9.5 + pBody.z * 4.0) - 0.5) * 0.06;
    N = normalize(N + vec3(microBump, microBump * 0.8, 0.0));

    float pulse = 0.88 + 0.12 * sin(u_time * (2.2 + u_energy * 1.8));
    vec3 coreHealthy = vec3(0.46, 0.78, 0.38);
    vec3 coreIll = vec3(0.82, 0.54, 0.18);
    vec3 coreCol = mix(coreHealthy, coreIll, u_ill);

    vec3 skinHealthy = vec3(0.24, 0.52, 0.34);
    vec3 skinIll = vec3(0.58, 0.44, 0.19);
    vec3 deepHealthy = vec3(0.045, 0.185, 0.145);
    vec3 deepIll = vec3(0.24, 0.15, 0.06);
    vec3 skinCol = mix(skinHealthy, skinIll, u_ill);
    vec3 deepCol = mix(deepHealthy, deepIll, u_ill);

    vec3 V = normalize(vec3(0.0, 0.18, 0.984));
    float NdotV = max(0.02, dot(N, V));
    float fresnel = 0.04 + 0.96 * pow(1.0 - NdotV, 3.8);

    vec3 pInner = u_rotMat * (vec3(q.x, q.y, z) * 0.75);
    float motes = pow(fbm3(pInner.xy * 7.2 + vec2(pInner.z * 5.0, -u_time * 0.18)), 3.0) * 1.35;
    float coreGlow = exp(-dot(q - vec2(0.0, -0.05), q - vec2(0.0, -0.05)) * 3.8) * pulse;

    float wrapL = max(0.0, (dot(N, u_sunDir) + 0.42) / 1.42);
    float sssRim = pow(1.0 - NdotV, 2.2) * (0.35 + 0.65 * wrapL);

    vec3 ambient = mix(u_groundCol * 0.72, u_skyCol * 0.78, clamp(N.z * 0.6 - N.y * 0.4 + 0.15, 0.0, 1.0));
    vec3 baseBody = mix(deepCol, skinCol, 0.25 + 0.45 * cellTex + 0.30 * z);
    vec3 lit = baseBody * (u_sunCol * wrapL * sunVis * 0.85 + ambient * 0.85);
    lit += coreCol * u_sunCol * sssRim * 0.42 * sunVis;
    lit += coreCol * (coreGlow * (0.22 + 0.62 * u_nightAmt) + motes * 0.18) * (0.5 + 0.5 * u_energy);

    vec3 H = normalize(u_sunDir + V);
    float wetBoost = 1.0 + u_wet * 0.55 + u_rain * 0.45;
    float specSharp = pow(max(0.0, dot(N, H)), 180.0) * 2.1 * wetBoost * sunVis;
    float specSoft = pow(max(0.0, dot(N, H)), 32.0) * 0.15 * sunVis;
    float skySpot = smoothstep(0.80, 0.985, dot(N, normalize(vec3(-0.34, -0.58, 0.74)))) * (0.34 + 0.18 * u_sunAmt);
    lit += u_skyCol * (fresnel * 0.34 + skySpot * 0.45) + u_sunCol * (specSharp + specSoft);

    for (float side = -1.0; side <= 1.0; side += 2.0) {
      vec2 bPos = q - vec2(side * 0.52 + u_gaze.x * 0.08, 0.17 + u_gaze.y * 0.06);
      float blush = exp(-dot(bPos / vec2(0.18, 0.10), bPos / vec2(0.18, 0.10)) * 1.5);
      lit = mix(lit, lit + vec3(0.40, 0.12, 0.08) * (0.32 + 0.68 * u_sunAmt), blush * 0.42);
    }

    float closed = max(u_sleep, u_blink);
    for (float side = -1.0; side <= 1.0; side += 2.0) {
      vec2 eyeCenter = vec2(side * 0.38 + u_gaze.x * 0.11, -0.06 + u_gaze.y * 0.08);
      vec2 ep = q - eyeCenter;
      if (closed > 0.55) {
        float arcY = ep.y - 0.03 * (ep.x * ep.x * 16.0);
        float lid = smoothstep(0.032, 0.012, abs(arcY)) * smoothstep(0.15, 0.10, abs(ep.x));
        lit = mix(lit, vec3(0.03, 0.09, 0.075), lid * 0.88);
      } else {
        float openScale = mix(1.0, 0.18, clamp(closed * 1.8, 0.0, 1.0));
        vec2 er = vec2(0.118, 0.175 * openScale);
        float ed = length(ep / er);
        if (ed < 1.15) {
          float eyeMask = smoothstep(1.08, 0.86, ed);
          float ez = sqrt(max(0.01, 1.0 - min(0.99, ed * ed)));
          vec3 eN = normalize(vec3(ep.x / er.x, ep.y / er.y, ez));
          vec3 iris = mix(vec3(0.012, 0.042, 0.038), vec3(0.04, 0.14, 0.11), pow(1.0 - ez, 1.4));
          float c1 = smoothstep(0.052, 0.016, length(ep - vec2(-0.036, -0.055 * openScale)));
          float c2 = smoothstep(0.026, 0.008, length(ep - vec2(0.032, 0.045 * openScale))) * 0.48;
          vec3 eyeCol = iris + (u_skyCol * 0.4 + vec3(0.9, 0.96, 0.94)) * (c1 * 1.35 + c2) + u_sunCol * pow(max(0.0, dot(eN, H)), 90.0) * 0.65 * sunVis;
          lit = mix(lit, eyeCol, eyeMask);
        }
      }
    }

    vec2 mp = q - vec2(u_gaze.x * 0.06, 0.22 + u_gaze.y * 0.05);
    float smileCurve = (u_ill > 0.5 ? -0.03 : 0.025) * (1.0 - clamp(abs(mp.x) / 0.11, 0.0, 1.0));
    float mouth = smoothstep(0.026, 0.010, abs(mp.y - smileCurve)) * smoothstep(0.105, 0.075, abs(mp.x));
    lit = mix(lit, vec3(0.04, 0.10, 0.075), mouth * 0.72);
    lit *= mix(0.68, 1.0, smoothstep(0.0, 0.34, NdotV));

    result.rgb = mix(result.rgb, lit, edgeAlpha);
    result.a = max(result.a, edgeAlpha);
  }

  if (result.a < 0.004) discard;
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

out vec2 v_local;
out vec4 v_color;
out float v_kind;

void main() {
  vec2 c = CORNER[gl_VertexID];
  float cs = cos(a_rotKind.x), sn = sin(a_rotKind.x);
  vec2 p = vec2(c.x * a_posSize.z, c.y * a_posSize.w);
  vec2 r = vec2(p.x * cs - p.y * sn, p.x * sn + p.y * cs);
  vec2 worldPos = a_posSize.xy + r;
  vec2 ndc = ((worldPos - u_viewRect.xy) / u_viewRect.zw) * 2.0 - 1.0;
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
// 6. FILMIC POST-PROCESSING SHADER
// =========================================================================
export const POST_VS = TERRAIN_VS

export const POST_FS = /* glsl */ `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_scene;
uniform vec2 u_texel;
uniform vec3 u_sunCol;
uniform float u_golden;
uniform float u_rain;
uniform float u_nightAmt;
uniform float u_lightning;
uniform float u_time;

vec3 acesFilm(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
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
    col += u_sunCol * sunGlow * u_golden * 0.06;
  }

  if (u_rain > 0.01) {
    col = mix(col, vec3(0.14, 0.19, 0.23) * (0.32 + 0.68 * (1.0 - u_nightAmt)), u_rain * 0.10);
    col += vec3(0.55, 0.68, 0.88) * u_lightning * 0.25;
  }

  vec2 centered = v_uv - 0.5;
  float vig = 1.0 - dot(centered, centered) * (0.28 + 0.14 * u_nightAmt);
  col *= clamp(vig, 0.72, 1.0);

  col *= 1.05;
  col = acesFilm(col);
  col = pow(col, vec3(1.0 / 2.2));

  float dither = (fract(sin(dot(gl_FragCoord.xy + fract(u_time), vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  col = clamp(col + dither, 0.0, 1.0);

  outColor = vec4(col, 1.0);
}
`
