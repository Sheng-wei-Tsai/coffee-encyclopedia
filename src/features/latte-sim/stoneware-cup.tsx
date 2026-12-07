import { BlurMask, Circle, FillType, Group, LinearGradient, Path, RadialGradient, Skia, vec } from '@shopify/react-native-skia';
import { useMemo } from 'react';

/**
 * Our cup: hand-thrown stoneware in a speckled cream glaze with a brown
 * glaze-dipped lip, seen from above and lit from the top-left. Drawn with
 * plain Skia shapes; the liquid is drawn on top by the stage.
 *
 * Only render after Skia is loaded (on web: inside the lazily loaded stage).
 */
export interface StonewareCupProps {
  cx: number;
  cy: number;
  /** Outer radius of the lip, px. */
  r: number;
  /** Radius where the inner wall meets the lip, px (usually ~0.9 r). */
  wallR: number;
}

/** Deterministic pseudo-random numbers so the speckles never move. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function StonewareCup({ cx, cy, r, wallR }: StonewareCupProps) {
  const { speckles, glaze } = useMemo(() => {
    const rand = rng(7);
    const speckles = Skia.PathBuilder.Make();
    for (let i = 0; i < 220; i++) {
      // Spread evenly over the visible ceramic (lip and upper wall).
      const t = Math.sqrt(0.55 + 0.45 * rand());
      const a = rand() * Math.PI * 2;
      const size = r * (0.004 + 0.007 * rand() * rand());
      speckles.addCircle(cx + Math.cos(a) * t * r, cy + Math.sin(a) * t * r, size);
    }
    // Dipped lip: brown glaze with an uneven inner edge where it ran.
    const glaze = Skia.PathBuilder.Make();
    glaze.addCircle(cx, cy, r);
    const steps = 180;
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const run = 0.012 * Math.sin(a * 7 + 0.4) + 0.008 * Math.sin(a * 13 + 2.1) + 0.006 * Math.sin(a * 29);
      const rr = r * (0.958 + run);
      const x = cx + Math.cos(a) * rr;
      const y = cy + Math.sin(a) * rr;
      if (i === 0) glaze.moveTo(x, y);
      else glaze.lineTo(x, y);
    }
    glaze.close();
    glaze.setFillType(FillType.EvenOdd); // a ring between the lip and the run line
    return { speckles: speckles.build(), glaze: glaze.build() };
  }, [cx, cy, r]);

  if (r <= 0) return null;
  return (
    <Group>
      {/* Shadow on the table, offset away from the light. */}
      <Circle cx={cx + r * 0.05} cy={cy + r * 0.08} r={r * 0.99} color="rgba(70,45,25,0.32)">
        <BlurMask blur={r * 0.07} style="normal" />
      </Circle>

      {/* Glazed body. */}
      <Circle cx={cx} cy={cy} r={r}>
        <RadialGradient
          c={vec(cx - r * 0.35, cy - r * 0.4)}
          r={r * 1.7}
          colors={['#FCF8F0', '#EFE6D6', '#D8C9B1']}
        />
      </Circle>

      {/* Inner wall: deeper toward the coffee, shaded on the side toward the light. */}
      <Circle cx={cx} cy={cy} r={wallR}>
        <RadialGradient c={vec(cx, cy)} r={wallR} colors={['#A8957B', '#C9B79D', '#EDE3D2']} positions={[0.6, 0.82, 1]} />
      </Circle>
      <Circle cx={cx} cy={cy} r={wallR}>
        <LinearGradient
          start={vec(cx - wallR * 0.7, cy - wallR * 0.7)}
          end={vec(cx + wallR * 0.7, cy + wallR * 0.7)}
          colors={['rgba(70,45,25,0.28)', 'rgba(70,45,25,0)', 'rgba(255,255,255,0.18)']}
        />
      </Circle>

      <Path path={speckles} color="rgba(92,62,40,0.42)" />

      {/* Dipped glaze lip with a sheen from the top-left. */}
      <Path path={glaze}>
        <LinearGradient
          start={vec(cx - r, cy - r)}
          end={vec(cx + r, cy + r)}
          colors={['#8A5A36', '#5E3A22', '#3F2616']}
        />
      </Path>
      <Circle cx={cx} cy={cy} r={r * 0.985} color="rgba(255,236,210,0.35)" style="stroke" strokeWidth={1.2} />

      {/* Where the lip turns into the inner wall. */}
      <Circle cx={cx} cy={cy} r={wallR} color="rgba(255,255,255,0.65)" style="stroke" strokeWidth={1.5} />
      <Circle cx={cx} cy={cy} r={wallR - 1.5} color="rgba(80,55,35,0.18)" style="stroke" strokeWidth={1} />
    </Group>
  );
}
