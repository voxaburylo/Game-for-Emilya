-- MakeHuman residents share a motion timeline across the district and the forest walk.
local resident = {}
local selected=core.settings:get("district_resident") or "resident"
if selected~="mark" and selected~="lina" and selected~="ilya" then selected="resident" end
local mesh = "district_trail_"..selected..".b3d"
local texture = "district_trail_"..selected..".png"
local idle,walk,sit,run={x=0,y=144},{x=150,y=174},{x=180,y=228},{x=234,y=250}
local swim,tread,fish,reel={x=256,y=296},{x=300,y=352},{x=360,y=422},{x=430,y=459}
resident.clips={idle=idle,walk=walk,sit=sit,run=run,swim=swim,tread=tread,fish=fish,reel=reel,equip={x=466,y=495},dig={x=502,y=569},plant={x=576,y=641}}
core.register_on_mods_loaded(function()
    if not rawget(_G, 'mcl_player') then return end
    local clips = {
        stand=idle, walk=walk, run_walk=run, run_walk_mine=run,
        sit=sit, sit_mount=sit, lay=sit, die=sit, mine=idle, walk_mine=walk,
        sneak_stand=sit, sneak_mine=sit, sneak_walk=walk, sneak_walk_mine=walk,
        swim_walk=swim, swim_walk_mine=swim, swim_stand=tread, swim_mine=tread,
        fly=idle, bow_walk=walk, bow_sneak=sit,
    }
    mcl_player.player_register_model(mesh, {
        animation_speed=24, animations=clips, textures={texture},
        visual_size={x=1,y=1,z=1},
    })
end)

function resident.apply(player)
    if rawget(_G, 'mcl_player') then
        if player:get_properties().mesh ~= mesh then
            mcl_player.player_set_model(player, mesh)
            player:set_properties({use_texture_alpha=true,backface_culling=false})
            player:set_animation(idle, 24, 0, true)
        end
        if mcl_player.player_get_skin(player) ~= texture then
            mcl_player.player_set_skin(player, texture)
        end
    else
        player:set_properties({visual='mesh', mesh=mesh, textures={texture},use_texture_alpha=true,backface_culling=false})
    end
end

return resident
