-- Shared, half-metre vertices join adjacent mapblocks exactly. The terrain mesh
-- and collision sample the same four triangles so gentle grades are walkable.
local mt = minetest
local floor, abs, min, max, sqrt = math.floor, math.abs, math.min, math.max, math.sqrt
local sin, cos = math.sin, math.cos
local mod = mt.get_current_modname()
local home = mt.get_modpath(mod)
local W = {}
local function clamp(v) return min(1,max(0,v)) end
local function hash(x,z,seed)
    local v=(x*928371 + z*52213 + x*z*17 + seed*19391)%65521
    return (v*(v+31)+173)%65521
end

-- Absolute summit heights. Other mountains repeat procedurally outside the valley.
local summits = {{-42,72,43},{-59,92,47},{32,79,45},{46,105,55},{-37,130,56},
    {57,47,31},{-85,-82,52},{84,-57,49},{-73,43,38}}
local peak_cache={}
local function cone(x,z,px,pz,elevation)
    local dx,dz=x-px,z-pz
    return elevation - sqrt(dx*dx*.75+dz*dz*.68+1)
end
local function neighboring_peaks(gx,gz)
    local key=gx..':'..gz
    local result=peak_cache[key]
    if result then return result end
    result={}
    for a=gx-1,gx+1 do for b=gz-1,gz+1 do
        local px=a*86+16+hash(a,b,2)%54
        local pz=b*86+15+hash(a,b,5)%54
        if abs(px)>80 or abs(pz)>125 then
            result[#result+1]={px,pz,33+hash(a,b,9)%28}
        end
    end end
    if W.cache_size and W.cache_size>400 then peak_cache={} ; W.cache_size=0 end
    peak_cache[key]=result
    W.cache_size=(W.cache_size or 0)+1
    return result
end
function W.river(z)
    local blend=clamp((abs(z-10)-24)/40)
    local town=2.3*sin((z-10)*.058)+.9*sin((z-10)*.12)
    return town+blend*(7*sin((z-10)*.027)+2*sin((z-10)*.063))
end
local function altitude(x,z)
    local h=9.0+1.7*sin(x*.072+z*.032)+1.5*cos(z*.056-x*.022)
    if abs(x)<145 and z>-145 and z<195 then
        for _,s in ipairs(summits) do h=max(h,cone(x,z,s[1],s[2],s[3])) end
    end
    for _,s in ipairs(neighboring_peaks(floor(x/86),floor(z/86))) do
        h=max(h,cone(x,z,s[1],s[2],s[3]))
    end
    -- Low-frequency strata soften the summit cones without exceeding the walkable profile range.
    h=h+.65*sin(x*.11+z*.047)+.36*cos(z*.131-x*.065)
    local civic=max(0,abs(x)-51,-z-14,z-18)
    h=max(8-.78*civic,min(h,8+.78*civic))
    return min(h,1.8+max(0,abs(x-W.river(z))-2.4)*.91)
end
function W.vertex(x,z)
    return floor(altitude(x-.5,z-.5)*2+.5)
end

-- The fan has a centre at the mean of its corners. u/v are local coordinates [0,1].
local function sample(a,b,c,d,u,v)
    local center=(a+b+c+d)*.25
    if v<=u and v<=1-u then return a*(1-u-v)+b*(u-v)+center*2*v end
    if u>=v and u>=1-v then return b*(u-v)+c*(u+v-1)+center*2*(1-u) end
    if v>=u and v>=1-u then return c*(u+v-1)+d*(v-u)+center*2*(1-v) end
    return d*(v-u)+a*(1-u-v)+center*2*u
end
function W.surface(x,z)
    local ix,iz=floor(x+.5),floor(z+.5)
    return .5 + .5*sample(W.vertex(ix,iz),W.vertex(ix+1,iz),W.vertex(ix+1,iz+1),
        W.vertex(ix,iz+1),x-ix+.5,z-iz+.5)
end

local materials={
    meadow={"Луг","district_wild_meadow.png"}, forest={"Лесной опад","district_wild_litter.png"},
    stone={"Скалистый склон","district_wild_stone.png"}, shore={"Галечный берег","district_wild_shore.png"},
    trail={"Лесная тропа","district_wild_path.png"},
}
-- Geometry is shared. Smooth regional changes need only three broad intermediate
-- swatches; the narrow trail lip additionally has a directional alpha gradient.
for key,label in pairs({ecotone="Лесная опушка",bank="Пологий берег",scree="Каменистый луг"}) do
    for i=1,(key=="scree" and 2 or 3) do
        materials[key..i]={label,"district_wild_"..key.."_"..i..".png"}
    end
end
local fringe_rot={"","^[transformR90","^[transformR180","^[transformR270"}
for _,level in ipairs({"low","high"}) do
    for dir=0,3 do
        materials["fringe"..level..dir]={"Край тропы","district_wild_fringe_"..level..".png"..fringe_rot[dir+1]}
    end
end
local profile_ids={}
for _,tag in ipairs(dofile(home..'/wilderness_profiles.lua')) do
    local h={}
    for ch in tag:gmatch('.') do h[#h+1]=.5+tonumber(ch)*.5 end
    local shift=max(h[1],h[2],h[3],h[4])>=1.5 and 1 or 0
    for i=1,4 do h[i]=h[i]-shift end
    local boxes={}
    for v=0,2 do for u=0,2 do
        boxes[#boxes+1]={u/3-.5,-.5,v/3-.5,(u+1)/3-.5,
            max(-.49,sample(h[1],h[2],h[3],h[4],(u+.5)/3,(v+.5)/3)),(v+1)/3-.5}
    end end
    for mat,spec in pairs(materials) do
        local name=mod..':wild_surface_'..mat..'_'..tag
        mt.register_node(name,{
            description=spec[1], drawtype='mesh', mesh='district_hill_'..tag..'.obj',
            tiles={{name=spec[2],backface_culling=false}}, paramtype='light',paramtype2='facedir',
            is_ground_content=false, groups={district_wild_ground=1,not_in_creative_inventory=1},
            collision_box={type='fixed',fixed=boxes},selection_box={type='fixed',fixed=boxes},
            _district_corner_heights=h,
        })
        profile_ids[mat]=profile_ids[mat] or {}
        profile_ids[mat][tag]=name
    end
end
local ids={}
function W.resolve()
    for material,tags in pairs(profile_ids) do
        ids[material]={}
        for tag,name in pairs(tags) do ids[material][tag]=mt.get_content_id(name) end
    end
end
-- Precompute oriented shapes once. The mesh and the fixed boxes rotate together.
local oriented={}
for _,tag in ipairs(dofile(home..'/wilderness_profiles.lua')) do
    local h={}
    for ch in tag:gmatch('.') do h[#h+1]=tonumber(ch) end
    for rot=0,3 do
        local code=0
        for i=1,4 do code=code*8+h[(i-1+rot)%4+1] end
        oriented[code]={tag,rot,max(h[1],h[2],h[3],h[4])>=2 and 1 or 0}
    end
end
function W.profile(a,b,c,d,mat,edge_direction)
    local base=floor(min(a,b,c,d)/2)
    local offset=base*2
    local code=(((a-offset)*8+b-offset)*8+c-offset)*8+d-offset
    local p=assert(oriented[code],'terrain grade outside the profile library: '..a..','..b..','..c..','..d)
    if edge_direction then
        -- OBJ +U points east. The mesh turns clockwise with facedir; undo this
        -- rotation so the alpha gradient still points towards the path centre.
        mat=mat..((edge_direction+p[2])%4)
    end
    return base+p[3],ids[mat][p[1]],p[2]
end

function W.trail_x(z)
    return -13.9-2.8*sin((z-23)*.066)+1.0*sin((z-25)*.115)
end
local function path(x,z)
    if z<17 then return false end
    local t=W.trail_x(z)
    return abs(x-t)<1.25 or (z>57 and z<107 and abs(x-(t-(z-57)*.67))<1.0)
end
-- The chase camera stands ten metres behind the resident. Reserve space for
-- the camera as well as for the small clearing in front of the trailhead.
function W.entry_glade(x,z)
    return ((x+15)/9)^2+((z-34)/15)^2<1 or ((x+15)/7.5)^2+((z-44)/10)^2<1
end
local function clearing(x,z)
    return (x+16)^2+(z-39)^2<11 or (x+10)^2+(z-44)^2<11 or
        (x>=-18 and x<=-11 and z>=17 and z<=35)
end
function W.material(x,z,y,grade)
    if path(x,z) then return 'trail' end
    if y<6.5 then return 'shore' end
    if y>28+3*sin(x*.19+z*.13) or (y>16 and grade>=3 and sin(z*.19)>0.48) then return 'stone' end
    if y>10 and sin(x*.11+z*.064)+cos(z*.087-x*.049)>.15 then return 'forest' end
    return 'meadow'
end
local function smooth(low,high,value)
    local t=clamp((value-low)/(high-low))
    return t*t*(3-2*t)
end
local function trail_distance(x,z)
    if z<15 then return 999,0 end
    local line=W.trail_x(z)
    local delta=line-x
    local distance=abs(delta)
    if z>=54 and z<=110 then
        local zz=max(57,min(107,z))
        local branch=W.trail_x(zz)-(zz-57)*.67-x
        local dist=sqrt(branch*branch*.74+(z-zz)^2)
        if dist<distance then delta,distance=branch,dist end
    end
    -- The old paved riverside walk becomes an earth trail outside the avenue.
    if z<37 then
        local zz=min(34,z)
        local bank=W.river(zz)+(x<W.river(zz) and -11 or 11)-x
        local dist=sqrt(bank*bank+(z-zz)^2)
        if dist<distance then delta,distance=bank,dist end
    end
    return distance,delta>=0 and 0 or 2
end

-- Keep plant placement stable across upgrades. These continuous coverage fields
-- select only surface appearance, independently of W.material's habitat classes.
function W.ground_material(x,z,a,b,c,d)
    local y=(a+b+c+d)*.125+.5
    local distance,side=trail_distance(x,z)
    if distance<.72 then return "trail" end
    if distance<1.73 then return "fringehigh",side end
    if distance<2.74 then return "fringelow",side end
    local shore=1-smooth(5.1,8.2,y)
    if shore>=.875 then return "shore" end
    if shore>=.125 then return "bank"..floor(shore*4+.5) end
    local bedrock=smooth(23,34,y+2*sin(x*.092+z*.07))
    if bedrock>=.835 then return "stone" end
    if bedrock>=.165 then return "scree"..max(1,min(2,floor(bedrock*3+.5))) end
    local cover=smooth(-.55,.85,sin(x*.11+z*.064)+cos(z*.087-x*.049))
    cover=cover*smooth(8.2,13.5,y)*(1-smooth(23,29,y))*smooth(2.74,5.8,distance)
    if cover>=.875 then return "forest" end
    if cover>=.125 then return "ecotone"..floor(cover*4+.5) end
    return "meadow"
end
function W.decor(x,z,y,mat,old_entry)
    if mat=='trail' or y<5.1 then return end
    local gx,gz=floor(x/5),floor(z/5)
    local r=hash(gx,gz,31)
    local seed=hash(x,z,41)
    local clear=clearing(x,z) or (not old_entry and W.entry_glade(x,z))
    if not clear and mat~='shore' and y<37 and x==gx*5+r%4 and z==gz*5+floor(r/9)%4 then
        local chance=mat=='forest' and 89 or mat=='stone' and 24 or 62
        if floor(r/19)%100<chance and abs(x-W.trail_x(z))>2.8 then
            local species
            if y>22 or (r%7<3) then species=r%2==0 and 'forest_spruce' or 'forest_pine'
            else species=r%3==0 and 'forest_birch' or 'forest_oak' end
            return species,seed%4
        end
    end
    -- The bottom of a rooted mesh meets the terrain instead of hovering above it.
    local sink=(y-.5)-floor(y-.5)
    if sink>.38 then return end
    if mat=='stone' then
        if seed%13==0 then return 'wild_rock',seed%4 end
        if seed%5==0 then return 'wild_heather',seed%4 end
    elseif mat=='shore' then
        if seed%11==0 then return 'wild_rock',seed%4 end
    elseif seed%4==0 then
        if not clear and seed%17==0 then return 'wild_berry',seed%4 end
        if mat=='forest' and seed%7<4 then return 'wild_fern',seed%4 end
        if seed%11<2 then return 'wild_flowers',seed%4 end
        return 'wild_grass',seed%4
    end
end
-- Meadow turf for a cell that has no larger plant: the node name without the
-- mod prefix, its facedir and the height of its node. a..d are the cell's corner
-- heights in half-metre steps.
function W.turf(x,z,a,b,c,d,mat)
    local grade=max(a,b,c,d)-min(a,b,c,d)
    local y=(a+b+c+d)*.125+.5
    if (mat~='meadow' and mat~='forest') or grade>2 or y<6.6 then return end
    if trail_distance(x,z)<1.3 then return end
    local seed=hash(x,z,67)
    local patch=sin(x*.31+z*.17)+cos(z*.27-x*.13)
    local share=(mat=='forest' and 38 or 84)+floor(patch*9)
    if seed%100>=share then return end
    local base=floor(min(a,b,c,d)/2)
    local offset=base*2
    local p=oriented[(((a-offset)*8+b-offset)*8+c-offset)*8+d-offset]
    if not p then return end
    return 'wild_turf_'..(seed%3==0 and 'b' or 'a')..'_'..p[1],p[2],base+p[3]+1
end
return W
