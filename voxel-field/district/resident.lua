-- District residents share an original rig, so walking, idle and seated poses
-- are synchronized by VoxeLibre for the local camera and visiting players.
local resident = {}
local mesh = 'district_trail_resident.b3d'
local texture = 'district_trail_resident.png'
-- The KayKit clips are baked to this timeline by district-build/forest_actors.py.
local idle, walk, sit, run = {x=0,y=144}, {x=150,y=174}, {x=180,y=228}, {x=234,y=250}
resident.clips = {idle=idle, walk=walk, sit=sit, run=run}
core.register_on_mods_loaded(function()
    if not rawget(_G, 'mcl_player') then return end
    local clips = {
        stand=idle, walk=walk, run_walk=run, run_walk_mine=run,
        sit=sit, sit_mount=sit, lay=sit, die=sit, mine=idle, walk_mine=walk,
        sneak_stand=sit, sneak_mine=sit, sneak_walk=walk, sneak_walk_mine=walk,
        swim_walk=walk, swim_walk_mine=walk, swim_stand=idle, swim_mine=idle,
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
            player:set_animation(idle, 24, 0, true)
        end
        if mcl_player.player_get_skin(player) ~= texture then
            mcl_player.player_set_skin(player, texture)
        end
    else
        player:set_properties({visual='mesh', mesh=mesh, textures={texture}})
    end
end

return resident
