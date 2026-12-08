-- Map nodes keep each roof's authoritative footprint. Mesh entities draw the
-- roof for visitors; Luanti filters their observers independently per player.
local mt = minetest
local roofs = {}
local modname = mt.get_current_modname()
local entity_name = modname .. ':roof_surface'
local meshes = {}
local surfaces = {}
local hidden_lots = {}

local function lot_at(pos)
    for index, lot in ipairs(district_terrain.lots) do
        local x = pos.x - lot.origin.x
        local z = pos.z - lot.origin.z
        if x >= 0 and x < 13 and z >= 0 and z < 12 then return index end
    end
end

local function audience(lot, joining)
    for _, hidden in pairs(hidden_lots) do
        if hidden == lot then
            local names = {}
            for _, player in ipairs(mt.get_connected_players()) do
                local name = player:get_player_name()
                if hidden_lots[name] ~= lot then names[name] = true end
            end
            if joining and hidden_lots[joining] ~= lot then names[joining] = true end
            return names
        end
    end
    -- Nil restores engine-managed visibility, including future connections.
    return nil
end

local function update_lot(lot, joining)
    if not lot then return end
    local names = audience(lot, joining)
    for _, surface in pairs(surfaces) do
        if surface.lot == lot and surface.object:get_pos() then
            surface.object:set_observers(names)
        end
    end
end

-- Passing nil reveals the previously hidden roof. Moving to a new lot restores
-- the old roof without changing what another visitor can see.
function roofs.hide_for(player, target)
    local name = player:get_player_name()
    local previous = hidden_lots[name]
    local next_lot = target and lot_at(target)
    if previous == next_lot then return end
    hidden_lots[name] = next_lot
    update_lot(previous)
    update_lot(next_lot)
end

mt.register_entity(entity_name, {
    initial_properties = {
        visual = 'mesh', mesh = 'district_roof_8_1.obj',
        textures = {'district_roof.png'}, visual_size = {x=10, y=10, z=10},
        physical = false, collide_with_objects = false, pointable = false,
        static_save = false, backface_culling = true, makes_footstep_sound = false,
    },
    on_activate = function(self)
        local pos = vector.round(self.object:get_pos())
        local mesh = meshes[mt.get_node(pos).name]
        local key = mt.hash_node_position(pos)
        if not mesh or (surfaces[key] and surfaces[key].object:get_pos()) then
            self.object:remove()
            return
        end
        self.key = key
        self.lot = lot_at(pos)
        self.object:set_properties({mesh = mesh})
        self.object:set_observers(audience(self.lot))
        surfaces[key] = self
    end,
    on_deactivate = function(self)
        if self.key and surfaces[self.key] == self then surfaces[self.key] = nil end
    end,
})

local function spawn(pos)
    local surface = surfaces[mt.hash_node_position(pos)]
    if not surface or not surface.object:get_pos() then mt.add_entity(pos, entity_name) end
end

local function remove(pos)
    local key = mt.hash_node_position(pos)
    local surface = surfaces[key]
    surfaces[key] = nil
    if surface and surface.object:get_pos() then surface.object:remove() end
end

-- All registered roof variants use the same hidden marker behaviour, with the
-- mesh selected from the saved node name. Existing saved buildings retain it.
function roofs.marker(node_name, mesh_name)
    meshes[node_name] = mesh_name
    return {
        drawtype = 'airlike', paramtype = 'light',
        walkable = false, pointable = false, sunlight_propagates = true,
        on_construct = spawn, on_destruct = remove,
    }
end

function roofs.finish_registration()
    local nodenames = {}
    for name in pairs(meshes) do nodenames[#nodenames + 1] = name end
    mt.register_lbm({
        label = 'Restore visible district roof surfaces',
        name = modname .. ':load_roof_surfaces',
        nodenames = nodenames, run_at_every_load = true, action = spawn,
    })
end

mt.register_on_joinplayer(function(player)
    local updated = {}
    for _, lot in pairs(hidden_lots) do
        if not updated[lot] then
            update_lot(lot, player:get_player_name())
            updated[lot] = true
        end
    end
end)
return roofs
