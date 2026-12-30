# Credits

- **Boss's greatsword** (`public/models/greatsword.glb`), taken from a model no longer in the game (`models/guts.blend`, `public/models/guts.glb`): based on
  "[Guts - Berserk](https://sketchfab.com/3d-models/guts-berserk-0fc9228280e34054a5808f087140bffe)" by
  [DrewsDigitalDesigns](https://sketchfab.com/drewsdigitaldesigns), licensed under
  [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/). Changed: re-posed and refitted to this game's skeleton,
  materials replaced, animations removed.
- **Boss's head** (`models/knight.blend`): from Blender's Human Base Meshes bundle (v1.4.1). Believed to be CC0; not confirmed, so check before release.
- **Grass** (`public/models/grass.glb`): based on
  "[Grass](https://sketchfab.com/3d-models/grass-6367d6fa23ca4db3baffd69eecbbfda5)" by
  [Asia Matusik](https://sketchfab.com/asiam), licensed under [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/).
  Changed: re-centred, only the colour texture kept and compressed, tinted in the game.
- **Water** (`public/textures/water*.webp`): based on
  "[small flat cube of water](https://sketchfab.com/3d-models/small-flat-cube-of-water-ebecbb8076284daaae5ed5d3ec3b61ab)" by
  [organ collector](https://sketchfab.com/jtaylor27), licensed under [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/).
  Changed: only its water picture is used, made to repeat, with a normal map worked out from it.
- **Red brick** (`public/textures/red_brick*.webp`): `red_brick_1k`, which looks like a Poly Haven texture (those are CC0).
  The download had no licence file, so check before release. Changed: compressed.
- **Firs** (`public/models/fir.glb`, `public/textures/fir_*.webp`): rebuilt from `fir_tree_01_1k`, which looks like a
  Poly Haven model (those are CC0). The download had no licence file, so check before release. Changed: needles baked
  onto flat cards, trunk and branches replaced by simple tubes, textures compressed.
- **Ground and short grass** (`public/textures/rocky_grass*.webp`, `forest_ground*.webp`, `lawn.webp`): from
  `rocky_terrain_02_1k`, `forest_ground_06_1k` and `grass_medium_01_1k`, which look like Poly Haven assets (those are
  CC0). The downloads had no licence files, so check before release. Changed: compressed; the grass baked to flat cards.
- **Stumps, mossy rocks and ferns** (`public/models/woods.glb`, `public/textures/rocks*.webp`, `fern.webp`): from `tree_stump_01_1k`, `rock_moss_set_02_1k` and `fern_02_1k`, which look like Poly Haven models
  (those are CC0). The downloads had no licence files, so check before release. Changed: simplified and compressed.
- **Cottage roof and door** (`public/textures/stone_roof*.webp`, `door*.webp`): from `stone_wall_05_1k` and
  `rough_pine_door_1k`, which look like Poly Haven textures (those are CC0). The downloads had no licence files, so check
  before release. Changed: compressed; the door cut down to one leaf.
- **Fallen trunks** (in `public/models/woods.glb` and `public/textures/rocks*.webp`): from `dead_tree_trunk_1k`, which looks like
  a Poly Haven model (those are CC0). The download had no licence file, so check before release. Changed: simplified and compressed.
- **Sword, shield and greatsword moves, run, strafe, block, impact and death** (`src/moves/clips.json`): from [Mixamo](https://www.mixamo.com) (Adobe).
  Mixamo's terms allow use inside a game but not passing on the original files, so those aren't in the project.
  Changed: converted to the game's skeleton by `models/moves.py`.
