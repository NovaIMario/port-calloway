# Characters: the contract for the 3D people

Port Calloway's people are boxes today (`js/render/people.js`). This replaces them with proper 3D
characters: rounded limbs that bend at the elbows and knees, hands and shoes, a face, hair styles,
body shapes and clothes. Everything is still generated in code: no model, texture or image files.

The work is split. The **renderer** (`js/render/people.js` and any new files under `js/render/`)
draws people from the fields below. The **simulation** (everything else) sets those fields. Neither
side waits for the other: the current box renderer already accepts every field (it ignores the new
ones), so it is the stand-in until the new one lands.

## The interface (keep these exact signatures)

```js
import { CrowdRenderer, PlayerView, SKIN, SHIRTS, TROUSERS, HAIR } from './render/people.js';

const crowd = new CrowdRenderer(scene, max);   // max people drawn (main.js passes 110)
crowd.update(people, rain, t);                 // every frame: world.peds, 0..1 rain, world.time (s)

const view = new PlayerView(scene, look);      // look: CAST.ash merged with the outfit
view.setLook(look);                            // new clothes (merge into view.look, keep the object)
view.look;                                     // the merged look object (render/boats.js reads it)
view.update(player, t);                        // every frame: world.player, world.time (s)
```

- `SKIN`, `SHIRTS`, `TROUSERS`, `HAIR` stay re-exported from `js/looks.js`.
- `t` (seconds) is new; use it for idle motion, breathing and talking. Never use wall-clock time.
- The crowd is instanced: one draw call per body part (or per material), not per person. Keep the
  whole crowd at no more than about 40 draw calls and each person at no more than about 2,000
  triangles. No allocations per person per frame.
- `render/boats.js` draws whoever is at a boat's wheel as a seated box figure. Replacing it with a
  seated version of the new person is welcome but optional (`riderLook(v)` gives the look).

## A person's fields

Positions and headings follow the simulation: `x, y, z` in metres (y is the feet), `h` the heading
(`forwardOf(h) = { x: sin h, z: cos h }`).

### Look (all optional)

A crowd person has `seed` (a number in 0..1, fixed for their life). Pick every missing look field
from it, so the crowd varies and each person keeps their look. Story characters and Halloran's men
set the fields explicitly (`js/cast.js` has every named character).

| Field | Values | Meaning |
|---|---|---|
| `skin`, `hair`, `shirt`, `trousers` | colour | as today (crowd people always have these four) |
| `sleeves` | bool | long sleeves (arms in the top's colour) or short (forearms in skin) |
| `fem` | bool | a woman's build: narrower shoulders, a little more at the hips |
| `build` | 0..1 | slim to heavy (chest, belly, limb thickness) |
| `height` | ~0.9..1.1 | overall scale (1 is about 1.78 m) |
| `age` | 0..1 | young to old: an older person stoops a little and walks shorter steps |
| `hairStyle` | `short` `buzz` `bald` `long` `ponytail` `bun` `curly` | |
| `beard` | 0 none, 1 stubble, 2 full, 3 moustache | in the hair colour |
| `glasses` | 0 none, 1 clear, 2 dark | |
| `hat`, `hatColor` | `null` `cap` `beanie` `trilby` `police` | a person with `cop: true` and no `hat` wears the police cap |
| `top` | `tee` `shirt` `jacket` `hoodie` `coat` `vest` `overalls` `dress` `bare` `swim` | the outer layer; `coat` reaches the knees, `jacket` is open at the front; `bare` is a bare chest, `swim` a swimsuit (bare arms and legs); shoes the colour of the skin are bare feet |
| `inner` | colour | what shows under an open jacket, coat or vest |
| `tie` | 0 or colour | |
| `accent` | colour | trim: collar, cuffs, a stripe, a badge (the player's outfits set it) |
| `bottom` | `trousers` `shorts` `skirt` | `dress` implies a skirt |
| `shoes` | colour | default: dark |

### Pose and animation (set by the simulation every step)

Existing (keep their meaning):

| Field | Meaning |
|---|---|
| `speed`, `phase`, `swing` | ground speed (m/s), stride phase, and a ready-made leg/arm swing (sin of phase, scaled) |
| `down` | 0 standing .. 1 lying flat (knocked down, or dead) |
| `dead` | stays down; no breathing |
| `lean`, `spin`, `hitT` | lean forward/back, roll, and a hit flinch timer (s) |
| `armsUp` | hands up (fleeing, surrendering, or holding a parachute's lines) |
| `armed`, `twoHand`, `weapon` | holding a gun (`weapon` is an id from `js/combat.js`; `render/guns.js` has the meshes) |
| `aim` (crowd) / `aiming` (player), `aimPitch` | gun raised and pointed; pitch in radians |
| `shotT` | just fired: keep the gun up briefly |
| `punchT` | a punch, bat swing or grenade throw in progress (see `armAngles` in people.js) |
| `phone` | holding a phone up, filming |
| `umbrella` | colour of the umbrella they carry (up when it rains) |
| `cop` | a police officer (uniform colours come in `shirt`/`trousers`) |
| `hidden`, `scoped`, `chute` | player only: in a vehicle, looking down a scope (hide the body), under a parachute (0..1 open) |

New:

| Field | Meaning |
|---|---|
| `reloadT`, `reloadDur` | reloading: seconds left and the reload's full length. Animate it: the gun comes down and tilts, the other hand goes to it (a magazine for pistol, SMG and carbine; shells for the shotgun; the bolt for the sniper rifle; a rocket for the launcher), and the gun comes back up as `reloadT` reaches 0 |
| `talk` | 0..1: speaking. Small head movements and hand gestures, varied with `t` |
| `pose` | `crossed` (arms folded), `hips` (hands on hips), `kneel` (one knee down, looking at the ground), `sit` (on something 0.45 m high), `point` (gun arm pointing ahead), and on the beach `lie` (on the back), `prone` (face down), `recline` (on a lounger: y is the seat) and `ground` (sat on the sand, leaning back on the hands), or unset |
| `headYaw` | the head turned by this much (radians, about ±1.2) relative to the body |
| `gang` | one of Halloran's men (no special drawing needed) |

Walking and running come from `speed`: from about 4.5 m/s up it is a run (longer stride, knees
higher, forward lean, elbows bent and arms pumping). Standing still, a person breathes and shifts
their weight a little (from `t`, offset by `seed` so a crowd doesn't move in step).

## How it will be checked

- A lineup page, `tools/lineup.html` (not deployed), shows every character in `js/cast.js` and
  30 crowd people from different seeds, each in every pose: idle, walk, run, aim with each gun,
  reload at a few points, talk, every `pose`, knocked down and dead, umbrella, phone, police. An
  orbit camera, and keys to step through poses. Screenshots of it come with the work.
- In the game (`?debug` is fine): the crowd at noon and at night, a police chase with officers on
  foot, aiming and reloading over the shoulder, a close-up of a face at about 1.5 m (dialogue
  shots will be that close), the player in every outfit.
- Frame rate on the laptop (Intel Arc 140V) at 1280x720 with the full crowd: no worse than the box
  version by more than a few fps. Report both numbers.
- `node --test` still passes (the renderer has no tests; the simulation's must not change).

## Out of scope for the renderer

The simulation's files (`js/*.js` outside `js/render/`), `js/main.js`, `index.html`,
`style.css`. If the renderer needs something from them, say so in the hand-off note rather than
editing them, and MAIN will add it.
