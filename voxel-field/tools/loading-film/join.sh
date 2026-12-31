#!/bin/bash
# Склейка сцен: 1920×1080 и 3840×2160 для ПК, 810×1440 для телефона, 24 кадра/с, плавные переходы, без шва по кругу.
set -e
IN=${FILM_OUT:-/tmp/film}; OUT=$(cd "$(dirname "$0")/../../walk" && pwd); X=0.5
shots=(${SHOTS:-home river square race quarry})
# Сдвиг выреза для телефона по сценам: 0.5 — середина кадра.
declare -A mid=([home]=.45 [river]=.72 [square]=.57 [race]=.50 [quarry]=.27)
# Как сцена называется среди территорий (walk/zones.js) и какой её кадр идёт снимком.
declare -A zone=([home]=home [river]=world [square]=city [race]=race [quarry]=quarry)
# Мелкий камень асфальта раздувает ролик: гонки сжимаются чуть сильнее.
declare -A squeeze=([race]=33)
declare -A pick=([home]=40 [river]=44 [square]=36 [race]=24 [quarry]=60)
join(){ # имя, ширина, высота, crf, вид
    local args=() f="" n=${#shots[@]} i
    for i in "${!shots[@]}"; do
        local s=${shots[$i]} cut=""
        [ "$5" = tall ] && cut="crop=ih*9/16:ih:(iw-ow)*${mid[$s]}:0,"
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
# Переход на территорию: ролик 3 с для ПК (играет один раз, дальше замирает) и снимки для всех.
places(){
    mkdir -p "$OUT/zones"
    for s in "${shots[@]}"; do
        local z=${zone[$s]} still="$IN/out-$s/$(printf %04d ${pick[$s]}).jpg" size
        for size in 1920:1080: 3840:2160:-4k; do
            IFS=: read w h tag <<<"$size"
            ffmpeg -y -loglevel error -framerate 24 -i "$IN/out-$s/%04d.jpg" -vf "scale=$w:$h:flags=lanczos,format=yuv420p" \
                -c:v libx264 -preset slow -crf ${CRF:-${squeeze[$s]:-28}} -profile:v high -movflags +faststart -an "$OUT/zones/$z$tag.mp4"
            # Снимок ПК — первый кадр ролика: ролик проявляется без скачка.
            ffmpeg -y -loglevel error -i "$OUT/zones/$z$tag.mp4" -frames:v 1 -c:v libwebp -quality 80 "$OUT/zones/$z$tag.webp"
        done
        # Планшет и телефон видят только снимок, поэтому берём кадр, где герой и техника уже в деле.
        ffmpeg -y -loglevel error -i "$still" -vf "scale=1920:1080:flags=lanczos" -c:v libwebp -quality 76 "$OUT/zones/$z-touch.webp"
        ffmpeg -y -loglevel error -i "$still" -vf "crop=ih*9/16:ih:(iw-ow)*${mid[$s]}:0,scale=900:1600:flags=lanczos" -c:v libwebp -quality 74 "$OUT/zones/$z-tall.webp"
    done
}
# Ролики для планшета и телефона лежат в приложении: вместе со снимками -touch и -tall не больше 9,5 МБ.
join loading-valley 1920 1080 ${CRF:-33} wide
join loading-valley-4k 3840 2160 ${CRF:-31} wide
rm "$OUT/loading-valley-4k.webp"
join loading-river 810 1440 ${CRF:-34} tall
places
ls -la "$OUT"/loading-{valley,river}* "$OUT"/zones
