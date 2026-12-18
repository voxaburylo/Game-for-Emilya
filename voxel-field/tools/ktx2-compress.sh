#!/bin/bash
# Сжать картинки внутри .glb в KTX2 (Basis Universal), чтобы они занимали
# в видеокарте в 4-8 раз меньше. Нужны: npm i -g @gltf-transform/cli@4 и
# toktx из KTX-Software 4.4 (github.com/KhronosGroup/KTX-Software/releases).
# Пример: tools/ktx2-compress.sh walk/models/new-model.glb
# Карты нормалей: UASTC до 1024 px; остальное: ETC1S, качество 230.
set -e
for f in "$@"; do
  tmp=$(mktemp -d)
  gltf-transform png "$f" "$tmp/p.glb" --formats "*"
  gltf-transform uastc "$tmp/p.glb" "$tmp/u.glb" --slots normalTexture --level 2 --rdo --rdo-lambda 4 --zstd 18 --resize 1024
  gltf-transform etc1s "$tmp/u.glb" "$f" --quality 230
  rm -r "$tmp"
done
