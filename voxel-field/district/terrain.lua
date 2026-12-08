-- A surveyed river district. Outside its gently blended border, VoxeLibre keeps its own terrain.
local core = minetest
local prefix = core.get_current_modname() .. ":terrain_"
local terrain = {
    spawn = {x = -5, y = 10, z = 10},
    sidewalk_z = 7,
    lots = {
        {origin = {x = -48, y = 8, z = -8}, name = "Липовая аллея, 1"},
        {origin = {x = -26, y = 8, z = -8}, name = "Липовая аллея, 3"},
        {origin = {x = 11, y = 8, z = -8}, name = "Липовая аллея, 5"},
        {origin = {x = 33, y = 8, z = -8}, name = "Липовая аллея, 7"},
    },
}
district_terrain = terrain

local labels = {
    grass = "Газон", meadow = "Луговая трава", loam = "Грунт", stone = "Известняк",
    gravel = "Речная галька", paving = "Тротуарная плитка", asphalt = "Дорожное покрытие",
    lane = "Дорожная разметка", iron = "Окрашенный металл", light = "Рассеиватель фонаря",
}

local function tile(name)
    return "district_terrain_" .. name .. ".png"
end

for name, label in pairs(labels) do
    core.register_node(prefix .. name, {
        description = label, tiles = {tile(name)},
        groups = {not_in_creative_inventory = 1},
        is_ground_content = false,
    })
end

local function shaped(name, description, texture, boxes, glow)
    core.register_node(prefix .. name, {
        description = description, drawtype = "nodebox", tiles = {tile(texture)},
        paramtype = "light", sunlight_propagates = true,
        node_box = {type = "fixed", fixed = boxes},
        groups = {not_in_creative_inventory = 1}, is_ground_content = false,
        light_source = glow or 0,
    })
end
shaped("rail", "Перила набережной", "iron", {
    {-0.5,0.28,-0.05,0.5,0.37,0.05}, {-0.5,-0.10,-0.035,0.5,-0.04,0.035},
    {-0.06,-0.5,-0.06,0.06,0.32,0.06},
})
shaped("pole", "Стойка фонаря", "iron", {{-0.06,-0.5,-0.06,0.06,0.5,0.06}})
shaped("lamp", "Уличный фонарь", "light", {{-0.23,-0.45,-0.23,0.23,0.06,0.23}}, 12)

local function park_mesh(name, label, box)
    core.register_node(prefix .. name, {
        description = label, drawtype = "mesh", mesh = "district_terrain_" .. name .. ".obj",
        tiles = {tile("canopy")}, paramtype = "light", sunlight_propagates = true,
        is_ground_content = false, selection_box = {type = "fixed", fixed = box},
        collision_box = {type = "fixed", fixed = box},
        groups = {not_in_creative_inventory = 1},
    })
end

local trunk = {-0.18,-0.5,-0.18,0.18,1.5,0.18}
park_mesh("tree", "Липа", trunk)
park_mesh("alder", "Ольха", trunk)
park_mesh("cherry", "Цветущая вишня", trunk)
park_mesh("bench", "Скамья на набережной", {-0.94,-0.5,-0.29,0.94,0.1,0.36})
park_mesh("flowers", "Каменное кашпо", {-0.46,-0.5,-0.46,0.46,-0.07,0.46})

-- Each profile joins the exposed tops of adjacent ground cells with a triangulated bank.
for _, material in ipairs({"grass", "gravel"}) do
    for mask = 1, 15 do
        local box = {type = "fixed", fixed = {-0.5,-0.5,-0.5,0.5,0.0,0.5}}
        core.register_node(prefix .. "slope_" .. material .. "_" .. mask, {
            description = "Склон берега", drawtype = "mesh",
            mesh = "district_terrain_slope_" .. mask .. ".obj", tiles = {tile(material)},
            paramtype = "light", sunlight_propagates = true, is_ground_content = false,
            selection_box = box, collision_box = box, groups = {not_in_creative_inventory = 1},
        })
    end
end

-- The bank follows a shallow bend as it approaches the bridge at z=10.
local function river_center(z)
    return 2.3 * math.sin((z - 10) * 0.058) + 0.9 * math.sin((z - 10) * 0.12)
end
-- The last parcel falls away from the street in two one-metre terraces.
-- This survey is shared with the foundations; outside the prepared terraces,
-- the caller must obtain the ground elevation from its own map.
function terrain.surface_y(x, z)
    if x >= 30 and x <= 51 and z >= -14 and z <= -4 then
        local inset = math.min(x - 29, 52 - x, z + 15, -3 - z)
        return 8 - math.min(2, math.floor((inset + 1) / 2))
    end
    if z >= -9 and z <= 8 and ((x >= -49 and x <= -10) or (x >= 10 and x <= 49)) then
        return 8
    end
    return nil
end

local function natural_height(x, z, distance)
    local grade = terrain.surface_y(x, z)
    if grade then return grade end
    if distance < 4 then return 1 + math.floor(distance * 0.4) end
    if distance < 10 then return math.min(8, 3 + math.floor((distance - 4) * 0.95)) end
    if z >= -13 and z <= 19 then return 8 end
    local relief = math.min(1, math.max(-13-z, z-19) / 15)
    return 8 + math.floor(relief * (2.7 + 2.4 * math.sin(x * 0.14 + z * 0.06)
        + 1.8 * math.cos(z * 0.13)))
end

local park = {}
local function place(x, z, name)
    park[x .. ":" .. z] = name
end
-- A pair of small gardens beside the bridge and alternating plantings along the avenue.
for x = -50, 50, 6 do
    if math.abs(x) > 10 then place(x, 17, x % 12 == 4 and "cherry" or "tree") end
end
for z = -36, 40, 6 do
    for x = -54, 54, 6 do
        if z < -13 or z > 21 then
            local px = x + ((x * 7 + z * 13) % 5) - 2
            local pz = z + ((x * 11 + z) % 3) - 1
            if math.abs(px - river_center(pz)) > 9 and (x + z * 3) % 11 < 6 then
                local species = (x + z) % 5
                place(px, pz, species == 2 and "cherry" or species < 2 and "alder" or "tree")
            end
        end
    end
end
for _, x in ipairs({-34,-18,17,33}) do
    place(x, 15, "bench")
    place(x-2, 15, "flowers")
    place(x+2, 15, "flowers")
end
for _, x in ipairs({-10,10}) do
    place(x, 7, "flowers")
    place(x, 14, "flowers")
    place(x, 18, "bench")
end
place(7, -9, "alder")
place(-9, -12, "cherry")
place(7, 25, "alder")

local function promenade(x, z)
    if z == 15 and math.abs(x) >= 10 and math.abs(x) <= 43 then return true end
    if z >= 16 and z <= 34 and math.abs(math.abs(x - river_center(z))-11) < 1.2 then
        return true
    end
    return false
end

local function bank_profile(x, z, height)
    if math.abs(x) > 15 or z < -41 or z > 42 or (z >= 7 and z <= 14) then return end
    if height < 4 or terrain.surface_y(x,z) then return end
    local function higher(dx, dz)
        return natural_height(x+dx, z+dz, math.abs(x+dx-river_center(z+dz))) > height
    end
    local n,e,s,w = higher(0,-1),higher(1,0),higher(0,1),higher(-1,0)
    local mask = (w or n or higher(-1,-1)) and 1 or 0
    if n or e or higher(1,-1) then mask = mask+2 end
    if e or s or higher(1,1) then mask = mask+4 end
    if s or w or higher(-1,1) then mask = mask+8 end
    if mask > 0 then return "slope_" .. (height <= 5 and "gravel_" or "grass_") .. mask end
end

local ids
local function content_ids()
    if ids then return ids end
    ids = {air = core.CONTENT_AIR or core.get_content_id("air"),
        water = core.get_content_id("mcl_core:water_source")}
    for name in pairs(labels) do ids[name] = core.get_content_id(prefix .. name) end
    for _, name in ipairs({"tree", "alder", "cherry", "bench", "flowers", "pole", "lamp", "rail"}) do
        ids[name] = core.get_content_id(prefix .. name)
    end
    for _, material in ipairs({"grass", "gravel"}) do
        for mask = 1, 15 do
            local slope = "slope_" .. material .. "_" .. mask
            ids[slope] = core.get_content_id(prefix .. slope)
        end
    end
    return ids
end

-- Only newly generated mapblocks get the plan. Returning to a district never reapplies it.
-- A separate world in the launcher supplies the new-map boundary for existing players.
local buffer = {}
local function generate(minp, maxp)
    local x1, x2 = math.max(minp.x, -69), math.min(maxp.x, 69)
    local z1, z2 = math.max(minp.z, -54), math.min(maxp.z, 58)
    if x1 > x2 or z1 > z2 or maxp.y < -10 or minp.y > 150 then return end
    local vm, emin, emax = core.get_mapgen_object("voxelmanip")
    if not vm then return end
    local heightmap = core.get_mapgen_object("heightmap")
    local area = VoxelArea:new({MinEdge = emin, MaxEdge = emax})
    local data = vm:get_data(buffer)
    local c = content_ids()
    local y1, y2 = math.max(minp.y, -10), math.min(maxp.y, 150)
    for z = z1, z2 do
        local center = river_center(z)
        for x = x1, x2 do
            local distance = math.abs(x - center)
            local height = natural_height(x, z, distance)
            local edge = math.min(69 - math.abs(x), z + 54, 58 - z)
            if edge < 12 and heightmap then
                local native = heightmap[(z-minp.z)*(maxp.x-minp.x+1) + x-minp.x+1]
                if native then
                    local t = edge / 12
                    height = math.floor(native + (height-native)*t + 0.5)
                end
            end
            local street = math.abs(x) <= 55 and z >= 7 and z <= 14
            local bridge = street and math.abs(x) <= 9
            local street_top = z <= 8 or z >= 13
            local surface = (height <= 5 and c.gravel)
                or ((x * 5 + z * 11) % 17 == 1 and c.meadow) or c.grass
            if promenade(x,z) then surface = c.paving end
            local accessory = park[x .. ":" .. z] or bank_profile(x, z, height)
            local lamppost = z == 14 and (x == -42 or x == -19 or x == -8 or x == 8 or x == 20 or x == 42)
            local index = area:index(x, y1, z)
            for y = y1, y2 do
                local value = c.air
                if y < height-2 then value = c.stone
                elseif y < height then value = c.loam
                elseif y == height then value = surface
                elseif y <= 4 then value = c.water
                end
                if street and y == 8 then
                    if street_top then value = c.paving
                    elseif z == 11 and x % 8 < 4 then value = c.lane
                    else value = c.asphalt end
                elseif bridge and y == 7 then value = c.stone
                elseif bridge and math.abs(x) == 6 and y < 7 and y > height then
                    value = c.stone
                elseif bridge and (z == 7 or z == 14) and y == 9 then value = c.rail
                elseif accessory and y == height+1 then value = c[accessory]
                end
                if street and not bridge and accessory and y == 9 then value = c[accessory] end
                if lamppost and y >= 9 and y <= 12 then
                    value = y == 12 and c.lamp or c.pole
                end
                data[index] = value
                index = index + area.ystride
            end
        end
    end
    vm:set_data(data)
    vm:calc_lighting(minp, maxp)
    vm:write_to_map()
end
core.register_on_generated(generate)

-- Upgrade only existing public scenery; player-built nodes and parcel interiors are left alone.
core.register_lbm({
    label = "Оформить городскую набережную", name = core.get_current_modname() .. ":river_park_v2",
    nodenames = {prefix.."grass",prefix.."meadow",prefix.."gravel",prefix.."paving"},
    action = function(pos, node)
        local x,z = pos.x,pos.z
        if math.abs(x)>55 or z < -42 or z>42 then return end
        local h = natural_height(x,z,math.abs(x-river_center(z)))
        local street = math.abs(x)<=55 and z>=7 and z<=14
        if pos.y ~= (street and 8 or h) then return end
        if promenade(x,z) and node.name~=prefix.."paving" then
            core.swap_node(pos,{name=prefix.."paving"})
        end
        local accessory = park[x .. ":" .. z] or bank_profile(x,z,h)
        if not accessory then return end
        local above={x=x,y=pos.y+1,z=z}
        local old=core.get_node_or_nil(above)
        if old and (old.name=="air" or old.name==prefix.."tree" or
                (h==4 and old.name=="mcl_core:water_source")) then
            core.set_node(above,{name=prefix..accessory})
        end
    end,
})

-- VoxeLibre recomputes its sky for weather, underwater vision and dimension changes.
-- Apply the district art at the end of its filter chain, so those updates remain coherent.
local sky_faces={}
for _,side in ipairs({"up","down","east","west","south","north"}) do
    sky_faces[#sky_faces+1]="district_terrain_sky_"..side..".jpg"
end
core.register_on_mods_loaded(function()
    local weather=rawget(_G,"mcl_weather")
    if not (weather and weather.skycolor and weather.skycolor.filters) then return end
    table.insert(weather.skycolor.filters,function(player, data)
        local pos=player:get_pos()
        if not pos or pos.y < -10 or pos.y>180 or math.abs(pos.x)>72 or math.abs(pos.z)>60 then return end
        if not data.sky or data.sky.type~="regular" then return end
        data.sky.clouds=false
        local info=mcl_playerinfo[player:get_player_name()]
        if info and info.node_head and core.get_item_group(info.node_head,"water")>0 then return end
        local daytime=core.get_timeofday()
        if weather.state=="none" and daytime>0.25 and daytime<0.75 then
            data.sky={type="skybox",base_color="#d9e3dd",textures=sky_faces,clouds=false}
            data.sun={visible=false,sunrise_visible=false}
            data.moon={visible=false}
            data.stars={visible=false}
        end
    end)
end)
