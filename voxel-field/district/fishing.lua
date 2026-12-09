local mt = minetest
local active = {}
local fishing = {}

mt.register_entity("district:river_float", {
    initial_properties = {
        visual = "sprite", textures = {"mcl_fishing_bobber.png"},
        visual_size = {x=.42, y=.42}, physical=false, pointable=false, static_save=false,
    },
})

for _, part in ipairs({"rod", "line"}) do
    mt.register_entity("district:fishing_"..part, {
        initial_properties={visual="mesh", mesh="district_fishing_"..part..".obj",
            textures={"district_tackle.png"}, physical=false,pointable=false,
            static_save=false,backface_culling=false},
    })
end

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
    if line then
        for _, key in ipairs({"thread","rod","float"}) do
            if line[key] and line[key]:get_pos() then line[key]:remove() end
        end
    end
    active[name] = nil
end

function fishing.tap(player,pos,walk_to)
    local here=player:get_pos()
    if active[player:get_player_name()] or vector.distance(here,pos)<=6 then
        fishing.use(player,pos)
        return
    end
    local banks=mt.find_nodes_in_area_under_air(vector.offset(pos,-5,-1,-5),
        vector.offset(pos,5,2,5),{"group:district_wild_ground","group:soil","group:sand","group:stone"})
    table.sort(banks,function(a,b) return vector.distance(here,a)<vector.distance(here,b) end)
    local attempts=0
    for _,bank in ipairs(banks) do
        local destination=vector.offset(bank,0,1,0)
        if vector.distance(pos,destination)<5.1 then
            local path=walk_to(player,destination)
            if path then
                path.cast,path.destination=pos,destination
                notice(player,"Идём к берегу")
                return
            end
            attempts=attempts+1
            if attempts>=4 then break end
        end
    end
    notice(player,"К этому месту трудно подойти. Выбери воду ближе к берегу.")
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
    local start=player:get_pos()
    local aim=vector.direction(start,pos)
    local yaw=math.atan2(-aim.x,aim.z)
    local hand=vector.offset(start,-.18*math.cos(yaw),1.06,-.18*math.sin(yaw))
    local rod=mt.add_entity(hand,"district:fishing_rod")
    if rod then rod:set_yaw(yaw) end
    local tip=vector.offset(hand,-1.42*math.sin(yaw),.78,1.42*math.cos(yaw))
    local thread=mt.add_entity(tip,"district:fishing_line")
    if thread then
        local delta=vector.subtract(surface,tip)
        thread:set_rotation({x=-math.atan2(delta.y,math.sqrt(delta.x^2+delta.z^2)),y=math.atan2(-delta.x,delta.z),z=0})
        thread:set_properties({visual_size={x=1,y=1,z=vector.length(delta)}})
    end
    line = {float=float,rod=rod,thread=thread,start=start,surface=surface,elapsed=0}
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

mt.register_globalstep(function(dt)
    for name, line in pairs(active) do
        local player = mt.get_player_by_name(name)
        line.elapsed=line.elapsed+dt
        if line.float:get_pos() and math.floor(line.elapsed*8)~=line.last_tick then
            line.last_tick=math.floor(line.elapsed*8)
            local y=.04*math.sin(3*line.elapsed)+(line.biting and -.13+.075*math.sin(14*line.elapsed) or 0)
            line.float:move_to(vector.offset(line.surface,0,y,0),true)
        end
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
