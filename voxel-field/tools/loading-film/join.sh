#!/bin/bash
# Склейка сцен: 1920×1080 для ПК и 810×1440 для телефона, 24 кадра/с, плавные переходы, без шва по кругу.
set -e
IN=${FILM_OUT:-/tmp/film}; OUT=$(cd "$(dirname "$0")/../../walk" && pwd); X=0.5
shots=(${SHOTS:-square park race river})
# Сдвиг выреза для телефона по сценам: 0.5 — середина кадра.
declare -A mid=([square]=.56 [park]=.44 [race]=.46 [river]=.42)
join(){ # имя, ширина, высота, crf, вид
    local args=() f="" n=${#shots[@]} i
    for i in "${!shots[@]}"; do
        local s=${shots[$i]} cut=""
        [ "$5" = tall ] && cut="crop=810:1440:(iw-810)*${mid[$s]}:0,"
        args+=(-framerate 24 -i "$IN/out-$s/%04d.jpg")
        f+="[$i:v]${cut}scale=$2:$3:flags=lanczos,setsar=1,format=yuv420p,settb=1/24[v$i];"
    done
    # Первая сцена ещё раз в конце: последний переход уходит в её начало, и круг без шва.
    f+="[v0]split[a][b];[a]trim=start_frame=12,setpts=PTS-STARTPTS[h];[b]trim=end_frame=12,setpts=PTS-STARTPTS[t];"
    local len=$(( $(ls "$IN/out-${shots[0]}" | wc -l) - 12 )) prev=h
    for ((i=1;i<n;i++)); do
        f+="[$prev][v$i]xfade=duration=$X:offset=$(python3 -c "print(($len-12)/24)")[x$i];"
        len=$(( len - 12 + $(ls "$IN/out-${shots[$i]}" | wc -l) )); prev=x$i
    done
    f+="[$prev][t]xfade=duration=$X:offset=$(python3 -c "print(($len-12)/24)")[o]"
    ffmpeg -y -loglevel error "${args[@]}" -filter_complex "$f" -map "[o]" -c:v libx264 -preset slow -crf "$4" \
        -profile:v high -pix_fmt yuv420p -movflags +faststart -an "$OUT/$1.mp4"
    ffmpeg -y -loglevel error -i "$OUT/$1.mp4" -frames:v 1 -c:v libwebp -quality 82 "$OUT/$1.webp"
}
join loading-valley 1920 1080 ${CRF:-30} wide
join loading-river 810 1440 ${CRF:-30} tall
ls -la "$OUT"/loading-{valley,river}.*
