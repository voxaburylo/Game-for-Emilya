-- One node is one metre. The plan stores wall centre-lines and floor elevation.
local mt = minetest
local prefix = mt.get_current_modname() .. ":arch_"
local arch = {}

local function register(name, definition)
    definition.description = definition.description or "District architecture"
    definition.groups = {district_architecture = 1, not_in_creative_inventory = 1}
    if name:match("^wall_") or name:match("^door_") or name:match("^facade_") or name == "window" then
        definition.groups.district_wall_connection = 1
    end
    definition.diggable = false
    definition.drop = ""
    definition.is_ground_content = false
    mt.register_node(prefix .. name, definition)
end

local function box_node(name, texture, boxes, extra)
    local def = {
        drawtype = "nodebox",
        paramtype = "light",
        paramtype2 = "facedir",
        tiles = {texture},
        node_box = {type = "fixed", fixed = boxes}
    }
    for key, value in pairs(extra or {}) do def[key] = value end
    register(name, def)
end

local function facade(name, model, color, collision, options)
    local def = {
        drawtype = "mesh", mesh = "district_" .. model .. ".obj",
        paramtype = "light", paramtype2 = "facedir",
        tiles = {"district_facade_" .. color .. ".png"},
        collision_box = {type="fixed", fixed=collision},
        selection_box = {type="fixed", fixed=collision}
    }
    for key,value in pairs(options or {}) do def[key]=value end
    register(name,def)
end

register("foundation", {tiles = {"district_foundation.png"}})
register("porch", {tiles = {"district_floor_2.png", "district_foundation.png", "district_foundation.png"}})
local planar_box = {{-.5,-.5,-.1,.5,.5,.1}}
for color = 1, 3 do
    local floor = "district_floor_" .. color .. ".png"
    register("floor_" .. color, {
        tiles = {floor, "district_foundation.png", "district_foundation.png"}
    })
    for _,level in ipairs({"bottom","top"}) do
        facade("facade_glass_"..level.."_"..color, "glazing_"..level, color, planar_box,
            {use_texture_alpha="blend", sunlight_propagates=true})
    end
    facade("facade_head_"..color, "facade_head", color, planar_box)
    -- Arms meet precisely at the axes of adjacent walls, including tee junctions.
    register("wall_" .. color, {
        drawtype = "nodebox",
        paramtype = "light",
        tiles = {"district_plaster_" .. color .. ".png"},
        connects_to = {"group:district_wall_connection"},
        node_box = {
            type = "connected",
            fixed = {-0.10, -0.5, -0.10, 0.10, 0.5, 0.10},
            connect_front = {-0.10, -0.5, -0.50, 0.10, 0.5, -0.10},
            connect_back = {-0.10, -0.5, 0.10, 0.10, 0.5, 0.50},
            connect_left = {-0.50, -0.5, -0.10, -0.10, 0.5, 0.10},
            connect_right = {0.10, -0.5, -0.10, 0.50, 0.5, 0.10}
        }
    })
end

box_node("window", "district_window.png", {
    {-0.5, -0.50, -0.045, 0.5, 0.5, 0.045},
    {-0.5, -0.50, -0.145, 0.5, -0.43, 0.145}
}, {use_texture_alpha = "blend", sunlight_propagates = true})

box_node("facade_battens", "district_cladding.png", planar_box)
facade("awning", "awning", 1, {{-1.52,-.40,-.95,1.52,-.13,.61}},
    {sunlight_propagates=true, walkable=false})
facade("planter", "planter", 1, {{-.45,-.50,-.315,.45,-.10,.315}},
    {sunlight_propagates=true})

local function toggle_door(pos, node)
    local is_top = node.name:find("_top", 1, true) ~= nil
    local base = {x = pos.x, y = pos.y - (is_top and 1 or 0), z = pos.z}
    local head = {x = base.x, y = base.y + 1, z = base.z}
    local lower = mt.get_node(base)
    local upper = mt.get_node(head)
    local open = lower.name == prefix .. "door_bottom_open"
    local old = open and "_open" or ""
    if lower.name ~= prefix .. "door_bottom" .. old or
            upper.name ~= prefix .. "door_top" .. old then return end
    local state = open and "" or "_open"
    mt.swap_node(base, {name = prefix .. "door_bottom" .. state, param2 = lower.param2})
    mt.swap_node(head, {name = prefix .. "door_top" .. state, param2 = upper.param2})
end

for _, state in ipairs({"", "_open"}) do
    local leaf = state == "" and {-0.43,-0.5,-0.049,0.43,0.5,0.049}
        or {-0.43,-0.5,-0.05,-0.35,0.5,0.50}
    for _, level in ipairs({"bottom", "top"}) do
        local boxes = {
            {-0.50,-0.50,-0.10,-0.43,0.50,0.10},
            {0.43,-0.50,-0.10,0.50,0.50,0.10},
            leaf
        }
        if level == "top" then
            boxes[#boxes + 1] = {-0.43,0.43,-0.10,0.43,0.50,0.10}
        else
            boxes[#boxes + 1] = {-0.43,-0.50,-0.12,0.43,-0.46,0.12}
        end
        facade("door_"..level..state, "wooddoor_"..level..state, 1, boxes, {
            on_rightclick = toggle_door, sunlight_propagates = true
        })
    end
end

box_node("path", "district_terrain_paving.png", {{-0.5,-0.5,-0.5,0.5,-0.46,0.5}})

box_node("stairs", "district_foundation.png", {
    {-0.5,-0.5,-0.5,0.5,0.25,0.0}, {-0.5,-0.5,0.0,0.5,-0.13,0.5}
})

arch.roofs = dofile(mt.get_modpath(mt.get_current_modname()) .. "/roof_view.lua")
for w = 6, 12 do
    for pitch = 1, 2 do
        local name = "roof_" .. w .. "_" .. pitch
        register(name, arch.roofs.marker(prefix .. name, "district_" .. name .. ".obj"))
    end
end
arch.roofs.finish_registration()

local function integer(value, fallback, low, high)
    local n = tonumber(value)
    if not n or n ~= n then n = fallback end
    return math.max(low, math.min(high, math.floor(n)))
end

function arch.defaults()
    return {x = 0, z = 0, w = 8, d = 7, base = 1, pitch = 1,
        partition = 4, door = 2, window = 2, wallColor = 1, floorColor = 1}
end

local function plan_nodes(origin, width, depth, options, emit)
    options = options or {}
    local w = integer(width, 8, 6, 12)
    local d = integer(depth, 7, 5, 12)
    local base = integer(options.base, 1, 1, 2)
    local pitch = integer(options.pitch, 1, 1, 2)
    local part = integer(options.partition, 0, 0, w - 2)
    local door = integer(options.door, 2, 1, w - 2)
    local window = integer(options.window, 2, 1, d - 2)
    local floor = "floor_" .. integer(options.floorColor, 1, 1, 3)
    local color = integer(options.wallColor, 1, 1, 3)
    local wall = "wall_" .. color
    -- Keep the long living-room window together as the entry shifts along its facade.
    local front_window = door <= w/2 and math.max(door+1,w-4) or 1
    local front_window_end = door <= w/2 and w-2 or math.min(door-1,3)
    local side_start = math.min(window,d-3)
    local opposite_start = math.max(1,math.floor((d-3)/2))
    local function put(x,y,z,name,rotation,air_only)
        emit({x=origin.x+x,y=origin.y+y,z=origin.z+z},name,rotation or 0,air_only)
    end
    local function support(x,z,levels,top)
        local grade = district_terrain.surface_y(origin.x+x,origin.z+z) or origin.y
        local lowest = math.min(1, grade-origin.y+1)
        for y = lowest, levels do
            put(x,y,z,y == levels and top or "foundation",0,y <= 0)
        end
    end
    for z = 0, d-1 do
        for x = 0, w-1 do
            support(x,z,base,floor)
            local boundary = x == 0 or x == w-1 or z == 0 or z == d-1
            if boundary or (part > 0 and x == part) then
                for tier = 1, 3 do
                    local front_door = z == d-1 and x == door
                    local through = not boundary and z == math.floor(d/2)
                    local side = x == 0 or x == w-1
                    local end_wall = z == 0 or z == d-1
                    local corner = side and end_wall
                    local rotation = side and 1 or 0
                    local glazed = (x == w-1 and z >= side_start and z <= side_start+1)
                        or (x == 0 and z >= opposite_start and z <= math.min(d-2,opposite_start+2))
                        or (z == d-1 and x >= front_window and x <= front_window_end)
                        or (z == 0 and math.abs(x-math.floor(w/2)) <= 1)
                    if front_door and tier <= 2 then
                        put(x,base+tier,z,tier == 1 and "door_bottom" or "door_top")
                    elseif boundary and not corner and tier == 3 then
                        put(x,base+tier,z,"facade_head_"..color,rotation)
                    elseif glazed and not corner and tier <= 2 then
                        local unit = tier == 1 and "bottom" or "top"
                        put(x,base+tier,z,"facade_glass_"..unit.."_"..color,rotation)
                    elseif z == d-1 and not corner and math.abs(x-door) == 1 then
                        put(x,base+tier,z,"facade_battens")
                    elseif not (through and tier <= 2) then
                        put(x,base+tier,z,wall)
                    end
                end
            end
        end
        put(math.floor((w-1)/2),base+4,z,"roof_"..w.."_"..pitch)
    end
    -- A single sheltered stoop moves with the entrance: deck, steps and a planted edge.
    for dx = -1,1 do support(door+dx,d,base,"porch") end
    put(door,base+3,d,"awning",0,true)
    local planter_side = door <= w/2 and -1 or 1
    put(door+planter_side,base+1,d,"planter",0,true)
    for step = 1,base do
        local levels = base-step+1
        support(door,d+step,levels,"stairs")
        support(door-planter_side,d+step,levels,"stairs")
    end
    -- Connect the lowest tread to the public pavement. These thin pavers lie
    -- above the lawn so moving the entrance also restores the previous path.
    local last_tread = d+base
    local pavement = district_terrain.sidewalk_z
    if pavement and district_terrain.surface_y(origin.x+door,origin.z+last_tread) then
        for z = last_tread+1, pavement-origin.z-1 do
            local grade = district_terrain.surface_y(origin.x+door,origin.z+z)
            if grade then put(door,grade-origin.y+1,z,"path",0,true) end
        end
    end
end

function arch.clear(origin,width,depth,options)
    plan_nodes(origin,width,depth,options,function(pos)
        if mt.get_item_group(mt.get_node(pos).name,"district_architecture") ~= 0 then
            mt.remove_node(pos)
        end
    end)
end

function arch.build(origin,width,depth,options)
    plan_nodes(origin,width,depth,options,function(pos,name,param2,air_only)
        -- Existing worlds may already have a level lawn at this location.
        -- Fill only air below the floor datum so demolition preserves that lawn.
        if air_only and mt.get_node(pos).name ~= "air" then return end
        mt.set_node(pos,{name=prefix..name,param2=param2})
    end)
end

local function corner(origin, plan)
    return {x=origin.x+(plan.x or 0),y=origin.y,z=origin.z+(plan.z or 0)}
end

function arch.render(origin, data, old_data)
    if old_data then
        arch.clear(corner(origin,old_data),old_data.w,old_data.d,old_data)
    end
    if data then
        arch.build(corner(origin,data),data.w,data.d,data)
    end
end

district_arch = arch
DistrictArchitecture = arch
return arch
