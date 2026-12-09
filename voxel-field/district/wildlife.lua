-- Woodland wildlife uses surveyed ground heights, the actual loaded map and small home ranges.
-- Habitats have stable coordinates. Animals only exist while someone can see the area.
local mt = core
local wildlife = {}
district_wildlife = wildlife
local alive, observers = {}, {}
local cap = 10
local species = {
    deer = {label="Лесной олень", speed=1.18, dash=3.35, fear=4.1, range=6.0, walk_rate=21, run_rate=20,
            box={-.27,0,-.56,.27,1.57,.59}},
    fox = {label="Рыжая лиса", speed=.87, dash=2.95, fear=3.2, range=5.0, walk_rate=32, run_rate=32,
           box={-.15,0,-.34,.15,.67,.39}},
}
local meadow_species = {
    horse={label="Конь", speed=1.5, dash=4.8, fear=2.6, range=8, box={-.38,0,-.85,.38,1.75,.85}},
    wolf={label="Серый волк", speed=1.3, dash=3.5, fear=4.7, range=7, box={-.22,0,-.62,.22,.86,.62}},
    husky={label="Хаски", speed=1.1, dash=3, fear=1.6, range=5, box={-.18,0,-.45,.18,.66,.45}},
    stag={label="Рогатый олень", speed=1.3, dash=4.1, fear=4.5, range=7, box={-.31,0,-.7,.31,1.9,.7}},
}
for key, spec in pairs(meadow_species) do
    spec.walk_rate, spec.run_rate = 24, 24
    spec.model = "district_trail_" .. key
    species[key] = spec
end
local glade = {
    {id="glade/husky", species="husky", x=-9,z=38,heading=.8, seed=7531},
    {id="glade/horse", species="horse", x=-11,z=47,heading=-.4, seed=5141},
    {id="glade/stag", species="stag", x=-17,z=53,heading=1.6, seed=983},
    {id="glade/wolf", species="wolf", x=-26,z=64,heading=2.2, seed=2579},
    {id="glade/deer", species="deer", x=-16, z=39, heading=-1.24, seed=14329},
    {id="glade/fox", species="fox", x=-10, z=44, heading=1.12, seed=9619},
}
-- Frame ranges authored by tools/make_wildlife.py.
local clips = {idle={x=0,y=96}, walk={x=100,y=124}, browse={x=130,y=274}, run={x=280,y=296}}

local function town(x,z)
    return x >= -59 and x <= 59 and z >= -17 and z <= 21
end

local function solid_ground(name)
    return mt.get_item_group(name,"district_wild_ground") > 0
end

local function blocking(name)
    if name == "air" then return false end
    local def = mt.registered_nodes[name]
    return not def or name == "ignore" or def.walkable ~= false or
        (def.liquidtype and def.liquidtype ~= "none")
end

local function ground(x,z)
    if town(x,z) then return end
    local height = district_terrain.wild_surface(x,z)
    if not height then return end
    local nx,nz = math.floor(x+.5),math.floor(z+.5)
    local middle = math.floor(height+.5)
    -- A mesh cell can span two node heights on a slope. Walk only if its ground
    -- is really present: a survey alone cannot account for excavations or water.
    for y=middle+1,middle-2,-1 do
        local node = mt.get_node_or_nil({x=nx,y=y,z=nz})
        if not node or node.name == "ignore" then return end
        if solid_ground(node.name) then
            -- Skirt profiles can be anchored above or below their visible top.
            -- Their surveyed surface is the foot height; ordinary old nodes use their real top.
            local smooth = node.name:find("district:wild_surface_",1,true) == 1
            local surface = smooth and height or y+.5
            if math.abs(surface-height)>1.0 then return end
            local overhead = mt.get_node_or_nil({x=nx,y=y+1,z=nz})
            local headroom = mt.get_node_or_nil({x=nx,y=y+2,z=nz})
            if not overhead or not headroom or blocking(overhead.name) or blocking(headroom.name) then return end
            return surface
        elseif blocking(node.name) then
            return
        end
    end
end

local function squared(x,z)
    return x*x+z*z
end

local function refresh_observers()
    observers = {}
    for _,player in ipairs(mt.get_connected_players()) do
        local p = player:get_pos()
        if p then observers[#observers+1]=p end
    end
end

local function nearest_observer(pos)
    local closest, best
    for _,p in ipairs(observers) do
        local d = squared(p.x-pos.x,p.z-pos.z) + (p.y-pos.y)^2
        if not best or d<best then closest,best=p,d end
    end
    return closest, best or math.huge
end

local function play(self, clip, rate)
    if self.clip==clip and self.rate==rate then return end
    self.object:set_animation(clips[clip],rate,self.clip==clip and 0 or .22,true)
    self.clip,self.rate=clip,rate
end

local function random_unit(self)
    self.seed=(self.seed*16807)%2147483647
    return self.seed/2147483647
end

local function rest(self,delay)
    self.speed=0
    self.goal=nil
    self.timer=delay or (3+random_unit(self)*5)
    play(self,random_unit(self)<.5 and "browse" or "idle",24)
end

local function plan(self,pos,viewer,alarmed)
    local spec=species[self.home.species]
    local angle
    if alarmed then
        angle=math.atan2(pos.z-viewer.z,pos.x-viewer.x)+(random_unit(self)-.5)*.65
    else
        angle=random_unit(self)*2*math.pi
    end
    local distance=alarmed and 3.2 or (1.8+random_unit(self)*2.4)
    local x,z = pos.x+math.cos(angle)*distance,pos.z+math.sin(angle)*distance
    if squared(x-self.home.x,z-self.home.z)>spec.range^2 then
        angle=math.atan2(self.home.z-pos.z,self.home.x-pos.x)+(random_unit(self)-.5)*1.0
        x,z=pos.x+math.cos(angle)*distance,pos.z+math.sin(angle)*distance
    end
    local next_y=ground(x,z)
    if not next_y or math.abs(next_y-pos.y)>distance*.75 then rest(self,1.2);return end
    self.goal={x=x,z=z}
    self.stride=alarmed and spec.dash or spec.speed
    -- Rates match each animal's stride, so that hooves do not slide.
    if alarmed then play(self,"run",spec.run_rate) else play(self,"walk",spec.walk_rate) end
end

local function simulate(self,dt)
    self.elapsed=self.elapsed+dt
    if self.elapsed<.085 then return end
    dt=math.min(self.elapsed,.20)
    self.elapsed=0
    local pos=self.object:get_pos()
    local viewer,distance=nearest_observer(pos)
    if distance>52^2 then return end
    local spec=species[self.home.species]
    self.startle=math.max(0,self.startle-dt)
    if self.startle==0 and distance<spec.fear^2 then
        self.startle=5.5
        plan(self,pos,viewer,true)
    end
    if not self.goal then
        self.timer=self.timer-dt
        if self.timer<=0 then plan(self,pos,viewer,false) end
    end
    if not self.goal then return end
    local dx,dz=self.goal.x-pos.x,self.goal.z-pos.z
    local length=math.sqrt(squared(dx,dz))
    if length<.12 then rest(self); return end
    local target=math.atan2(-dx,dz)
    local turn=(target-self.yaw+math.pi)%(2*math.pi)-math.pi
    self.yaw=self.yaw+math.max(-dt*3.7,math.min(dt*3.7,turn))
    local desired=math.min(self.stride, math.sqrt(7*length))*math.max(0,math.cos(turn))
    self.speed=(self.speed or 0)+(desired-(self.speed or 0))*(1-math.exp(-6*dt))
    local step=math.min(length,self.speed*dt)
    local x,z=pos.x-math.sin(self.yaw)*step,pos.z+math.cos(self.yaw)*step
    local y=ground(x,z)
    if not y or math.abs(y+.025-pos.y)>.16+step*.86 then rest(self);return end
    self.object:set_yaw(self.yaw)
    self.object:move_to({x=x,y=y+.025,z=z},true)
end

for key,spec in pairs(species) do
    mt.register_entity("district:wildlife_"..key,{
        initial_properties={
            visual="mesh",mesh=(spec.model or "district_wildlife_"..key)..".b3d",
            textures={(spec.model or "district_wildlife_fur")..".png"}, visual_size={x=1,y=1,z=1},
            physical=false,pointable=false,collide_with_objects=false,
            collisionbox=spec.box,static_save=false,backface_culling=true,
            makes_footstep_sound=false,
        },
        on_activate=function(self, data)
            local h=data and mt.deserialize(data)
            if type(h)~="table" or not species[h.species] or not h.id or alive[h.id] then
                self.object:remove();return
            end
            self.home,self.yaw,self.seed=h,h.heading,h.seed
            self.elapsed,self.startle,self.timer=0,1.8,5.0
            alive[h.id]=self
            self.object:set_armor_groups({immortal=1})
            self.object:set_yaw(self.yaw)
            play(self,"idle",24)
        end,
        on_step=function(self,dt) if self.home then simulate(self,dt) end end,
        on_deactivate=function(self)
            if self.home and alive[self.home.id]==self then alive[self.home.id]=nil end
        end,
    })
end

local function count()
    local n=0
    for _ in pairs(alive) do n=n+1 end
    return n
end

local function populate(h,viewer)
    if alive[h.id] or count()>=cap then return end
    local y=ground(h.x,h.z)
    if not y then return end
    if viewer and squared(viewer.x-h.x,viewer.z-h.z)+(viewer.y-y)^2>48^2 then return end
    mt.add_entity({x=h.x,y=y+.025,z=h.z},"district:wildlife_"..h.species,mt.serialize(h))
end

function wildlife.welcome()
    refresh_observers()
    for _,h in ipairs(glade) do populate(h) end
end

local wild_species={"fox","deer","wolf","stag","deer","horse"}
local function cell_habitat(cx,cz)
    -- A small integer hash keeps habitats stable across save/reload and between clients.
    local seed=((cx*7193+cz*4613)%2147483647*48271+11497)%2147483647
    if seed%4==0 then return end
    local x,z=cx*40+8+seed%25,cz*40+8+math.floor(seed/43)%25
    if town(x,z) or squared(x+13,z-41)<21^2 then return end
    return {id=cx.."/"..cz,x=x,z=z,seed=seed+1,
        species=wild_species[1+math.floor(seed/7)%#wild_species],
        heading=2*math.pi*(seed%32)/32}
end

local elapsed=0
mt.register_globalstep(function(dt)
    elapsed=elapsed+dt
    if elapsed<2.2 then return end
    elapsed=0
    refresh_observers()
    for _,animal in pairs(alive) do
        local pos=animal.object:get_pos()
        if pos then
            local _,distance=nearest_observer(pos)
            if distance>56^2 then animal.object:remove() end
        end
    end
    for _,player in ipairs(observers) do
        if squared(player.x+13,player.z-41)<40^2 then
            for _,h in ipairs(glade) do populate(h,player) end
        end
        if count()>=cap then break end
        local cx,cz=math.floor(player.x/40),math.floor(player.z/40)
        for gx=cx-1,cx+1 do for gz=cz-1,cz+1 do
            local h=cell_habitat(gx,gz)
            if h and squared(h.x-player.x,h.z-player.z)<29^2 then populate(h,player) end
        end end
    end
end)
return wildlife
