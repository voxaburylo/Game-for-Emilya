# Riverside residents and wildlife

The resident with a ponytail adapts the clothed MakeHuman example in Aki Miyazaki’s Godot character demo. The game retains the head, skin, clothing and hair, simplifies facial detail for mobile screens, and replaces the rig and animations. [Upstream model](https://github.com/akjava/makehuman-godot3-simple-pbr/blob/master/models/posed.glb) · [MIT licence](MakeHuman-demo-LICENSE.txt)

The other three residents use the MakeHuman hm08 base mesh, body shape targets, default weights and fitted clothing, skins, eyes, brows and hair from the CC0 MakeHuman System Assets. The residents and their shared movement, swimming and angling clips were assembled for the game. [MakeHuman core data](https://github.com/makehumancommunity/makehuman/tree/master/makehuman/data) · [MakeHuman System Assets CC0 download](https://static.makehumancommunity.org/assets/assetpacks/makehuman_system_assets.html)

The stag (`elk.glb`) and the bear (`bear.glb`) are Sketchfab models by WildMesh 3D, converted to compact GLBs with 1024 px WebP textures and four clips (idle, eating, walk, run). [Realistic Animated Elk 3D Model](https://sketchfab.com/3d-models/realistic-animated-elk-3d-model-787834f9caa2474d9f1814b807c072d7) · [Realistic Animated Bear 3D Model](https://sketchfab.com/3d-models/realistic-animated-bear-3d-model-bffc3c87d2d148ff8533e1cc8a11c9f1) · [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/)

The horse (`horse-real.glb`) is "Horse" by henrysteve973 (Henry S) on Sketchfab, converted the same way; its saddle and bridle are shown only on a tamed horse. [Source](https://sketchfab.com/3d-models/horse-a6f860e43e364619bccb174a1ac7d0c9) · [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/)

Quaternius created the deer, fox, wolf and husky (and the older stag and horse, `stag.glb`, `horse.glb`) in Ultimate Animated Animals. The game bundles compact GLBs with idle, grazing, walking and galloping clips. [Original pack and CC0 licence](https://quaternius.com/packs/ultimateanimatedanimals.html) · [glTF source files](https://github.com/benjaminpjones/catch-the-animal/tree/main/models/glTF)

The fishing rod, reel, guides, line and lightweight catch mesh are original game geometry.

# Ground textures

The lawn, garden soil, path earth and gravel textures (`ground-grass.webp`, `ground-soil.webp`, `ground-dirt.webp`, `ground-gravel.webp`) are the 1K diffuse maps of `sparse_grass`, `farm_soil`, `stony_dirt_path` and `gravel` from Poly Haven, converted to WebP. `ground-grass-relief.webp` and `ground-soil-relief.webp` pack the normal map (red, green) and height map (blue) of `sparse_grass` and `farm_soil`. [Poly Haven textures, CC0 licence](https://polyhaven.com/textures)

# River water

`water-normals.jpg` is the `waternormals.jpg` ripple normal map from the three.js examples, resized to 512 px. The river shader scrolls three copies of it at different scales and directions. [three.js examples](https://github.com/mrdoob/three.js/blob/r160/examples/textures/waternormals.jpg) · [MIT licence](../THREE-LICENSE.txt)

# Farm hens

The four hen breeds in `models/hens/` are Sketchfab models. They were converted to compact GLBs with 512 px WebP textures and resampled animations.

- `hen-brown.glb`: "Chicken" by MAXDESIGN-3D. [Source](https://sketchfab.com/3d-models/chicken-4ab19d3a675343959815ae770f8b178e) · [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/)
- `hen-white.glb`: "Chicken from wolf online original" by MUD. [Source](https://sketchfab.com/3d-models/chicken-from-wolf-online-original-126693b613e545c28bcbaa7b5f3c6742) · [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/)
- `hen-round.glb`: "fantasy chicken animation" by hino. [Source](https://sketchfab.com/3d-models/fantasy-chicken-animation-f2b473b72a4048f7b45bc116a00547a3) · [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/)
- `hen-speckled.glb`: "Chicken - Stylized 3D Model" by AnimalMesh 3D. [Source](https://sketchfab.com/3d-models/chicken-stylized-3d-model-cf5bdf537e6a4f86af8261dae2605d2d) · [CC BY-NC 4.0](http://creativecommons.org/licenses/by-nc/4.0/), non-commercial use only: remove it before the game is sold.

The coop, fence and gate are original game geometry with Poly Haven plank textures.

# Forest trees, bushes and grass

The leaf clusters of the oak, birch, pine and spruce crowns are rendered from Poly Haven models `island_tree_02`, `pine_sapling_small` and `fir_sapling` (`forest-*.webp`); the trunks use the Poly Haven bark textures `jolcham_oak_bark_01`, `pine_bark`, `bark_brown_02` and a lightened `japanese_sycamore` for the birch. The bilberry bushes, ferns, grass, flowers and meadow plants (`wild-plants.webp`) are rendered from Poly Haven models `shrub_04`, `fern_02`, `grass_medium_01`, `grass_medium_02`, `periwinkle_plant`, `celandine_01` and `flower_heliophila`; the berries were added for the game. [Poly Haven models and textures, CC0 licence](https://polyhaven.com/models)

# Market stalls and business plots

The stalls, signs, survey pegs and open crates in `land.js` are original game geometry with Poly Haven textures (`brown_planks_05`, `oak_wood_planks`, `dark_wooden_planks`, and `hessian_230` lightened into `market/canvas.jpg` for the awnings). The props in `market/` are Poly Haven models converted to compact GLBs with 256–512 px WebP textures: `wooden_crate_02` (crate.glb), `wicker_basket_01` (basket.glb), `wooden_bucket_01` (bucket.glb), `outdoor_table_chair_set_01` (table-set.glb), `yellow_onion` (onion.glb), `sweet_potato` (potato.glb), `food_apple_01` (apple.glb), `lemon` (lemon.glb). [Poly Haven models, CC0 licence](https://polyhaven.com/models)

The forest floor of «Сосновый бор» (`ground-forest.webp`) is the Poly Haven texture `forest_leaves_02` (CC0).
The leafy forest bushes (`wild_bush.mesh`) are cards cut from the same oak crown atlas (`forest-oak.webp`, Poly Haven `island_tree_02`). The 3D grass blades (`grass-blades.js`) are generated in code; the meadow ground uses the Poly Haven texture `grass` from `ground-grass.webp`.
