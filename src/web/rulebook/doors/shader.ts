// The doors of a fight, as the graphics card draws them.
//
// The place is a real one, though small: a wall with an arch in it, a floor in
// front, two doors on hinges and a fire somewhere behind them. For every square
// of the screen a line is followed into it until it meets something. What that
// is made of is drawn (doors.png, Pixel Lab); how much light falls on it is
// worked out from where the doors stand at that moment, so the light comes out
// through the gap and widens with it.
//
// One unit is one square of the picture. x is 0 at the middle of the doors, y is
// 0 on the floor, z is 0 in the wall and grows into the room behind.

export const VERTEX = `#version 300 es
in vec2 at;
void main() { gl_Position = vec4(at, 0., 1.); }`;

export const FRAGMENT = `#version 300 es
precision highp float;
out vec4 outColour;

uniform sampler2D noiseTex;
uniform sampler2D art;     // the gate (256 wide), the wall (196), the floor (256)
uniform vec2 size;         // the canvas, in squares
uniform vec2 mid;          // the square that is looked at straight on, from the bottom left
uniform float time;
uniform vec3 eye;
uniform vec2 open;         // how far each door has swung, in radians: left, right
uniform float fire;        // how strongly it burns behind
uniform float eyes;        // how strongly the eyes do
uniform float gone;        // 0 the fire hides the room, 1 the room is seen

const float DEEP = 300.;
const float WIDE = 82.;    // from the middle to a hinge
const float DOOR = 81.;    // how wide a door is
const vec3 HOT = vec3(1., .25, .035);
const vec3 RED = vec3(1., .045, .012);

float noise(vec2 x) {
  vec2 i = floor(x), f = x - i;
  f = f * f * (3. - 2. * f);
  vec4 c = texelFetch(noiseTex, ivec2(i) & 255, 0);
  return mix(mix(c.r, c.g, f.x), mix(c.b, c.a, f.x), f.y);
}
float fbm(vec2 x) { return noise(x) * .55 + noise(x * 2.1 + 7.3) * .29 + noise(x * 4.3 + 3.1) * .16; }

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

// In the doorway: straight sides, and an arch on top.
bool within(vec2 p) {
  float x = abs(p.x);
  if (x > WIDE || p.y < 0.) return false;
  return p.y < 145. || (x * x) / (WIDE * WIDE) + (p.y - 145.) * (p.y - 145.) / 4970. < 1.;
}

// Where a line meets a door: how far along it, and where on the door's picture.
// side is -1 for the left one. Less than 0: it goes past.
float door(vec3 from, vec3 way, float side, float turn, out vec2 on) {
  vec2 along = vec2(-side * cos(turn), sin(turn));
  vec2 face = vec2(-along.y, along.x);
  float t = dot(vec2(side * WIDE, 0.) - from.xz, face) / dot(way.xz, face);
  vec3 p = from + way * t;
  float s = dot(p.xz - vec2(side * WIDE, 0.), along);
  on = vec2(side * (WIDE - s), p.y);
  // The head in the middle of the crest is on the left door alone.
  float ends = p.y > 112. && p.y < 135. ? DOOR - side * 1. : DOOR;
  return t > 0. && s >= 0. && s < ends && p.y > 1. && within(on) ? t : -1.;
}

// Whether the fire is seen from here.
float lit(vec3 p, vec3 lamp) {
  vec3 way = lamp - p;
  if (p.z < 0. && !within((p + way * (-p.z / way.z)).xy)) return 0.;
  vec2 on;
  float t = door(p, way, -1., open.x, on);
  if (t > .002 && t < 1.) return 0.;
  t = door(p, way, 1., open.y, on);
  return t > .002 && t < 1. ? 0. : 1.;
}

vec3 look(vec2 at) { vec3 c = texelFetch(art, ivec2(at), 0).rgb; return c * c; }
float mirror(float x, float n) { x = mod(x, 2. * n); return x < n ? x : 2. * n - 1e-3 - x; }

void main() {
  vec2 px = gl_FragCoord.xy;
  ivec2 ip = ivec2(px);
  float w = weave(ip);
  float w2 = weave(ip.yx + ivec2(2, 1));
  vec3 way = vec3(px - mid, DEEP);
  float much = clamp((open.x + open.y) * .5, 0., 1.6);
  // It burns from no single point, which is what makes the edges of its light soft.
  vec3 lamp = vec3((w - .5) * 70., 74. + (w2 - .5) * 60., 190.);

  // ---- what the line meets ----
  float far = -eye.z / DEEP;      // the wall
  vec3 p = eye + way * far;
  vec3 stuff = vec3(0.);          // its own colour
  vec3 own = vec3(0.);            // what shines by itself
  float fall = 0.;                // how much of the fire's light it takes
  float glow = 0.;                // and how much of what is thrown about
  bool through = false;
  vec2 texel = vec2(-1.);
  float down = way.y < 0. ? -eye.y / way.y : 1e6;

  if (down < far) {
    far = down;
    p = eye + way * far;
    stuff = look(vec2(452. + mod(p.x + 128., 256.), mod(-p.z + 12., 256.))) * 1.5;
    fall = .85;
  } else if (!within(p.xy)) {
    texel = vec2(p.x + 128., 250. - p.y);
    // The gate goes over into the wall round it where both are dark.
    float side = 118. + (w - .5) * 14.;
    if (abs(p.x) > side && p.y < 145. || abs(p.x) > 122. || texel.y < 2.) {
      stuff = look(vec2(256. + mirror(p.x + 98., 196.), mirror(250. - p.y, 256.))) * .8;
      texel = vec2(-1.);
    }
    glow = 1.;
  } else {
    vec2 a, b;
    float l = door(eye, way, -1., open.x, a), r = door(eye, way, 1., open.y, b);
    if (l > 0. || r > 0.) {
      bool left = l > 0. && (r <= 0. || l < r);
      far = left ? l : r;
      p = eye + way * far;
      vec2 on = left ? a : b;
      texel = vec2(on.x + 128., 250. - on.y);
      float turn = left ? open.x : open.y;
      // The fire is behind it, until it has swung far enough to face it.
      vec2 face = vec2(sin(turn), -cos(turn)) * vec2(left ? 1. : -1., 1.);
      fall = max(0., dot(normalize(lamp.xz - p.xz), face)) * 1.3;
      // Light runs round the edge it opens on.
      float rim = DOOR - (WIDE - abs(on.x));
      own += HOT * fire * smoothstep(.0, .25, turn) * (rim < 1.5 ? .9 : rim < 3. ? .22 : 0.);
    } else through = true;
  }

  float flick = .9 + .1 * noise(vec2(time * 9., 1.5));
  float heat = fire * flick;

  if (texel.x >= 0.) {
    vec3 c = texelFetch(art, ivec2(texel), 0).rgb;
    if (c.r > .9 && c.g < .1 && c.b > .9) {
      own += mix(RED, HOT, .35) * eyes * 1.6;
    } else {
      // What was drawn orange is light from behind: it comes and goes with it.
      float ember = smoothstep(.1, .3, c.r - c.b);
      stuff = c * c * (1. - .85 * ember);
      own += c * c * ember * heat * 1.1;
    }
  }

  // ---- the light on it ----
  vec3 colour = own;
  if (!through) {
    float straight = fall > 0. ? lit(p + vec3(0., .6, -.05), lamp) * fall : 0.;
    float away = length(p - vec3(0., 60., 0.));
    straight *= 1. / (1. + away * away / 24000.);
    // Thrown about by the dust and the stones: round the doorway, and more the wider it stands.
    float about = glow * smoothstep(0., .9, much) * exp(-max(0., away - 70.) / 45.);
    float shade = floor((straight * 4.2 + about * .4) * heat * 6. + w) / 6.;
    vec3 warm = mix(RED, HOT, clamp(shade * .5, 0., 1.)) * shade;
    colour += stuff * (vec3(.9, .92, 1.) * 1.15 * (1. - .7 * clamp(shade * .7, 0., 1.)) + warm * 4.2) ;
    if (down <= far) colour += RED * shade * .012;
    // The far ends of the wall and the floor are in the dark.
    float dark = smoothstep(330., 90., length((p - vec3(0., 100., 0.)) * vec3(1., 1., .8)));
    colour *= mix(.1 + .9 * dark, 1., clamp(shade, 0., 1.));
  }

  // ---- the fire, and then the room ----
  float alpha = 1.;
  if (through) {
    vec3 q = eye + way * (far + .35);
    vec2 f = q.xy * .021 + vec2(0., -time * 1.3);
    float burn = fbm(f + vec2(fbm(f * 1.7 + time * .4), fbm(f * 1.3 - time * .3)) * 1.1);
    float low = exp(-max(q.y, 0.) / 130.);
    float v = max(0., burn * 2.5 - .98) * (.35 + .95 * low) * heat;
    v = floor(v * 7. + w) / 7.;
    colour = mix(RED * .6, HOT, clamp(v * 1.25 - .15, 0., 1.)) * (.05 + 1.25 * v) * clamp(heat, 0., 1.) + vec3(.7, .6, .2) * max(0., v - .7) * 1.3;
    // It burns away, from the middle out.
    float hold = burn * .75 + length((q.xy - vec2(0., eye.y)) / 260.) * .5;
    float left = (hold + .18 - gone * 1.55) * 5.;
    alpha = step(w, clamp(left, 0., 1.));
    if (gone > 0.) colour += HOT * 1.5 * (1. - clamp(left * 1.1, 0., 1.)) * alpha;
  }

  // ---- the light in the air between ----
  float end = min(far, 1.6);
  float start = .25 * max(0., far);
  float air = 0.;
  const int STEPS = 14;
  for (int i = 0; i < STEPS; i++) {
    vec3 a = eye + way * mix(start, min(end, -eye.z / DEEP + .12), (float(i) + w2) / float(STEPS));
    if (a.y < 0.) break;
    float dust = .1 + 1.5 * noise(a.xy * .028 + vec2(time * .25 + a.z * .02, -time * .35));
    air += lit(a, lamp) * dust * exp(-abs(a.z) / 95. - abs(a.x) / 150.);
  }
  air *= heat / float(STEPS) * smoothstep(0., .03, much) * (1. - gone);
  // Nearly through, the air is behind you.
  air *= smoothstep(20., 150., -eye.z);
  vec3 haze = mix(RED, HOT, clamp(air * 1.5, 0., 1.)) * air * (through ? .12 : .34);

  colour = colour + shades(haze, 14., w);
  colour = 1. - exp(-colour * 1.9);
  colour = sqrt(colour);
  outColour = vec4(colour * alpha, alpha);
}`;

// What flies: sparks out of the gap, and grit off the arch.
export const SPECK_VERTEX = `#version 300 es
in vec4 speck;   // across, up (-1 to 1), how many squares wide, how bright
in float kind;   // 0 grit, 1 a spark
out vec2 is;
void main() { gl_Position = vec4(speck.xy, 0., 1.); gl_PointSize = speck.z; is = vec2(speck.w, kind); }`;

export const SPECK_FRAGMENT = `#version 300 es
precision highp float;
in vec2 is;
out vec4 outColour;
void main() {
  vec3 c = is.y > .5 ? mix(vec3(.85, .12, .03), vec3(1., .72, .3), is.x) * min(1., is.x * 1.8) : vec3(.17, .16, .17) * is.x;
  outColour = vec4(c, is.y > .5 ? 0. : 1.);
}`;
