-- Reuse VoxeLibre's water nodes so old rivers, swimming, and the liquid solver agree.
local mt = minetest
local function surface(texture, seconds)
    return {
        name = texture,
        animation = {type = "vertical_frames", aspect_w = 1, aspect_h = 1, length = seconds},
        backface_culling = false,
    }
end

if mt.registered_nodes["mcl_core:water_source"] then
    local still = surface("district_water_ripples.png", 4.8)
    mt.override_item("mcl_core:water_source", {
        waving = 3, tiles = {still}, special_tiles = {still},
        color = "#75a7a2", palette = "district_water_palette.png",
        post_effect_color = {a = 60, r = 37, g = 93, b = 90},
    })
end
if mt.registered_nodes["mcl_core:water_flowing"] then
    local current = surface("district_water_current.png", 3.6)
    mt.override_item("mcl_core:water_flowing", {
        waving = 3, tiles = {"district_water_current.png^[verticalframe:24:0"},
        special_tiles = {current, current}, color = "#75a7a2",
        post_effect_color = {a = 60, r = 37, g = 93, b = 90},
    })
end
