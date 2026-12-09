-- Bake the mobile forest from the same terrain and planting functions as Luanti.
local root = "voxel-field/district"
minetest = {get_current_modname=function() return "district" end,
    get_modpath=function() return root end, register_node=function() end}
local w = dofile(root.."/wilderness.lua")
local file = assert(io.open("voxel-field/walk/valley.json","w"))
local heights,plants,path = {},{},{}
local firstX,firstZ,width,depth=-75,19,111,100
for z=firstZ,firstZ+depth-1 do
    path[#path+1]=string.format("%.3f", w.trail_x(z))
    for x=firstX,firstX+width-1 do
        heights[#heights+1]=w.vertex(x,z)
        local a,b,c,d=w.vertex(x,z),w.vertex(x+1,z),w.vertex(x+1,z+1),w.vertex(x,z+1)
        local y=(a+b+c+d)*.125+.5
        local species,turn=w.decor(x,z,y,w.material(x,z,y,math.max(a,b,c,d)-math.min(a,b,c,d)))
        if species then plants[#plants+1]=string.format('[%d,%d,"%s",%d]',x,z,species,turn) end
    end
end
file:write(string.format('{"x":%d,"z":%d,"width":%d,"depth":%d,"heights":[%s],"plants":[%s],"trail":[%s]}',
    firstX,firstZ,width,depth,table.concat(heights,","),table.concat(plants,","),table.concat(path,",")))
file:close()
