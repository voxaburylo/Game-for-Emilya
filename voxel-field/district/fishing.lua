local mt = minetest
local active = {}
local fishing = {}

mt.register_entity("district:river_float", {
    initial_properties = {
        visual = "sprite", textures = {"mcl_fishing_bobber.png"},
        visual_size = {x=.42, y=.42}, physical=false, pointable=false, static_save=false,
    },
})

local notices = {}
local function notice(player, text, seconds)
    local name = player:get_player_name()
    local prev = notices[name]
    if prev then player:hud_remove(prev.id) end
    local msg = {id = player:hud_add({
        hud_elem_type="text", position={x=.5,y=.72}, text=text,
        number=0xffffff, alignment={x=0,y=0}, z_index=50,
    })}
    notices[name] = msg
    mt.after(seconds or 4, function()
        local current = mt.get_player_by_name(name)
        if current and notices[name] == msg then
            current:hud_remove(msg.id)
            notices[name] = nil
        end
    end)
end

local function finish(name)
    local line = active[name]
    if line and line.float:get_pos() then line.float:remove() end
    active[name] = nil
end

function fishing.use(player, pos)
    local name = player:get_player_name()
    local line = active[name]
    if line then
        finish(name)
        if line.biting and vector.distance(player:get_pos(),line.start) <= 1.5 then
            local salmon = math.random(3) == 1
            local item = salmon and "mcl_fishing:salmon_raw" or "mcl_fishing:fish_raw"
            local rest = player:get_inventory():add_item("main", item)
            if not rest:is_empty() then mt.add_item(player:get_pos(), rest) end
            notice(player, salmon and "Улов — лосось!" or "Улов — рыба!")
        else
            notice(player, "Поплавок вынут. Можно забросить ещё раз.")
        end
        return
    end
    if not pos or vector.distance(player:get_pos(),pos) > 6 then
        notice(player, "Подойди ближе к берегу и коснись воды.")
        return
    end
    local above = vector.offset(pos,0,1,0)
    if mt.get_node(above).name ~= "air" then
        notice(player, "Выбери открытую воду у берега.")
        return
    end
    local surface = vector.offset(pos,0,.52,0)
    local float = mt.add_entity(surface, "district:river_float")
    if not float then return end
    line = {float=float, start=player:get_pos()}
    active[name] = line
    notice(player, "Заброс! Следи за поплавком.", 6)
    mt.after(2.5 + math.random()*3, function()
        if active[name] ~= line then return end
        local current = mt.get_player_by_name(name)
        if not current or not float:get_pos() then finish(name); return end
        line.biting = true
        float:set_pos(vector.offset(surface,0,-.17,0))
        notice(current, "Клюёт! Коснись воды, чтобы подсечь.", 3)
        mt.after(3, function()
            if active[name] ~= line then return end
            finish(name)
            local resident = mt.get_player_by_name(name)
            if resident then notice(resident, "Рыба ушла. Можно забросить ещё раз.") end
        end)
    end)
end

mt.register_globalstep(function()
    for name, line in pairs(active) do
        local player = mt.get_player_by_name(name)
        if not player or vector.distance(line.start,player:get_pos()) > 1.5 then
            finish(name)
            if player then notice(player, "Удочка смотана.") end
        end
    end
end)
mt.register_on_leaveplayer(function(player)
    local name = player:get_player_name()
    finish(name)
    notices[name] = nil
end)
mt.register_on_dieplayer(function(player) finish(player:get_player_name()) end)
return fishing
