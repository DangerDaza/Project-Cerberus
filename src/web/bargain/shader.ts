// The smoke, and what stands in it, as the graphics card draws them.
//
// The smoke is worked out here at every point, from noise folded through
// noise, and lit by one light that stands behind the demon's head. The demon
// is drawn (demon.png, made with Pixel Lab), a frame at a time. Both are put
// down on the same coarse squares, one of the demon's own to one of the smoke's,
// and in few shades with a pattern between them, so that they are one picture.
//
// p is a point of the screen with the light at 0, up positive, one unit long
// being `unit` squares.

export const VERTEX = `#version 300 es
in vec2 at;
void main() { gl_Position = vec4(at, 0., 1.); }`;

export const FRAGMENT = `#version 300 es
precision highp float;
out vec4 outColour;

uniform sampler2D noiseTex;
uniform sampler2D demonTex;
uniform vec2 size;       // the canvas, in squares
uniform vec2 lamp;       // where the light is, in squares from the top left
uniform float unit;
uniform float time;
uniform vec3 dusk;       // the smoke's colour
uniform vec3 spark;      // the colour of what burns
uniform float cover;     // 0 no smoke, 1 the whole screen
uniform float hole;      // how far the smoke has been blown open from the middle
uniform float light;
uniform float form;      // 0 no demon, 1 all of it
uniform vec3 stand;      // the top left of its picture, in squares, and how much larger than drawn
uniform float near;      // 1 when it has come so close that its picture is cut off
uniform vec2 cell;       // which frame, by the top left of it in demon.png
uniform vec3 gaze;       // where its eyes are, in squares from the top left, and how bright
uniform vec4 cards[2];   // middle, half size, in squares from the top left
uniform vec3 card[2];    // drawn in, burnt away, looked at

#define TAU 6.2831853

// One texel holds the four corners of its cell, so a smooth value costs one look-up.
float noise(vec2 x) {
  vec2 i = floor(x), f = x - i;
  f = f * f * f * (f * (f * 6. - 15.) + 10.);
  vec4 c = texelFetch(noiseTex, ivec2(i) & 255, 0);
  return mix(mix(c.r, c.g, f.x), mix(c.b, c.a, f.x), f.y);
}
const mat2 TURN = mat2(1.62, 1.18, -1.18, 1.62);
float fbm2(vec2 x) { return noise(x) * .66 + noise(TURN * x + 7.3) * .34; }
float fbm3(vec2 x) { float s = noise(x) * .55; x = TURN * x + 7.3; s += noise(x) * .29; x = TURN * x + 3.1; return s + noise(x) * .16; }
float fbm5(vec2 x) {
  float s = 0., a = .5;
  for (int i = 0; i < 5; i++) { s += a * noise(x); x = TURN * x + 11.7; a *= .52; }
  return s * 1.03;
}
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }

// Few shades, and a woven pattern where one goes over into the next.
float weave(ivec2 at) {
  int x = at.x & 3, y = at.y & 3;
  int v = ((x ^ y) & 1) * 8 + (y & 1) * 4 + (((x ^ y) >> 1) & 1) * 2 + ((y >> 1) & 1);
  return (float(v) + .5) / 16.;
}
vec3 shades(vec3 c, float n, float w) {
  float v = max(c.r, max(c.g, c.b));
  return v < 1e-4 ? c : c / v * floor(v * n + w) / n;
}

void main() {
  vec2 at = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y);
  vec2 p = (at - lamp) * vec2(1., -1.) / unit;
  float up = 1. - at.y / size.y;

  // ---- the smoke ----
  vec2 s = p * 1.25;
  float far = length(p);
  // Blown open, it turns as it goes.
  s = rot(hole * .5 / (far + .35)) * s * (1. - hole * .16 / (far + .4));
  float t = time * .16;
  vec2 warp = vec2(fbm3(s + vec2(0., -t * 1.7)), fbm3(s * 1.1 + vec2(5.2, 1.3 - t * 1.3))) - .5;
  vec2 q = s + warp * 1.35 + vec2(t * .18, -t * 1.5);
  // Folded a second time, smaller, or it would look like silk.
  float curl = fbm3(q * 3.1 + warp.yx * 3. + vec2(0., -t * 1.2));
  q += (curl - .5) * vec2(.34, .26);
  float back = fbm5(q * 1.25) * .78 + curl * .22;
  // Thinner towards the light is a lit edge. Thicker is its own shadow.
  float edge = clamp((back - fbm3((q - normalize(p + 1e-4) * .13) * 1.25) * .8 - .1) * 3.4 + .1, 0., 1.);
  float billow = smoothstep(.34, .74, back);

  // ---- what of the screen it has taken ----
  float front = up * .8 + .22 * (1. - abs(at.x / size.x - .5) * 2.);
  float took = cover * 3.1 - front * 1.25 + (back - .5) * 2.1 + (curl - .5) * .7 - .5;
  float alpha = smoothstep(0., .8, took + .1);
  if (hole > 0.) alpha *= smoothstep(hole - .1, hole + .5, far + (back - .5) * 1.3 + warp.y * .5 + .25);
  float w = weave(ivec2(at));
  // Its torn front is there or not, square by square.
  alpha = floor(alpha * 4. + w) / 4.;
  if (alpha <= 0.) { outColour = vec4(0.); return; }

  float glow = light * exp(-far * 1.6);
  float wide = light * exp(-far * .55);
  vec3 ash = mix(dusk, vec3(dot(dusk, vec3(.35, .45, .2))), .5) * .8;
  vec3 c = dusk * .012 * billow * billow;
  c += mix(ash, dusk, clamp(glow * 1.8 + .25, 0., 1.)) * wide * (.012 + .13 * billow * billow + .6 * edge * billow);
  c += mix(dusk, spark, .3 + .5 * edge) * glow * (.1 + .95 * billow * edge);
  c += mix(dusk, spark, .2) * alpha * (1. - alpha) * 4. * (.02 + .25 * edge * billow);

  // ---- the demon ----
  float solid = 0.;
  if (form > 0.) {
    // Before it is whole, and when it goes, the smoke has hold of it.
    vec2 d = (at - stand.xy) / stand.z + warp * vec2(1., -1.) * (1. - form) * 90.;
    if (d.x >= 0. && d.y >= 0. && d.x < 256. && d.y < 256.) {
      vec4 x = texelFetch(demonTex, ivec2(cell + d), 0);
      float there = form * 1.5 - .25 + (w - .5) * .2;
      vec2 in2 = min(d, vec2(256. - d.x, 1e3));
      there -= near * (1.3 * (1. - smoothstep(0., 64., in2.x)) * smoothstep(80., 150., d.y) + 1.2 * smoothstep(196., 256., d.y));
      // What shines in it goes last.
      there += step(.5, x.b) * step(.5, x.g) * .3 * step(.001, form);
      solid = step(.5, x.a) * step(back, there);
      // The light behind it is what lights its edges.
      vec3 body = x.rgb * x.rgb * (.55 + .55 * light);
      float eating = solid * (1. - smoothstep(0., .1, there - back)) * (1. - form);
      c = mix(c, body + mix(dusk, spark, .5) * eating * 2., solid);
    }
  }
  vec2 eyes = (at - gaze.xy) / unit;
  c += spark * gaze.z * form * (.34 * exp(-length(eyes * vec2(.7, 1.)) * 13.) + .08 * exp(-length(eyes) * 3.5)) * (.9 + .1 * noise(vec2(time * 7., 3.)));

  // ---- the smoke in front ----
  vec2 f = s * .8 + vec2(3.1, -t * 2.3) + warp.yx * 1.25;
  float fore = fbm3(f + fbm2(f * 1.7 + t) * .9);
  float low = smoothstep(.55, 1.5, -p.y) * .34 + (1. - form) * .1;
  float veil = smoothstep(.58 - low, .92 - low * .6, fore) * .85;

  // ---- what it offers ----
  float words = 0.;
  for (int i = 0; i < 2; i++) {
    vec3 k = card[i];
    if (k.x < .002) continue;
    vec2 m = (at - cards[i].xy) * vec2(1., -1.), half2 = cards[i].zw;
    vec2 o = abs(m) - half2;
    float box = max(o.x, o.y);
    float by = exp(-max(box, 0.) / unit * 6.);
    veil *= 1. - .85 * by * k.x * (1. - k.y);
    float rough = noise(at * .31) * .6 + noise(at * .73) * .4;
    // Drawn in from the top, where the hands are. Burnt from the foot up.
    float y01 = clamp((m.y + half2.y) / (2. * half2.y), 0., 1.);
    float grown = step(0., k.x * 1.35 - (1. - y01) - rough * .3);
    float fire = y01 * .8 + back * .55 + rough * .22 - k.y * 1.85 + .12;
    float left = k.y > 0. ? step(0., fire) : 1.;
    float burning = k.y > 0. ? exp(-abs(fire) * 20.) * (1. - smoothstep(.85, 1., k.y)) : 0.;
    float slab = step(box, 0.) * grown;
    // Its edges are chipped, and its colour runs round it.
    float line = step(abs(box + 1.5 + step(.74, rough)), 1.5) * grown * left;
    vec3 tint = mix(dusk, spark, clamp(k.z, 0., 1.));
    words = max(words, slab * left);
    c = mix(c, dusk * (.004 + .05 * k.z * y01), slab * left);
    c = mix(c, tint * (.45 + .35 * noise(vec2(atan(m.x, m.y) * 4. + float(i) * 9., time * 1.1)) + .6 * k.z), line);
    c += tint * by * step(0., box) * grown * left * (.05 + .3 * k.z) * (1. - solid);
    c += (spark * 1.5 + dusk * .5) * burning * slab;
  }
  c = mix(c, dusk * (.004 + .09 * wide * fore * fore), veil);

  // ---- sparks, going up ----
  vec2 u = at * .045 + vec2(sin(time * .5 + at.y * .02) * .5, time * .9);
  ivec2 id = ivec2(floor(u));
  vec4 r = texelFetch(noiseTex, id & 255, 0);
  vec2 off = abs(fract(u) - .5 - (r.xy - .5) * .7);
  float on = step(.84, r.z) * step(max(off.x, off.y), .03 + .03 * r.w) * step(.25, fract(time * .7 * r.w + r.x));
  c += mix(dusk, spark, r.w) * on * .8 * (1. - words) * smoothstep(.5, .9, cover);

  c = 1. - exp(-c * 2.5);
  c = sqrt(c);
  c = mix(c, c * c * (3. - 2. * c), .7);
  c = shades(max(c - .02, 0.), 9., w);
  outColour = vec4(c * alpha, alpha);
}`;
