# STYLE — "Ember Diorama" (Low-Poly Winter Forge)

Reusable aesthetic. No plot specifics.

## Medium & Render Technique
- Hybrid: vanilla Three.js (WebGL2) low-poly world + transparent Canvas 2D overlay
  for additive ember sparks, glow halos, letterbox, titles and subtitles.
- Flat-shaded (`flatShading: true`) `MeshStandardMaterial` facets; geometry is
  intentionally faceted (icosahedron rocks, 6–8 sided cylinders, cone pines) so
  it reads like a handcrafted miniature diorama.
- Snow and embers as `THREE.Points` driven purely from `t` + seeded PRNG.
- Exponential fog `FogExp2` for depth; distant layers dissolve into sky colour.
- 1 shadow-casting light max (PCF soft, 1024–2048 map), ACES Filmic tone mapping.

## Palette (hex → role)
| Hex | Role |
|---|---|
| `#0E1626` | Night sky deep / fog far |
| `#1E2F4A` | Night mid blue, cold shadow |
| `#5D7BA3` | Moonlit rim / cool fill |
| `#E8EEF5` | Snow highlight |
| `#9FB2C8` | Snow in shadow |
| `#3A2A22` | Timber, dark wood |
| `#6B4A35` | Warm wood mid |
| `#4A4E55` | Stone / anvil iron |
| `#B8642E` | Copper / forge-lit iron |
| `#FF8A2A` | Fire core / ember accent (key warm light) |
| `#FFD27A` | Hot metal / spark highlight |
| `#7A1F1A` | Dragon scale crimson |
| `#C9D3DC` | Polished steel plate |
| `#F6B26B` → `#FDE7C4` | Sunrise gradient |

Rule: every frame has a **warm vs cold** split — orange fire/key against blue
night/fill. Warm light only from motivated sources (forge, torches, sun).

## Lighting, Contrast & Post-FX
- Low-key nocturnal: hemisphere fill very low (0.25–0.4), moon directional
  rim `#8FA9D6`, warm point lights flickering via seeded sum-of-sines.
- Glow: Canvas 2D radial gradients (`globalCompositeOperation='lighter'`)
  projected at light-source screen positions — cheap fake bloom.
- Static radial vignette, 2.35:1-ish letterbox bars (52px) in dramatic shots.
- No animated film grain.

## Surface / Material / Line Craft
- Facets do the texture work; add vertex jitter (seeded) to ground/rocks.
- Metal: `metalness 0.8, roughness 0.35`; heated metal gets emissive orange.
- Wood: roughness 0.9, darker at joints (separate darker trims/beams).
- Snow caps on every roof, rock and branch: lighter, slightly inflated meshes.

## Typography & Subtitles
- Titles: `Cinzel`-like serif fallback stack `"Cinzel", Georgia, serif`,
  letter-spacing 0.22em, colour `#FDE7C4`, soft orange glow shadow.
- Subtitles: Georgia italic 24px, `#F3EBDD`, text-shadow 0 2px 8px #000,
  no box; centred, 60px above bottom (inside letterbox when bars present).

## Acoustic / Reverb Aesthetic
- Outdoors: wide cold stereo wind bed, long dark reverb (mountain valley).
- Forge interior: small wooden room, short bright reflections, crackling fire bed.
- Metal is hero material: anvil strikes = modal bell partials + CC0 hits.
- Narration close, dry, warm; ducks the bed by ~50%.
