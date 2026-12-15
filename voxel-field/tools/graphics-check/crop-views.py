"""Offline crop atlas and tilled soil views, using the same checks as capture.py."""
import capture

# Load the old minimal save format. The game must supply the missing relief data.
capture.SETUP += """
{
    const rows=[
        ['corn','sunflower','peas','corn','sunflower'],
        ['eggplant','tomato','pepper','tomato','cucumber'],
        ['garlic','strawberry','cabbage','zucchini','beet'],
        ['lettuce','pumpkin','carrot','watermelon','wheat'],
        [null, null, 'tomato', null, null]
    ];
    const beds=[];
    rows.forEach((row,j)=>row.forEach((crop,i)=>{
        const planted=Date.UTC(2026,5,15,12)-(j===4?24000:180000);
        beds.push({x:i-19,z:j+28,crop,planted,covered:planted});
    }));
    localStorage.setItem('riverside.walk.earth.v1',JSON.stringify({beds}));
}
"""
# The player stands just outside the rows, which all fit in the detail radius.
capture.VIEWS = {
    name: [-14, 31, 1.57, .22, .58, view]
    for name, view in {
        'patch': [-15.9, 12.55, 35.8, -17, 8.45, 30.1],
        'fruit': [-18.64, 9.43, 31.3, -17.97, 8.61, 29.06],
        'bloom': [-17.64, 9.73, 30.44, -18.03, 8.92, 28.16],
        'vines': [-17.27, 9.47, 32.68, -17.8, 8.36, 30.86],
        'earth': [-16.18, 9.42, 33.66, -17.02, 8.17, 32.16],
        'leaf': [-17.4, 9.8, 30.62, -17.64, 8.3, 30.02],
        'top': [-17, 14.35, 30.08, -17, 8.2, 30],
        'orchard': [-14.25, 9.84, 32.03, -15.74, 8.55, 30.25],
    }.items()
}

# Keep the detail camera locked while the player leaves the 10 m radius.
capture.VIEWS['sun-far'] = [-5, 31, *capture.VIEWS['fruit'][2:]]

if __name__ == '__main__':
    capture.main()
