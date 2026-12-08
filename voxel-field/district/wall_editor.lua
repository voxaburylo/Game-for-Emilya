-- Wall positions are grid lines. The far lines are exclusive, so a room
-- spanning 2..8 has width 6 even though terrain nodes begin at 2..7.
local editor, sessions = {}, {}
local formname = "district:wall_plan"
local caption = district_ui.label
local edges = {
    {id = "west", title = "Левая"}, {id = "east", title = "Правая"},
    {id = "north", title = "Задняя"}, {id = "south", title = "Фасад"},
    {id = "partition", title = "Перегородка"}
}

local function limits(h, edge)
    if edge == "west" then return math.max(0, h.x+h.w-12), h.x+h.w-6, h.x end
    if edge == "east" then return h.x+6, math.min(13, h.x+12), h.x+h.w end
    if edge == "north" then return math.max(0, h.z+h.d-12), h.z+h.d-5, h.z end
    if edge == "south" then return h.z+5, math.min(12, h.z+12), h.z+h.d end
    return h.x+2, h.x+h.w-3, h.x+(h.partition > 0 and h.partition or math.floor(h.w/2))
end

local function proposed(session)
    local h = table.copy(session.context.house)
    local edge = session.edge
    local lo, hi, current = limits(h, edge)
    local delta = math.max(lo, math.min(hi, session.position)) - current
    local dx, dz = 0, 0
    if edge == "west" then
        dx = delta
        h.x, h.w = h.x+dx, h.w-dx
        h.door = h.door-dx
        if h.partition > 0 then h.partition = h.partition-dx end
    elseif edge == "east" then h.w = h.w+delta
    elseif edge == "north" then
        dz = delta
        h.z, h.d = h.z+dz, h.d-dz
        h.window = h.window-dz
    elseif edge == "south" then h.d = h.d+delta
    else h.partition = current+delta-h.x end
    for _, piece in pairs(h.furniture or {}) do
        piece.x, piece.z = piece.x-dx, piece.z-dz
    end
    return h
end

local function draw(player, s)
    local h = proposed(s)
    local out = {"formspec_version[6]size[10.6,8.1]" .. district_ui.theme(10.6,8.1),
        caption(0.4,0.45,"План этажа  ·  " .. h.w .. " × " .. h.d .. " м")}
    local unit, left, top = 0.39, 0.48, 1.05
    local function rect(x,z,w,d,color)
        out[#out+1] = ("box[%.3f,%.3f;%.3f,%.3f;%s]"):format(left+x*unit,top+z*unit,w*unit,d*unit,color)
    end
    rect(0,0,13,12,"#a8bbaa")
    rect(h.x,h.z,h.w,h.d,"#d7b78a")
    local lines = {
        west={h.x,h.z,.20,h.d}, east={h.x+h.w-.2,h.z,.2,h.d},
        north={h.x,h.z,h.w,.2}, south={h.x,h.z+h.d-.2,h.w,.2}
    }
    if h.partition > 0 then lines.partition={h.x+h.partition,h.z,.18,h.d} end
    for id, line in pairs(lines) do
        rect(line[1],line[2],line[3],line[4],id == s.edge and "#ffb052" or "#392f29")
    end
    rect(h.x+h.door,h.z+h.d-.2,1,.2,"#72ae87")
    rect(h.x+h.w-.2,h.z+h.window,.2,1,"#89cbd7")
    for _,piece in pairs(h.furniture or {}) do rect(h.x+piece.x+.1,h.z+piece.z+.1,.8,.8,"#88654c") end
    for i,edge in ipairs(edges) do
        local y=0.9+(i-1)*0.78
        local label=(edge.id == s.edge and "●  " or "") .. edge.title
        out[#out+1]=("button[6.12,%.2f;4.08,0.72;%s;%s]"):format(y,edge.id,label)
    end
    local lo, hi = limits(s.context.house,s.edge)
    out[#out+1] = caption(0.48,6.12,"Положение стены на сетке")
    out[#out+1] = ("scrollbaroptions[min=%d;max=%d;smallstep=1;largestep=1;thumbsize=1]"):format(lo,hi)
    out[#out+1] = ("scrollbar[0.48,6.45;5.1,0.58;horizontal;position;%d]"):format(s.position)
    out[#out+1] = "button[6.12,5.14;4.08,0.82;preview;Обновить план]"
    out[#out+1] = "button[6.12,6.48;4.08,0.82;apply;Применить]"
    out[#out+1] = "button[0.48,7.18;2.8,0.67;back;Назад]"
    if s.message then out[#out+1]=caption(3.35,7.53,s.message) end
    core.show_formspec(player:get_player_name(),formname,table.concat(out))
end

function editor.open(player,context)
    local session = {context=context, edge="east"}
    local _,_,pos = limits(context.house,session.edge)
    session.position = pos
    sessions[player:get_player_name()] = session
    draw(player,session)
end

core.register_on_player_receive_fields(function(player, form, fields)
    if form ~= formname then return end
    local name = player:get_player_name()
    local s = sessions[name]
    if not s then return true end
    if fields.quit or fields.back then
        sessions[name]=nil
        if fields.back then s.context.back() end
        return true
    end
    if fields.position then
        local event = core.explode_scrollbar_event(fields.position)
        if event.type ~= "INV" then
            local lo,hi=limits(s.context.house,s.edge)
            s.position=math.max(lo,math.min(hi,event.value))
        end
    end
    for _,edge in ipairs(edges) do
        if fields[edge.id] then
            s.edge=edge.id
            local _,_,pos=limits(s.context.house,s.edge)
            s.position, s.message=pos,nil
            draw(player,s)
            return true
        end
    end
    if fields.apply then
        local ok,reason=s.context.commit(proposed(s))
        if ok then
            sessions[name]=nil
            s.context.back()
        else
            s.message=reason or "Изменение недоступно"
            draw(player,s)
        end
    elseif fields.preview then draw(player,s) end
    return true
end)
core.register_on_leaveplayer(function(player) sessions[player:get_player_name()]=nil end)
return editor
