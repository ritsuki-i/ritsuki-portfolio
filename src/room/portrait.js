import * as T from "three";
import { headScale } from "./avatar";

// Keep the light on the face broad and near the camera, with only a
// fraction of the room's colour cast. The room pass adds contact shadows.
export function portraitMaterial() {
  return new T.ShaderMaterial({
    side: T.DoubleSide,
    vertexColors: true,
    uniforms: { blink: { value: 0 }, sway: { value: new T.Vector2() }, tint: { value: new T.Vector3() } },
    vertexShader: `
      uniform vec2 sway;
      uniform float blink;
      attribute float surface, ease;
      attribute vec3 grain;
      attribute vec2 brow;
      varying vec3 n, base, cloth;
      varying float kind;
      varying vec2 browDistance;
      void main(){
        base=color; cloth=grain;
        kind=surface;browDistance=brow;
        n=normalMatrix*normal;
        vec3 local=position;
        if(surface>2.1 && surface<2.4){
          // The roots stay fixed. Let longer tips lag behind the head.
          float tip=smoothstep(.56,1.,grain.y);
          local.xz+=sway*tip*tip*(.78+.22*sin(grain.z*4.));
        }
        if(surface>.08 && surface<.31){
          // Clip the iris with the moving lid rather than flattening the iris.
          vec2 p=position.xy/${headScale};
          float t=clamp((abs(p.x)-12.)/41.,0.,1.);
          float arch=pow(max(0.,sin(3.14159265*t)),.78);
          float shift=blink*(.7+12.1*arch+.75*t);
          float upper=-18.3+7.7*arch-.65*t+sign(p.x)*1.65-.35-shift;
          if(surface<.2)local.y-=shift*${headScale};
          else browDistance=vec2(p.y-upper,blink);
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
      varying float kind;
      varying vec2 browDistance;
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
        float nap=fleck(floor(cloth*360.))*fade;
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
        float fringe=14.+.14*p.y-x-4.*exp(-pow(abs((p.y+7.)*.083),2.));
        float brow=max(fringe,-p.y-13.+3.*sin(.17*x));
        float shadowMask=(1.-smoothstep(-6.,5.,brow))*smoothstep(6.,44.,p.z);
        float side=smoothstep(.48,1.15,-N.x-.3*N.y);
        float nose=length((p.xy-vec2(-1.6,-39.))/vec2(2.25,2.5));
        vec3 light=mix(vec3(1.078,1.03,1.),vec3(.86,.70,.73),.55*side+.56*shadowMask);
        return light*base+vec3(.56,.51,.40)*exp(-nose*nose)*smoothstep(66.,72.,p.z);
      }
      void main(){
        if(kind>.2 && kind<.31 && (browDistance.x>.12 || browDistance.y>.96))discard;
        vec3 N=normalize(n)*(gl_FrontFacing?1.:-1.);
        float d=dot(N,normalize(vec3(-.47,.65,.62)));
        float key=.38*smoothstep(-.13,.15,d)+.62*smoothstep(-.72,.92,d);
        float rim=pow(max(0.,1.-abs(N.z)),3.);
        vec3 shade=vec3(.68,.61,.65);
        if(kind>.5 && kind<1.5)shade=vec3(.9,.78,.8);
        if(kind>1.5)shade=vec3(.72,.65,.68);
        vec3 rgb=base*mix(shade,vec3(1.05,1.02,1.03),key);
        rgb+=rim*base*(kind>1.5?.24:.08);
        if(kind>1.15 && kind<1.35)rgb=faceLight(cloth,N);
        // A narrow backlight follows the lit edges, with a softer band
        // inside the silhouette. Keep the opposite edge in warm ink.
        float facing=abs(N.z);
        float sun=smoothstep(-.38,.92,.84*N.x+.68*N.y);
        if(kind>2.1 && kind<2.4){
          // Follow each hair ribbon from root to tip in its own coordinates.
          float u=cloth.x,t=cloth.y,id=cloth.z;
          float f=u+.022*sin(6.*t+id+u*7.)+.011*sin(8.*t-id);
          float strand=.026*thread(43.*f+id)+.035*thread(96.*f+id*3.)+.024*thread(168.*f-1.5*id);
          float edge=smoothstep(.9,.998,abs(2.*u-1.));
          float gloss=exp(-pow(abs((t-.53+.043*sin(id+u*4.))*11.),2.));
          float ink=.33*edge+.13*(1.-smoothstep(.015,.165,facing));
          rgb*=.94+strand*(.63+.37*sin(id+t*5.))-ink;
          rgb+=vec3(.092,.075,.063)*gloss*(.62+.38*thread(f*64.));
          float ribbon=abs(f-.46-.4*sin(3.1*id));
          float silk=(1.-smoothstep(.006,.026+fwidth(f),ribbon))*sin(3.14*t);
          rgb+=vec3(1.,.75,.58)*(.13*silk+.58*sun*pow(max(0.,1.-facing),2.2));
          rgb+=vec3(.19,.13,.1)*sun*gloss;
          rgb*=1.-.18*smoothstep(.85,.995,t);
        }else if(kind>1.5 && kind<2.1){
          rgb+=vec3(.49,.35,.25)*sun*rim;
        }
        if(kind>2.5){
          rgb=fabric(d,rim)+vec3(.21,.143,.10)*sun*rim;
          rgb*=1.-.32*(1.-smoothstep(.018,.095,facing));
        }
        if(kind>2.1)rgb=mix(rgb,vec3(.135,.065,.05),.76*smoothstep(0.,5.,browDistance.y)*(1.-smoothstep(.45,1.25,abs(browDistance.x))));
        gl_FragColor=vec4(rgb*tint,1.);
      }
    `,
  });
}
