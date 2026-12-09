# Woodland trees

The browser models are lightweight derivatives of the following Poly Haven assets. The upstream photographs, meshes and materials are released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). [Poly Haven asset license](https://polyhaven.com/license)

| In-game mesh | Original asset | Creators |
| --- | --- | --- |
| `district_forest_oak.obj` | [Island Tree 02](https://polyhaven.com/a/island_tree_02) | Rob Tuytel and Rico Cilliers |
| `district_forest_birch.obj` | [Tree Small 02](https://polyhaven.com/a/tree_small_02) | Rico Cilliers |
| `district_forest_pine.obj` | [Pine Tree 01](https://polyhaven.com/a/pine_tree_01) | Rob Tuytel and Rico Cilliers |
| `district_forest_spruce.obj` | [Fir Tree 01](https://polyhaven.com/a/fir_tree_01) | Rob Tuytel and Rico Cilliers |

Each mobile mesh preserves a simplified three-dimensional trunk and branch surface. The leaf and needle geometry was divided into spatial clusters and projected onto multiple intersecting planes within each cluster. Each species uses a single cutout texture atlas with the original diffuse colors graded for daylight in the district. Models are scaled in world metres. The two broadleaf node IDs are game identifiers.

## Жители и животные на берегу

Четыре жителя собраны на базе MakeHuman. Для персонажа из демо Aki Miyazaki приложена лицензия MIT, для системных материалов MakeHuman и животных Quaternius — CC0. Исходные модели и авторы перечислены в [списке материалов](../walk/models/CREDITS.md). Полная версия использует B3D с весами костей и общей шкалой кадров, которую собирает `district-build/forest_actors.py`. Удочка, катушка и леска смоделированы для района.
