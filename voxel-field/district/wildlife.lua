-- Woodland wildlife uses surveyed ground heights, the actual loaded map and small home ranges.
-- Habitats have stable coordinates. Animals only exist while someone can see the area.
local mt = core
local wildlife = {}
district_wildlife = wildlife
local alive, observers = {}, {}
local cap = 10
local species={
    husky={label="Хаски", box={-.18,0,-.45,.18,.66,.45}, speed=1.05,dash=3.2,stride=.94,gallop=1.55,
           fear=0,range=7,rest=3,turn=3.8,space=1.5,browse=.22},
    horse={label="Конь", box={-.38,0,-.85,.38,1.75,.85}, speed=1.32,dash=4.7,stride=1.9,gallop=3.05,
           fear=2.7,range=9,rest=8,turn=1.8,space=2.8,browse=.86},
    deer={label="Лесной олень", box={-.27,0,-.56,.27,1.43,.59}, speed=1.02,dash=3.65,stride=1.28,gallop=2.4,
          fear=6,range=8,rest=6,turn=2.9,space=2.25,browse=.7},
    stag={label="Рогатый олень", box={-.31,0,-.7,.31,1.9,.7}, speed=1.1,dash=4.15,stride=1.58,gallop=2.65,
          fear=7,range=10,rest=6,turn=2.4,space=2.6,browse=.67},
    fox={label="Рыжая лиса", box={-.15,0,-.34,.15,.57,.39}, speed=.86,dash=2.95,stride=.75,gallop=1.42,
         fear=5,range=9,rest=2.4,turn=3.9,space=1.5,browse=.45},
    wolf={label="Серый волк", box={-.22,0,-.62,.22,.86,.62}, speed=1.27,dash=3.9,stride=1.2,gallop=2.05,
          fear=8,range=12,rest=2.8,turn=2.7,space=2.5,browse=.15},
}
local glade = {
    {id="glade/husky",species="husky",x=-10,z=38,heading=.8,seed=7531},
    {id="glade/horse",species="horse",x=-26,z=31,heading=-.4,seed=5141},
    {id="glade/stag",species="stag",x=-17,z=93,heading=1.6,seed=983},
    {id="glade/wolf",species="wolf",x=-60,z=95,heading=2.2,seed=2579},
    {id="glade/deer",species="deer",x=-33,z=60,heading=-1.24,seed=14329},
    {id="glade/doe",species="deer",x=-39,z=63,heading=.62,seed=7113},
    {id="glade/fox",species="fox",x=17,z=66,heading=1.12,seed=9619},
    {id="glade/vixen",species="fox",x=-65,z=39,heading=-1.3,seed=6219},
}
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
    rate=math.max(.1,math.floor(rate*5+.5)/5)
    if self.clip==clip then
        if self.rate~=rate then self.object:set_animation_frame_speed(rate) end
    else
        self.object:set_animation(clips[clip],rate,.22,true)
    end
    self.clip,self.rate=clip,rate
end

local function random_unit(self)
    self.seed=(self.seed*16807)%2147483647
    return self.seed/2147483647
end

local function rest(self,delay)
    self.speed=0
    self.goal=nil
    local spec=species[self.home.species]
    self.timer=delay or spec.rest*(.65+1.1*random_unit(self))
    play(self,random_unit(self)<spec.browse and "browse" or "idle",24)
end

local function spaced(self,x,z,goals)
    local radius=species[self.home.species].space
    for _,other in pairs(alive) do
        if self~=other then
            local p=other.object:get_pos()
            local r=(radius+species[other.home.species].space)*.5
            if p and squared(x-p.x,z-p.z)<r*r then return false end
            local g=goals and other.goal
            if g and squared(x-g.x,z-g.z)<(r+.6)^2 then return false end
        end
    end
    return true
end

local function route(self,pos,x,z,d)
    if not spaced(self,x,z,true) then return false end
    local n=math.ceil(d/.85)
    local last=pos.y-.025
    for i=1,n do
        local px,pz=pos.x+(x-pos.x)*i/n,pos.z+(z-pos.z)*i/n
        local y=ground(px,pz)
        if not y or math.abs(y-last)>d/n+.08 or not spaced(self,px,pz,false) then return false end
        last=y
    end
    return true
end

local function plan(self,pos,viewer,alarmed)
    local h=self.home
    local spec=species[h.species]
    local home_dist=squared(h.x-pos.x,h.z-pos.z)
    for i=1,8 do
        local angle=random_unit(self)*math.pi*2
        local d=1.8+random_unit(self)*3.8
        if alarmed then
            angle=math.atan2(pos.z-viewer.z,pos.x-viewer.x)+(random_unit(self)-.5)*1.8
            d=4.5+random_unit(self)*3.5
        elseif home_dist>(spec.range*.8)^2 then
            angle=math.atan2(h.z-pos.z,h.x-pos.x)+(random_unit(self)-.5)*1.5
        elseif h.species=="husky" and viewer and i<=3 and squared(viewer.x-h.x,viewer.z-h.z)<100 then
            local dist=math.sqrt(squared(viewer.x-pos.x,viewer.z-pos.z))
            if dist>4 then
                angle=math.atan2(viewer.z-pos.z,viewer.x-pos.x)+(random_unit(self)-.5)*.45
                d=math.min(4,dist-2.8)
            end
        end
        local x,z=pos.x+math.cos(angle)*d,pos.z+math.sin(angle)*d
        if (alarmed or home_dist>spec.range^2 or squared(x-h.x,z-h.z)<=spec.range^2) and route(self,pos,x,z,d) then
            self.goal={x=x,z=z}
            self.travel=alarmed and "run" or "walk"
            self.stride=alarmed and spec.dash or spec.speed
            return
        end
    end
    rest(self,1+random_unit(self))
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
    local threat=distance<spec.fear^2 and viewer
    if self.startle==0 and (self.home.species=="deer" or self.home.species=="stag") then
        for _,other in pairs(alive) do
            local p=other.home.species=="wolf" and other.object:get_pos()
            if p and squared(pos.x-p.x,pos.z-p.z)<81 then threat=p;break end
        end
    end
    if self.startle==0 and threat then
        self.startle=5.5
        plan(self,pos,threat,true)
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
    self.yaw=self.yaw+math.max(-dt*spec.turn,math.min(dt*spec.turn,turn))
    local desired=math.min(self.stride, math.sqrt(4*length))*math.max(0,math.cos(turn))
    self.speed=(self.speed or 0)+(desired-(self.speed or 0))*(1-math.exp(-6*dt))
    local step=math.min(length,self.speed*dt)
    local x,z=pos.x-math.sin(self.yaw)*step,pos.z+math.cos(self.yaw)*step
    local y=ground(x,z)
    if not y or not spaced(self,x,z,false) or math.abs(y+.025-pos.y)>.16+step*.86 then rest(self);return end
    local cadence=self.travel=="run" and 16/spec.gallop or 24/spec.stride
    play(self,self.travel,self.speed*cadence)
    self.object:set_yaw(self.yaw)
    self.object:move_to({x=x,y=y+.025,z=z},true)
end

for key,spec in pairs(species) do
    mt.register_entity("district:wildlife_"..key,{
        initial_properties={
            visual="mesh",mesh="district_trail_"..key..".b3d",
            textures={"district_trail_"..key..".png"}, visual_size={x=1,y=1,z=1},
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
            self.elapsed,self.startle,self.timer=0,1.8,1.2+random_unit(self)*7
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
    if viewer and squared(viewer.x-h.x,viewer.z-h.z)>48^2 then return end
    if not spaced({home=h},h.x,h.z,true) then return end
    local y=ground(h.x,h.z)
    if not y then return end
    if viewer and squared(viewer.x-h.x,viewer.z-h.z)+(viewer.y-y)^2>48^2 then return end
    mt.add_entity({x=h.x,y=y+.025,z=h.z},"district:wildlife_"..h.species,mt.serialize(h))
end

function wildlife.welcome()
    refresh_observers()
    for _,viewer in ipairs(observers) do
        for _,h in ipairs(glade) do populate(h,viewer) end
    end
end

local wild_species={"fox","deer","wolf","stag","deer","horse"}
local function cell_habitat(cx,cz)
    -- A small integer hash keeps habitats stable across save/reload and between clients.
    local seed=((cx*7193+cz*4613)%2147483647*48271+11497)%2147483647
    if seed%4==0 then return end
    local x,z=cx*40+8+seed%25,cz*40+8+math.floor(seed/43)%25
    if town(x,z) then return end
    for _,h in ipairs(glade) do if squared(x-h.x,z-h.z)<18^2 then return end end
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
        for _,h in ipairs(glade) do populate(h,player) end
        if count()>=cap then break end
        local cx,cz=math.floor(player.x/40),math.floor(player.z/40)
        for gx=cx-1,cx+1 do for gz=cz-1,cz+1 do
            local h=cell_habitat(gx,gz)
            if h and squared(h.x-player.x,h.z-player.z)<29^2 then populate(h,player) end
        end end
    end
end)
return wildlife
