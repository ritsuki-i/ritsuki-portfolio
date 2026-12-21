import * as T from "three";
import { headScale } from "./avatar";

// Keep the light on the face broad and near the camera, with only a
// fraction of the room's colour cast. The room pass adds contact shadows.
export function portraitMaterial() {
  return new T.ShaderMaterial({
    side: T.DoubleSide,
    vertexColors: true,
    uniforms: {
      blink: { value: 0 }, smile: { value: 0 },
      keyLight: { value: new T.Vector3(-0.47, 0.65, 0.62).normalize() },
      sway: { value: new T.Vector2() }, tint: { value: new T.Vector3() },
    },
    vertexShader: `
      uniform vec2 sway;
      uniform float blink, smile;
      uniform vec3 keyLight;
      attribute float surface, ease;
      attribute vec3 grain;
      varying vec3 n, base, cloth;
      varying float kind, lightSide;
      void main(){
        base=color; cloth=grain;
        kind=surface;
        lightSide=dot(normalize(normalMatrix[0]),keyLight);
        n=normalMatrix*normal;
        vec3 local=position;
        if(surface>2.1 && surface<2.4){
          // The roots stay fixed. Let longer tips lag behind the head.
          float tip=smoothstep(.56,1.,grain.y);
          local.xz+=sway*tip*tip*(.78+.22*sin(grain.z*4.));
        }
        if(surface>.08 && surface<.2){
          // Lid displacement and the extra depth over the cornea at mid-blink.
          float closure=mix(blink,1.,smile*(grain.x>0.?.36:.075));
          local.yz+=closure*(grain.xy+vec2(0.,4.*(1.-closure)*grain.z))*${headScale};
          if(surface>.14)cloth=local/${headScale};
        }
        if(surface>.34 && surface<.38)local+=smile*grain*${headScale};
        if((surface>1.15 && surface<1.35)||(surface>.14 && surface<.2)){
          vec3 p=local/${headScale};
          float cheek=exp(-pow(abs((abs(p.x)-29.)/15.),2.)-pow(abs((p.y+37.)/9.),2.));
          float lift=smile*cheek*smoothstep(12.,35.,p.z);
          local.yz+=lift*vec2(1.3,1.8)*${headScale};
          base*=vec3(1.,1.-.14*lift,1.-.115*lift);
        }
        vec4 world=modelMatrix*vec4(local,1.);
        // Fabric between seams hangs most when the arm is horizontal.
        float vertical=normalize(modelMatrix[1].xyz).y;
        world.y-=ease*(1.-vertical*vertical);
        gl_Position=projectionMatrix*viewMatrix*world;
      }
    `,
    fragmentShader: `
      uniform vec3 tint;
      varying vec3 n, base, cloth;
      varying float kind, lightSide;
      uniform vec3 keyLight;
      uniform float blink;
      // Filter the yarn pattern below pixel scale, especially on the
      // overview. Coordinates stay in the garment's unbent shape.
      float thread(float phase){
        float coverage=1.-smoothstep(1.,3.14,fwidth(phase));
        return sin(phase)*coverage;
      }
      float fleck(vec3 p){
        vec3 a=fract(p*vec3(.1031,.1030,.0973));
        a+=dot(a,a.yxz+33.33);
        return fract((a.x+a.y)*a.z)-.5;
      }
      vec3 fabric(float d, float rim){
        float twill=step(3.5,kind);
        vec3 yarn=cloth*vec3(630.,740.,630.);
        float stitch=thread(yarn.x+yarn.z*.65+sin(yarn.y)*.84);
        float crosswise=thread(yarn.y+.75*sin(yarn.z));
        float diagonal=thread(.79*(yarn.x-yarn.z)+yarn.y*.84+.7*sin(81.*cloth.z+32.*cloth.y));
        float weave=mix(.52*stitch+.48*crosswise,diagonal,twill);
        float fade=1.-smoothstep(.004,.013,length(fwidth(cloth)));
        float nap=fleck(floor(cloth*360.))*fade*.42;
        float light=smoothstep(-.85,1.,d+.027*weave+.06*nap);
        vec3 ambient=mix(vec3(.51,.37,.36),vec3(.55,.43,.44),twill);
        vec3 diffuse=base*mix(ambient,vec3(1.045,1.02,1.),light);
        float fuzz=(.065+.045*light)*(1.-.62*twill)*rim;
        return diffuse*(1.+.033*weave+.097*nap)+sqrt(base)*fuzz;
      }
      // Signed distances in face space keep the fringe shadow above the
      // eyes, even when the head turns away from the window.
      vec3 faceLight(vec3 p, vec3 N){
        float x=abs(p.x);
        float fringe=11.-abs(p.x+lightSide*4.)-5.*exp(-pow(abs((p.y+7.)*.083),2.));
        float brow=max(fringe,-p.y-15.+4.*sin(.17*x));
        float locks=1.-smoothstep(-8.,7.,brow);
        float roots=smoothstep(21.,51.,p.y);
        float temples=smoothstep(41.,57.,x)*smoothstep(-43.,-11.,p.y);
        float shadowMask=max(max(roots,locks),temples)*smoothstep(-6.,33.,p.z);
        float cheekEdge=40.+.16*(p.y+36.)-21.*abs(lightSide);
        float side=smoothstep(cheekEdge-12.,cheekEdge+16.,-p.x*sign(lightSide))*abs(lightSide);
        side+=.27*(1.-smoothstep(-.2,.55,dot(N,keyLight)));
        float nose=length((p.xy-vec2(2.8*lightSide,-39.))/vec2(2.25,2.5));
        vec3 light=mix(vec3(1.055,1.024,1.),vec3(.76,.54,.54),min(1.,.48*side+.79*shadowMask));
        light*=1.-.12*exp(-pow(abs((p.y+44.)/2.9),2.)-pow(x/4.,2.))*smoothstep(58.,68.,p.z);
        return light*base+vec3(.18,.15,.13)*exp(-nose*nose)*smoothstep(60.,68.,p.z);
      }
      void main(){
        vec3 N=normalize(n)*(gl_FrontFacing?1.:-1.);
        float d=dot(N,keyLight);
        float key=.38*smoothstep(-.13,.15,d)+.62*smoothstep(-.72,.92,d);
        float rim=pow(max(0.,1.-abs(N.z)),3.);
        vec3 shade=vec3(.68,.61,.65);
        if(kind>.5 && kind<1.5)shade=vec3(.9,.78,.8);
        if(kind>1.5)shade=vec3(.72,.65,.68);
        vec3 rgb=base*mix(shade,vec3(1.05,1.02,1.03),key);
        if(kind>.34 && kind<.38)rgb=base*mix(.94,1.03,key);
        rgb+=rim*base*(kind>1.5?.24:.08);
        if((kind>1.15 && kind<1.35)||(kind>.14 && kind<.2))rgb=faceLight(cloth,N);
        // A narrow backlight follows the lit edges, with a softer band
        // inside the silhouette. Keep the opposite edge in warm ink.
        float facing=abs(N.z);
        if(kind>.2 && kind<.31){
          float gap=cloth.x-.68*blink;
          float lidShade=1.-smoothstep(.0,.54,gap);
          rgb=base*mix(.74,1.03,key)*(1.-.72*lidShade);
          rgb*=1.-.27*(1.-smoothstep(.15,.75,facing));
          if(kind>.25)rgb=mix(rgb,vec3(.042,.018,.016),.61*(1.-smoothstep(.06,.53,gap)));
        }
        if(kind>1.35 && kind<1.5){
          rgb*=1.-.17*smoothstep(-34.,-10.,cloth.y);
          rgb=mix(vec3(.21,.079,.065),rgb,smoothstep(.1,.37,facing));
        }
        float sun=smoothstep(-.38,.92,-1.34*keyLight.x*N.x+.68*N.y);
        if(kind>2.1 && kind<2.4){
          // Follow each hair ribbon from root to tip in its own coordinates.
          float u=cloth.x,t=cloth.y,id=cloth.z;
          float f=u+.022*sin(6.*t+id+u*7.)+.011*sin(8.*t-id);
          float strand=.009*thread(43.*f+id)+.012*thread(96.*f+id*3.)+.009*thread(168.*f-1.5*id);
          float edge=smoothstep(.9,.998,abs(2.*u-1.));
          float gloss=exp(-pow(abs((t-.52+.058*sin(id+u*4.)+.045*d)*12.),2.));
          float ink=.32*edge+.31*(1.-smoothstep(.015,.23,facing));
          rgb*=.94+strand*(.63+.37*sin(id+t*5.))-ink;
          rgb+=vec3(.129,.107,.093)*gloss*(.76+.24*thread(f*64.))*(.6+.55*key);
          float sweep=t-.41+.052*sin(4.*u+id)+.064*d;
          float satin=exp(-sweep*sweep*410.)*smoothstep(.1,.85,key);
          rgb+=vec3(.125,.102,.088)*satin*(.7+.3*thread(29.*f+id));
          float ribbon=abs(f-.46-.4*sin(3.1*id));
          float silk=(1.-smoothstep(.006,.026+fwidth(f),ribbon))*sin(3.14*t);
          rgb+=vec3(1.,.75,.58)*(.095*silk+.42*sun*pow(max(0.,1.-facing),2.2));
          rgb+=vec3(.11,.077,.06)*sun*gloss;
          rgb*=1.-.18*smoothstep(.85,.995,t);
        }else if(kind>1.5 && kind<2.1){
          rgb+=vec3(.49,.35,.25)*sun*rim;
        }
        if(kind>2.5){
          rgb=fabric(d,rim)+vec3(.21,.143,.10)*sun*rim;
          rgb*=1.-.37*(1.-smoothstep(.018,.14,facing));
        }
        gl_FragColor=vec4(rgb*tint,1.);
        #include <colorspace_fragment>
      }
    `,
  });
}
