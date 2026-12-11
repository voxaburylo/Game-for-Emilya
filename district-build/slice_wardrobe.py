"""Build mobile picker sheets and wrap the supplied illustrations for the head meshes."""
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage

root = Path(__file__).resolve().parent
out = root.parent / 'voxel-field/ui/wardrobe'
out.mkdir(exist_ok=True)
def cells(name, cols, rows, top=0, bottom=720, bounds=None):
    sheet = Image.open(root/'ui-sources'/(name+'.jpg')).convert('RGB').resize((1280,720))
    result=[]
    for row in range(rows):
        for col in range(cols):
            xs=bounds if bounds else np.linspace(0,1280,cols+1)
            box=(round(xs[col]),round(top+(bottom-top)*row/rows),round(xs[col+1]),round(top+(bottom-top)*(row+1)/rows))
            rgb=np.array(sheet.crop(box),dtype=float)
            dist=255-rgb.min(axis=2)
            alpha=np.clip((dist-6)/34,0,1)
            solid=ndimage.binary_fill_holes(dist>42)
            alpha=np.maximum(alpha,solid)
            color=np.clip(255-(255-rgb)/np.maximum(.001,alpha[:,:,None]),0,255)
            img=Image.fromarray(np.uint8(np.dstack((color,alpha*255))))
            result.append(img.crop(img.getbbox()))
    return result
def atlas(name, items, cols, w=120, h=92):
    sheet=Image.new('RGBA',(cols*w,((len(items)+cols-1)//cols)*h))
    for i,item in enumerate(items):
        tile=item.copy();tile.thumbnail((w-4,h-4),Image.Resampling.LANCZOS)
        sheet.alpha_composite(tile,(i%cols*w+(w-tile.width)//2,i//cols*h+(h-tile.height)//2))
    sheet.save(out/(name+'.webp'),quality=88,method=6)
def mouth_art(item):
    rgb=np.array(item.resize((120,72),Image.Resampling.LANCZOS))
    y,x=np.mgrid[-1:1:72j,-1:1:120j]
    # Keep the mouth interior and softly feather the surrounding skin into the resident.
    dist=np.sqrt((x/.82)**2+(y/.53)**2)
    rgb[:,:,3]=(rgb[:,:,3]*np.clip((1.05-dist)/.3,0,1)).astype('uint8')
    return Image.fromarray(rgb)
def wrap(item, views=None, hair=False, curls=False):
    # Sample strips around the circumference. The mapped texture stays attached
    # to the head as it turns. Avoid empty holes in the original sticker.
    a=np.linspace(-np.pi,np.pi,160)[None,:]
    v=np.linspace(0,1,112)[:,None]
    def fabric_pixels(img):
        p=np.asarray(img)
        # The sticker alpha includes enclosed white holes and pale anti-aliased outlines.
        # Extend interior pigment under those areas before making an opaque surface map.
        mask=(p[:,:,3]>245)&(p[:,:,:3].min(axis=2)<(194 if hair else 225))
        inside=ndimage.binary_erosion(mask,iterations=2)
        if not inside.any(): inside=mask
        if not inside.any():return p[:,:,:3]
        ix=ndimage.distance_transform_edt(~inside,return_distances=False,return_indices=True)
        return p[ix[0],ix[1],:3]
    def sample(img,angle):
        rgb=fabric_pixels(img)
        xx=np.clip((.5+.46*np.sin(a-angle))* (img.width-1),0,img.width-1).astype(int)
        yy=((.04+v*.77)*(img.height-1)).astype(int)
        if curls:
            # Tile actual locks from the crown. The empty space under the fringe is the face.
            xx=((.21+.55*np.abs((3*a/np.pi+.11*np.sin(7*v))%2-1))*(img.width-1)).astype(int)
            yy=((.10+.35*np.abs((3.2*v+.06*np.sin(3*a))%2-1))*(img.height-1)).astype(int)
        return rgb[yy,xx]
    if views:
        angles=[0,np.pi/4,np.pi/2,np.pi,-np.pi/2,-np.pi/4]
        imgs=[views[0],views[1],views[2],views[3],views[2].transpose(Image.Transpose.FLIP_LEFT_RIGHT),views[1].transpose(Image.Transpose.FLIP_LEFT_RIGHT)]
        weights=[np.maximum(0,np.cos(a-ang))**12 for ang in angles]
        colors=sum(sample(im,ang)*w[:,:,None] for im,ang,w in zip(imgs,angles,weights))/sum(weights)[:,:,None]
        crown=np.asarray(Image.fromarray(fabric_pixels(views[4])).resize((160,112)))
        blend=np.clip((.18-v)/.18,0,1)[:,:,None]*.45
        colors=colors*(1-blend)+crown*blend
    else: colors=sample(item,0)
    return Image.fromarray(np.uint8(colors))
def wrap_atlas(name,items,views=None):
    atlas_img=Image.new('RGB',(6*160,((len(items)+5)//6)*112))
    for i,item in enumerate(items):atlas_img.paste(wrap(item,(views or {}).get(i),hair=name=='hair',curls=name=='hair' and i in (2,20,27)),(i%6*160,i//6*112))
    atlas_img.save(out/(name+'-wrap.webp'),quality=86,method=6)
hair=cells('hair-a',6,3)+cells('hair-b',6,3)
hats=cells('hats',6,3)
cap=cells('cap-views',5,1,180,535,[0,245,525,827,1036,1280])
knit=cells('knit-views',5,1,190,540,[0,255,520,777,1018,1280])
hats[0],hats[1]=cap[0],knit[0]
def five(name,edges):
    return cells(name,5,1,185,520,edges)
extra=[five(name,edges) for name,edges in [
    ('reverse-cap',[0,236,508,805,1035,1280]),('ribbon-hat',[0,260,517,769,1018,1280]),
    ('cat-band',[0,302,565,700,980,1280]),('pink-beret',[0,261,516,763,1014,1280]),
    ('brown-frames',[0,248,520,773,1020,1280]),('sport-visor',[0,250,512,766,1017,1280])]]
hats.extend(row[0] for row in extra[:4])
frames=cells('glasses',6,2,125,590)+[row[0] for row in extra[4:]]
atlas('turnaround',[img for row in [cap,knit,*extra] for img in row],5,126,90)
for name,items,cols in [('hair',hair,6),('hat',hats,6),('ears',cells('ears',5,3),5),('nose',cells('noses',6,3),6),('glasses',frames,6),('lips',cells('mouths',6,3),6),('expression',cells('expressions',7,4),7)]:
    atlas(name,items,cols)
    if name in ('lips','expression'):
        sheet=Image.new('RGBA',(cols*120,len(items)//cols*72))
        for i,item in enumerate(items):sheet.paste(mouth_art(item),(i%cols*120,i//cols*72))
        sheet.save(out/(name+'-paint.webp'),quality=92,method=6)
wrap_atlas('hair',hair)
wrap_atlas('hat',hats,{0:cap,1:knit,**dict(enumerate(extra[:4],18))})
