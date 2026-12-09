-- Ground-level plants share one cutout atlas. Individual clumps use curved cards
-- so that the leaves keep their depth when the player orbits the camera.
local mt = core
local prefix = mt.get_current_modname() .. ":wild_"
local entries = {
    grass   = {label = "Луговые злаки", box = {-0.58,-0.5,-0.49,0.56,-0.03,0.46}},
    fern    = {label = "Орляк", box = {-0.69,-0.5,-0.66,0.67,0.05,0.66}},
    berry   = {label = "Черничный куст", box = {-0.50,-0.5,-0.50,0.50,0.43,0.50}},
    flowers = {label = "Луговое разнотравье", box = {-0.58,-0.5,-0.46,0.62,0.14,0.53}},
    heather = {label = "Вереск", box = {-0.53,-0.5,-0.47,0.60,0.14,0.46}},
    rock    = {label = "Выход породы", solid = true, box = {-0.52,-0.5,-0.30,0.41,-0.18,0.32}},
}

-- Meadow turf has one mesh per terrain profile (tools/make_groundcover.py): the
-- node sits above its ground cell, turns with it and follows its slope.
for _, tag in ipairs(dofile(mt.get_modpath(mt.get_current_modname()) .. "/wilderness_profiles.lua")) do
    for _, shape in ipairs({"a", "b"}) do
        entries["turf_" .. shape .. "_" .. tag] = {label = "Луговая трава",
            texture = "district_wild_turf.png", box = {-0.5, -0.5, -0.5, 0.5, -0.2, 0.5}}
    end
end

for id, entry in pairs(entries) do
    local box = {type = "fixed", fixed = entry.box}
    mt.register_node(prefix .. id, {
        description = entry.label,
        drawtype = "mesh",
        mesh = "district_wild_" .. id .. ".obj",
        tiles = {{name = entry.texture or "district_wild_plants.png", backface_culling = entry.solid == true}},
        use_texture_alpha = entry.solid and "opaque" or "clip",
        paramtype = "light",
        paramtype2 = "facedir",
        sunlight_propagates = true,
        is_ground_content = false,
        walkable = entry.solid == true,
        pointable = entry.solid == true,
        buildable_to = not entry.solid,
        selection_box = box,
        collision_box = box,
        groups = {not_in_creative_inventory = 1},
    })
end
