"""Build the equipment library in Blender. Dimensions are illustrative."""
import bpy,bmesh,math
from mathutils import Vector, Matrix
from math import sin,cos,pi
from pathlib import Path
output=Path(__file__).resolve().parents[1]/"web"/"equipment.glb"
bpy.ops.wm.read_factory_settings(use_empty=True)
def paint(name,color,metal=.18):
    m=bpy.data.materials.new(name)
    m.diffuse_color=tuple((int(color[i:i+2],16)/255)**2.2 for i in [0,2,4])+(1,)
    m.roughness=.46;m.metallic=metal
    m.use_nodes=True
    node=m.node_tree.nodes.get("Principled BSDF")
    node.inputs["Base Color"].default_value=m.diffuse_color
    node.inputs["Metallic"].default_value=metal
    node.inputs["Roughness"].default_value=.46
    return m
mats=[paint(*a) for a in [('Safety ochre','d66a1c',.37),('Graphite','26313b'),('Piston','b2bfc7',.76),('Gear steel','526473',.63),('Oxide red','984423',.48),('Warning','ffe48b'),('Rubber','131b21'),('Teal','5ddac9'),('Porcelain','dfddd0')]]
def vec(p):return Vector((p[0],-p[2],p[1]))
def start():
    global bm
    bm=bmesh.new()
def place(verts,c,M):
    for v in verts:
        v.co=M@v.co
        for f in v.link_faces:f.material_index=c
def box(x,y,z,w,h,d,c,a=0):
    v=bmesh.ops.create_cube(bm,size=1)['verts']
    place(v,c,Matrix.Translation(vec((x,y,z)))@Matrix.Rotation(-a,4,'Y')@Matrix.Diagonal((w,d,h,1)))
def rod(a,b,r,c,n=12,r2=None):
    A=vec(a);B=vec(b);D=B-A
    v=bmesh.ops.create_cone(bm,cap_ends=True,segments=n,radius1=r,radius2=r if r2 is None else r2,depth=D.length)['verts']
    place(v,c,Matrix.Translation((A+B)*.5)@D.to_track_quat('Z','Y').to_matrix().to_4x4())
def disk(x,y,z,r,d,c,n=24):
    rod((x,y,z-d/2),(x,y,z+d/2),r,c,n)
def bolts(x,y,z,r,n=8):
    for i in range(n):
        a=i*2*pi/n;disk(x+r*cos(a),y+r*sin(a),z,.029,.038,2,6)
def finish(name,loc=(0,0,0),bevel=.012):
    me=bpy.data.meshes.new(name)
    for m in mats:me.materials.append(m)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.normal_update();bm.to_mesh(me);bm.free()
    o=bpy.data.objects.new(name,me);bpy.context.collection.objects.link(o);o.location=vec(loc)
    if bevel:
        mod=o.modifiers.new('Machined edges','BEVEL');mod.width=bevel;mod.segments=2;mod.limit_method='ANGLE';mod.angle_limit=.62;mod.use_clamp_overlap=False
    return o
def hose(points,r=.02,mat=6):
    for a,b in zip(points,points[1:]):
        rod(a,b,r,mat,8)

def ring(z,r0,r1,depth,mat,turn=0,advance=0,sides=48,phase=0):
    # Closed annular section or helicoidal flight, along the drum shaft.
    rows=[]
    for i in range(sides+int(bool(turn))):
        u=i/sides
        a=phase+u*(turn or 2*pi)
        row=[]
        for r,d in [(r0,0),(r1,0),(r1,depth),(r0,depth)]:
            row.append(bm.verts.new(vec((r*cos(a),r*sin(a),z+d+u*advance))))
        rows.append(row)
    for a,b in zip(rows,rows[1:]+([] if turn else rows[:1])):
        for k in range(4):
            face=bm.faces.new([a[k-1],a[k],b[k],b[k-1]])
            face.material_index=mat
    if turn:
        for row in (rows[0],rows[-1]):bm.faces.new(row).material_index=mat

start()
box(0,.5,1.99,4.5,.21,.99,1)
for i in range(5):
    x=(i-2)*.86
    box(x,.966,1.97,.837,.788,1.02,0)
    box(x,1,2.496,.7,.55,.035,1)
    box(x,1,2.52,.645,.49,.025,0 if i!=2 else 3)
    for s in [-1,1]:
        for t in [-1,1]:disk(x+.269*s,1+t*.18,2.55,.024,.027,2,6)
    for k in range(6):box(x+(k-2.5)*.108,1.372,1.97,.054,.036,.81,1)
    if i%2:
        for k in range(5):box(x,1+(k-2)*.069,2.546,.39,.033,.025,6)
    else:
        disk(x,1,2.559,.182,.05,1);disk(x,1,2.59,.139,.025,3);bolts(x,1,2.62,.11,6)
for s in [-1,1]:
    x=s*1.42;h=1.07+s*.34
    box(x,.38,2,.75,.15,1.12,3)
    for i in range(5):box(x+.12*(i-2),.485,2.51,.062,.13,.025,5,-.42)
    disk(s*2.01,1,2.26,.446,.67,0);disk(s*2.01,1,2.617,.33,.063,1)
    disk(s*2.01,1,2.66,.24,.055,3);bolts(s*2.01,1,2.712,.191)
    box(s*2.625,(1+h)/2,2.18,1.3,.53,.56,0,math.atan2((h-1)*s,1.25))
    disk(s*3.2,h,2.1,.365,.62,0);disk(s*3.2,h,2.44,.24,.08,1);bolts(s*3.2,h,2.49,.157)
    rod((s*1.87,.55,2.37),(s*2.54,h-.28,2.37),.09,1)
    rod((s*2.54,h-.28,2.37),(s*3,h-.18,2.37),.06,2)
    for k in range(3):
        pts=[(s*(.13+j*.109),1.49+.12*sin(j*.36)+k*.058,1.8+k*.09) for j in range(18)]
        for a,b in zip(pts,pts[1:]):rod(a,b,.032,6,7)
    box(s*.61,1.32,2.526,.3,.118,.085,1);box(s*.61,1.32,2.58,.25,.074,.033,5)
# Service covers, inspection ports, louvers and hose clamps.
for j in range(-2,3):
    x=.86*j
    box(x,.956,1.45,.754,.636,.046,6)
    box(x,.956,1.419,.719,.6,.037,0)
    for a in (-1,1):
        for b in (-1,1):
            disk(x+a*.295,.956+b*.232,1.39,.034,.032,1,12)
            disk(x+a*.295,.956+b*.232,1.367,.022,.025,2,6)
    if j%2:
        disk(x,.97,1.382,.222,.048,1,32)
        disk(x,.97,1.35,.172,.04,3,32)
        disk(x,.97,1.318,.091,.032,1,16)
        bolts(x,.97,1.324,.137,8)
    else:
        box(x,.965,1.387,.45,.344,.032,6)
        for k in range(5):box(x,.838+k*.063,1.356,.435,.03,.036,3)
    box(x,.627,1.433,.46,.048,.056,1)
    for k in range(4):box(x-.16+k*.105,.627,1.4,.054,.048,.016,5,.32)
    for z in (1.63,2.28):
        box(x,1.413,z,.082,.047,.26,3)
        for t in (-.092,.092):rod((x,1.437,z+t),(x,1.466,z+t),.026,2,6)
for sign in (-1,1):
    disk(sign*2.12,1,1.651,.324,.19,0)
    disk(sign*2.12,1,1.532,.254,.055,1)
    bolts(sign*2.12,1,1.484,.18)
    # Coupling at the exposed end of each ranging arm.
    for r,z,d,c in [(.296,1.792,.067,3),(.21,1.735,.08,1),(.126,1.668,.094,2),(.084,1.604,.064,1)]:
        disk(sign*3.2,1.07+sign*.34,z,r,d,c,24)
    bolts(sign*3.2,1.07+sign*.34,1.737,.252,10)
    for i in range(3):
        hose([(sign*(1.62+j*.111),1.35+.27*sin(pi*j/9)+.052*i+.12*sign*j/9,1.79+.062*i) for j in range(10)],.026)
finish('Shearer',bevel=.006)
for s in [-1,1]:
    start()
    disk(0,0,0,.307,1.02,4,48)
    for z in (-.52,.454):ring(z,.26,.505,.059,4)
    for r,z,d,c in [(.293,-.51,.045,1),(.223,-.54,.046,3),(.166,-.57,.034,1),(.106,-.59,.027,2)]:
        disk(0,0,z,r,d,c,36)
    ring(-.596,.225,.243,.064,2)
    bolts(0,0,-.577,.191,10)
    for i in range(10):
        a=i*2*pi/10
        box(.381*cos(a),.381*sin(a),-.53,.212,.054,.068,4,a)
    for i in range(3):
        phase=i*2*pi/3
        ring(-.476,.298,.519,.05,4,s*4.4,.901,56,phase)
    for row in range(4):
        n=10 if row<3 else 17
        for j in range(n):
            u=(j+.33)/n
            a=row*2*pi/3+s*(4.4 if row<3 else 2*pi)*u
            z=-.451+.901*u if row<3 else -.49
            def at(r,da,dz=0):return (r*cos(a+s*da),r*sin(a+s*da),z+dz)
            box(*at(.501,0),.128,.128,.088,1,a)
            rod(at(.51,0),at(.586,.093),.069,3,10,.054)
            rod(at(.581,.087),at(.631,.158,-.012),.045,2,10,.032)
            rod(at(.627,.154,-.012),at(.675,.23,-.025),.032,1,10,.008)
    finish('DrumL' if s<0 else 'DrumR',(s*3.2,1.07+s*.34,1.47),.005)
start()
box(0,.13,4.14,1.04,.2,1.93,1)
box(0,2.26,3.94,1.11,.17,2.73,3)
box(0,2.35,3.96,1.04,.064,2.63,1)
for i in range(6):box(0,2.386,2.85+i*.43,1,.028,.365,3)
box(0,2.23,5.32,1.08,.2,.08,0)
for s in [-1,1]:
    x=s*.325
    box(x,.27,4.1,.287,.19,1.93,3)
    for low,high,r,c in [(.35,1.38,.127,0),(.45,.51,.15,1),(1.3,1.45,.15,1),(1.45,2.14,.089,2),(2,2.16,.146,0)]:
        rod((x,low,4.65),(x,high,4.65),r,c)
    rod((x,.37,3.4),(x,2.11,4.27),.102,3)
    rod((x,2.14,3),(x,2.14,5.2),.075,1)
    disk(x,2.22,5.38,.044,.032,2,8)
    for j in range(3):box(x,1.78+j*.109,4.98,.096,.1,.48,1)
box(0,1.81,4.94,.42,.25,.27,3);box(0,1.82,5.09,.34,.13,.04,6);box(0,1.82,5.12,.21,.072,.022,7)
# Telescopic posts, clevises, control block and hydraulic lines.
for sign in (-1,1):
    x=.325*sign
    for y in (.52,1.16,1.28,1.46,1.96):
        rod((x,y,4.65),(x,y+.042,4.65),.144 if y<1.4 else .117,2,18)
    for y,z in ((.42,3.43),(2.08,4.24)):
        box(x,y,z,.236,.243,.215,3)
        rod((x-.145,y,z),(x+.145,y,z),.082,2,16)
    for j in range(2):
        z=4.48-j*.094
        hose([(x,1.2-j*.18,4.56),(.18*sign,.92,z),(.113*sign,.61,z-.18),
              (.09*sign,.51,3.98),(.093*sign,.64,3.82),(.12*sign,1.46,3.75+j*.07),
              (.161*sign,1.83,3.66),(.142*sign,1.96,3.49)],.022)
    for z in (2.85,3.71,4.57,5.0):
        rod((sign*.447,2.39,z),(sign*.447,2.411,z),.037,1,8)
    box(sign*.517,2.195,3.928,.04,.111,2.676,1)
    for z in (2.8,3.45,4.12,4.83):
        disk(sign*.355,2.213,z,.064,.054,2,10)
box(0,1.992,3.44,.452,.208,.193,1)
for j in range(5):
    disk((j-2)*.077,1.99,3.33,.031,.067,2,8)
    disk((j-2)*.077,1.99,3.29,.021,.024,4,8)
box(0,2.25,2.562,1.079,.158,.064,1)
for j in range(6):box((j-2.5)*.154,2.25,2.52,.07,.115,.025,0,.36)
finish('Shield',bevel=.006)
start()
box(0,.145,1.97,1.13,.21,1.13,3)
for z in [1.41,2.55]:
    box(0,.225,z,1.13,.235,.066,1)
    box(0,.335,z,1.125,.053,.093,2)
for i in range(5):
    x=(i-2)*.22
    box(x,.275,1.97,.056,.065,1.07,2)
    for z in [1.66,2.28]:box(x,.27,z,.22,.056,.051,1)
    disk(x,.21,2.598,.034,.05,3,8)
for x in [-.39,0,.39]:
    box(x,.19,1.366,.26,.133,.044,1)
    for t in (-.073,.073):disk(x+t,.19,1.33,.037,.048,2,6)
for z in [1.66,2.28]:
    for i in range(5):
        x=(i-2)*.22
        for dz in (-.042,.042):rod((x+.023,.31,z+dz),(x+.196,.31,z+dz),.017,1,8)
finish('Pan',bevel=.005)

# Bake short-range occlusion per prototype so separated parts retain contact detail.
from mathutils.bvhtree import BVHTree
directions=[]
for j in range(28):
    h=(j+.5)/14-1
    r=math.sqrt(1-h*h)
    directions.append(Vector((r*cos(2.4*j),r*sin(2.4*j),h)))
for obj in bpy.context.scene.objects:
    bpy.context.view_layer.objects.active=obj
    for mod in list(obj.modifiers):bpy.ops.object.modifier_apply(modifier=mod.name)
    mesh=obj.data
    tree=BVHTree.FromObject(obj,bpy.context.evaluated_depsgraph_get())
    colors=mesh.color_attributes.new(name='Color',type='BYTE_COLOR',domain='POINT')
    mesh.color_attributes.active_color=colors
    for v in mesh.vertices:
        n=v.normal
        p=v.co+.003*n
        occ=0
        for ray in directions:
            weight=n.dot(ray)
            if weight<=.05:continue
            dist=tree.ray_cast(p,ray,.36)[3]
            if dist is not None:occ+=weight*(1-dist/.36)
        brightness=max(.24,1.0-.15*occ)
        colors.data[v.index].color=(brightness,brightness,brightness,1)
bpy.ops.export_scene.gltf(filepath=str(output),export_vertex_color='ACTIVE',export_all_vertex_colors=True,export_format='GLB',export_apply=True,export_yup=True)
