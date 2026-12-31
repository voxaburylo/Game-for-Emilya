# Riverside residents and wildlife

The resident with a ponytail adapts the clothed MakeHuman example in Aki Miyazaki’s Godot character demo. The game retains the head, skin, clothing and hair, simplifies facial detail for mobile screens, and replaces the rig and animations. [Upstream model](https://github.com/akjava/makehuman-godot3-simple-pbr/blob/master/models/posed.glb) · [MIT licence](MakeHuman-demo-LICENSE.txt)

The residents Mark, Lina and Ilya use the MakeHuman hm08 base mesh, body shape targets, default weights and fitted clothing, skins, eyes, brows and hair from the CC0 MakeHuman System Assets. The residents and their shared movement, swimming and angling clips were assembled for the game. [MakeHuman core data](https://github.com/makehumancommunity/makehuman/tree/master/makehuman/data) · [MakeHuman System Assets CC0 download](https://static.makehumancommunity.org/assets/assetpacks/makehuman_system_assets.html)

Emilia (`elina.glb`) uses the CC0 MakeHuman hm08 mesh and child and expression targets for the sculpted face, eyelids and arms. The dress, veil, hair, materials and secondary rig were made for this character. Twelve motions from the game's `lina.glb` were retargeted to Emilia's proportions. She has custom arm, wrist and finger tracks during walking, running, idle and waving. Her portrait and map sprites are renders of the character. [MakeHuman core data](https://github.com/makehumancommunity/makehuman/tree/master/makehuman/data)

Emilia’s alternate jacket outfit (`elina-rumi.glb`; the file name and the `rumi` id are internal) shares her face, rig and animations. Both versions feature a custom portrait sculpt with separate enamel, eyelid and cheek motion, an updated smile, and small hoop earrings. The turquoise jacket, shorts and sneakers are an original design modelled for the game. Its four embroidered patches (a sun over a river with a little house, a daisy, mountains above a flower meadow, and a star badge with trim stripes) are original artwork drawn for the game; they contain no text, names or third-party logos. The portrait was rendered from this model in the game’s character editor. The map sprites are the earlier renders of this model with the jacket and trim repainted in the new colours.

The fitted clothes and baked fabric shading for the four adult residents are stored in their GLBs. Their additional skin, eye and hair shading and motion layers run in the game. The six optional `*-lod.bin` index files are generated offline using [meshoptimizer](https://github.com/zeux/meshoptimizer) by Arseny Kapoulkine (MIT). See `voxel-field/tools/build-resident-lod.js` for the build command.

The stag (`elk.glb`) and the bear (`bear.glb`) are Sketchfab models by WildMesh 3D, converted to compact GLBs with 1024 px WebP textures and four clips (idle, eating, walk, run). [Realistic Animated Elk 3D Model](https://sketchfab.com/3d-models/realistic-animated-elk-3d-model-787834f9caa2474d9f1814b807c072d7) · [Realistic Animated Bear 3D Model](https://sketchfab.com/3d-models/realistic-animated-bear-3d-model-bffc3c87d2d148ff8533e1cc8a11c9f1) · [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/)

The horse (`horse-real.glb`) is "Horse" by henrysteve973 (Henry S) on Sketchfab, converted the same way; its saddle and bridle are shown only on a tamed horse. [Source](https://sketchfab.com/3d-models/horse-a6f860e43e364619bccb174a1ac7d0c9) · [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/)

The wolf (`wolf-real.glb`) is "Gray Wolf (Northwestern Wolf) Rigged, Animated" by [Animal Animator](https://animalanimator.com), lightened for phones by `tools/real-wolf.mjs`: fewer triangles, fur strands and bones, merged textures, four clips. [Source](https://sketchfab.com/3d-models/gray-wolf-northwestern-wolf-rigged-animated-747ff8f2e4ca4a4c8df2ae315db97c7b) · [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/)

The husky (`husky-real.glb`) is that same wolf by Animal Animator and the roe deer (`deer-real.glb`) is the elk by WildMesh 3D (`elk.glb`, credited in this file); `tools/animal-coats.mjs` changes the coat colours and proportions and removes the antlers. Both stay under [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/).

Quaternius created the older stag and horse (`stag.glb`, `horse.glb`) in Ultimate Animated Animals. The game bundles compact GLBs with idle, grazing, walking and galloping clips. [Original pack and CC0 licence](https://quaternius.com/packs/ultimateanimatedanimals.html) · [glTF source files](https://github.com/benjaminpjones/catch-the-animal/tree/main/models/glTF)

The fox (`fox.glb`) is "Fox Realistic" by locvin, Sketchfab Free Standard licence (games and commercial use allowed, no attribution required). [Source](https://sketchfab.com/3d-models/fox-realistic-53c896520e5343a382297d419de32f4e). It is simplified from 230,614 to 6,000 triangles, given fur detail and fitted to the skeleton and clips of the Quaternius fox (CC0, pack linked above) with `tools/fox-coat/`.

The fishing rod, reel, guides, line and lightweight catch mesh are original game geometry.

# Resident motions

`motions.json` (wave, pick up, stretch, happy, sad, laugh, lie, eat, cook, typing, phone, wash, drink, hug, hold hand) is motion-capture data from the CMU Graphics Lab Motion Capture Database (subjects 22, 79 and 111), using the BVH conversion by Bruce Hahne. It was retargeted onto the residents' skeleton for the game. The data was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217. [CMU Motion Capture Database](http://mocap.cs.cmu.edu/) · free for research and commercial use

# Ground textures

The lawn, garden soil, path earth and gravel textures (`ground-grass.webp`, `ground-soil.webp`, `ground-dirt.webp`, `ground-gravel.webp`) are the 1K diffuse maps of `sparse_grass`, `farm_soil`, `stony_dirt_path` and `gravel_floor_02` from Poly Haven, converted to WebP. `ground-grass-relief.webp` and `ground-soil-relief.webp` pack the normal map (red, green) and height map (blue) of `sparse_grass` and `farm_soil`. [Poly Haven textures, CC0 licence](https://polyhaven.com/textures)

# River water

`water-normals.jpg` is the `waternormals.jpg` ripple normal map from the three.js examples, resized to 512 px. The river shaders reuse it at different scales and directions with the existing [sky cubemap](../sky/CREDITS.md) (Greg Zaal and Jarod Guest, Poly Haven, CC0), without a reflection render pass. [three.js examples](https://github.com/mrdoob/three.js/blob/r160/examples/textures/waternormals.jpg) · [MIT licence](../THREE-LICENSE.txt)

# Farm hens

The three hen breeds in `models/hens/` are Sketchfab models. They were converted to compact GLBs with 512 px WebP textures and resampled animations.

- `hen-brown.glb`: "Chicken" by MAXDESIGN-3D. [Source](https://sketchfab.com/3d-models/chicken-4ab19d3a675343959815ae770f8b178e) · [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/)
- `hen-white.glb`: "Chicken from wolf online original" by MUD. [Source](https://sketchfab.com/3d-models/chicken-from-wolf-online-original-126693b613e545c28bcbaa7b5f3c6742) · [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/)
- `hen-round.glb`: "fantasy chicken animation" by hino. [Source](https://sketchfab.com/3d-models/fantasy-chicken-animation-f2b473b72a4048f7b45bc116a00547a3) · [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/)

The coop, fence and gate are original game geometry with Poly Haven plank textures.

# Forest trees, bushes and grass

The leaf clusters of the oak and birch crowns are rendered from the Poly Haven model `island_tree_02` (`forest-oak.webp`, `forest-birch.webp`); their trunks use the Poly Haven bark textures `jolcham_oak_bark_01` and a lightened `japanese_sycamore`. The boughs and bark of the spruce and the pine (`forest-spruce-bough.webp`, `forest-pine-bough.webp`) are composed from the scanned twigs and bark of the Poly Haven models `fir_tree_01` and `pine_tree_01`. Build scripts: `voxel-field/tools/forest-boughs.py`, `forest-conifers.js`, `forest-bush.js`. The bilberry bushes, ferns, grass, flowers and meadow plants (`wild-plants.webp`) are rendered from Poly Haven models `shrub_04`, `fern_02`, `grass_medium_01`, `grass_medium_02`, `periwinkle_plant`, `celandine_01` and `flower_heliophila`; the berries were added for the game. [Poly Haven models and textures, CC0 licence](https://polyhaven.com/models)

# Market stalls and business plots

The stalls, signs, survey pegs and open crates in `land.js` are original game geometry with Poly Haven textures (`brown_planks_05`, `oak_wood_planks`, `dark_wooden_planks`, and `hessian_230` lightened into `market/canvas.jpg` for the awnings). The props in `market/` are Poly Haven models converted to compact GLBs with 256–512 px WebP textures: `wooden_crate_02` (crate.glb), `wicker_basket_01` (basket.glb), `wooden_bucket_01` (bucket.glb), `outdoor_table_chair_set_01` (table-set.glb), `yellow_onion` (onion.glb), `sweet_potato` (potato.glb), `food_apple_01` (apple.glb), `lemon` (lemon.glb). [Poly Haven models, CC0 licence](https://polyhaven.com/models)

The forest floor of «Сосновый бор» (`ground-forest.webp`) is the Poly Haven texture `forest_leaves_02` (CC0).
The leafy forest bushes (`wild_bush.mesh`) are cards cut from the same oak crown atlas (`forest-oak.webp`, Poly Haven `island_tree_02`). The 3D grass blades (`grass-blades.js`) are generated in code; the meadow ground uses the Poly Haven texture `grass` from `ground-grass.webp`.

# Ready-made town houses (developer mode, `city/houses/`)

The houses, pavilions, gazebos, gates and the footbridge in `walk/city/houses/` are cut out of these Sketchfab packs (one GLB per building, textures shrunk to 768–1024 px, specular-glossiness turned into metal-roughness). The list of which file comes from which pack is in `walk/city-models.js`.

- `tenement`, `narrow`, `townhouse`: This work is based on "European building facades" (https://sketchfab.com/3d-models/european-building-facades-4d16a815c650402a9ecdc4a270f48ec5) by bean(alwayshasbean) (https://sketchfab.com/alwayshasbean) licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/). У південному кварталі на семи фасадах відтінок штукатурки змінено під час відрисовки. Вихідні моделі й текстури збережено.
- `guildhall`, `tiled`, `twin`, `brick`, `mansion`, `stone`: This work is based on "European Buildings Asset Pack 1" (https://sketchfab.com/3d-models/european-buildings-asset-pack-1-b35bb99dac624919b40fb3fdf59b438a) by EddyNL (https://sketchfab.com/EddyNL) licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)
- `pavilion`, `townhall`, `corner-shop`, `row`, `slim`, `flowers`, `hotel`, `red`: This work is based on "European Buildings Asset Pack 2" (https://sketchfab.com/3d-models/european-buildings-asset-pack-2-43bcba64950045d586fd571b46b573f5) by EddyNL (https://sketchfab.com/EddyNL) licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)
- `bandstand`, `gazebo`, `rotunda`, `gate`, `gate2`, `footbridge`: This work is based on "European Buildings Asset Pack 3" (https://sketchfab.com/3d-models/european-buildings-asset-pack-3-b4fe252345214a3ea1abc834af42944d) by EddyNL (https://sketchfab.com/EddyNL) licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)
- `villa`, `museum`: This work is based on "European Buildings Asset Pack 4" (https://sketchfab.com/3d-models/european-buildings-asset-pack-4-527d2af97314413d96f80f0f9c2ee49c) by EddyNL (https://sketchfab.com/EddyNL) licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)

The stones and boulders of the developer-mode brushes (`city/rocks.glb`) are the six rocks of the Poly Haven model `rock_moss_set_01`, simplified, with 1K JPEG textures. [Poly Haven models, CC0 licence](https://polyhaven.com/models)

# Litter and the dump (`litter.js`, `litter/`, `city/bin.glb`)
The litter and dump props are Poly Haven models converted to compact GLBs with 256 px WebP textures (512 px for the bins): `trashbag` (bag.glb), `cardboard_box_01` (box.glb), `can_rusted` (can.glb), `plastic_bottle_gallon` (bottle.glb), `old_tyre` (tyre.glb), `rusted_wheel_rim_01` (rim.glb), `television_02` (tv.glb), `metal_trash_can` (cans.glb; one clean can of it is the town bin `city/bin.glb`). The dump floor and fence use the game's Poly Haven textures `gravel`, `stony_dirt_path` and `brown_planks_05`. [Poly Haven models, CC0 licence](https://polyhaven.com/models)

# Rustic fence and floors from Sketchfab

- Rustic split-rail fence (`fence-rustic.js`, `models/fence-rustic.webp`): "Wood Fence" by Unec, https://sketchfab.com/3d-models/wood-fence-aac4aefc4cf848178ca2bb3a03cacb35 (Sketchfab Standard licence).
- Floor «Старые серые доски» (`decor/rustic_boards.jpg`): texture of the same "Wood Fence" model by Unec (Sketchfab Standard licence).
- Floor «Ламинат медовый» (`decor/honey_laminate.jpg`): "Material Wood Laminated" by Nicolai Kilstrup, https://sketchfab.com/3d-models/material-wood-laminated-427bb745e9d74971a10d59d888b9bf80 (Sketchfab Standard licence).

# House pets (`pets.js`)

- `pet-cat.glb`: "Sphynx Cat – Rigged & Animated (10 Anims)" by animalanimator on Sketchfab, converted to a compact GLB with 1024 px WebP textures and eight of its clips. [Source](https://sketchfab.com/3d-models/0b86bde7a8b64fd7a459035b339a790f) · [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/)
- `pet-dog.glb`: "Animated Dog, Shiba Inu" by quander on Sketchfab, converted from FBX to a compact GLB with a 1024 px WebP texture. The model has no walk clip; the game builds a trot from its standing pose. [Source](https://sketchfab.com/3d-models/9abfce885a834399b2c3ccaed51cd474) · [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/)
- The food and water bowls use the Poly Haven model `wooden_bowl_01` (`furniture/extra/wooden_bowl_01.glb`); the pet bed is original game geometry with the Poly Haven fabric `wool_boucle`. [Poly Haven, CC0](https://polyhaven.com/models)
- Waterside sedge and arrowhead (`models/reeds/`): "Underwater plant pack" by assetfactory, https://sketchfab.com/3d-models/underwater-plant-pack-a6edeb75ef784189b20c5fc058ede913 (Sketchfab Standard licence).
- Flowerbed tulips, narcissus, anemone, ranunculus (`models/flowers/`): "Gardening flowers and tools pack" by assetfactory, Sketchfab (Sketchfab Standard licence). Simplified and planted twice as densely by `tools/flower-beds`; the tulip petals are toned down.
- Flowerbed roses, lavender, daisies and the greenery under the bulbs (`models/flowers/beds.webp`, `rose-*`, `lavender-*`, `meadow-*`, `*-base.mesh`): original geometry (`tools/flower-beds`) with leaf and petal photographs from the Poly Haven models `nettle_plant`, `flower_ursinia`, `flower_gazania` and `dandelion_01`, [CC0](https://polyhaven.com/license); rose petals and the fern-like leaves reuse the photo texture of the pack above.
- Wild rocks (`wild_rock.mesh`, simplified, re-triangulated and UV remapped; `models/rock.webp`, `models/rock-normal.webp`): "Low poly Rock pack" by assetfactory, https://sketchfab.com/3d-models/low-poly-rock-pack-550e34b3fb1e45fa9e55322a069b5e90 (Sketchfab Standard licence).
- Bicycle and kick scooter (`models/ride/`): "City commute transport pack" by assetfactory, https://sketchfab.com/3d-models/city-commute-transport-pack-9fae31484d5446bc9b4411a86fbafe76 (Sketchfab Standard licence). Simplified. The bicycle is repainted and extended with original game geometry (tyres, rims, mudguards, lamps, bell, cables, chain, kickstand) by `tools/build-bike.mjs`.

# Tractor and trailer

The tractor (`tractor.glb`) is "David Brown 25D tractor" by Lassi Kaukonen (a photo scan) and the trailer (`trailer.glb`) is "tractor trailer_farm trailer_21_MB" by Mehdi Shahsavan, both on Sketchfab. They were simplified and converted to compact GLBs. In `tractor.glb` the tyres, rims, seat and steering wheel are new geometry made for the game, the scan's colours were corrected and its self-illumination removed (`tools/tractor-model.mjs`). [Tractor source](https://sketchfab.com/3d-models/david-brown-25d-tractor-85720bad20b341ec8508ddbc84f11795) · [Trailer source](https://sketchfab.com/3d-models/tractor-trailer-farm-trailer-21-mb-e4cdf59e867a4e3ca1cd49cf19ca19c2) · [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/)

# Fishing mini-game (`walk/fishing/`, `fishing-*.js`)

All Sketchfab models below are [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) unless noted; they were re-oriented, simplified and packed as compact GLBs with WebP textures. The backpack icons `models/catch-*.webp` are renders of these models.

- `fish-trout.glb`: "Rainbow Trout - Redband" by eb78 (E.A.Cornell). [Source](https://sketchfab.com/3d-models/rainbow-trout-redband-442ab10476d0486e8eb689941bc4ad6e)
- `fish-carp.glb`: "Carp Fish" by huykhoi2407. [Source](https://sketchfab.com/3d-models/carp-fish-ef0c406d4ca84242a0464abecb7d7037)
- `fish-bream.glb`: "Bream (Abramis Brama)" by fdehell. [Source](https://sketchfab.com/3d-models/bream-abramis-brama-4d4cded6977c470ebdfd18f226700009)
- `fish-pike.glb`: "Northern Pike (Esox lucius)" by fdehell. [Source](https://sketchfab.com/3d-models/northern-pike-esox-lucius-925bde79283242cf98b93d281259aa20)
- `fish-zander.glb`: "Zander (Sander lucioperca)" by fdehell. [Source](https://sketchfab.com/3d-models/zander-sander-lucioperca-156dd9edfeda42649a394b65f710211d)
- `fish-catfish.glb`: "Wels catfish" by faerbogdan99. [Source](https://sketchfab.com/3d-models/wels-catfish-4669484ccda94289b19efbcd275d4646)
- `fish-sturgeon.glb`: "Lake Sturgeon - Acipenser fulvascens" by MTSUichthyology. [Source](https://sketchfab.com/3d-models/lake-sturgeon-acipenser-fulvascens-b868f974a1a54395a0aa0d9b33933fb7)
- `fish-crocodile.glb`: "Nile Crocodile" by CGreature, Sketchfab Standard license (use in derivative works allowed). [Source](https://sketchfab.com/3d-models/nile-crocodile-1e1cfb36c2ba40139dac690fd8151083)
- `rod.glb`: "Fishing Rod, Rigged and Animated" by Ergin ERYILDIR. [Source](https://sketchfab.com/3d-models/fishing-rod-rigged-and-animated-78991bf44cf54acb8660bef317d72c7a)
- `float.glb`: "bobber, Fishing float" by usp05. [Source](https://sketchfab.com/3d-models/bobber-fishing-float-1228159338c74666aabdc0acd54f8ab6)
- `lure.glb`: "Fishing lure Chubby 38 #3" by Zverev Kirill. [Source](https://sketchfab.com/3d-models/fishing-lure-chubby-38-3-209706089c414a73b4c2907f2d34024d)
- Pier `pier.glb` (Poly Haven `modular_wooden_pier`), bucket `wooden_bucket_01.glb` (Poly Haven `wooden_bucket_01`), riverbed `bed-*.jpg` (Poly Haven `brown_mud_rocks_01`), skies `sky-*.jpg` baked from Poly Haven HDRIs `lakeside`, `resting_place`, `dresden_moat`, `golf_course_sunrise`, `qwantani_dusk_2`. [Poly Haven, CC0](https://polyhaven.com)

Added 12.12.2026 from packs the player downloaded himself (files in `walk/city/houses/`, textures shrunk to 512–1024 px WebP, normal maps dropped). Both are published under the Sketchfab Standard licence (free download):
- `asia-tall`, `asia-shop`, `asia-mid`, `asia-low`, `asia-row`: cut out of "Asian buildings set" by golukumar (Sketchfab).
- `street`: "Low poly street gameready" by dasy444 (Sketchfab).

The tractor blade (`blade.js`) is original game geometry with Poly Haven textures `rusty_painted_metal` (blade and frame) and `rusty_metal_02` (cutting edge), 512 px WebP in `blade/`; the soil in front of the blade uses `ground-soil.webp`. [Poly Haven textures, CC0 licence](https://polyhaven.com/textures)

The backhoe loader `jcb.glb` is "JCB Backhoe Loader 3CX Tractor" by Kyle Burton (chimeracreations) on Sketchfab, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) — https://sketchfab.com/3d-models/5b2d02e1c1c14deba0f9c8d75fff54b6. Changed for the game: split into body, loader arm with bucket and four wheels (so the bucket can lift and the wheels turn), simplified, textures reduced to WebP.

The road asphalt (`walk/city/asphalt2.webp`, `walk/city/relief/asphalt2_nor.webp`) is Poly Haven "asphalt_02" (CC0), shrunk to 1K WebP. The streets use `asphalt-street.webp`: the same photo with its thick repeating crack covered (`tools/street-asphalt.py`).

# Wild birds and butterflies

The nearest wild birds and the butterflies are Sketchfab models, converted to compact GLBs (`models/birds/`) with 512 px WebP textures (256 px for the butterfly), fewer triangles and only the clips the game uses. Birds further away are still drawn by code (`bird-shapes.js`). [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/)

- `robin.glb` (plays the small garden bird): "Eurasian Robin (Free download)" by Nestaeric. [Source](https://sketchfab.com/3d-models/eurasian-robin-free-download-1fe1c2ba2c854eaca7703cce3c296b57)
- `pigeon.glb`: "Pigeon" by kenchoo. [Source](https://sketchfab.com/3d-models/pigeon-ddd5ef4a94eb4159937a9de25c45697c)
- `crow.glb`: "Crow" by alexanders823. [Source](https://sketchfab.com/3d-models/crow-d5a9b0df4da3493688b63ce42c8a83e2)
- `butterfly.glb`: "Monarch Butterfly (Danaus plexippus) - Animated" by animalanimator. [Source](https://sketchfab.com/3d-models/monarch-butterfly-danaus-plexippus-animated-9682aebc9f93491b9cf1d0b2f021a87f)

The brick bridge into town is original game geometry built in `walk/city.js`, with the Poly Haven texture `large_red_bricks` (CC0). The earlier photo-scan models (viaduct, monument, graffiti building) were removed on 22.12.2026 because their licences did not allow this use.
## Модель земли для техники (earth.js, раздел «Земля для техники»)
Устройство земли (плотный и рыхлый слои, разрыхление ×1,25, осыпание до угла откоса по 8 соседям,
обвал крутых стенок) переписано по образцу LiveDirt — https://github.com/Mohith26/livedirt,
файл app/src/sim/heightfield.ts. Лицензия MIT, Copyright (c) 2026 Mohith Gajjela.

# Physics for fence debris

When a tractor or loader drives through a fence, the broken planks and posts are simulated with cannon-es 0.20.0 (`vendor/cannon-es.min.js`, minified, loaded only on the first crash). [cannon-es on GitHub](https://github.com/pmndrs/cannon-es) · [MIT licence](../vendor/cannon-es-LICENSE.txt)

# Garden paths

The plank, flagstone and brick paths (`path-planks.webp`, `path-flagstone.webp`, `path-bricks.webp`) are the diffuse maps of `weathered_brown_planks`, `grassy_cobblestone` and `brick_floor` from Poly Haven, resized to 512 px WebP and laid in world coordinates; computers also load their normal maps (`decor/relief/path-*.webp`). Earth and gravel paths are painted by the ground shader with `stony_dirt_path` and `gravel_floor_02`. [Poly Haven textures, CC0 licence](https://polyhaven.com/textures)

# Отделка дома: новые обои, полы и рельеф (17.12.2026)

- Новые отделки 17.12.2026 (`decor/`, Poly Haven, CC0): plastered_wall_04, plastered_wall_02, white_stucco_02, quatrefoil_jacquard_fabric, large_red_bricks, yellow_brick, brick_wall_003, brown_brick_02, sandstone_blocks_08, medieval_blocks_03, brown_planks_07, brown_planks_03, floor_tiles_04, rectangular_facade_tiles, wood_floor, wooden_floor_01, plank_flooring_04, old_wooden_floor_03, diagonal_parquet, floor_tiles_08, patio_tiles, tiled_floor_001, checkered_pavement_tiles, square_floor, granite_tile_03, poly_wool_herringbone — https://polyhaven.com/a/<имя>.
- Рельеф (`decor/relief/`): карты нормалей nor_gl тех же текстур Poly Haven (CC0). Для картинок не из Poly Haven (honey_laminate, rustic_boards, foundation-*, laminate-*) и рисованных обоев рельеф посчитан из яркости самой картинки.

The physics toys at home (`toys.js`): the ball `toys/ball.glb` is the Poly Haven model `football` (inflated ball only used, 256 px WebP textures); the crates, bucket and tyre reuse `market/crate.glb`, `market/bucket.glb` and `litter/tyre.glb`. Physics: cannon-es (MIT, `vendor/cannon-es-LICENSE.txt`). [Poly Haven models, CC0 licence](https://polyhaven.com/models)

Garage furniture (17.12.2026, `walk/furniture/<id>/`, thumbnails in `walk/furniture/thumbs/`): Poly Haven models `metal_tool_chest`, `tool_cart`, `metal_office_desk`, `bench_vice_01`, `old_military_compressor`, `portable_welding_cart`, `tire_pump`, `industrial_storage_cart`, `steel_frame_shelves_02`, `worn_metal_rack`, `old_tyre`, `metal_jerrycan`, `oil_tin`, `barrel_03`, `hand_truck`, `portable_generator`, `hanging_industrial_lamp`. Heavy meshes simplified and quantised with glTF-Transform, textures resized to 512–1024 px. [Poly Haven models, CC0 licence](https://polyhaven.com/license). The car lift is original game geometry. The car paint masks (`walk/city/cars/*-paint.webp`) are derived from the cars' own colour maps (Gazebo models, CC BY 3.0, see `city/cars/CREDITS.txt`).

# Украинский город (17.12.2026)

- `city/ua/aircon.glb`, `city/ua/chair.glb`, `city/ua/chalkboard.glb`: Poly Haven models `exterior_aircon_unit`, `plastic_monobloc_chair_01`, `standing_chalkboard_01` (CC0), simplified, textures 256–512 px WebP — https://polyhaven.com/a/<имя>.
- The parcel locker, bus shelter, coffee kiosk, waste containers, flags, gas pipes, dishes and address plates are original game geometry (`city-ukraine.js`).
- Мелочи на улицах (18.12.2026): `city/ua/manhole.glb`, `city/ua/utilitybox.glb`, `city/ua/utilitybox2.glb` — Poly Haven `water_manhole_cover`, `utility_box_01`, `utility_box_02` (CC0), simplified, textures 512 px in KTX2 — https://polyhaven.com/a/<имя>.

The extra forest-floor and meadow props in `nature-props.glb` (placed by `nature-props.js`) are Poly Haven models, each reduced to a single simplified mesh with 256–512 px KTX2 textures: `rock_moss_set_01` (rock03, rock06), `rock_moss_set_02` (rock08, rock12), `tree_stump_01`, `tree_stump_02`, `dead_tree_trunk`, `dry_branches_medium_01`, `fern_02`, `nettle_plant`, `periwinkle_plant`, `dandelion_01`, `celandine_01` and `weed_plant_02`. Build script: `voxel-field/tools/nature-props.mjs`. [Poly Haven models, CC0 licence](https://polyhaven.com/models)

Other players' cars and live races (`net-cars.js`, `race-net.js`) are smoothed with @geckos.io/snapshot-interpolation 1.1.1 (`vendor/snapshot-interpolation.min.js`, the package's own browser bundle). [snapshot-interpolation on GitHub](https://github.com/geckosio/snapshot-interpolation) · [BSD 3-Clause licence](../vendor/snapshot-interpolation-LICENSE.txt)

Race track (19.12.2026, `walk/race-track.js`): surfaces are Poly Haven textures `asphalt_track` (ring), `muddy_tracks` (dirt track) and `road_damaged_clean` (drift pad), with their normal maps (`walk/race/*.webp`, 1k colour, 512 px normals). The steel guardrail, turn-direction signs, cones, arches, start light and red-white kerbs are original game geometry. [Poly Haven textures, CC0 licence](https://polyhaven.com/license)

### Аделина

`girl.glb`, `girl-mobile.glb` and `girl-portrait.jpg` adapt the project owner's
[Girl.glb v1.0](https://github.com/voxaburylo/girl-3d-model/releases/tag/v1.0).
The mesh, painted features, hairstyle and three clothing textures come from that
asset. The rig uses the game's joint hierarchy and retargeted motion from
`elina.glb`. See [the build notes](../../tools/girl36/README.md). This entry
does not grant a separate licence for the clothing artwork.

## Реалистичный город (22.12.2026)
Poly Haven, лицензия CC0 (https://polyhaven.com/license):
- city/ua/seat.glb — modular_street_seating (собрана одна лавочка, упрощена); city/ua/covered-car.glb — covered_car (упрощена, чехол осветлён); city/ua/pot.glb — planter_pot_clay.
- city/paving-tile.webp — concrete_pavers; city/silicate.webp — whitewashed_brick; city/plaster.webp — painted_plaster_wall; city/concrete.webp — brushed_concrete; city/green-metal.webp — green_metal_rust; roof/box_profile_metal_sheet_grey.webp — box_profile_metal_sheet в сером цвете.

## Внутри зданий города (22.12.2026)
Poly Haven, лицензия CC0 (https://polyhaven.com/license), упрощены и сведены в один атлас (`tools/venue-goods.mjs`):
- city/inside/goods.glb — food_apple_01, food_pears_asian_01, food_lime_01, food_kiwi_01, lemon, yellow_onion, food_pomegranate_01, bananas, long_life_food, plastic_bottle_gallon, all_purpose_cleaner, bleach_bottle, multi_cleaner_bottle, multi_cleaner_5_litre, cardboard_box_01, plastic_crate_02, jug_01, pot_enamel_01, wooden_bowl_02, binder_notebook, clipboard, stationery_supplies, office_notepads, vintage_stapler, vintage_electric_kettle, korean_fire_extinguisher_01, security_camera_01, WetFloorSign_01, medical_box, wheelchair_01, potted_plant_04, potted_plant_02, football, rubber_duck_toy, plastic_container, throw_pillows_01, croissant, hamburger_buns, carrot_cake, strawberry_chocolate_cake, tea_set_01.
- city/inside/floor-tile.webp — large_floor_tiles_02; linoleum.webp — linoleum_brown; wall-tile.webp — long_white_tiles.
- city/inside/prints.webp — упаковки, плакаты и вывески нарисованы для игры (`tools/venue-prints.html`), значки — [Noto Color Emoji](https://github.com/googlefonts/noto-emoji), SIL Open Font License 1.1.

## Улица заведений (biz-street.js)

- `city/inside/biz-goods.glb`, `icons/biz/`: предметы [Poly Haven](https://polyhaven.com) (CC0): CashRegister_01, BarberShopChair_01, carrot_cake, strawberry_chocolate_cake, croissant, lemon, food_lime_01, ceramic_vase_01, ceramic_vase_02, ceramic_vase_04, planter_box_01, rubber_duck_toy, concrete_cat_statue, wicker_basket_02, horse_statue_01, garden_gnome.
- Там же: Google Scanned Objects, © Google Research, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), сетки упрощены, картинки сведены в один атлас ([источник](https://github.com/kevinzakka/mujoco_scanned_objects)): Remington_TStudio_Hair_Dryer, Diamond_Visions_Scissors_Red, Provence_Bath_Towel_Royal_Blue, Threshold_Textured_Damask_Bath_Towel_Pink, Threshold_Porcelain_Teapot_White, KS_Chocolate_Cube_Box_Assortment_By_Neuhaus_2010_Ounces, Sapota_Threshold_4_Ceramic_Round_Planter_Red, Dog, Elephant, BUNNY_RACER, CHICKEN_RACER, FIRE_TRUCK, SCHOOL_BUS, HELICOPTER, OVAL_XYLOPHONE, STACKING_RING, STACKING_BEAR, CASTLE_BLOCKS, Wooden_ABC_123_Blocks_50_pack, LACING_SHEEP, Dino_5, Dino_4, Breyer_Horse_Of_The_Year_2015, Grreatv_Choice_Dog_Bowl_Gray_Bones_Plastic_20_fl_oz_total, Top_Paw_Dog_Bow_Bone_Ceramic_13_fl_oz_total, Threshold_Basket_Natural_Finish_Fabric_Liner_Small, Ecoforms_Plant_Container_URN_SAN, BABY_CAR, DOLL_FAMILY, SIT_N_WALK_PUPPY, TEA_SET, TURBOPROP_AIRPLANE_WITH_PILOT.
- Там же: BarramundiFish, [Khronos glTF Sample Assets](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/BarramundiFish), CC0, перекрашена. Цветы — из `models/flowers`.
- `shop-pets/puppy.glb`, `kitten.glb`, `canary.glb`: облегчённые копии `pet-dog.glb`, `pet-cat.glb` и `birds/robin.glb` (авторы и CC BY 4.0 — выше), оставлено по два движения, птичка окрашена в жёлтый.

## Дом культуры (22.12.2026)
- `culture/props.glb` — Poly Haven, CC0 (https://polyhaven.com/license), упрощены и сведены в один атлас (`tools/venue-goods.mjs` со списком `tools/culture-props.json`): Ukulele_01, boombox, carved_wooden_elephant, filmstrip_projector_8mm, brass_goblets, marble_bust_01, spray_paint_bottles. `culture/velvet.webp` — velour_velvet, CC0.
- `culture/film/bunny-*.mp4` — отрывки [Big Buck Bunny](https://peach.blender.org/), © 2008 Blender Foundation, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/); разрезан на 8 серий (640×360, H.264), титры опущены — авторы указаны в sources.html.
- `culture/icons/*.webp` — [Fluent Emoji 3D](https://github.com/microsoft/fluentui-emoji), © Microsoft, MIT.
- Сцена, кресла, занавес, колонны, задники и раскраски построены кодом игры (`culture-house.js`, `culture-games.js`); мелодии — народные и классические, «Щедрик» Н. Леонтовича.
## Кисти рельефа (режим разработчика)

Кисти «Гора», «Яма», «Ровнять», «Сгладить» (city-editor.js) повторяют приёмы инструмента
лепки TerraBrush — https://github.com/spimort/TerraBrush, © 2023 spimort, лицензия MIT
(src/editor_tools/sculpt_tool.cpp): мягкая круглая кисть, сглаживание к среднему четырёх
соседей, пересчёт деревьев и травы в конце мазка.
## Парк аттракционов (22.12.2026)
- city/fun/models.glb — Poly Haven, CC0 (https://polyhaven.com/license), упрощены (`tools/fun-park-models.mjs`): horse_statue_01 (кони карусели, без подставки), CoffeeCart_01, wooden_picnic_table; city/fun/flowers.glb — celandine_01 из nature-props.glb.
- city/fun/paint.webp — blue_metal_plate (обесцвечена), rubber.webp — rubberized_track, sand.webp — playground_sand, wood.webp — wood_floor_worn: текстуры Poly Haven, CC0.
- city/fun/carousel.webp, carousel-nor.webp и роспись коней в models.glb — собраны из моделей Poly Haven ornate_mirror_01, fancy_picture_frame_01, fancy_picture_frame_02, lion_head, horse_statue_01 и панорам venice_sunset, neurathen_rock_castle, table_mountain_1, lilienstein, всё CC0 (`tools/carousel/bake.js`, затем `art.py`, затем `tools/fun-park-models.mjs`).
- city/fun/icons/{popcorn,cocoa}.webp — [Fluent Emoji](https://github.com/microsoft/fluentui-emoji), MIT, Microsoft; остальные значки — снимки самих аттракционов.
- Карусель, колесо обозрения, качели, горка, качалка и батуты собраны для игры из труб и досок (`fun-park.js`). Зимой карусель играет «Щедрик» М. Леонтовича (1916, общественное достояние).

## Парк по сезонам (22.12.2026)
Poly Haven, лицензия CC0 (https://polyhaven.com/license):
- park/goods.glb — CoffeeCart_01 (кофейная тележка) и barrel_stove (печка-бочка), упрощены, KTX2 (`tools/season-park-goods.mjs`).
- Площадка, бортики, домик, коньки и ролики построены в `walk/season-park.js`; картинки `icons/park/*.webp` сняты с моделей из `tools/icon-studio/park.js`.

## Городской рынок (22.12.2026, `walk/market.js`)
Poly Haven, лицензия CC0 (https://polyhaven.com/license), упрощены:
- market/fair.glb и market/fair-lite.glb (`tools/venue-goods.mjs`, слова market и market-lite) — food_avocado_01, food_lychee_01, food_ginger_01, sweet_potato, CheeseBox_01, wooden_crate_01, wine_barrel_01, wicker_basket_01, wicker_basket_02, wooden_bucket_01, wooden_lantern_01, ceramic_vase_01…04, antique_ceramic_vase_01, brass_vase_02, brass_vase_03, brass_pot_01, brass_goblets, wooden_bowl_01, wooden_spoon, potted_plant_04, planter_box_01, planter_pot_clay, ceramic_pot, rubber_duck_toy, football, jug_01, tea_set_01, fishermans_hat и продукты из city/inside/goods.glb.
- Вещи для дома, `furniture/<id>/<id>.glb` (`tools/market-items.mjs`) — garden_gnome, lambis_shell, Ukulele_01, concrete_cat_statue, dutch_ship_medium, carved_wooden_elephant, mantel_clock_01, bronze_whale_statue, chess_set, horse_statue_01, treasure_chest, bronze_shark_statue, ceramic_vase_02, ceramic_vase_04, jug_01, brass_vase_02, wooden_lantern_01, tea_set_01, potted_plant_04.
- Прилавки, навесы, гирлянды, флажки, банки мёда, головки сыра, помидоры, тыквы и арбузы — собственная геометрия игры.

# City park build

`city/town-park.glb` holds `horse_statue_01`, `wooden_picnic_table`, `cement_bag`, `wooden_lantern_01` and one stone of `rock_moss_set_01` from Poly Haven (CC0), simplified and packed by `tools/town-park.mjs`. [Poly Haven licence](https://polyhaven.com/license). The pond, deck, pergola, benches and arch are original game geometry with Poly Haven textures already in the game.

`city/inside/biz-goods-lite.glb`, `city/ua/aircon-lite.glb`, `city/ua/manhole-lite.glb` — те же модели с меньшим числом треугольников, для телефона (`tools/goods-lite.mjs`); авторы и лицензии прежние.

# City ship build

`city/town-ship.glb` holds `dutch_ship_medium`, one barrel of `wooden_barrels_01`, `treasure_chest` and `wooden_lantern_01` from Poly Haven (CC0), simplified, sorted in building order and packed by `tools/town-ship.mjs`, then `tools/ktx2-compress.sh` and `tools/meshopt-compress.mjs`. [Poly Haven licence](https://polyhaven.com/license). The gangplank, stairs, wheel, benches, life rings and flag are original game geometry.

# City castle, tree house, cable car and observatory builds

`city/town-castle.glb`, `city/town-tree.glb`, `city/town-sky.glb` (`tools/town-models.mjs`, then `tools/ktx2-compress.sh` and `tools/meshopt-compress.mjs`) — Poly Haven, CC0 (https://polyhaven.com/license), simplified: `modular_fort_01`, `large_castle_door`, `cannon_01`, `kite_shield` (red paint recoloured to blue), `gothic_statue`, `ArmChair_01`, `treasure_chest`, `wooden_lantern_01`, `wooden_barrels_01`, `old_tyre`, `wooden_crate_02`, `wicker_basket_01`, `throw_pillows_01`, `binoculars`, `moon_rock_01`, `moon_rock_03`, `vintage_spacecraft_instrument`, `vintage_telephone_wall_clock`. The tree is the game's own `forest_oak`; the cable car, cabin, slide, dome and telescope are original game geometry.

`city/sky/planets.webp` — maps of Jupiter, Saturn, Mars, Venus, Neptune and Earth and a photo of the Moon from [NASA 3D Resources](https://github.com/nasa/NASA-3D-Resources) (free and without copyright, see its readme).

## Мастерская у пенька (22.12.2026, `walk/wood-shop.js`)
Poly Haven, лицензия CC0 (https://polyhaven.com/license): models/wood-shop.glb — tree_stump_01, handsaw_wood, wooden_hammer_01, wooden_axe_03, упрощены и сжаты (`tools/woodshop.mjs`, `tools/ktx2-compress.sh`). Кора и доски — bark_brown_02 и brown_planks_09 из furniture/tex. Верстак и поленница — собственная геометрия игры.

# Букеты для дома

`furniture/bouquet_*/` (`tools/bouquets.mjs`): цветы из `models/flowers/` (assetfactory, Sketchfab Standard, см. выше) в вазе `ceramic_vase_04` (Poly Haven, CC0).

## Газон вблизи (31.12.2026)

`models/ground-lawn*.webp`, `ground-lawn.ktx2`: Poly Haven `withered_grass`, лицензия CC0 (https://polyhaven.com/license), перекрашено в зелёный (`tools/lawn-recolour.py`).

## Отражение в реке (31.12.2026)

`river-mirror.js`: расчёт зеркальной камеры из three.js r160 `Reflector.js` (MIT, © three.js authors).
