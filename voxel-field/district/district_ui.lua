-- Shared palette and touch targets for district forms.
local ui = {}
-- Column and row on the six-column construction sheet, counted from zero.
local catalog = {
    move_wall = {0,0}, build = {0,0}, partition = {1,0}, wall = {1,0},
    door = {2,0}, window = {3,0}, furnish = {0,1}, house_tab = {0,0},
    lot_tab = {2,2}, table = {4,1}
}
function ui.theme(width,height)
    return ("bgcolor[#182e38aa;both]background9[0,0;%s,%s;district_card.png;false;10]"):format(width,height)
        .. "style_type[label;textcolor=#223d40]"
        .. "style_type[button,button_exit;textcolor=#234a48;bgimg=district_control.png;bgimg_middle=8;border=false]"
        .. "style_type[button:pressed,button_exit:pressed;bgimg=district_control_pressed.png]"
        .. "style_type[field;textcolor=#192e35;bgcolor=#dee8e0;border=true]"
end
function ui.label(x,y,text)
    return ("label[%s,%s;%s]"):format(x,y,core.formspec_escape(core.colorize("#213d3e",text)))
end
function ui.button(x,y,w,h,key,text,primary)
    local style = primary and ("style[%s;textcolor=#14374b;bgimg=district_primary.png;bgimg_middle=8]"):format(key) or ""
    local control = style .. ("button[%s,%s;%s,%s;%s;%s]"):format(x,y,w,h,key,core.formspec_escape(text))
    local tile = catalog[key]
    if tile and w >= 2.7 then
        local size = math.min(0.52,h-0.12)
        local image = core.formspec_escape(("district_catalog_ui.png^[sheet:6x3:%d,%d"):format(tile[1],tile[2]))
        control = control .. ("image[%.2f,%.2f;%.2f,%.2f;%s]"):format(x+0.10,y+(h-size)/2,size,size,image)
    end
    return control
end
district_ui=ui
return ui
