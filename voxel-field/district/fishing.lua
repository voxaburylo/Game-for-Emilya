local mt = minetest
local grips=dofile(mt.get_modpath("district").."/resident_grips.lua")
local active = {}
local fishing = {}
local poses = {}
district_angling_pose = poses
local varieties = {
    perch={label="Окунь",image="mcl_fishing_fish_raw.png"},
    trout={label="Форель",image="mcl_fishing_salmon_raw.png"},
}
for id, fish in pairs(varieties) do
    mt.register_craftitem("district:"..id,{description=fish.label,inventory_image=fish.image})
end
mt.register_entity("district:landed_fish",{
    initial_properties={visual="wielditem",wield_item="district:perch",visual_size={x=.24,y=.24},
        physical=false,pointable=false,static_save=false},
})
mt.register_entity("district:catch_caption",{
    initial_properties={visual="sprite",textures={"blank.png"},visual_size={x=.01,y=.01},
        physical=false,pointable=false,static_save=false,nametag_bgcolor=false},
    on_step=function(self,dt)
        local player=self.owner and mt.get_player_by_name(self.owner)
        if not player then self.object:remove();return end
        self.age=(self.age or 0)+dt
        if self.age>1.65 then self.object:remove();return end
        self.object:set_pos(vector.offset(player:get_pos(),0,1.98+self.age*.23,0))
        local alpha=math.floor(255*math.max(0,math.min(1,self.age/.15,(1.65-self.age)/.5)))
        if alpha~=self.alpha then
            self.object:set_properties({nametag_color={r=255,g=255,b=255,a=alpha}})
            self.alpha=alpha
        end
    end,
})
local function caption(player,text)
    local obj=mt.add_entity(vector.offset(player:get_pos(),0,2,0),"district:catch_caption")
    if obj then
        obj:get_luaentity().owner=player:get_player_name()
        obj:set_properties({nametag=text,nametag_color={r=255,g=255,b=255,a=1}})
    end
end

mt.register_entity("district:river_float", {
    initial_properties = {
        visual = "sprite", textures = {"mcl_fishing_bobber.png"},
        visual_size = {x=.12, y=.12}, physical=false, pointable=false, static_save=false,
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
    notices[name]=nil
    if not text then return end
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
        for _, key in ipairs({"thread","rod","float","fish"}) do
            if line[key] and line[key]:get_pos() then line[key]:remove() end
        end
    end
    active[name] = nil
    poses[name] = nil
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

-- Sample the wrist markers baked alongside each native animation.
local function tackle_pose(line,player,phase)
    local track=line.landing and line.grip.reel or line.elapsed<1.2 and line.grip.equip or line.grip.fish
    local frame=math.max(0,math.min(1,phase))*(#track-1)
    local index=math.min(#track-1,math.floor(frame)+1)
    local a,b,t=track[index],track[index+1],frame-index+1
    local function sample(i)return a[i]+(b[i]-a[i])*t end
    local yaw=player:get_look_horizontal()
    local c,n=math.cos(yaw),math.sin(yaw)
    local hand=vector.offset(player:get_pos(),c*sample(1)-n*sample(3),sample(2),n*sample(1)+c*sample(3))
    local direction=vector.normalize({x=c*sample(4)-n*sample(6),y=sample(5),z=n*sample(4)+c*sample(6)})
    if line.rod then
        line.rod:move_to(hand,true)
        -- The authored OBJ points up .50 rad when its rotation is zero.
        line.rod:set_rotation({x=.50-math.asin(direction.y),y=math.atan2(-direction.x,direction.z),z=0})
    end
    return hand,vector.add(hand,vector.multiply(direction,1.62))
end

local function set_line(thread,tip,pos)
    if not thread then return end
    local d=vector.subtract(pos,tip)
    thread:set_pos(tip)
    thread:set_rotation({x=-math.atan2(d.y,math.sqrt(d.x*d.x+d.z*d.z)),y=math.atan2(-d.x,d.z),z=0})
    thread:set_properties({visual_size={x=1,y=1,z=vector.length(d)}})
end

function fishing.use(player, pos)
    local name = player:get_player_name()
    local line = active[name]
    if line then
        if line.landing then return end
        if line.biting and vector.distance(player:get_pos(),line.start)<=1.5 then
            local id=math.random(3)==1 and "trout" or "perch"
            local item="district:"..id
            local rest=player:get_inventory():add_item("main",item)
            if not rest:is_empty() then mt.add_item(player:get_pos(),rest) end
            line.landing,line.label=0,varieties[id].label.." +1"
            line.fish=mt.add_entity(line.surface,"district:landed_fish")
            if line.fish then line.fish:set_properties({wield_item=item}) end
            poses[name]="reel"
            player:set_animation({x=430,y=459},24,.12,false)
            notice(player,nil)
        else
            finish(name)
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
    player:set_look_horizontal(yaw)
    local skin=player:get_properties().mesh:match("district_trail_(%w+)%.b3d") or "resident"
    line={float=float,start=start,surface=surface,elapsed=0,yaw=yaw,grip=grips[skin] or grips.resident}
    line.rod=mt.add_entity(start,"district:fishing_rod")
    local _,tip=tackle_pose(line,player,.30)
    line.thread=mt.add_entity(tip,"district:fishing_line")
    set_line(line.thread,tip,surface)
    if line.thread then line.thread:set_properties({is_visible=false}) end
    float:set_properties({is_visible=false})
    poses[name]="equip"
    player:set_animation({x=466,y=495},24,.18,false)
    active[name] = line
    notice(player, "Заброс! Следи за поплавком.", 6)
    mt.after(3.7 + math.random()*3, function()
        if active[name] ~= line then return end
        local current = mt.get_player_by_name(name)
        if not current or not float:get_pos() then finish(name); return end
        line.biting = true
        float:set_pos(vector.offset(surface,0,-.045,0))
        notice(current, "Клюёт! Коснись воды, чтобы подсечь.", 3)
        mt.after(3, function()
            if active[name] ~= line or line.landing then return end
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
        if not player or (not line.landing and vector.distance(line.start,player:get_pos())>1.5) then
            finish(name)
            if player then notice(player,"Удочка смотана.") end
        elseif line.landing then
            line.landing=line.landing+dt
            local t=math.min(1,line.landing/1.2)
            local travel=t*t*(3-2*t)
            local hand,tip=tackle_pose(line,player,t)
            local endpos=vector.offset(hand,0,.35,0)
            local pos=vector.add(line.surface,vector.multiply(vector.subtract(endpos,line.surface),travel))
            pos.y=pos.y+.52*math.sin(math.pi*travel)
            if line.float:get_pos() then line.float:move_to(pos,true) end
            if line.fish then
                line.fish:move_to(vector.offset(pos,0,-.14,0),true)
                line.fish:set_rotation({x=0,y=line.yaw+math.sin(t*32)*.45,z=.4})
            end
            set_line(line.thread,tip,pos)
            if t==1 then
                if player then caption(player,line.label) end
                finish(name)
            end
        elseif line.elapsed<1.2 then
            tackle_pose(line,player,math.max(.30,line.elapsed/1.2))
        elseif line.float:get_pos() and math.floor(line.elapsed*8)~=line.last_tick then
            if poses[name]=="equip" then
                poses[name]="fish";player:set_animation({x=360,y=422},24,.18,true)
                if line.thread then line.thread:set_properties({is_visible=true}) end
                line.float:set_properties({is_visible=true})
            end
            line.last_tick=math.floor(line.elapsed*8)
            local y=.025*math.sin(3*line.elapsed)+(line.biting and -.04+.03*math.sin(14*line.elapsed) or 0)
            local pos=vector.offset(line.surface,0,y,0)
            line.float:move_to(pos,true)
            local _,tip=tackle_pose(line,player,(line.elapsed*24/62)%1)
            set_line(line.thread,tip,pos)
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
