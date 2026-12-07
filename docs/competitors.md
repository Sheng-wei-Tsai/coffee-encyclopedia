# Competitor notes

Notes from trying other latte-art apps, in our own words. Nothing here is copied
(text, art or code); it records what works and how we choose to differ.

## PourLatte (pourlatte.com, web + app) — tried 2026-12-07

**What it does well**

- Foam reads as real microfoam: pure white with a crisp edge, rendered per pixel
  on a full-resolution WebGL canvas (device-pixel size, plus a 2D overlay canvas).
- A low pour pushes the coffee aside: the white blob grows outward from the
  stream, and wiggles turn into feathered edges. A high pour shows no white,
  only a soft local lightening under the stream.
- Browning is local and moves with the flow (caramel marbling), not one colour
  for the whole cup. Crema has a mottled texture.
- Controls: vertical pitcher-height slider (high / low), flow slider, pour-mode
  buttons, clear / replay / save, rotate the cup by its handle. Right-click or
  Shift pours high on desktop.

**Visual style (to stay away from):** plain grey-white cup seen from above with
the handle at the bottom, cool grey page, rounded white pill buttons.

**What we take as principles, not as look:**

1. Model the pour as a volume source (outward push), not only as dye.
2. Keep foam and browning on a finer grid than the velocity, and threshold the
   foam per pixel in a shader for crisp edges.
3. Local, advected browning for high pours.

**How we differ:** speckled stoneware cup with a glaze-dipped lip and warm
top-left light; gyroscope tilt and haptics on phones; ties into the
encyclopedia (milk science, drinks, origins).

## latte.wxa.net.cn, The Espresso

Not tried yet.
