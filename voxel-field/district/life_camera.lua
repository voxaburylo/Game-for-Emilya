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
    state.frames = nil
end

local function copy_animation(player, state)
    local frames, speed, blend, loop = player:get_animation()
    if not frames then return end
    local old = state.frames
    if old and old.x == frames.x and old.y == frames.y and state.speed == speed and
            state.blend == blend and state.loop == loop then return end
    state.avatar:set_animation(frames, speed, blend, loop)
    state.frames, state.speed, state.blend, state.loop = frames, speed, blend, loop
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
        copy_animation(player, state)
    end,
    on_deactivate = function(self)
        local state = self.owner and following[self.owner]
        if state and state.avatar == self.object then state.avatar = nil end
    end,
})

local function update_offset(player, state, pitch, force)
    if not force and math.abs((state.last_pitch or -1) - pitch) < 0.002 then return end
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
                copy_animation(player, state)
            else
                -- Can happen when the player's mapblock unloads on teleport.
                mt.add_entity(player:get_pos(), avatar_type, name)
            end
        end
    end
end

return life
