-- LOD meshes derived from Poly Haven scans. Credit and source data in FOREST_ASSETS.md.
local prefix = core.get_current_modname() .. ":forest_"
local trees = {
    oak = {label = "Раскидистое лиственное дерево", radius = 0.28},
    birch = {label = "Светлое лиственное дерево", radius = 0.20},
    pine = {label = "Лесная сосна", radius = 0.23},
    spruce = {label = "Пихта", radius = 0.26},
}
local names = {}
for species, tree in pairs(trees) do
    local base = "district_forest_" .. species
    local radius = tree.radius
    local trunk = {type = "fixed", fixed = {-radius, -0.5, -radius, radius, 1.4, radius}}
    local name = prefix .. species
    core.register_node(name, {
        description = tree.label,
        drawtype = "mesh",
        mesh = base .. ".obj",
        tiles = {{name = base .. ".png", backface_culling = true}},
        use_texture_alpha = "clip",
        paramtype = "light",
        paramtype2 = "facedir",
        sunlight_propagates = true,
        is_ground_content = false,
        walkable = true,
        selection_box = trunk,
        collision_box = trunk,
        groups = {not_in_creative_inventory = 1},
    })
    names[species] = name
end
return names
