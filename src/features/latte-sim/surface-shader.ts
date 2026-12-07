import { Skia } from '@shopify/react-native-skia';

/**
 * Per-pixel look of the coffee surface. The sim hands over a small field
 * (R = foam, G = milkiness); this turns it into crisp microfoam over mottled
 * crema at screen resolution, lit from the top-left like the cup around it.
 *
 * Only import this after Skia is loaded (on web: from the lazily loaded stage).
 * `field.eval(xy)` below is SkSL's child-shader sampling call, not JavaScript.
 */
const SOURCE = `
uniform shader field;
uniform float2 center;
uniform float radius;
uniform float seed;

float hash(float2 p) {
  p = fract(p * float2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(float2 p) {
  float2 i = floor(p);
  float2 f = fract(p);
  float2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + float2(1.0, 0.0)), u.x),
             mix(hash(i + float2(0.0, 1.0)), hash(i + float2(1.0, 1.0)), u.x), u.y);
}

float fbm(float2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p *= 2.03;
    a *= 0.5;
  }
  return v;
}

half4 main(float2 xy) {
  float2 d = (xy - center) / radius;
  float r = length(d);
  float4 s = field.eval(xy);
  float foam = s.r;
  float milk = s.g;

  // Foam relief: slope of the foam layer, sampled a couple of pixels apart.
  float e = 2.0;
  float fx = field.eval(xy + float2(e, 0.0)).r - field.eval(xy - float2(e, 0.0)).r;
  float fy = field.eval(xy + float2(0.0, e)).r - field.eval(xy - float2(0.0, e)).r;

  // Crema: golden in the middle, deeper toward the wall, tiger-mottled.
  float mott = fbm(d * 5.0 + seed);
  float fleck = fbm(d * 24.0 + seed * 1.7);
  float3 deep = float3(0.27, 0.14, 0.07);
  float3 gold = float3(0.60, 0.36, 0.17);
  float3 crema = mix(gold, deep, clamp(smoothstep(0.15, 1.0, r) * 0.75 + (mott - 0.5) * 0.6, 0.0, 1.0));
  crema *= 0.9 + 0.2 * fleck;

  // Milk that dived under browns the crema toward a caramel latte.
  float3 caramel = float3(0.78, 0.57, 0.37);
  crema = mix(crema, caramel, clamp(milk, 0.0, 1.0) * 0.85);
  // A thin milky halo hugs every foam edge, like real art.
  crema = mix(crema, caramel * 1.06, smoothstep(0.04, 0.4, foam) * 0.5);

  // Microfoam: crisp edge, warm white, soft emboss lit from the top-left.
  float a = smoothstep(0.40, 0.47, foam);
  float3 n = normalize(float3(-fx * 2.5, -fy * 2.5, 1.0));
  float3 L = normalize(float3(-0.55, -0.65, 0.55));
  float lit = dot(n, L);
  float3 white = float3(0.988, 0.968, 0.932);
  float3 c = mix(crema, white * (0.9 + 0.12 * lit), a);

  // The wall shades the surface on the side toward the light; the meniscus darkens the edge.
  float towardLight = dot(d, normalize(float2(-0.6, -0.8)));
  c *= 1.0 - 0.22 * smoothstep(0.55, 1.0, r) * smoothstep(0.0, 0.85, towardLight);
  c *= 1.0 - 0.3 * smoothstep(0.92, 1.0, r);
  // A broad soft sheen where the window light hits the liquid.
  float2 sh = d - float2(-0.32, -0.4);
  c += 0.05 * exp(-dot(sh, sh) * 5.0);
  return half4(half3(c), 1.0);
}
`;

const effect = Skia.RuntimeEffect.Make(SOURCE);
if (!effect) throw new Error('latte surface shader failed to compile');

export const surfaceShader = effect;
