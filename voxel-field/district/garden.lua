-- In the full game, using a shovel on the woodland turf prepares a VoxeLibre seedbed.
local mt=core
local tracks=dofile(mt.get_modpath("district").."/resident_grips.lua")
local active={}
mt.register_entity("district:working_spade",{
    initial_properties={visual="mesh",mesh="district_garden_spade.obj",textures={"district_garden_spade.png"},
        physical=false,pointable=false,static_save=false,backface_culling=false},
})
local function clear(name)
    local job=active[name]
    if not job then return end
    if job.prop:get_pos() then job.prop:remove() end
    if district_angling_pose[name]=="dig" then district_angling_pose[name]=nil end
    active[name]=nil
end
local function permitted(p,name)
    return not mt.is_protected(p,name) and not mt.is_protected(vector.offset(p,0,1,0),name)
end
local function can_till(p)
    local node=mt.get_node(p).name
    return (node:match("^district:wild_surface_grass_") or node:match("^district:wild_surface_meadow_")
        or node=="district:grass" or node=="district:meadow") and mt.get_node(vector.offset(p,0,1,0)).name=="air"
end
local function begin(player,p)
    local name=player:get_player_name()
    if active[name] or district_angling_pose[name] or not permitted(p,name) then return end
    local start=player:get_pos()
    if vector.distance(start,p)>2 then return end
    local delta=vector.subtract(p,start)
    local yaw=math.atan2(-delta.x,delta.z)
    local prop=mt.add_entity(start,"district:working_spade")
    if not prop then return end
    player:set_look_horizontal(yaw)
    local id=player:get_properties().mesh:match("district_trail_(%w+)%.b3d") or "resident"
    active[name]={prop=prop,p=vector.new(p),start=start,track=(tracks[id] or tracks.resident).dig,t=0}
    district_angling_pose[name]="dig"
    player:set_animation({x=502,y=569},24,.15,false)
end
mt.register_on_mods_loaded(function()
    if not mt.registered_nodes["mcl_farming:soil"] then return end
    for id,def in pairs(mt.registered_tools) do
        if mt.get_item_group(id,"shovel")>0 then
            local previous=def.on_place
            mt.override_item(id,{on_place=function(stack,player,target)
                if player and player:is_player() and target.type=="node" and can_till(target.under) then
                    begin(player,target.under)
                    return stack
                end
                if previous then return previous(stack,player,target) end
                return mt.item_place(stack,player,target)
            end})
        end
    end
end)
mt.register_globalstep(function(dt)
    for name,job in pairs(active) do
        local player=mt.get_player_by_name(name)
        if not player or vector.distance(player:get_pos(),job.start)>.45 or
            mt.get_item_group(player:get_wielded_item():get_name(),"shovel")==0 or not permitted(job.p,name) then
            clear(name)
        else
            local before=job.t
            job.t=math.min(1,job.t+dt/2.8)
            local frame=math.max(.20,math.min(.92,job.t))*(#job.track-1)
            local i=math.floor(frame)+1
            local a,b=job.track[i],job.track[i+1]
            local function sample(k)return a[k]+(b[k]-a[k])*(frame-i+1) end
            local yaw=player:get_look_horizontal()
            local c,s=math.cos(yaw),math.sin(yaw)
            local function v(k)return {x=c*sample(k)-s*sample(k+2),y=sample(k+1),z=s*sample(k)+c*sample(k+2)} end
            local up=vector.normalize(v(4))
            local forward=vector.normalize(vector.cross(v(7),up))
            job.prop:move_to(vector.add(job.start,v(1)),true)
            job.prop:set_rotation(vector.dir_to_rotation(forward,up))
            if before<.58 and job.t>=.58 and can_till(job.p) then
                mt.set_node(job.p,{name="mcl_farming:soil"})
                local at=vector.offset(job.p,0,.47,0)
                mt.add_particlespawner({amount=5,time=.16,minpos=at,maxpos=at,minvel={x=-.9,y=1,z=-.4},
                    maxvel={x=.4,y=2.2,z=.6},minacc={x=0,y=-9.8,z=0},maxacc={x=0,y=-9.8,z=0},
                    minexptime=.4,maxexptime=1,minsize=.8,maxsize=1.7,collisiondetection=true,texture="default_dirt.png"})
            end
            if job.t==1 then clear(name) end
        end
    end
end)
mt.register_on_leaveplayer(function(player)clear(player:get_player_name())end)
mt.register_on_dieplayer(function(player)clear(player:get_player_name())end)

-- Preserve VoxeLibre's placement and inventory rules by calling the seed's own
-- handler once, at release. A player who moves away before then keeps the seed.
local planting={}
local function finish_plant(name)
    planting[name]=nil
    if district_angling_pose[name]=="plant" then district_angling_pose[name]=nil end
end
mt.register_on_mods_loaded(function()
    for _,id in ipairs({"mcl_farming:wheat_seeds","mcl_farming:carrot","mcl_farming:potato"}) do
        local def=mt.registered_items[id]
        local place=def and def.on_place
        if place then
            mt.override_item(id,{on_place=function(stack,player,target)
                if not player or not player:is_player() or not target or target.type~="node" then
                    return place(stack,player,target)
                end
                local p=target.under
                local node=mt.get_node(p).name
                if (node~="mcl_farming:soil" and node~="mcl_farming:soil_wet") or
                        target.above.y~=p.y+1 or mt.get_node(target.above).name~="air" or
                        vector.distance(player:get_pos(),p)>2 then return place(stack,player,target) end
                local name=player:get_player_name()
                if district_angling_pose[name] or not permitted(p,name) then return stack end
                local start=player:get_pos()
                player:set_look_horizontal(math.atan2(start.x-p.x,p.z-start.z))
                planting[name]={elapsed=0,start=start,id=stack:get_name(),slot=player:get_wield_index(),
                    target={type="node",under=vector.new(p),above=vector.new(target.above)},place=place}
                district_angling_pose[name]="plant"
                player:set_animation({x=576,y=641},24,.15,false)
                return stack
            end})
        end
    end
end)
mt.register_globalstep(function(dt)
    for name,job in pairs(planting) do
        local player=mt.get_player_by_name(name)
        if not player or vector.distance(player:get_pos(),job.start)>.45 or not permitted(job.target.under,name) then
            finish_plant(name)
        else
            job.elapsed=job.elapsed+dt
            if not job.released then
                local stack=player:get_wielded_item()
                if stack:get_name()~=job.id or player:get_wield_index()~=job.slot then
                    finish_plant(name)
                elseif job.elapsed>=1.35 then
                    local node=mt.get_node(job.target.under).name
                    if (node=="mcl_farming:soil" or node=="mcl_farming:soil_wet") and mt.get_node(job.target.above).name=="air" then
                        local result=job.place(stack,player,job.target)
                        player:set_wielded_item(result or stack)
                    end
                    job.released=true
                end
            elseif job.elapsed>=2.7 then finish_plant(name) end
        end
    end
end)
mt.register_on_leaveplayer(function(player)finish_plant(player:get_player_name())end)
mt.register_on_dieplayer(function(player)finish_plant(player:get_player_name())end)
