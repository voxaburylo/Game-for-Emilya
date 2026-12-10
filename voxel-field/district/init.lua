local mt = minetest
local world_name = mt.get_worldpath():gsub("[/\\]+$", ""):match("([^/\\]+)$")
if world_name ~= "riverside" and not mt.settings:get_bool("district_enabled", false) then
    return
end

local modpath = mt.get_modpath(mt.get_current_modname())
local ui = dofile(modpath .. "/district_ui.lua") or district_ui
dofile(modpath .. "/forest_assets.lua")
dofile(modpath .. "/groundcover.lua")
dofile(modpath .. "/terrain.lua")
dofile(modpath .. "/river_water.lua")
dofile(modpath .. "/wildlife.lua")
dofile(modpath .. "/architecture.lua")
local camera = dofile(modpath .. "/camera.lua")
local furniture = dofile(modpath .. "/furniture.lua")
local wall_editor = dofile(modpath .. "/wall_editor.lua")
local STARTING_FUNDS, LOT_PRICE = 5000, 3000
local storage = mt.get_mod_storage()
local lots = district_terrain.lots
local spawn = district_terrain.spawn
local sessions = {}
local states = {}
local deed = "district:plan"
local marker = "district:sign"
local form = "district:build"
local demolition_form = "district:demolition"
local GEOMETRY_VERSION = 2

local function save(index)
    storage:set_string("lot_" .. index, mt.serialize(states[index]))
end

local function default_house(index)
    local data = DistrictArchitecture.defaults()
    data.x, data.z = 0, 0
    data.w, data.d = index % 2 == 0 and 7 or 8, 7
    data.base, data.pitch = 1, 1
    data.partition = 0
    data.wallColor = (index - 1) % 3 + 1
    data.floorColor = 1
    return data
end

for index = 1, #lots do
    local previous = mt.deserialize(storage:get_string("lot_" .. index))
    if type(previous) == "table" then
        states[index] = previous
    else
        states[index] = {owner = "", builder = "", revision = 0}
        if index == 1 or index == 3 then
            states[index].house = default_house(index)
        end
        save(index)
    end
end

local function coords(origin, dx, dy, dz)
    return {x = origin.x + dx, y = origin.y + dy, z = origin.z + dz}
end

local function sign_pos(index)
    return coords(lots[index].origin, -1, 1, 15)
end

local function entrance(index)
    return coords(lots[index].origin, 2, 1.1, 16)
end

local function can_edit(state, name)
    return name ~= "" and (name == state.owner or (state.builder ~= "" and name == state.builder))
end

-- Every house edit is recorded before drawing. On the next load, a pending edit
-- is replayed with the old footprint so a crash cannot leave a partial resize.
local function draw(index, new_house, old_house)
    local origin = lots[index].origin
    -- Remote editors and undo may target a lot that was unloaded after a visit.
    -- prepare() has already emerged this district, so load_area reads the mapblocks from disk.
    mt.load_area(coords(origin,-1,0,-1),coords(origin,16,16,15))
    if old_house then furniture.clear(origin, old_house) end
    DistrictArchitecture.render(origin, new_house, old_house)
    if new_house then furniture.render(origin, new_house) end
end

local function update(index, new_house)
    local state = states[index]
    local old_house = state.house
    state.house = new_house
    state.pending = {old = old_house}
    state.revision = state.revision + 1
    save(index)
    draw(index, new_house, old_house)
    state.pending = nil
    save(index)
end

local function restore_lot(index)
    local state = states[index]
    if state.pending then
        draw(index, state.house, state.pending.old)
        state.pending = nil
        save(index)
    end
    if state.geometry_version ~= GEOMETRY_VERSION then
        -- Preserve the saved plan while upgrading an existing lot's facade and props.
        if state.house then draw(index, state.house, state.prepared and state.house or nil) end
        state.prepared = true
        state.geometry_version = GEOMETRY_VERSION
        save(index)
    end
    mt.set_node(sign_pos(index), {name = marker})
end

local function lot_at(pos)
    for index, lot in ipairs(lots) do
        local o = lot.origin
        if pos.x >= o.x - 1 and pos.x <= o.x + 16 and
                pos.z >= o.z - 1 and pos.z <= 6 then
            return index
        end
    end
end

local protected_before = mt.is_protected
mt.is_protected = function(pos, name)
    if protected_before(pos, name) then return true end
    if pos.x < -72 or pos.x > 62 or pos.z < -28 or pos.z > 27 then return false end
    local index = lot_at(pos)
    if not index or not can_edit(states[index], name) then return true end
    -- The editable floor plan owns this envelope. Making the editor the only
    -- writer keeps normal tools from digging up foundations or filling doorways.
    local origin = lots[index].origin
    return pos.x >= origin.x and pos.x < origin.x + 13 and
        pos.z >= origin.z and pos.z <= origin.z + 14
end

local function nearest(pos)
    local best, distance = 1, math.huge
    for index = 1, #lots do
        local p = sign_pos(index)
        local d = (p.x - pos.x)^2 + (p.z - pos.z)^2
        if d < distance then best, distance = index, d end
    end
    return best
end

local function panel(w,h)
    return ("formspec_version[6]size[%s,%s]"):format(w,h) .. ui.theme(w,h)
end
local label = ui.label
local function btn(x, y, w, key, text, primary)
    return ui.button(x, y, w, 0.72, key, text, primary)
end

local function balance(name)
    for _, state in ipairs(states) do
        if state.owner == name then return STARTING_FUNDS - LOT_PRICE end
    end
    return STARTING_FUNDS
end

local function show(player, index, message, tab)
    local name = player:get_player_name()
    local state = states[index]
    local editable = can_edit(state, name)
    local previous = sessions[name]
    tab = tab or (previous and previous.index == index and previous.tab)
        or (editable and state.house and "house" or "lot")
    sessions[name] = {index=index, revision=state.revision, tab=tab}
    local parts = {panel(10, 8.6)}
    local function add(s) parts[#parts+1] = s end
    add("style_type[label;font_size=+4]")
    add(label(0.5, 0.52, lots[index].name))
    add("style_type[label;font_size=+0]")
    add(label(0.5,1.15,"Участок " .. index .. " из " .. #lots))
    add(btn(7.25,0.35,1.05,"prev","‹"))
    add(btn(8.48,0.35,1.05,"next","›"))
    add(btn(0.48,1.59,2.88,"lot_tab","Участок",tab == "lot"))
    add(btn(3.55,1.59,2.88,"house_tab","Дом",tab == "house"))
    add(btn(6.62,1.59,2.88,"access_tab","Доступ",tab == "access"))

    local house = state.house
    if tab == "lot" then
        add(label(0.52,2.88,state.owner == "" and "Свободен для покупки" or "Владелец: " .. state.owner))
        add(label(0.52,3.57,house and ("На участке дом " .. house.w .. " × " .. house.d .. " м") or "Свободная площадка для дома"))
        add(label(0.52,4.27,"Твой баланс: " .. balance(name)))
        if state.owner == "" then
            add(btn(0.47,5.12,4.38,"claim","Купить за 3 000",true))
        elseif editable and not house then
            add(btn(0.47,5.12,4.38,"build","Построить дом",true))
        end
        add(btn(5.07,5.12,4.43,"visit","Подойти к участку"))
        if house then add(btn(5.07,6.12,4.43,"inspect","Осмотреть дом")) end
        if state.owner == name and house then add(btn(0.47,6.12,4.38,"demolish","Снести дом")) end
    elseif tab == "access" then
        add(label(0.52,2.9,"Совместное строительство"))
        if name == state.owner then
            add(label(0.52,3.58,state.builder == "" and "Сейчас строишь только ты." or "Второй строитель: " .. state.builder))
            add(label(0.52,4.44,"Имя игрока, который сейчас в районе"))
            add("field[0.5,4.88;5.42,0.75;guest;;]field_close_on_enter[guest;false]")
            add(btn(6.13,4.88,3.35,"allow","Пригласить",true))
            if state.builder ~= "" then add(btn(0.48,6.08,4.38,"revoke","Отозвать доступ")) end
        else
            add(label(0.52,3.7,state.owner == "" and "Доступ к стройке выдаёт владелец участка." or "Владелец: " .. state.owner))
            if state.builder ~= "" then add(label(0.52,4.4,"Второй строитель: " .. state.builder)) end
        end
    elseif not house then
        add(label(0.52,3.15,"На этом участке пока нет дома."))
        if editable then add(btn(0.48,4.12,4.38,"build","Построить дом",true)) end
    elseif not editable then
        add(label(0.52,3.15,"Дом " .. house.w .. " × " .. house.d .. " м"))
        add(btn(0.48,4.12,4.38,"inspect","Осмотреть дом",true))
    else
        add(label(0.52,2.77,"Размер дома: " .. house.w .. " × " .. house.d .. " м"))
        add(btn(0.48,3.15,4.38,"move_wall","План и стены",true))
        add(btn(5.08,3.15,4.42,"furnish","Мебель",true))
        local function row(y, title, minus, plus)
            add(label(0.52,y+0.36,title))
            add(btn(2.45,y,0.95,minus,"−"))
            add(btn(3.58,y,0.95,plus,"+"))
        end
        row(4.10,"Ширина","narrow","widen")
        row(5.01,"Глубина","shorten","deepen")
        add(btn(4.9,4.10,2.18,"base","Цоколь"))
        add(btn(7.3,4.10,2.2,"roof","Крыша"))
        add(btn(4.9,5.01,2.18,"wall","Фасад"))
        add(btn(7.3,5.01,2.2,"floor","Пол"))
        add(btn(0.48,5.98,3.18,"partition","Перегородка"))
        add(btn(3.84,5.98,2.74,"door","Дверь"))
        add(btn(6.76,5.98,2.74,"window","Окно"))
    end
    if tab ~= "access" and state.undo and editable then add(btn(0.48,7.39,3.0,"undo","Отменить шаг")) end
    if message then add(label(0.52,7.05,message)) end
    add(btn(6.6,7.39,2.9,"done","Готово"))
    mt.show_formspec(name,form,table.concat(parts))
end

local function in_range(n, a, b)
    return type(n) == "number" and n == math.floor(n) and n >= a and n <= b
end

local function validate(h)
    if type(h) ~= "table" or not in_range(h.w,6,12) or not in_range(h.d,5,12) or
            not in_range(h.x,0,13-h.w) or not in_range(h.z,0,12-h.d) then
        return false,"Дом вышел за границу участка."
    end
    if not in_range(h.base,1,2) or not in_range(h.pitch,1,2) or
            not in_range(h.wallColor,1,3) or not in_range(h.floorColor,1,3) or
            not in_range(h.door,1,h.w-2) or not in_range(h.window,1,h.d-2) or
            (h.partition ~= 0 and not in_range(h.partition,2,h.w-3)) then
        return false,"Проверь положение стен, двери и окна."
    end
    if h.partition == h.door then
        return false,"Перегородка перекрывает дверь. Сначала перемести вход или перегородку."
    end
    return furniture.valid(h)
end

local function commit_edit(name, index, revision, data)
    local state = states[index]
    if not can_edit(state,name) then return false,"Владелец отозвал доступ." end
    if state.revision ~= revision then return false,"Участок изменился. Открой редактор снова." end
    local ok, reason = validate(data)
    if not ok then return false, reason end
    state.undo = {house = state.house}
    update(index,data)
    return true, "Изменения сохранены."
end

local function context(player, index)
    local state = states[index]
    local name, revision = player:get_player_name(), state.revision
    return {
        index=index, origin=table.copy(lots[index].origin), house=table.copy(state.house), revision=revision,
        commit=function(data) return commit_edit(name, index, revision, data) end,
        back=function()
            local current=mt.get_player_by_name(name)
            if current then show(current,index) end
        end
    }
end

local function edit_house(player, index, fields)
    local state = states[index]
    local data = table.copy(state.house)
    if fields.narrow then data.w = math.max(6, data.w - 1)
    elseif fields.widen then data.w = math.min(12, data.w + 1)
    elseif fields.shorten then data.d = math.max(5, data.d - 1)
    elseif fields.deepen then data.d = math.min(12, data.d + 1)
    elseif fields.base then data.base = data.base == 2 and 1 or 2
    elseif fields.roof then data.pitch = data.pitch == 2 and 1 or 2
    elseif fields.wall then data.wallColor = (data.wallColor or 1) % 3 + 1
    elseif fields.floor then data.floorColor = (data.floorColor or 1) % 3 + 1
    elseif fields.door then data.door = (data.door or math.floor(data.w/2)) % (data.w-2) + 1
    elseif fields.window then data.window = (data.window or math.floor(data.d/2)) % (data.d-2) + 1
    elseif fields.partition then data.partition = (data.partition or 0) == 0 and math.floor(data.w / 2) or 0
    else return end
    if data.partition and data.partition > 0 then data.partition = math.min(data.partition,data.w-3) end
    if data.door then data.door = math.min(data.door,data.w-2) end
    if data.window then data.window = math.min(data.window,data.d-2) end
    -- Store a wrapper so undo can also represent a lot that was empty.
    local _, reason = commit_edit(player:get_player_name(),index,state.revision,data)
    show(player,index,reason)
end

local ready = false
local preparing = false
local waiting = {}

local function first_morning()
    if storage:get_string("first_morning") == "" then
        mt.set_timeofday(0.38)
        storage:set_string("first_morning","1")
    end
end

local function prepare(callback)
    if ready then callback(); return end
    waiting[#waiting+1] = callback
    if preparing then return end
    preparing = true
    local failed = false
    mt.emerge_area({x=-60,y=0,z=-16}, {x=55,y=31,z=24}, function(_, action, remaining)
        if action == mt.EMERGE_CANCELLED or action == mt.EMERGE_ERRORED then failed = true end
        if remaining ~= 0 then return end
        mt.after(0, function()
            preparing = false
            if not failed then
                for i = 1,#lots do restore_lot(i) end
                first_morning()
                ready = true
            end
            local callbacks = waiting
            waiting = {}
            for _, f in ipairs(callbacks) do f() end
        end)
    end)
end

local editor_serial = 0
local function confirm_tool_open()
    editor_serial = editor_serial + 1
    mt.log("action","[district] EDITOR " .. editor_serial)
end

local function show_when_ready(player, index)
    local name = player:get_player_name()
    prepare(function()
        local current = mt.get_player_by_name(name)
        if not current then return end
        if ready then
            show(current,index or nearest(current:get_pos()))
            confirm_tool_open()
        else mt.chat_send_player(name,"Не удалось загрузить район. Повтори /build.") end
    end)
end

local camera_form = "district:camera"
local function show_camera(player, index)
    local name = player:get_player_name()
    sessions[name] = {index=index,revision=states[index].revision}
    mt.show_formspec(name,camera_form, table.concat({
        panel(7,3.9),label(0.4,0.45,"Камера осмотра дома"),
        btn(0.35,0.85,1.45,"left","↶ 45°"), btn(1.9,0.85,1.45,"right","45° ↷"),
        btn(3.65,0.85,1.4,"inward","Ближе"), btn(5.18,0.85,1.45,"outward","Дальше"),
        btn(0.35,1.66,3.15,"roofview",camera.roof_visible(player) and "Скрыть крышу" or "Показать крышу"),
        btn(0.35,2.75,3.15,"view","Смотреть",true),
        btn(3.65,2.75,2.98,"leave","Вернуться к дому")
    }))
end

mt.register_on_player_receive_fields(function(player, formname, fields)
    if formname ~= form and formname ~= camera_form and formname ~= demolition_form then return false end
    local name = player:get_player_name()
    local session = sessions[name]
    if not session or fields.quit then return true end
    local i = session.index
    local state = states[i]
    if formname == demolition_form then
        if fields.confirm and session.demolition and state.owner == name and
                state.revision == session.revision and state.house then
            state.undo = {house=state.house}
            update(i,nil)
            show(player,i,"Дом снесён. Его можно вернуть отменой.")
        else
            show(player,i,fields.confirm and "Участок изменился. Проверь план снова." or nil)
        end
        return true
    end
    if formname == camera_form then
        if fields.view then mt.close_formspec(name,camera_form); return true end
        if fields.leave then camera.close(player); show(player,i); return true end
        if fields.left then camera.turn(player,-1) end
        if fields.right then camera.turn(player,1) end
        if fields.inward then camera.zoom(player,1) end
        if fields.outward then camera.zoom(player,-1) end
        if fields.roofview then camera.toggle_roof(player) end
        show_camera(player,i)
        return true
    end
    if fields.done then
        mt.close_formspec(name,form)
    elseif fields.lot_tab or fields.house_tab or fields.access_tab then
        show(player,i,nil,fields.lot_tab and "lot" or fields.house_tab and "house" or "access")
    elseif fields.prev or fields.next then
        show(player,(i-1 + (fields.prev and -1 or 1)) % #lots + 1)
    elseif fields.visit then
        camera.close(player)
        player:set_pos(entrance(i))
        player:set_look_horizontal(-2.75)
        camera.follow(player,-2.75)
        mt.close_formspec(name, form)
    elseif fields.inspect and state.house then
        local h = state.house
        local target = coords(lots[i].origin,(h.x or 0)+(h.w-1)/2,h.base+2,(h.z or 0)+(h.d-1)/2)
        camera.open(player,target)
        show_camera(player,i)
    elseif state.revision ~= session.revision then
        show(player,i,"Дом обновился. Повтори действие.")
    elseif fields.demolish and state.owner == name and state.house then
        session.demolition = true
        mt.show_formspec(name,demolition_form,table.concat({
            panel(8,3.3),
            label(0.4,0.54,"Снести дом на участке " .. i .. "?"),
            label(0.4,1.16,"С участка будут убраны стены, крыша, отделка и мебель."),
            btn(0.35,2.0,3.35,"cancel","Оставить дом"),
            btn(4.15,2.0,3.45,"confirm","Подтвердить снос")
        }))
    elseif fields.claim and state.owner == "" then
        for _, other in ipairs(states) do
            if other.owner == name then show(player,i,"У тебя уже есть участок."); return true end
        end
        state.owner = name
        state.revision = state.revision + 1
        save(i)
        show(player,i,"Участок оформлен.",state.house and "house" or "lot")
    elseif name == state.owner and (fields.allow or fields.revoke) then
        local guest = (fields.guest or ""):match("^%s*(.-)%s*$")
        if fields.allow and (guest == name or not mt.get_player_by_name(guest)) then
            show(player,i,"Введи имя другого игрока онлайн.")
            return true
        end
        state.builder = fields.allow and guest or ""
        state.revision = state.revision + 1
        save(i)
        show(player,i,"Права обновлены.")
    elseif can_edit(state,name) and fields.undo and state.undo then
        local previous = state.undo
        state.undo = nil
        update(i,previous.house)
        show(player,i,"Последняя правка отменена.")
    elseif can_edit(state,name) and fields.build and not state.house then
        state.undo = {}
        update(i,default_house(i))
        show(player,i,"Дом построен.","house")
    elseif can_edit(state,name) and state.house and fields.move_wall then
        wall_editor.open(player,context(player,i))
    elseif can_edit(state,name) and state.house and fields.furnish then
        furniture.open(player,context(player,i))
    elseif can_edit(state,name) and state.house then
        edit_house(player,i,fields)
    end
    return true
end)

local function open_tool(player, index)
    if not player or not player:is_player() then return end
    local session = sessions[player:get_player_name()]
    if camera.active(player) and session then
        show_camera(player,session.index)
        confirm_tool_open()
    else show_when_ready(player,index) end
end

local paths, aux_down = {}, {}
local forest_visitors, trips, arrivals = {}, {}, {}

local function enter_forest(player)
    local name = player:get_player_name()
    paths[name] = nil
    player:set_pos(district_terrain.nature_spawn())
    local view = district_terrain.nature_view
    camera.follow(player, view.yaw, view.pitch)
    forest_visitors[name] = not ready or nil
    district_wildlife.welcome()
    mt.log("action", "[district] FOREST READY")
end

local function walk_to(player, destination)
    local from = vector.round(player:get_pos())
    local distance = vector.distance(from,destination)
    if distance > 48 or distance < 0.75 then return end
    local route = mt.find_path(from,destination,6,1,2,"A*_noprefetch")
    local name = player:get_player_name()
    if route and #route > 1 then
        paths[name] = {route=route, index=2, stalled=0, last=player:get_pos(), elapsed=0, speed=0}
        return paths[name]
    else
        paths[name] = nil
    end
end

local fishing = dofile(modpath .. "/fishing.lua")
dofile(modpath .. "/garden.lua")

local function interact_plan(stack, player, target)
    if not player or not player:is_player() then return stack end
    if not target or target.type ~= "node" then return stack end
    local pos = target.under
    local node = mt.get_node(pos)
    local name = node.name
    if mt.get_item_group(name,"water") > 0 and not camera.active(player) then
        paths[player:get_player_name()] = nil
        fishing.tap(player,pos,walk_to)
    elseif name:find("district:arch_door_",1,true) == 1 then
        local def = mt.registered_nodes[name]
        if def and def.on_rightclick then def.on_rightclick(pos,node,player,stack,target) end
    elseif name == marker then
        paths[player:get_player_name()] = nil
        open_tool(player,nearest(pos))
    elseif (mt.get_item_group(name,"district_architecture") ~= 0 and
            not name:find("district:arch_floor_",1,true)) or
            name == "district:table" or name == "district:chair" then
        paths[player:get_player_name()] = nil
        open_tool(player,lot_at(pos))
    elseif not camera.active(player) then
        walk_to(player,target.above)
    end
    return stack
end

-- Let the client perform normal collision and stepping. Manual movement or
-- reaching an obstruction relinquishes control immediately.
local function follow_path(player, path, dt)
    local pos = player:get_pos()
    local goal = path.route[path.index]
    local dx,dz,distance
    while goal do
        dx,dz=goal.x-pos.x,goal.z-pos.z
        distance=math.sqrt(dx*dx+dz*dz)
        if distance>=.42 then break end
        path.index=path.index+1
        goal=path.route[path.index]
        path.stalled=0
    end
    if not goal then
        local velocity=player:get_velocity()
        player:add_velocity({x=-velocity.x,y=0,z=-velocity.z})
        return false
    end
    if vector.distance(pos,path.last)<0.035 then path.stalled = path.stalled+dt
    else path.stalled=0 end
    if path.stalled > 1.5 then return false end
    path.last=pos
    local v = player:get_velocity()
    path.elapsed=path.elapsed+dt
    local remaining=distance+(#path.route-path.index)
    local build=math.min(1,math.max(0,(path.elapsed-.28)/.85))
    local near=math.min(1,math.max(0,(remaining-1)/4))
    local desired=1.65+3.2*build*near
    path.speed=path.speed+math.max(-7*dt,math.min(6.2*dt,desired-path.speed))
    -- Limit only the distance covered this server step at a corner.
    local speed=math.min(path.speed,distance/math.max(.05,dt))
    local jump = 0
    if goal.y > pos.y+0.85 and math.abs(v.y)<0.2 then jump=4.3 end
    player:add_velocity({x=speed*dx/distance-v.x, y=jump, z=speed*dz/distance-v.z})
    return true
end

local elapsed = 0
mt.register_globalstep(function(dt)
    elapsed=elapsed+dt
    if elapsed < 0.10 then return end
    dt,elapsed=elapsed,0
    for _,player in ipairs(mt.get_connected_players()) do
        local name=player:get_player_name()
        if forest_visitors[name] then
            -- Restore buildings as the resident walks back from a forest start.
            -- Starting on the trail does not need to emerge all four lots.
            local pos = player:get_pos()
            if ready then
                forest_visitors[name] = nil
            elseif not preparing and math.abs(pos.x) < 66 and pos.z < 24 and pos.z > -24 then
                prepare(function() end)
            end
        end
        local keys=player:get_player_control()
        if keys.aux1 and not aux_down[name] then
            paths[name]=nil
            open_tool(player)
        end
        aux_down[name]=keys.aux1
        local path=paths[name]
        if path and path.cast and not (keys.up or keys.down or keys.left or keys.right or keys.jump)
                and not camera.active(player) and vector.distance(player:get_pos(),path.destination)<.85 then
            paths[name]=nil
            fishing.use(player,path.cast)
            path=nil
        end
        if path and (keys.up or keys.down or keys.left or keys.right or keys.jump or
                camera.active(player) or not follow_path(player,path,dt)) then paths[name]=nil end
    end
end)

mt.register_tool(deed,{
    description="План района",
    inventory_image="district_plan.png",
    range=48, liquids_pointable=true,
    groups={not_in_creative_inventory=1},
    on_use=interact_plan, on_place=interact_plan, on_secondary_use=interact_plan,
})

mt.register_node(marker,{
    description="План участка",
    drawtype="nodebox",
    tiles={"district_sign.png"},
    paramtype="light",
    sunlight_propagates=true,
    walkable=false,
    node_box={type="fixed",fixed={{-0.07,-0.5,-0.07,0.07,0.35,0.07},{-0.48,0.2,-0.07,0.48,0.7,0.07}}},
    groups={unbreakable=1,not_in_creative_inventory=1},
    can_dig=function() return false end,
    on_rightclick=function(pos,_,player) open_tool(player,nearest(pos)) end,
    on_punch=function(pos,_,player) open_tool(player,nearest(pos)) end
})

mt.register_chatcommand("build",{
    description="Редактор ближайшего участка",
    func=function(name)
        local player=mt.get_player_by_name(name)
        if player then open_tool(player) end
        return true
    end
})

mt.register_chatcommand("forest",{
    description="Перейти к началу лесной тропы",
    func=function(name)
        if arrivals[name] or (trips[name] and trips[name].forest) then return true end
        local ticket = {forest=true}
        trips[name] = ticket
        district_terrain.prepare_nature(function(ok)
            if trips[name] ~= ticket then return end
            trips[name] = nil
            local player = mt.get_player_by_name(name)
            if not player then return end
            if ok then enter_forest(player)
            else mt.chat_send_player(name,"Не удалось загрузить тропу. Попробуй /forest ещё раз.") end
        end)
        return true
    end
})

mt.register_chatcommand("district",{
    description="Вернуться на мост в жилом районе",
    func=function(name)
        if arrivals[name] then return true end
        local ticket = {}
        trips[name],paths[name]=ticket,nil
        prepare(function()
            if trips[name] ~= ticket then return end
            trips[name] = nil
            local player=mt.get_player_by_name(name)
            if player and ready then camera.close(player); player:set_pos(spawn); camera.follow(player,-2.18) end
        end)
        return true
    end
})

local function equip_plan(player)
    local inv = player:get_inventory()
    local slots = inv:get_list("main")
    local active = player:get_wield_index()
    if not slots or not slots[active] or slots[active]:get_name() == deed then return end
    local empty, existing
    for i, stack in ipairs(slots) do
        if stack:get_name() == deed then existing=i; break end
        if stack:is_empty() and not empty then empty=i end
    end
    local destination=existing or empty
    if not destination then return end
    slots[destination],slots[active]=slots[active],ItemStack(deed)
    inv:set_list("main",slots)
end

local survival_bars = {health=true, hunger=true, saturation=true, exhaustion=true, breath=true, armor=true}

local function district_hud(player)
    player:hud_set_flags({hotbar=false,healthbar=false,breathbar=false,
        wielditem=false,crosshair=false,minimap=false})
    -- VoxeLibre draws its own hotbar backing and crosshair on top of Luanti's HUD.
    -- The inventory module doesn't retain the backing ID; identify that one image.
    for id,element in pairs(player:hud_get_all()) do
        if type(element.text) == "string" and element.text:find("mcl_inventory_hotbar.png",1,true) == 1 then
            player:hud_remove(id)
        end
    end
    local plus = rawget(_G,"mcl_playerplus")
    if plus and plus.crosshair then plus.crosshair.set_hidden(player,"district",true) end
    local bars=rawget(_G,"vl_hudbars")
    if bars and bars.players[player:get_player_name()] then
        for id in pairs(survival_bars) do
            bars.hide(player,id)
        end
    end
    local xp=rawget(_G,"mcl_experience")
    if xp then xp.remove_hud(player) end
end

mt.register_on_mods_loaded(function()
    local bars=rawget(_G,"vl_hudbars")
    if bars then
        bars.settings.forceload_default_hudbars = false
        -- VoxeLibre requests its custom breath bar every underwater tick, and
        -- armor/hunger updates can also request a hidden bar again.
        local show_bar = bars.show
        bars.show = function(player,identifier,part)
            if survival_bars[identifier] then return bars.hide(player,identifier,part) end
            return show_bar(player,identifier,part)
        end
    end
    local xp=rawget(_G,"mcl_experience")
    if xp and xp.register_on_add_xp then
        xp.register_on_add_xp(function(player)
            local name=player:get_player_name()
            mt.after(0,function()
                local current=mt.get_player_by_name(name)
                if current then xp.remove_hud(current) end
            end)
        end,100)
    end
end)

-- Residents can swim, explore and build without survival damage. This also
-- applies while the initial map emerges, before their saved position is safe.
mt.register_on_player_hpchange(function(_, change)
    return math.max(0, change)
end, true)

mt.register_on_joinplayer(function(player)
    local name=player:get_player_name()
    local physics = rawget(_G,"playerphysics")
    local gravity = player:get_physics_override().gravity
    if physics then physics.add_physics_factor(player,"gravity","district:arrival",0)
    else player:set_physics_override({gravity=0}) end
    local solo = mt.is_singleplayer()
    local nature = solo and mt.settings:get_bool("district_start_nature",false)
    local ticket = {}
    arrivals[name] = ticket
    local function arrive(in_forest)
        if arrivals[name] ~= ticket then return end
        arrivals[name] = nil
        local current = mt.get_player_by_name(name)
        if not current then return end
        if physics then physics.remove_physics_factor(current,"gravity","district:arrival")
        else current:set_physics_override({gravity=gravity}) end
        if not (in_forest or ready) then return end
        if current:get_hp() == 0 then
            current:respawn()
            mt.close_formspec(name,"__builtin:death")
        end
        local meta = current:get_meta()
        local selected = solo and tonumber(mt.settings:get("district_start_lot")) or nil
        current:set_breath(current:get_properties().breath_max or 10)
        equip_plan(current)
        district_hud(current)
        if in_forest then
            first_morning()
            enter_forest(current)
        else
            local yaw = current:get_look_horizontal()
            if not nature and selected and lots[selected] then
                current:set_pos(entrance(selected))
                yaw = -2.75
            elseif nature or meta:get_int("district_arrived") == 0 then
                current:set_pos(spawn)
                yaw = -2.18
            end
            camera.follow(current,yaw)
        end
        meta:set_int("district_arrived",1)
        mt.log("action", "[district] READY")
        if solo and not nature and mt.settings:get_bool("district_start_building",false) then
            show(current,lots[selected] and selected or nearest(current:get_pos()))
        end
    end
    mt.after(0,function()
        if arrivals[name] ~= ticket then return end
        if nature then
            district_terrain.prepare_nature(function(ok)
                if arrivals[name] ~= ticket then return end
                if ok then arrive(true)
                else
                    mt.chat_send_player(name,"Лесная тропа не загрузилась. Возвращаемся на мост.")
                    prepare(function() arrive(false) end)
                end
            end)
        else
            prepare(function() arrive(false) end)
        end
    end)
end)

mt.register_on_respawnplayer(function(player)
    player:set_pos(spawn)
    paths[player:get_player_name()]=nil
    local name=player:get_player_name()
    mt.after(0,function()
        local current=mt.get_player_by_name(name)
        if current then equip_plan(current); district_hud(current); camera.follow(current) end
    end)
    return true
end)
mt.register_on_leaveplayer(function(player)
    local name=player:get_player_name()
    sessions[name],paths[name],aux_down[name]=nil,nil,nil
    trips[name],forest_visitors[name],arrivals[name]=nil,nil,nil
end)
