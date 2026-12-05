# PLAYBOOK — "Sayap Besi" (The Iron Wing)

**Logline:** Di desa pegunungan yang terlupakan, seorang pandai besi tua menempa
sayap baja untuk naga tua yang terluka, dan mereka harus menyelesaikannya
sebelum para ksatria raja tiba.

- Format: 1280x720 @ 24fps, hybrid Three.js low-poly + Canvas 2D overlay.
- Narasi bahasa Indonesia (Gemini TTS, suara `Gacrux`), mulai di film t = 2.0s
  (`OFF = 2.0`). **Semua waktu di bawah = waktu VTT; waktu film = VTT + 2.0.**
- DUR = 154s (narasi selesai 143.6 → +2 → ~146, lalu kartu judul akhir sampai 154).

## Signature Shot
S13: satu take kamera kejar yang menyambung. Naga baja lepas landas dari halaman
desa, panah memantul dari pelat sayap dan memercikkan bunga api, ia melintas
rendah di atas barisan obor, menembus lapisan awan, lalu keluar ke matahari
terbit yang terpantul di sayap bajanya.

## Transition Grammar (medium-native)
- **Snow-gust wipe:** tirai salju putih menyapu layar (badai → reveal).
- **Spark flash:** pukulan palu → kilatan bara oranye 3 frame → cut.
- **Whiteout:** naga masuk awan → putih → ledakan matahari terbit.
- Hard cuts on hammer strikes and flaps (cut on action).

## Asset & Material List (shared by src/ and audio/mix.py)
| Asset | Build | Material / Sound |
|---|---|---|
| Forge (bengkel) | timber frame, stone hearth + chimney, anvil | wood creak, fire crackle, anvil `modal` ring |
| Tomas | low-poly human, beard, apron, hammer | hammer strike = CC0 anvil + modal steel |
| Dragon "naga tua" | spine of faceted icosa segments, neck/tail chains, horns, 4 legs, 2 wings | breath (brown noise), growl (low sweep), whisper |
| Torn wing + arrows | ragged membrane + 3 arrows | leathery flutter |
| Iron wing | iron rods + instanced steel plates + rivets | metal creak, plate clank, rivet tick |
| Village | 8 snow-roof cottages, chimneys w/ smoke, pines | wind, distant dog-less silence |
| Valley + path | slopes, zig-zag path | horn call (synth brass) |
| Knights | 12 instanced horse+rider+torch | hooves (CC0 gallop), torch roar, armour jingle |
| Arrows (flight) | thin shafts, spark on deflect | whoosh + metal ping |
| Sky | gradient dome, stars, moon → sunrise | — |
| Clouds | instanced faceted puffs | air rush |

## Sound Design Map
- **Ambience:** cold mountain wind (CC0) throughout night; blizzard swell S3;
  fire crackle bed whenever forge visible; dawn = softer wind + air rush in flight.
- **Foley:** every hammer strike, dragon impact (sub boom + snow crunch),
  growl/breath, fire breath roar, plate clanks, rivets, horn, hooves, flaps
  (huge metal whoosh + creak), arrows ping, sunrise swell (chord pad).
- **Silence beats:** (1) after "jatuh dari langit" 31.3–35.6 — only wind + dragon breath;
  (2) 108.5–110.5 before the first flap (held breath).

## Action Beat Sheet
| Shot | Time (VTT) | Framing & Camera | Subject Action | World Reaction | Ambient Motion | Audio |
|---|---|---|---|---|---|---|
| S0 | -2.0–0 | black → title "SAYAP BESI" | title embers rise | — | embers | wind fade-in, low drone |
| S1 | 0–11.9 | extreme wide village on mountain ledge, slow dolly in toward forge glow | chimney smoke, forge flicker, Tomas silhouette strikes | glow pulses on snow | snowfall, pines sway, stars | wind bed, distant anvil |
| S2 | 12.1–21.6 | medium side shot at anvil → close macro hammer (16–17) → wide lonely forge (19.5) | Tomas hammers glowing bar on beat | sparks burst, bar dims/reheats | coal glow, smoke | anvil strikes ×7, fire bed |
| S3 | 21.6–31.3 | wide exterior, storm builds; Tomas looks up 25; shadow passes 27.7; dragon falls & crashes 30.0 | dragon tumbles from sky | snow explosion, camera shake, forge sign swings | blizzard intensifies | wind swell, whoosh, IMPACT 30.0 |
| S4 | 31.3–43.7 | silence beat: low close on snow settling, dragon eye opens 34; reveal pan along torn wing w/ arrows 38.4 | dragon breathes, lifts head | snow slides off scales | flakes, steam breath | breath, growl 36, flutter |
| S5 | 43.7–53.4 | over-shoulder Tomas raising hammer 44.5 → reverse on dragon head lowering 49.5 | Tomas raises hammer; dragon bows | snow puffs from nostrils | snowfall | hammer grip creak, growl soft |
| S6 | 55.4–60.8 | close-up dragon head 85mm, eye glow | whisper, jaw moves | steam breath on Tomas | flakes in eye light | whisper breath |
| S7 | 63.2–73.8 | wide forge time-lapse (snow piles, glow) → dragon head at hearth breathing fire 69.5 → Tomas hammers 72.4 | fire breath, hammer | coals flare white, sparks | smoke, snow | fire roar, crackle, anvil |
| S8 | 76.1–87.4 | high 3/4 over dragon lying with left wing spread; plates appear one by one; close on rivet 81.5 | Tomas rivets plates | plate count grows, sparks | snow, smoke | plate clanks, rivet ticks |
| S9 | 87.9–92.7 | dragon head snaps up 89; wide valley: torches ignite below; horn 90.6 | dragon alert | torches appear in line | mist, snow | HORN call 90.6, echo |
| S10 | 94.4–101.1 | low angle knights climbing path with torches → high shot of torch line snaking | knights ride | torch flames trail, horses bob | snow | hooves, armour, torch roar |
| S11 | 103.3–108.5 | close rivet on shoulder: last strike 104.4 (spark flash) → medium Tomas steps back, arm up 106.5 | last rivet, command | plates glint | snow | final strike ring, Tomas shout |
| S12 | 108.5–121 | silence beat; low wide: dragon rises, iron wings unfold 111; FLAP 1 114.6, FLAP 2 116.2; snow blast 117.5 | flaps | snow shockwave, Tomas braced, roof snow slides | embers | creak, huge metal whoosh ×2, snow blast |
| S13 | 123.2–132.4 | **signature chase**: takeoff 123.3 → arrows deflect 125.7 → over torches 127.3 → clouds 128.6 whiteout → sunrise 130.5 | dragon flies | sparks on plates, clouds part | cloud rush | whoosh, pings, air rush, sunrise swell |
| S14 | 135.2–152 | knights silhouettes look up at dawn sky w/ tiny dragon → Tomas at anvil in morning light hammers 141.4 → title | hammer | sparks | warm smoke | knights murmur(-), anvil, music swell, end |
