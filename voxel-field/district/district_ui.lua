-- Shared palette and touch targets for district forms.
local ui = {}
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
    local style = primary and ("style[%s;textcolor=#ffffff;bgimg=district_primary.png;bgimg_middle=8]"):format(key) or ""
    return style .. ("button[%s,%s;%s,%s;%s;%s]"):format(x,y,w,h,key,core.formspec_escape(text))
end
district_ui=ui
return ui
