-- Surveyed residential lots on a river running through a continuous open highland.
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
local storage = core.get_mod_storage()
local wilderness = dofile(core.get_modpath(core.get_current_modname()) .. "/wilderness.lua")
terrain.wild_surface = wilderness.surface
terrain.nature_view = {x=-15,z=36,yaw=0.02,pitch=math.rad(18)}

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
        groups = {not_in_creative_inventory = 1, district_wild_ground = (name=="grass" or name=="meadow" or name=="gravel") and 1 or nil},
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

local extra = {"forest_oak","forest_birch","forest_pine","forest_spruce",
    "wild_grass","wild_fern","wild_berry","wild_flowers","wild_heather","wild_rock"}
for _,tag in ipairs(dofile(core.get_modpath(core.get_current_modname()).."/wilderness_profiles.lua")) do
    extra[#extra+1]="wild_turf_a_"..tag
    extra[#extra+1]="wild_turf_b_"..tag
end
local wild_ids
local function world_ids()
    if wild_ids then return wild_ids end
    wild_ids=content_ids()
    wilderness.resolve()
    for _,name in ipairs(extra) do wild_ids[name]=core.get_content_id("district:"..name) end
    return wild_ids
end

-- Return a surveyed parcel or paved area, where building foundations need level
-- nodes. Water still flows underneath the bridge and through the countryside.
local function civic_accessory(x,z)
    if math.abs(x)>55 or z < -13 or z>19 then return nil end
    local chosen=park[x..":"..z]
    if chosen=="tree" then return x%3==0 and "forest_birch" or "forest_oak" end
    return chosen
end

local function paint_column(x,z,a,b,c,d,cid,y1,y2,area,data,p2)
    local h=(a+b+c+d)*.125+.5
    local rockiness=math.max(a,b,c,d)-math.min(a,b,c,d)
    local mat=wilderness.material(x,z,h,rockiness)
    local grade=terrain.surface_y(x,z)
    local street=math.abs(x)<=55 and z>=7 and z<=14
    local bridge=street and math.abs(x)<=9
    local walkway=math.abs(x)<52 and z>=15 and z<=34 and promenade(x,z)
    local base,top,rotation=wilderness.profile(a,b,c,d,wilderness.ground_material(x,z,a,b,c,d))
    if grade then base,top,rotation=grade,cid.grass,0; h=base+.5 end
    if walkway and z<19 and (z<=16 or mat~="trail") then top=cid.paving end
    local center_road = street and not bridge
    if center_road then base=8;h=8.5 end
    local prop,turn=civic_accessory(x,z),0
    if not prop and not street and not grade and (z>19 or z < -13 or math.abs(x)>55) then
        prop,turn=wilderness.decor(x,z,h,mat)
    end
    local item_y=math.floor(h-.5)+1
    if not prop and not street and not grade and (z>19 or z < -13 or math.abs(x)>55) then
        prop,turn,item_y=wilderness.turf(x,z,a,b,c,d,mat)
        item_y=item_y or base+1
    end
    if prop and item_y<=base then
        -- A climbing mesh occupies this voxel. Wide trees can be rooted a
        -- little farther uphill; small ground cover grows between these cells.
        prop=nil
    end
    local lamp=z==14 and (x==-42 or x==-19 or x==-8 or x==8 or x==20 or x==42)
    local idx=area:index(x,y1,z)
    for y=y1,y2 do
        local id=cid.air
        local param=0
        if y<base-2 then id=cid.stone
        elseif y<base then id=cid.loam
        elseif y==base then id=top;param=rotation
        elseif y<=4 then id=cid.water
        end
        if street and y==8 then
            id=(z<=8 or z>=13) and cid.paving or ((z==11 and x%8<4) and cid.lane or cid.asphalt)
            param=0
        elseif bridge and (y==7 or (math.abs(x)==6 and y<7 and y>base)) then id=cid.stone
        elseif bridge and (z==7 or z==14) and y==9 then id=cid.rail
        elseif prop and y==item_y then id=cid[prop];param=turn or 0 end
        if lamp and y>=9 and y<=12 then id=(y==12) and cid.lamp or cid.pole;param=0 end
        data[idx]=id
        p2[idx]=param
        idx=idx+area.ystride
    end
end

local function row(x1,x2,z)
    local heights={}
    for x=x1,x2+1 do heights[x]=wilderness.vertex(x,z) end
    return heights
end

-- The same world-space lattice supplies the last row of one mapchunk and the
-- first row of the next; surface continuity is independent of generation order.
local buffer,rotations={},{}
local function generate(minp,maxp)
    local y1,y2=math.max(-10,minp.y),math.min(170,maxp.y)
    if y1>y2 then return end
    local vm,emin,emax=core.get_mapgen_object("voxelmanip")
    if not vm then return end
    local area=VoxelArea:new({MinEdge=emin,MaxEdge=emax})
    local data=vm:get_data(buffer)
    local p2=vm:get_param2_data(rotations)
    local cid=world_ids()
    local upper=row(minp.x,maxp.x,minp.z)
    for z=minp.z,maxp.z do
        local lower=row(minp.x,maxp.x,z+1)
        for x=minp.x,maxp.x do
            paint_column(x,z,upper[x],upper[x+1],lower[x+1],lower[x],cid,y1,y2,area,data,p2)
        end
        upper=lower
    end
    vm:set_data(data)
    vm:set_param2_data(p2)
    vm:calc_lighting(minp,maxp)
    vm:write_to_map()
    if minp.x<=-15 and maxp.x>=-15 and minp.z<=30 and maxp.z>=30 and minp.y<=8 and maxp.y>=8 then
        storage:set_int("valley_new_entrance_v1",1)
    end
end
core.register_on_generated(generate)

-- Saves made before the meadow turf keep their bare ground. Grow the turf once,
-- only on untouched natural cells with open air above them.
local natural_ground={}
for _,tag in ipairs(dofile(core.get_modpath(core.get_current_modname()).."/wilderness_profiles.lua")) do
    for _,mat in ipairs({"meadow","forest","ecotone1","ecotone2","ecotone3"}) do
        natural_ground[#natural_ground+1]="district:wild_surface_"..mat.."_"..tag
    end
end
local function grow_turf(pos)
    local x,z=pos.x,pos.z
    if (math.abs(x)<=55 and z>=-13 and z<=19) or terrain.surface_y(x,z) then return end
    local a,b,c,d=wilderness.vertex(x,z),wilderness.vertex(x+1,z),wilderness.vertex(x+1,z+1),wilderness.vertex(x,z+1)
    local h=(a+b+c+d)*.125+.5
    local mat=wilderness.material(x,z,h,math.max(a,b,c,d)-math.min(a,b,c,d))
    if wilderness.decor(x,z,h,mat) then return end
    local turf,turn,y=wilderness.turf(x,z,a,b,c,d,mat)
    if not turf or y~=pos.y+1 then return end
    local above={x=x,y=y,z=z}
    if core.get_node(above).name~="air" or core.is_protected(above,"") then return end
    core.swap_node(above,{name="district:"..turf,param2=turn})
end
core.register_lbm({
    name="district:meadow_turf_v1", label="Вырастить луговую траву",
    nodenames=natural_ground, run_at_every_load=false,
    action=grow_turf,
})

-- Resurface old natural terrain in place, preserving elevation, rotation, all
-- construction, undergrowth and animals. Newly generated transition nodes are
-- excluded from this one-shot migration.
local old_surfaces={}
for _,tag in ipairs(dofile(core.get_modpath(core.get_current_modname()).."/wilderness_profiles.lua")) do
    for _,mat in ipairs({"meadow","forest","stone","shore","trail"}) do
        old_surfaces[#old_surfaces+1]="district:wild_surface_"..mat.."_"..tag
    end
end
core.register_lbm({
    name="district:soft_material_edges_v1", label="Смягчить границы природных материалов",
    nodenames=old_surfaces,
    action=function(pos,old)
        local x,z=pos.x,pos.z
        if terrain.surface_y(x,z) or (math.abs(x)<=55 and z>=7 and z<=14) then return end
        world_ids()
        local a,b,c,d=wilderness.vertex(x,z),wilderness.vertex(x+1,z),wilderness.vertex(x+1,z+1),wilderness.vertex(x,z+1)
        local base,id,turn=wilderness.profile(a,b,c,d,wilderness.ground_material(x,z,a,b,c,d))
        local name=core.get_name_from_content_id(id)
        if base~=pos.y or turn~=old.param2 or name==old.name or name:match("_(%d+)$")~=old.name:match("_(%d+)$") then return end
        if core.is_protected(pos,"") then return end
        local m=core.get_meta(pos):to_table()
        if m and (next(m.fields or {}) or next(m.inventory or {})) then return end
        core.swap_node(pos,{name=name,param2=turn})
    end,
})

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

-- Upgrade the public nature reserve on saves made before the continuous
-- landscape. Outside this surveyed area an old save keeps its existing builds.
-- A whole column and its neighbours are preserved around metadata and built nodes.
local reserve_min={x=-49,y=0,z=19}
local reserve_max={x=46,y=63,z=101}
local allowed,modern={},{}
local function scenery(id)
    local known=allowed[id]
    if known~=nil then return known end
    local name=core.get_name_from_content_id(id) or ""
    local def=core.registered_nodes[name] or {}
    local g=def.groups or {}
    local natural=name=="air" or name=="mcl_core:water_source" or name=="mcl_core:water_flowing" or
        name==prefix.."grass" or name==prefix.."meadow" or name==prefix.."stone" or
        name==prefix.."loam" or name==prefix.."gravel" or name==prefix.."tree" or
        name==prefix.."alder" or name==prefix.."cherry" or name:find(prefix.."slope_",1,true)==1 or
        name:match("^district:wild_surface_") or
        name:match("^district:wild_") or name:match("^district:forest_") or
        name:match("^mcl_core:stone_with_") or name:match("^mcl_deepslate:deepslate_with_") or
        name:match("^mcl_core:dirt") or name:match("^mcl_core:snow") or name:match("^mcl_core:grass") or
        name=="mcl_core:stone" or name=="mcl_core:andesite" or name=="mcl_core:diorite" or
        name=="mcl_core:granite" or name=="mcl_core:podzol" or name=="mcl_core:coarse_dirt" or
        name=="mcl_core:gravel" or name=="mcl_core:sand" or name=="mcl_core:sandstone" or
        name=="mcl_core:clay" or name=="mcl_core:ice" or name=="mcl_core:mycelium" or
        (g.leaves or 0)>0 or (g.tree or 0)>0 or (g.flower or 0)>0 or (g.plant or 0)>0 or
        name:match("^mcl_flowers:") or name:match("^mcl_mushrooms:") or name:match("^mcl_trees:leaves_")
    modern[id]=name:find("district:wild_surface_",1,true)==1
    known=not not natural
    allowed[id]=known
    return known
end
local function restore_reserve()
    local vm=core.get_voxel_manip()
    local lo,hi=vm:read_from_map(reserve_min,reserve_max)
    local area=VoxelArea:new({MinEdge=lo,MaxEdge=hi})
    local data=vm:get_data()
    local p2=vm:get_param2_data()
    local cid=world_ids()
    local blocked={}
    local function protect(x,z)
        for dz=-2,2 do for dx=-2,2 do blocked[(z+dz)*256+x+dx]=true end end
    end
    for _,pos in ipairs(core.find_nodes_with_meta(reserve_min,reserve_max)) do protect(pos.x,pos.z) end
    -- Scanning the original volume first also protects the ground adjoining an
    -- authored wall even when that wall sits later in the iteration order.
    local fresh={}
    for z=reserve_min.z,reserve_max.z do for x=reserve_min.x,reserve_max.x do
        local key=z*256+x
        if core.is_protected({x=x,y=math.floor(wilderness.surface(x,z)),z=z},"") then protect(x,z) end
        local idx=area:index(x,reserve_min.y,z)
        for y=reserve_min.y,reserve_max.y do
            local id=data[idx]
            if not scenery(id) and not (id==cid.paving and promenade(x,z)) then protect(x,z); break end
            if modern[id] then fresh[key]=true end
            idx=idx+area.ystride
        end
    end end
    local changed=false
    local upper=row(reserve_min.x,reserve_max.x,reserve_min.z)
    for z=reserve_min.z,reserve_max.z do
        local lower=row(reserve_min.x,reserve_max.x,z+1)
        for x=reserve_min.x,reserve_max.x do
            local key=z*256+x
            if not blocked[key] and not fresh[key] then
                paint_column(x,z,upper[x],upper[x+1],lower[x+1],lower[x],cid,reserve_min.y,reserve_max.y,area,data,p2)
                changed=true
            end
        end
        upper=lower
    end
    if changed then
        vm:set_data(data)
        vm:set_param2_data(p2)
        vm:write_to_map()
        core.fix_light(reserve_min,reserve_max)
    end
end
-- Keep the city planting. Earlier wilderness saves may have two trees in the
-- new viewing corridor. Match the old seed, rooted height, rotation and species
-- before clearing any tree, and preserve player metadata or protected land.
local function open_entry_glade()
    if storage:get_int("valley_entry_glade_v2")==1 then return end
    local names={"district:forest_oak","district:forest_birch","district:forest_pine","district:forest_spruce"}
    local positions=core.find_nodes_in_area({x=-24,y=2,z=19},{x=-6,y=32,z=54},names)
    for _,pos in ipairs(positions) do
        local x,z=pos.x,pos.z
        if wilderness.entry_glade(x,z) and not core.is_protected(pos,"") then
            local a,b,c,d=wilderness.vertex(x,z),wilderness.vertex(x+1,z),wilderness.vertex(x+1,z+1),wilderness.vertex(x,z+1)
            local y=(a+b+c+d)*.125+.5
            local mat=wilderness.material(x,z,y,math.max(a,b,c,d)-math.min(a,b,c,d))
            local species,turn=wilderness.decor(x,z,y,mat,true)
            local n=core.get_node(pos)
            if species and n.name=="district:"..species and n.param2==turn and pos.y==math.floor(y-.5)+1 then
                local meta=core.get_meta(pos):to_table()
                if not meta or (not next(meta.fields or {}) and not next(meta.inventory or {})) then
                    core.remove_node(pos)
                end
            end
        end
    end
    storage:set_int("valley_entry_glade_v2",1)
end
local pending={}
local preparing=false
function terrain.prepare_nature(callback)
    if storage:get_int("valley_reserve_v1")==1 or storage:get_int("valley_new_entrance_v1")==1 then
        -- A saved reserve may currently be unloaded. Emerge the small entrance
        -- before the caller places its resident, including on the server.
        local bad=false
        core.emerge_area({x=-24,y=2,z=19},{x=-6,y=32,z=54},function(_,action,left)
            if action==core.EMERGE_CANCELLED or action==core.EMERGE_ERRORED then bad=true end
            if left==0 then core.after(0,function()
                if not bad then open_entry_glade() end
                callback(not bad)
            end) end
        end)
        return
    end
    pending[#pending+1]=callback
    if preparing then return end
    preparing=true
    local failed=false
    core.emerge_area(reserve_min,reserve_max,function(_,action,left)
        if action==core.EMERGE_CANCELLED or action==core.EMERGE_ERRORED then failed=true end
        if left~=0 then return end
        core.after(0,function()
            if not failed then
                if storage:get_int("valley_new_entrance_v1")~=1 then restore_reserve() end
                storage:set_int("valley_reserve_v1",1)
                open_entry_glade()
            end
            local callbacks=pending
            pending={}
            preparing=false
            for _,done in ipairs(callbacks) do done(not failed) end
        end)
    end)
end
function terrain.nature_spawn()
    local target=terrain.nature_view
    local y=wilderness.surface(target.x,target.z)+.12
    -- Check the terrain on legacy saves where a structure can protect a column.
    -- Search the actual surface rather than placing the resident inside that edit.
    local function ground(x,z)
        local expected=math.floor(wilderness.surface(x,z))
        for h=math.min(62,expected+20),math.max(0,expected-14),-1 do
            local n=core.get_node_or_nil({x=x,y=h,z=z})
            local above=core.get_node_or_nil({x=x,y=h+1,z=z})
            local air2=core.get_node_or_nil({x=x,y=h+2,z=z})
            local def=n and core.registered_nodes[n.name]
            if def and def.walkable and above and air2 and core.registered_nodes[above.name] and
                    not core.registered_nodes[above.name].walkable and core.registered_nodes[air2.name] and
                    not core.registered_nodes[air2.name].walkable then
                if (def.groups or {}).district_wild_ground==1 then
                    local surface=(def._district_corner_heights and wilderness.surface(x,z) or h+.5)
                    return {x=x,y=surface+.12,z=z}
                end
            end
        end
    end
    for _,offset in ipairs({{0,0},{1,0},{-1,0},{0,1},{0,-1},{3,0},{-3,0}}) do
        local pos=ground(target.x+offset[1],target.z+offset[2])
        if pos then return pos end
    end
    return {x=target.x,y=y,z=target.z}
end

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
        if not pos or pos.y < -10 or pos.y>900 then return end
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
