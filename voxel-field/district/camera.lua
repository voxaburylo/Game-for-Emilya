-- Individual house inspection. The player stays on the ground and the normal
-- touch/mouse look controls orbit a fixed point on the selected building.
local camera = {}
local life = dofile(core.get_modpath(core.get_current_modname()) .. '/life_camera.lua')
function camera.follow(player, yaw, pitch)
    if camera.active(player) then camera.close(player) end
    life.start(player, yaw, pitch)
end
local views = {}
local architecture = rawget(_G, 'DistrictArchitecture')
local roofs = architecture and architecture.roofs
local distances = {30, 23, 18, 14, 11}
local pitch_min, pitch_max = math.rad(14), math.rad(78)
local node_to_eye_units = 10 -- Luanti's first-person eye offsets use BS units.

local function view_for(player)
    return views[player:get_player_name()]
end

function camera.active(player)
    return view_for(player) ~= nil
end

local function refresh(player, view, yaw, pitch)
    local pos = player:get_pos()
    if not pos then return end

    local dx = view.target.x - pos.x
    local dz = view.target.z - pos.z
    local radius = distances[view.zoom]
    local horizontal = math.cos(pitch) * radius
    -- Local +Z faces forward; yaw zero looks toward world +Z.
    local offset = {
        x = (dx * math.cos(yaw) + dz * math.sin(yaw)) * node_to_eye_units,
        y = (view.target.y - pos.y - view.eye_height + math.sin(pitch) * radius) * node_to_eye_units,
        z = (-dx * math.sin(yaw) + dz * math.cos(yaw) - horizontal) * node_to_eye_units,
    }
    -- Avoid updating the client when it is already viewing this angle.
    if not view.last_offset or vector.distance(view.last_offset, offset) > 0.04 then
        player:set_eye_offset(offset, view.third, view.front)
        view.last_offset = offset
    end
end

function camera.open(player, target)
    local view = view_for(player)
    if not view then
        local first, third, front = player:get_eye_offset()
        view = {
            first = first, third = third, front = front,
            original_mode = player.get_camera and player:get_camera() or nil,
            original_yaw = player:get_look_horizontal(),
            original_pitch = player:get_look_vertical(),
            eye_height = player:get_properties().eye_height or 1.625,
            zoom = 2,
        }
        views[player:get_player_name()] = view
    end
    view.target = vector.new(target)
    view.hide_roof = roofs ~= nil
    if roofs then roofs.hide_for(player, view.target) end
    local yaw, pitch = math.rad(135), math.rad(36)
    if player.set_camera then player:set_camera({mode = 'first'}) end
    player:set_look_horizontal(yaw)
    player:set_look_vertical(pitch)
    refresh(player, view, yaw, pitch)
end

function camera.turn(player, direction)
    local view = view_for(player)
    if not view then return end
    local yaw = player:get_look_horizontal() + direction * math.pi / 4
    player:set_look_horizontal(yaw)
    refresh(player, view, yaw, player:get_look_vertical())
end

function camera.zoom(player, direction)
    local view = view_for(player)
    if not view then return end
    view.zoom = math.max(1, math.min(#distances, view.zoom + direction))
    refresh(player, view, player:get_look_horizontal(), player:get_look_vertical())
end

function camera.roof_visible(player)
    local view = view_for(player)
    return not (view and view.hide_roof)
end

function camera.toggle_roof(player)
    local view = view_for(player)
    if not view or not roofs then return true end
    view.hide_roof = not view.hide_roof
    roofs.hide_for(player, view.hide_roof and view.target or nil)
    return not view.hide_roof
end

function camera.close(player)
    local view = view_for(player)
    if not view then return end
    views[player:get_player_name()] = nil
    if roofs then roofs.hide_for(player, nil) end
    player:set_eye_offset(view.first, view.third, view.front)
    if player.set_camera and view.original_mode then player:set_camera(view.original_mode) end
    player:set_look_horizontal(view.original_yaw)
    player:set_look_vertical(view.original_pitch)
    if life.active(player) then life.start(player, view.original_yaw, view.original_pitch) end
end

local elapsed = 0
core.register_globalstep(function(dt)
    elapsed = elapsed + dt
    if elapsed < 0.08 then return end
    life.update(elapsed, views)
    elapsed = 0
    for name, view in pairs(views) do
        local player = core.get_player_by_name(name)
        if player then
            local look = player:get_look_vertical()
            local pitch = math.max(pitch_min, math.min(pitch_max, look))
            if math.abs(look - pitch) > 0.001 then player:set_look_vertical(pitch) end
            refresh(player, view, player:get_look_horizontal(), pitch)
        end
    end
end)

local function finish(player)
    camera.close(player)
    life.stop(player)
end
core.register_on_dieplayer(finish)
core.register_on_leaveplayer(finish)

return camera
