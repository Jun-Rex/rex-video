// KA iris. CPU only. Curved solid leaves, perspective-correct texture coordinates,
// reciprocal-depth visibility and shutter sampling. Emits straight-alpha RGBA8 on stdout.
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <limits>
#include <vector>
using namespace std;
using F=float;
constexpr F PI=3.14159265359f;
inline F sat(F x){ return clamp(x,0.f,1.f); }
inline F mix(F a,F b,F t){return a+(b-a)*t;}
inline F smooth(F t){t=sat(t);return t*t*(3-2*t);}
inline F sq(F a){return a*a;}
struct RGB {
    F r=0,g=0,b=0;
    RGB operator+(RGB c) const {return {r+c.r,g+c.g,b+c.b};}
    RGB operator*(F k) const {return {r*k,g*k,b*k};}
};
inline RGB blend(RGB x,RGB y,F t){return x*(1-t)+y*t;}
inline unsigned char channel(F x){return (unsigned char)(clamp(x,0.f,255.f)+.5f);}
struct Vertex { F x,y,q,u,v; };
struct Pixel { F q=0,u=0,v=0; int part=-1; };
struct Accum { RGB c; F count=0; };
struct Surface {
    Pixel front, behind;
    // The second distinct leaf is needed when a moving edge only partly covers
    // the pixel. The bevel and front face of the same leaf must not count twice.
    void add(Pixel p){
        if(p.q>front.q){
            if(front.part<0||front.part/3!=p.part/3)behind=front;
            front=p;
        }else if(p.part/3!=front.part/3 && p.q>behind.q)behind=p;
    }
};
struct Leaf { F cs,sn,key; };
struct Sweep {
    F spin,radial,movX,movY,exposure,aperture;
    F width(const Leaf& l,F u,F v,F q) const {
        F x=aperture+u+.435f*v*v;
        F du=(v*spin-radial)-(l.cs*movX+l.sn*movY)/q;
        F dv=-x*spin+(l.sn*movX-l.cs*movY)/q;
        return min(.16f,abs(du-.87f*v*dv)*exposure);
    }
};
struct Camera {
    F cx,cy,scale,radius,tilt,lift,depth;
    Vertex vertex(const Leaf& leaf,F u,F v,F z) const {
        // In local units the bevel follows a parabolic edge. u runs across the vane.
        const F x=radius+u+.435f*v*v;
        const F X=leaf.cs*x-leaf.sn*v, Y=leaf.cs*v+leaf.sn*x;
        const F Z=depth*(.177f*v-.032f*u + tilt*X + lift*Y + z);
        const F q=1.f/(1.f-Z/2.4f);
        return {cx+X*scale*q,cy+Y*scale*q,q,u*q,v*q};
    }
};
struct Raster {
    int w,h;
    F diagonal;
    vector<Surface> buf;
    Sweep sweep{};
    Leaf leaves[12];
    F feather=0;
    bool hub=false;
    vector<Accum> sum;
    vector<unsigned char> rgba;
    Raster(int width,int height):w(width),h(height),diagonal(hypot(F(w),F(h))),
        buf(w*h),sum(w*h),rgba(w*h*4){}
    void triangle(Vertex a,Vertex b,Vertex c,int part){
        const int x0=max(0,int(ceil(min({a.x,b.x,c.x})-.5f))),
                  x1=min(w-1,int(floor(max({a.x,b.x,c.x})-.5f))),
                  y0=max(0,int(ceil(min({a.y,b.y,c.y})-.5f))),
                  y1=min(h-1,int(floor(max({a.y,b.y,c.y})-.5f)));
        if(x0>x1||y0>y1) return;
        F dx=b.x-a.x,dy=b.y-a.y,ex=c.x-a.x,ey=c.y-a.y;
        F det=dx*ey-dy*ex;
        if(abs(det)<1e-7f)return;
        F inv=1.f/det;
        for(int j=y0;j<=y1;j++) {
            F ty=j+.5f-a.y;
            Surface *row=buf.data()+j*w;
            for(int i=x0;i<=x1;i++){
                F tx=i+.5f-a.x;
                F m=(tx*ey-ty*ex)*inv,n=(ty*dx-tx*dy)*inv;
                if(m<-.00001f||n<-.00001f||m+n>1.00001f)continue;
                F q=a.q+m*(b.q-a.q)+n*(c.q-a.q);
                if(q<=row[i].behind.q)continue;
                F u=(a.u+m*(b.u-a.u)+n*(c.u-a.u))/q;
                F v=(a.v+m*(b.v-a.v)+n*(c.v-a.v))/q;
                if(part<36 && u<0 && (-2*u>=feather*sweep.width(leaves[part/3],u,v,q)))continue;
                row[i].add({q,u,v,part});
            }
        }
    }
    void leaf(const Camera& camera,Leaf l,int id){
        // Continuous top face, chamfer and visible inside wall. The far rim lies off canvas.
        const F u[]={-.08f*feather,0,0,.004f,.02f,.10f,.32f,1.52f};
        constexpr F z[]={-.023f,-.023f,-.004f,0,0,0,0,0};
        Vertex row[size(u)];
        for(int j=0;j<=52;j++){
            F v=-.48f+2.08f*j/52;
            Vertex prev{};
            for(unsigned k=0;k<size(u);k++){
                Vertex p=camera.vertex(l,u[k],v,z[k]);
                if(k&&j){
                    int part=id*3+(k==2?2:k==3?1:0);
                    triangle(prev,row[k],p,part);
                    triangle(prev,row[k],row[k-1],part);
                }
                if(k) row[k-1]=prev;
                prev=p;
            }
            row[size(u)-1]=prev;
        }
    }
    // A real turned metal boss follows a point shared by both shots. The short
    // macro dolly brings it towards the eye and sends it back to the next subject.
    void boss(F f,F cx,F cy,F phase,F turn){
        if(f<=0)return;
        F approach=smooth(f);
        F radius=.0112f*smooth(f*4.f);
        F viewZ=mix(.24f,1.975f,approach);
        F tilt=.33f*cos(PI*phase),slant=.26f*sin(2*PI*phase);
        F ca=cos(tilt),sa=sin(tilt),cb=cos(slant),sb=sin(slant);
        // Outer wall, chamfered bezel, recessed enamel, inner lip, faceted crown.
        constexpr F rr[]={1,1,.98f,.90f,.875f,.847f,.74f,.68f,.60f,.57f,.525f,.44f,.285f,0};
        constexpr F zz[]={-.24f,-.03f,.01f,.045f,.033f,0,-.01f,.012f,.018f,-.012f,.025f,.102f,.17f,.18f};
        constexpr int segments=96;
        Vertex last[size(rr)]{};
        for(int j=0;j<=segments;j++){
            F a=j*(2*PI/segments);
            F dx=cos(a+turn),dy=sin(a+turn);
            Vertex prev{};
            for(unsigned k=0;k<size(rr);k++){
                F r=radius*rr[k];
                if(k<2 && (j&1))r*=.982f;
                F x=r*dx,y=r*dy,z=radius*zz[k];
                F X=cb*x+sb*z,Z=cb*z-sb*x;
                F Y=ca*y-sa*Z;
                F q=1.f/(1-(viewZ+sa*y+ca*Z)/2.4f);
                Vertex p={cx+X*diagonal*q,cy+Y*diagonal*q,q,rr[k]*q,a*q};
                if(k&&j){
                    triangle(prev,last[k],p,36+k);
                    triangle(prev,last[k],last[k-1],36+k);
                }
                if(k)last[k-1]=prev;
                prev=p;
            }
            last[size(rr)-1]=prev;
        }
    }
    RGB crown(Pixel p,F turn,F phase) const {
        const int band=p.part-36;
        F r=p.u,a=p.v,k=a+turn;
        F sun=.5f+.5f*cos(k+1.98f);
        F flash=.5f+.5f*cos(2*k+.86f);
        F ripple=.5f+.5f*cos(48*a);
        RGB bronze{133,73,25},cream{255,232,157},shadow{49,26,15};
        RGB bright=blend(bronze,cream,.16f+.79f*sun)+RGB{88,102,115}*sq(sq(flash));
        if(band==1)return bright*(.45f+.31f*ripple);
        if(band==2 || band==5)return bright*.58f;
        if(band==3)return bright*(.81f+.17f*ripple);
        if(band==4 || band==7 || band==10)return bright+RGB{51,64,70};
        if(band==6 || band==9){
            F tick=smooth((cos(a*24)-.45f)*3);
            return blend(shadow,bright,tick*(band==6?.84f:.34f));
        }
        if(band==8)return bright*.79f;
        F facet=floor(a*12/PI)*PI/12+turn;
        F shift=smooth((phase-.39f)/.22f);
        RGB cool=blend(RGB{7,31,72},RGB{255,127,10},shift);
        RGB gleam=blend(RGB{108,212,235},RGB{255,255,148},shift);
        F ray=.5f+.5f*cos(facet*3+.9f);
        F sky=.5f+.5f*cos(facet+1.2f);
        RGB jewel=blend(cool,gleam,sat(.55f*sky+.36f*ray+.15f-.46f*r));
        if(band==13)jewel=blend(cool,gleam,.21f+.59f*shift);
        F hit=1.f/(1.f+sq((r*cos(k)+.16f)*14)+sq((r*sin(k)+.16f)*14));
        return jewel+RGB{232,244,253}*hit;
    }
    RGB shade(Pixel p,const Leaf& l,int palette,F spread) const {
        F u=p.u,v=p.v,k=l.key;
        F s=.52f+.48f*cos(8.3f*v-4.6f*u+2.8f*l.sn+1.6f*l.cs);
        F gloss=1.f/(1+sq((v-.65f*u-.20f+.22f*l.sn)*19));
        F sheen=sq(s)*(.45f+.55f*k);
        RGB enamel=palette==1 ? RGB{19,69,69}: RGB{20,38,69};
        RGB sky=palette==1 ? RGB{63,119,108}: RGB{45,88,120};
        RGB metal=palette==1 ? RGB{201,130,70}: RGB{196,128,48};
        RGB gold=metal*(.51f+.52f*k+.42f*s)+RGB{146,145,143}*(.05f+.8f*gloss+.56f*sq(sq(s)));
        if(p.part%3==2 && (feather==0 || spread<.002f))return metal*(.26f+.23f*s);
        if(p.part%3==1 && (feather==0 || spread<.002f))return gold*.44f;
        RGB body=enamel*(.52f+.76f*k)+sky*(.66f*sheen+.38f*gloss);
        // Integrate the exposed width of each thin inlay. A few point samples alone
        // turn one fast specular streak into several hard duplicate contours.
        F aa=max(.65f/diagonal,spread);
        auto line=[&](F x,F width){
            return max(0.f,min(width,x+aa*.5f)-max(-width,x-aa*.5f))/aa;
        };
        F outer=line(u-.0075f,.0037f);
        F hair=line(u-.0185f,.00095f);
        F bevel=line(u-.006f,.0011f);
        // Copper inlay along the swept edge and a fine engraved secondary arc.
        body=blend(body,gold,outer);
        body=blend(body,gold*.82f,hair);
        body=blend(body,RGB{255,245,188},bevel*(.45f+.50f*s));
        F arc=abs(u-.027f-.18f*sq(v-.08f));
        body=blend(body,gold*.79f,line(arc,.00065f)*smooth((v-.08f)*6));
        return body;
    }
    void sample(F f,int count,int cut,F ax,F ay,F bx,F by,F turn,F depth,int palette,int blades,F exposure){
        fill(buf.begin(),buf.end(),Surface{});
        const F t=sat(f/(count-1)),p=smooth(t);
        const F mid=cut-.5f;
        const F half=f<mid?mid:count-1-mid;
        F opened=sat((abs(f-mid)-.9999f)/(half-.9999f));
        F cx=mix(ax,bx,smooth((t-.18f)/.64f)),cy=mix(ay,by,smooth((t-.18f)/.64f));
        F extent=hypot(max(cx,1-cx)*w,max(cy,1-cy)*h)/diagonal;
        F radius=mix(-.002f,extent*1.34f,smooth(opened));
        F angle=.37f+p*turn;
        Camera camera={cx*w,cy*h,diagonal,radius,.119f*cos(angle),.108f*sin(angle),depth};
        // Derivatives in the local frame of each leaf, per shutter subsample.
        F spin=turn*6*t*(1-t)/(count-1);
        F radial=(f<mid?-1:1)*(extent*1.34f+.002f)*6*opened*(1-opened)/(half-.9999f);
        F e=sat((t-.18f)/.64f);
        F motion=6*e*(1-e)/(.64f*(count-1)*diagonal);
        F movX=(bx-ax)*w*motion, movY=(by-ay)*h*motion;
        sweep={spin,radial,movX,movY,exposure,radius};
        feather=smooth((radius-.005f)/.035f)*smooth((extent*1.17f-radius)*16);
        for(int i=0;i<blades;i++){
            F a=angle+2*PI*i/blades;
            leaves[i]={cos(a),sin(a),.5f+.5f*cos(a+1.05f)};
            leaf(camera,leaves[i],i);
        }
        F rotation=.17f+p*turn*1.25f;
        if(hub)boss(1-abs(f-mid)/(.61f*half),cx*w,cy*h,t,rotation);
        for(size_t i=0;i<buf.size();i++){
            Pixel b=buf[i].front;
            if(b.part<0)continue;
            if(b.part>=36){
                sum[i].c=sum[i].c+crown(b,rotation,t);
                sum[i].count++;
                continue;
            }
            auto l=leaves[b.part/3];
            F width=sweep.width(l,b.u,b.v,b.q);
            F span=width*feather;
            F weight=span>0?sat(.5f+b.u/span):1;
            // Integrate the colour only over the visible part of this subsample.
            // Using the full shutter here would attenuate a crossing highlight twice.
            b.u+=.5f*(1-weight)*span;
            RGB color=shade(b,l,palette,width*weight)*weight;
            if(weight<1 && buf[i].behind.part>=0 && buf[i].behind.part<36){
                Pixel back=buf[i].behind;
                auto l2=leaves[back.part/3];
                F width2=sweep.width(l2,back.u,back.v,back.q);
                F w2=width2>0?sat(.5f+back.u/(width2*feather)):1;
                F add=w2*(1-weight);
                back.u+=.5f*(1-w2)*width2*feather;
                color=color+shade(back,l2,palette,width2*w2)*add;
                weight+=add;
            }
            sum[i].c=sum[i].c+color;
            sum[i].count+=weight;
        }
    }
    bool frame(int index,int count,int cut,F ax,F ay,F bx,F by,F turn,F depth,
               int palette,int blades,int samples,F shutter){
        fill(sum.begin(),sum.end(),Accum{});
        for(int s=0;s<samples;s++){
            F f=index+shutter*((s+.5f)/samples-.5f);
            sample(f,count,cut,ax,ay,bx,by,turn,depth,palette,blades,shutter/samples);
        }
        size_t full=0,clear=0;
        long long alpha=0;
        for(size_t i=0;i<sum.size();i++){
            Accum a=sum[i];
            RGB c=a.c*(1.f/max(1e-8f,a.count));
            unsigned char *o=rgba.data()+i*4;
            o[0]=channel(c.r);o[1]=channel(c.g);o[2]=channel(c.b);
            o[3]=channel(255.f*a.count/samples);
            full+=o[3]==255;clear+=o[3]==0;alpha+=o[3];
        }
        fprintf(stderr,"{\"index\":%d,\"clear\":%zu,\"opaque\":%zu,\"coverage\":%.8f}\n",
                index,clear,full,alpha/(255.*w*h));
        if(((index==cut-1||index==cut)&&full!=sum.size())||
           ((index==0||index==count-1)&&clear!=sum.size()))return false;
        return fwrite(rgba.data(),1,rgba.size(),stdout)==rgba.size();
    }
};
int main(int argc,char** v){
    if(argc!=16&&argc!=17){fprintf(stderr,"usage: iris W H N cut ax ay bx by turn depth palette(+2_for_hub) blades samples shutter step [frame]\n");return 2;}
    int w=atoi(v[1]),h=atoi(v[2]),n=atoi(v[3]),cut=atoi(v[4]),blades=atoi(v[12]),samples=atoi(v[13]),step=atoi(v[15]);
    int begin=argc==17?atoi(v[16]):0,end=argc==17?begin+1:n;
    if(w<=0||h<=0||w>1920||h>1920||n<8||n>120||cut<4||n-cut<4||blades<6||blades>12||samples<1||samples>9||step<1||begin<0||end>n)return 2;
    Raster engine(w,h);
    engine.hub=atoi(v[11])>=2;
    for(int i=begin;i<end;i+=step)
        if(!engine.frame(i,n,cut,atof(v[5]),atof(v[6]),atof(v[7]),atof(v[8]),atof(v[9])*PI/180,
                         atof(v[10]),atoi(v[11])%2,blades,samples,atof(v[14])))return 3;
    return 0;
}
