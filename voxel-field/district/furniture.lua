-- Coordinates are floor cells measured from the house's rear-left corner.
-- Each item occupies one cell; facing is a clockwise quarter-turn (0..3).
local furniture = {}
local types = {table = "Стол", chair = "Стул"}
local timber = "[fill:16x16:#975f3d"
local oak = "[fill:16x16:#b88656"
local moss = "[fill:16x16:#718579"

local function register_item(kind, textures, boxes)
    core.register_node("district:" .. kind, {
        description = types[kind],
        drawtype = "nodebox",
        tiles = textures,
        paramtype = "light",
        paramtype2 = "facedir",
        sunlight_propagates = true,
        node_box = {type = "fixed", fixed = boxes},
        collision_box = {type = "fixed", fixed = boxes},
        groups = {not_in_creative_inventory = 1},
        diggable = false,
        drop = "",
    })
end

local table_boxes = {{-0.46, 0.16, -0.42, 0.46, 0.24, 0.42}}
local chair_boxes = {
    {-0.30, -0.09, -0.30, 0.30, 0.00, 0.30},
    {-0.28, 0.06, 0.24, 0.28, 0.35, 0.32},
    {-0.28, -0.02, 0.24, -0.22, 0.12, 0.32},
    {0.22, -0.02, 0.24, 0.28, 0.12, 0.32},
}
for _, xsign in ipairs({-1, 1}) do
    for _, zsign in ipairs({-1, 1}) do
        local x, z = xsign * 0.37, zsign * 0.33
        table_boxes[#table_boxes+1] = {x-0.035, -0.5, z-0.035, x+0.035, 0.16, z+0.035}
        x, z = xsign * 0.24, zsign * 0.23
        chair_boxes[#chair_boxes+1] = {x-0.032, -0.5, z-0.032, x+0.032, -0.09, z+0.032}
    end
end
register_item("table", {oak, timber, timber, timber, timber, timber}, table_boxes)
register_item("chair", {moss, timber, oak, oak, oak, oak}, chair_boxes)

local function integer(value)
    return type(value) == "number" and value == math.floor(value) and math.abs(value) < math.huge
end

function furniture.valid(plan)
    local occupied = {}
    for kind, cell in pairs(plan.furniture or {}) do
        local title = types[kind]
        if not title or type(cell) ~= "table" or not integer(cell.x) or not integer(cell.z)
                or not integer(cell.facing or 0) or (cell.facing or 0) < 0 or (cell.facing or 0) > 3 then
            return false, "Некорректное положение мебели."
        end
        if cell.x < 1 or cell.x > plan.w - 2 or cell.z < 1 or cell.z > plan.d - 2 then
            return false, title .. " окажется за стеной. Сначала переставьте предмет."
        end
        if cell.x == plan.partition then
            return false, title .. " мешает перегородке. Выберите другую клетку."
        end
        if cell.x == plan.door and cell.z == plan.d - 2 then
            return false, "Сохраните свободным проход от входной двери."
        end
        local key = cell.x .. "/" .. cell.z
        if occupied[key] then
            return false, "Эту клетку уже занимает мебель."
        end
        occupied[key] = true
    end
    return true
end

function furniture.place(plan, kind, x, z, facing)
    if not types[kind] then return false, "Неизвестный предмет." end
    local items = plan.furniture or {}
    local previous = items[kind]
    items[kind] = {x = x, z = z, facing = facing or 0}
    local before = plan.furniture
    plan.furniture = items
    local ok, reason = furniture.valid(plan)
    if not ok then
        items[kind] = previous
        plan.furniture = before
    end
    return ok, reason
end

function furniture.remove(plan, kind)
    if not types[kind] or not (plan.furniture and plan.furniture[kind]) then
        return false, "Этот предмет ещё не установлен."
    end
    plan.furniture[kind] = nil
    return true
end

local function node_pos(origin, plan, cell)
    return {
        x = origin.x + (plan.x or 0) + cell.x,
        y = origin.y + plan.base + 1,
        z = origin.z + (plan.z or 0) + cell.z,
    }
end

function furniture.clear(origin, plan)
    for kind, cell in pairs(plan.furniture or {}) do
        local pos = node_pos(origin, plan, cell)
        if core.get_node(pos).name == "district:" .. kind then
            core.remove_node(pos)
        end
    end
end

function furniture.render(origin, plan)
    for kind, cell in pairs(plan.furniture or {}) do
        core.set_node(node_pos(origin, plan, cell), {name = "district:" .. kind, param2 = cell.facing or 0})
    end
end

local sessions = {}
local formname = "district:furniture"

local function select_item(view, kind)
    view.kind = kind
    local cell = (view.context.house.furniture or {})[kind]
    view.x = cell and cell.x
    view.z = cell and cell.z
    view.facing = cell and cell.facing or 0
end

local label = district_ui.label

local function show(player, view, message)
    local plan = view.context.house
    local cols, rows = plan.w - 2, plan.d - 2
    local size = math.min(1, 5.5 / cols, 5.1 / rows)
    local parts = {
        "formspec_version[4]size[9.6,7.4]",
        district_ui.theme(9.6,7.4),
        label(0.35, 0.45, "Мебель · план пола"),
        label(0.35, 0.96, "Выберите предмет и клетку"),
        district_ui.button(6.15,1.2,3.05,0.62,"table","Стол",view.kind == "table"),
        "button[6.15,1.93;3.05,0.62;chair;Стул]",
        label(6.2, 2.91, types[view.kind]),
        string.format("button[6.15,3.28;3.05,0.62;turn;Поворот · %d°]", view.facing * 90),
        "button[6.15,4.15;3.05,0.7;save;Поставить]",
        "button[6.15,4.97;3.05,0.62;remove;Убрать]",
        "button[6.15,5.80;3.05,0.62;back;К дому]",
    }
    local items = plan.furniture or {}
    for z = 1, rows do
        for x = 1, cols do
            local id = "cell_" .. x .. "_" .. z
            local color, mark = "#ddc8a5", ""
            if x == plan.partition or (x == plan.door and z == rows) then
                color, mark = "#444c4e", x == plan.partition and "┃" or "↧"
            end
            for kind, cell in pairs(items) do
                if cell.x == x and cell.z == z then
                    color, mark = "#586c71", (kind == "table" and "■" or "●")
                end
            end
            if view.x == x and view.z == z then
                color, mark = "#386d50", "+"
            end
            parts[#parts+1] = "style[" .. id .. ";bgimg=;border=false;bgcolor=" .. color .. ";textcolor=#193b34]"
            parts[#parts+1] = string.format("button[%.2f,%.2f;%.2f,%.2f;%s;%s]",
                    0.35 + (x - 1) * size, 1.4 + (z - 1) * size, size, size, id, mark)
        end
    end
    local caption = message or "■ Стол     ● Стул     ↧ Вход"
    parts[#parts+1] = label(0.35, 6.98, caption)
    core.show_formspec(player:get_player_name(), formname, table.concat(parts))
end

function furniture.open(player, context)
    local view = {context = context}
    sessions[player:get_player_name()] = view
    select_item(view, "table")
    show(player, view)
end

core.register_on_player_receive_fields(function(player, name, fields)
    if name ~= formname then return end
    local player_name = player:get_player_name()
    local view = sessions[player_name]
    if not view then return true end
    if fields.quit or fields.back then
        sessions[player_name] = nil
        if fields.back then view.context.back() end
        return true
    end
    for key in pairs(fields) do
        local x, z = key:match("^cell_(%d+)_(%d+)$")
        if x then
            view.x, view.z = tonumber(x), tonumber(z)
            break
        end
    end
    if fields.table or fields.chair then
        select_item(view, fields.table and "table" or "chair")
    elseif fields.turn then
        view.facing = (view.facing + 1) % 4
    elseif fields.save or fields.remove then
        local plan = table.copy(view.context.house)
        local ok, reason
        if fields.remove then
            ok, reason = furniture.remove(plan, view.kind)
        elseif view.x and view.z then
            ok, reason = furniture.place(plan, view.kind, view.x, view.z, view.facing)
        else
            ok, reason = false, "Выберите клетку на плане."
        end
        if ok then ok, reason = view.context.commit(plan) end
        if ok then
            sessions[player_name] = nil
            view.context.back()
        else
            show(player, view, reason or "Не удалось сохранить.")
        end
        return true
    end
    show(player, view)
    return true
end)

core.register_on_leaveplayer(function(player)
    sessions[player:get_player_name()] = nil
end)

return furniture
