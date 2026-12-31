"""Render a synthetic relief illustration. No mine coordinates."""
from pathlib import Path
import numpy as np
from scipy.ndimage import zoom, map_coordinates, gaussian_filter
from PIL import Image
N=2048
rng=np.random.default_rng(123)
def noise(n):
    return zoom(rng.standard_normal((n,n)),N/n,order=3)
y,x=np.mgrid[0:N,0:N]/N
u=x+.035*noise(6)+.011*noise(20)
v=y+.042*noise(7)+.009*noise(23)
z=np.zeros_like(x)
for i in range(9):
    n=4*2**i
    r=map_coordinates(rng.normal(size=(n,n)),[v*n,u*n],order=3,mode='reflect')
    z+=2**(-i*.93)*(1-np.abs(np.tanh(r)))
w=np.exp(-((x-.60)**2/.12+(y-.43)**2/.09))
z=(.34*z+1.1)*w+.18*z+.25*np.exp(-((x-.26)**2+(y-.65)**2)/.045)
z*=.235
dy,dx=np.gradient(gaussian_filter(z,1.22)*N)
light=np.clip((dx*.84+dy*.48+.27)/np.sqrt(1+dx**2+dy**2),0,1)
shade=np.ones_like(x)
for i in [3,7,14,27,54,110,215,420]:
    shade=np.minimum(shade,np.clip(1.25-(np.roll(z,(i//2,i),axis=(0,1))-z)*N/i*2,.05,1))
val=light**2*shade*(.35+.65*w)
val+=.12*light**2
val+=rng.normal(0,.018,x.shape)
edge=np.abs((z*51+.5)%1-.5)
contour=np.clip(1-edge/np.maximum(.013,np.hypot(dx,dy)*.023),0,1)
rgb=np.array([15,18,20])+val[:,:,None]*[245,240,226]+contour[:,:,None]*[41,43,39]
rgb+=np.where((np.floor(z*51+.5)%5==0),contour,0)[:,:,None]*[126,65,22]
Y=np.rint((y*.59-z*.79+.245)*N).astype(int)
Y=np.clip(Y,0,N-1)
idx=np.zeros((N,N),dtype=int)
np.maximum.at(idx,(Y,np.arange(N)),np.arange(N)[:,None])
idx=np.maximum.accumulate(idx,axis=0)
a=rgb[idx,np.arange(N)]
a[(idx==0)|(idx==N-1)]=[15,18,20]
a=(a-[15,18,20])*np.clip((.86-y)*8,0,1)[:,:,None]+[15,18,20]
im=Image.fromarray(np.clip(a[int(.035*N):int(.86*N)],0,255).astype('uint8'))
im.save(Path(__file__).parent.parent/'web/relief.webp',quality=94)
