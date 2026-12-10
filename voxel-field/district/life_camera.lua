-- The life camera follows the resident's feet instead of using Luanti's short
-- collision-limited chase camera. Its local avatar is visible only to its owner.
local mt = core
local life = {}
local resident = dofile(mt.get_modpath(mt.get_current_modname()) .. '/resident.lua')
local following = {}
local avatar_type = mt.get_current_modname() .. ':resident_view'
local distance = 11.5
local pitch_start = math.rad(36)
local pitch_low, pitch_high = math.rad(28), math.rad(64)
local yaw_start = math.rad(-145)
local zero = {x=0, y=0, z=0}

local function copy_appearance(player, state)
    resident.apply(player)
    local props = player:get_properties()
    if not props or props.visual ~= 'mesh' or not props.mesh or props.mesh == '' then return end
    local size = props.visual_size or {x=1, y=1, z=1}
    local textures = props.textures or {}
    local signature = table.concat({props.mesh, tostring(size.x), tostring(size.y),
        tostring(size.z), table.concat(textures, '|')}, ':')
    if state.appearance == signature then return end
    state.appearance = signature
    state.avatar:set_properties({
        visual='mesh', mesh=props.mesh, textures=textures, visual_size=size,
        backface_culling=props.backface_culling, use_texture_alpha=props.use_texture_alpha,
        is_visible=true,
    })
    state.clip = nil
end

-- The owner's avatar is animated from the resident's real movement. Walking to
-- a tapped place or with the touch stick then looks the same as using the keys.
local clips = resident.clips
local function water_drag(player,state,immersed)
    if immersed and not state.water_drag then
        local old=player:get_physics_override().liquid_fluidity
        if old and old<1.8 then
            state.water_drag=old
            player:set_physics_override({liquid_fluidity=1.8})
        end
    elseif not immersed and state.water_drag then
        if math.abs(player:get_physics_override().liquid_fluidity-1.8)<.001 then
            player:set_physics_override({liquid_fluidity=state.water_drag})
        end
        state.water_drag=nil
    end
end

local function animate(player, state, dt)
    local frames = player:get_animation()
    local v = player:get_velocity() or zero
    local speed = math.sqrt(v.x * v.x + v.z * v.z)
    state.pace = (state.pace or 0) + (speed - (state.pace or 0)) * math.min(1, dt * 9)
    local clip, rate
    local activity=district_angling_pose and district_angling_pose[player:get_player_name()]
    local waist=core.get_node(vector.offset(player:get_pos(),0,.9,0)).name
    local immersed=core.get_item_group(waist,"water")>0
    water_drag(player,state,immersed)
    if activity then
        clip,rate=clips[activity],24
    elseif immersed then
        clip,rate=state.pace>.3 and clips.swim or clips.tread,state.pace>.3 and (19+4*math.min(3,state.pace)) or 24
    elseif frames and frames.x == clips.sit.x and state.pace < 0.25 then
        clip, rate = clips.sit, 20
    elseif state.pace < 0.25 or (state.clip == clips.idle and state.pace < 0.45) then
        clip, rate = clips.idle, 24
    elseif state.pace < 2.2 or (state.clip == clips.walk and state.pace < 2.6) then
        -- Match the baked contact-to-contact distance of each gait.
        clip, rate = clips.walk, math.max(4, 24 * state.pace / 1.38)
    else
        clip, rate = clips.run, 16 * state.pace / 2.14
    end
    rate = math.floor(rate + .5)
    if state.clip == clip and state.rate == rate then return end
    if state.clip == clip then
        state.avatar:set_animation_frame_speed(rate)
    else
        state.avatar:set_animation(clip, rate, 0.18, clip~=clips.reel and clip~=clips.equip and clip~=clips.dig and clip~=clips.plant)
    end
    state.clip, state.rate = clip, rate
end

mt.register_entity(avatar_type, {
    initial_properties = {
        visual = 'sprite', textures = {'blank.png'}, is_visible = false,
        physical = false, pointable = false, collide_with_objects = false,
        static_save = false, makes_footstep_sound = false,
    },
    on_activate = function(self, owner)
        local player = owner and mt.get_player_by_name(owner)
        local state = following[owner]
        if not player or not state then self.object:remove(); return end
        self.object:set_observers({[owner] = true})
        self.object:set_attach(player, '', zero, zero, true)
        self.owner = owner
        state.avatar = self.object
        state.appearance = nil
        copy_appearance(player, state)
        animate(player, state, 0)
    end,
    on_deactivate = function(self)
        local state = self.owner and following[self.owner]
        if state and state.avatar == self.object then state.avatar = nil end
    end,
})

-- A tree is one node with a crown several metres wide. A camera inside a crown
-- shows flashing leaf cards across the whole screen, so it moves in closer.
local crowns = {}
for species, crown in pairs({oak={4.4, 7.0}, birch={2.7, 7.6}, pine={2.9, 10.0}, spruce={2.4, 9.0}}) do
    crowns[mt.get_current_modname() .. ':forest_' .. species] = crown
end
local crown_names = {}
for name in pairs(crowns) do crown_names[#crown_names + 1] = name end
local reaches = {distance, 9, 7, 5.2, 3.8}

local function nearby_trees(state, pos)
    local seen = state.tree_origin
    if seen and math.abs(seen.x - pos.x) < 3 and math.abs(seen.z - pos.z) < 3 and
            math.abs(seen.y - pos.y) < 2 then return state.trees end
    state.tree_origin = pos
    state.trees = {}
    for _, at in ipairs(mt.find_nodes_in_area({x=pos.x - 19, y=pos.y - 9, z=pos.z - 19},
            {x=pos.x + 19, y=pos.y + 12, z=pos.z + 19}, crown_names)) do
        local crown = crowns[mt.get_node(at).name]
        if crown then state.trees[#state.trees + 1] = {x=at.x, y=at.y, z=at.z, radius=crown[1], top=crown[2]} end
    end
    return state.trees
end

local function clear_reach(player, state, pitch)
    local pos = player:get_pos()
    local trees = nearby_trees(state, pos)
    if #trees == 0 then return distance end
    local yaw = player:get_look_horizontal()
    local fx, fz = -math.sin(yaw), math.cos(yaw)
    for _, reach in ipairs(reaches) do
        local back = reach * math.cos(pitch) - 1.2
        local x, z = pos.x - fx * back, pos.z - fz * back
        local y = pos.y + 1.0 + reach * math.sin(pitch)
        local free = true
        for _, tree in ipairs(trees) do
            local dx, dz, dy = x - tree.x, z - tree.z, y - tree.y
            if dy > 1.6 and dy < tree.top and dx * dx + dz * dz < tree.radius * tree.radius then
                free = false
                break
            end
        end
        if free then return reach end
    end
    return reaches[#reaches]
end

local function update_offset(player, state, pitch, force)
    local goal = clear_reach(player, state, pitch)
    local reach = state.reach or goal
    -- Glide between distances instead of jumping.
    reach = reach + math.max(-1.1, math.min(1.1, goal - reach))
    if not force and math.abs((state.last_pitch or -1) - pitch) < 0.002 and
            math.abs(reach - (state.reach or -1)) < 0.01 then return end
    state.reach = reach
    local distance = reach
    -- Luanti eye offsets are in tenths of a node and rotate about the player's
    -- yaw. Aim a little ahead of the resident to show the road and front doors.
    local eye = player:get_properties().eye_height or 1.625
    player:set_eye_offset({
        x=0,
        y=(1.0 - eye + distance * math.sin(pitch)) * 10,
        z=(1.2 - distance * math.cos(pitch)) * 10,
    }, state.third, state.front)
    state.last_pitch = pitch
end

function life.start(player, yaw, pitch)
    local name = player:get_player_name()
    local state = following[name]
    if not state then
        local first, third, front = player:get_eye_offset()
        state = {first=first, third=third, front=front, next_appearance=0}
        following[name] = state
    end
    resident.apply(player)
    if player.set_camera then player:set_camera({mode='first'}) end
    player:hud_set_flags({crosshair=false, wielditem=false})
    state.pitch_low = math.min(pitch_low, pitch or pitch_start)
    pitch = math.max(state.pitch_low, math.min(pitch_high, pitch or pitch_start))
    local heading = (yaw or yaw_start) % (2 * math.pi)
    player:set_look_horizontal(heading)
    player:set_look_vertical(pitch)
    -- A new WebAssembly client can finish setting its default north-facing
    -- orientation after the first teleport. Confirm the heading once the
    -- client is moving normally, without overriding a resident's own turn.
    state.arrival = {heading=heading, elapsed=0, height=player:get_pos().y}
    update_offset(player, state, pitch, true)
    if not state.avatar or not state.avatar:get_pos() then
        mt.add_entity(player:get_pos(), avatar_type, name)
    end
end

function life.active(player)
    return following[player:get_player_name()] ~= nil
end

function life.stop(player)
    local name = player:get_player_name()
    local state = following[name]
    if not state then return end
    water_drag(player,state,false)
    following[name] = nil
    if state.avatar and state.avatar:get_pos() then state.avatar:remove() end
    player:set_eye_offset(state.first, state.third, state.front)
end

function life.update(dt, inspecting)
    for name, state in pairs(following) do
        local player = mt.get_player_by_name(name)
        if player then
            if not inspecting[name] then
                local arrival = state.arrival
                if arrival then
                    arrival.elapsed = arrival.elapsed + dt
                    local settled = math.abs(player:get_pos().y - arrival.height) > 0.1
                    if arrival.elapsed >= 2.5 or (arrival.elapsed >= 0.6 and settled) then
                        state.arrival = nil
                        local heading = player:get_look_horizontal()
                        local unchanged = math.abs(math.sin((heading - arrival.heading)/2)) < 0.0035
                        local north = math.abs(math.sin(heading/2)) < 0.002
                        if north or unchanged then
                            player:set_look_horizontal(arrival.heading)
                        end
                    end
                end
                local look = player:get_look_vertical()
                local pitch = math.max(state.pitch_low, math.min(pitch_high, look))
                if math.abs(pitch - look) > 0.002 then player:set_look_vertical(pitch) end
                update_offset(player, state, pitch, false)
            end
            if state.avatar and state.avatar:get_pos() then
                state.next_appearance = state.next_appearance - dt
                if state.next_appearance <= 0 then
                    state.next_appearance = 1
                    copy_appearance(player, state)
                end
                animate(player, state, dt)
            else
                -- Can happen when the player's mapblock unloads on teleport.
                mt.add_entity(player:get_pos(), avatar_type, name)
            end
        end
    end
end

return life
