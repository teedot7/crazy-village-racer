"""WGS84 lat/lon -> British National Grid (Helmert, a few metres; lidar-build.py removes the remaining shift)."""
import numpy as np
def to_osgb(lat,lon):
 p,l=np.radians(lat),np.radians(lon);a,b=6378137.0,6356752.314245;e2=1-(b/a)**2
 v=a/np.sqrt(1-e2*np.sin(p)**2);x,y,z=v*np.cos(p)*np.cos(l),v*np.cos(p)*np.sin(l),(1-e2)*v*np.sin(p)
 s=1+20.4894e-6;rx,ry,rz=[np.radians(q/3600) for q in(-.1502,-.2470,-.8421)]
 x,y,z=-446.448+s*x-rz*y+ry*z,125.157+rz*x+s*y-rx*z,-542.060-ry*x+rx*y+s*z
 a,b=6377563.396,6356256.909;e2=1-(b/a)**2;q=np.hypot(x,y);p=np.arctan2(z,q*(1-e2))
 for _ in range(6):
  v=a/np.sqrt(1-e2*np.sin(p)**2);p=np.arctan2(z+e2*v*np.sin(p),q)
 l=np.arctan2(y,x);F=.9996012717;p0,l0=np.radians(49),np.radians(-2);n=(a-b)/(a+b)
 v=a*F/np.sqrt(1-e2*np.sin(p)**2);r=a*F*(1-e2)/(1-e2*np.sin(p)**2)**1.5;h=v/r-1;d,t=p-p0,p+p0
 M=b*F*((1+n+1.25*n*n+1.25*n**3)*d-(3*n+3*n*n+2.625*n**3)*np.sin(d)*np.cos(t)+(1.875*n*n+1.875*n**3)*np.sin(2*d)*np.cos(2*t)-35/24*n**3*np.sin(3*d)*np.cos(3*t))
 S,C,T=np.sin(p),np.cos(p),np.tan(p);D=l-l0
 N=M-100000+v/2*S*C*D**2+v/24*S*C**3*(5-T**2+9*h)*D**4+v/720*S*C**5*(61-58*T**2+T**4)*D**6
 E=400000+v*C*D+v/6*C**3*(v/r-T**2)*D**3+v/120*C**5*(5-18*T**2+T**4+14*h-58*T**2*h)*D**5
 return E,N
if __name__=='__main__':print(to_osgb(np.array(52.657977),np.array(1.716038)),'expect about 651410 313177')
