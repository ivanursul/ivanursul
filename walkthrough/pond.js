/** A single physical surface. Project the garden into the water and render
 * the submerged geometry through the interface, using the same camera. */
import * as T from 'three';
import {Reflector} from 'three/addons/objects/Reflector.js';
import {makeKoi} from './koi.js?v=49d6a227790d';

const ripples=`
float rnd(vec2 p){
  vec3 n=fract(p.xyx*vec3(.1031,.1030,.0973));
  n+=dot(n,n.yzx+33.33);
  return fract((n.x+n.y)*n.z);
}
float noiseLake(vec2 p){
  vec2 i=floor(p),u=fract(p);
  u=u*u*(3.-2.*u);
  return mix(mix(rnd(i),rnd(i+vec2(1.,0.)),u.x),mix(rnd(i+vec2(0.,1.)),rnd(i+1.),u.x),u.y);
}
vec2 wave(vec2 p,vec2 direction,float frequency,float phase){
  return direction*sin(dot(direction,p)*frequency+phase+noiseLake(p*1.96+phase*.17)*2.84);
}`;

function waterShader(lights) {
  return {
    name:'Swimming pond',
    uniforms:{
      tDiffuse:{value:null},textureMatrix:{value:null},color:{value:null},
      beneath:{value:null},elapsed:{value:0},solar:{value:new T.Vector3()},
      daylight:{value:new T.Color()},lamps:{value:lights.map(p=>new T.Vector2(...p))},
      dusk:{value:0},skyLight:{value:1}
    },
    vertexShader:`
      uniform mat4 textureMatrix;
      varying vec4 projection;
      varying vec4 clip;
      varying vec3 surface;
      void main(){
        projection=textureMatrix*vec4(position,1.);
        surface=(modelMatrix*vec4(position,1.)).xyz;
        clip=projectionMatrix*modelViewMatrix*vec4(position,1.);
        gl_Position=clip;
      }`,
    fragmentShader:ripples+`
      uniform sampler2D tDiffuse;
      uniform sampler2D beneath;
      uniform vec3 solar;
      uniform vec3 daylight;
      uniform float elapsed;
      uniform float skyLight;
      uniform vec2 lamps[4];
      uniform float dusk;
      varying vec4 projection;
      varying vec4 clip;
      varying vec3 surface;
      void main(){
        vec3 eye=cameraPosition-surface;
        float metres=length(eye);
        vec3 V=eye/metres;
        vec2 p=vec2(surface.x,-surface.z);
        float t=elapsed;
        float wind=.44+.82*noiseLake(p*.65+t*.147);
        vec2 n=wave(p,vec2(.63,-.78),34.,t*2.04)*.0111+
               wave(p,vec2(.89,.46),76.,-t*2.72)*.0067+
               wave(p,vec2(-.12,.99),21.,t*1.92)*.0148;
        n+=wave(p,vec2(.27,.96),122.,t*3.41)*.0041*(1.-smoothstep(6.,18.,metres));
        n*=wind;
        float lightShaft=0.,halo=0.,air=0.;
        float speckle=noiseLake(122.*p+vec2(t*3.9,t*4.4));
        for(int i=0;i<4;i++){
          vec2 d=p-lamps[i];
          float r=length(d);
          float a=float(i)*2.4;
          float centre=exp(-r*r*68.);
          float ring=sin(50.*r-6.6*t+a+1.44*noiseLake(p*5.31-.64*t));
          n+=(d/(.032+r))*(.032*ring*exp(-2.01*r)+centre*(speckle-.48)*.31);
          lightShaft+=centre*(.78+1.63*speckle);
          vec2 caustic=d+vec2(n.x+.006*ring,n.y)*2.3;
          float glint=noiseLake(p*14.1+vec2(.52*t,-.84*t));
          halo+=exp(-length(caustic)*3.84)*(.73+.5*glint+.055*ring);
          air+=centre*smoothstep(.48,.86,speckle);
        }
        vec3 N=normalize(vec3(n.x,1.,-n.y));
        float facing=clamp(dot(V,N),.012,1.);
        vec2 shift=(viewMatrix*vec4(n.x,0.,-n.y,0.)).xy;
        vec2 uv=projection.xy/projection.w;
        vec2 mirrorUV=clamp(uv+shift*vec2(.255,.92),vec2(.001),vec2(.999));
        vec3 image=texture2D(tDiffuse,mirrorUV).rgb;
        // Reflection distorts more than transmission. Preserve fine fish
        // markings while allowing passing ripples to displace the silhouette.
        vec2 screen=clip.xy/clip.w*.5+.5;
        vec2 lens=vec2(shift.x,shift.y+.58*dot(n,vec2(V.x,-V.z)));
        vec3 floorLight=texture2D(beneath,clamp(screen-lens*vec2(.095,.174),.001,.999)).rgb;
        float fresnel=.0204+.9796*pow(1.-facing,5.);
        float k=clamp(fresnel+.042+.087*pow(1.-facing,1.5),.0,.97);
        vec3 light=mix(floorLight,image,k);
        float gloss=pow(max(0.,dot(reflect(-solar,N),V)),1430.);
        light+=daylight*gloss*1.12;
        light+=air*skyLight*vec3(.62,.72,.68);
        float activeLight=smoothstep(.07,.78,dusk);
        light+=activeLight*mix(1.,.38,fresnel)*
          (vec3(1.,.408,.023)*halo*2.25+vec3(1.,.738,.235)*lightShaft*6.1);
        gl_FragColor=vec4(light,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  };
}

function aquaticScene(source,ctx,zones,height,small){
  const water=new T.Scene(),clock={value:0},h={value:height},sun={value:1};
  const lamps={value:zones.lights.map(p=>new T.Vector2(...p))};
  const ambient=new T.HemisphereLight(0xfff7e3,0x8a9d7d,1.1);
  const sunbeam=new T.DirectionalLight();
  water.add(ambient,sunbeam);
  // Use the apparent depth given by Snell's law to place underwater points
  // on the view ray. Absorption still uses true geometric depth in metres.
  function immersion(shader){
    Object.assign(shader.uniforms,{level:h,clockLake:clock,lightLake:sun,
        pondLights:lamps,evening:ctx.outdoorMood});
    shader.vertexShader=`
      uniform float level;
      varying vec3 column;
      varying float thickness;
    `+shader.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      vec4 pointLake=vec4(transformed,1.);
      #ifdef USE_INSTANCING
        pointLake=instanceMatrix*pointLake;
      #endif
      pointLake=modelMatrix*pointLake;
      column=pointLake.xyz;
      float colDepth=max(.0,level-column.y);
      float cosAir=clamp((cameraPosition.y-level+.62*colDepth)/
        max(.001,distance(cameraPosition,column)),.02,1.);
      float cosWater=sqrt(.4375+.5625*cosAir*cosAir);
      thickness=colDepth/cosWater;
      pointLake.y=level-colDepth*(.75*cosAir/cosWater);
      mvPosition=viewMatrix*pointLake;
      gl_Position=projectionMatrix*mvPosition;
    `);
    shader.fragmentShader=`
      uniform float clockLake;
      uniform float lightLake;
      uniform vec2 pondLights[4];
      uniform float evening;
      varying vec3 column;
      varying float thickness;
    `+shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec2 ground=vec2(column.x,-column.z);
      float t=clockLake;
      float a=sin(ground.x*26.+sin(ground.y*14.+t)+1.5*t);
      float b=sin(ground.y*23.+sin(ground.x*18.+t*1.37)-t);
      float shimmer=.94+.44*pow(1.-.5*abs(a+b),8.);
      float lantern=0.;
      for(int j=0;j<4;j++)lantern+=exp(-2.62*length(ground-pondLights[j]));
      outgoingLight*=shimmer;
      // Wet stone: each of the three treads has a lightly worn nose.
      if(ground.x>4.979&&ground.x<6.871&&ground.y>=27.259&&ground.y<28.461){
        float front=mod(ground.y-27.26,.4);
        float lip=(1.-smoothstep(.018,.031,front));
        float recess=smoothstep(.311,.401,front);
        float side=min(ground.x-4.98,6.87-ground.x);
        outgoingLight*=.85+.24*smoothstep(.0,.11,side)-.38*recess;
        outgoingLight+=vec3(.095,.089,.077)*lightLake*lip;
      }
      outgoingLight+=diffuseColor.rgb*vec3(1.,.54,.084)*lantern*4.8*evening;
      vec3 scatter=vec3(.014,.029,.018)*lightLake;
      vec3 penetration=exp(-thickness*vec3(1.99,1.63,2.07));
      outgoingLight=mix(scatter,outgoingLight,penetration);
      #include <opaque_fragment>
    `);
  }
  for(const key of ['Basin','Liner','LightsBase','PondLights','Submerged','PondStairs']){
    const o=ctx.root.getObjectByName(key==='PondStairs'?'G_FULL_EXT_Yard_Walk_PondStairs':'G_FULL_EXT_Garden_'+key);
    // The liner extends 108 mm above the surface. Keep its exposed lip
    // in the main depth pass as well as refracting the submerged portion.
    if(key==='Liner'){
      const rim=o.clone();
      rim.material=o.material.clone();
      rim.material.onBeforeCompile=ctx.outsideLighting;
      rim.material.side=T.DoubleSide;
      rim.name='Pond waterline';
      o.parent.add(rim);
    }
    water.attach(o);
    o.castShadow=false;
    o.material.onBeforeCompile=immersion;
    o.material.needsUpdate=true;
  }
  const reeds=ctx.root.getObjectByName('G_FULL_EXT_Garden_Reeds');
  if(reeds){
    const wet=reeds.clone();
    wet.material=reeds.material.clone();
    wet.material.onBeforeCompile=immersion;
    wet.applyMatrix4(reeds.parent.matrixWorld);
    water.add(wet);
  }
  const animate=makeKoi(water,height,immersion);
  const target=new T.WebGLRenderTarget(small?704:1344,small?816:896,
      {type:T.HalfFloatType,minFilter:T.LinearFilter,magFilter:T.LinearFilter});
  return {target,draw(renderer,view,t,gain){
    clock.value=t;
    sun.value=gain;
    ambient.intensity=gain*1.49;
    sunbeam.color.copy(ctx.sunLight.color);
    sunbeam.intensity=ctx.sunLight.intensity*.735;
    sunbeam.position.subVectors(ctx.sunLight.position,ctx.sunLight.target.position);
    animate(t);
    const prev=renderer.getRenderTarget(),auto=renderer.shadowMap.autoUpdate;
    try {
      renderer.shadowMap.autoUpdate=false;
      renderer.setRenderTarget(target);
      renderer.clear();
      renderer.render(water,view);
    } finally {
      renderer.setRenderTarget(prev);
      renderer.shadowMap.autoUpdate=auto;
    }
  }};
}

export function pondSurface(source,ctx,zones){
  const {camera,sunLight,scene,aoMasks}=ctx;
  const small=matchMedia('(pointer:coarse)').matches;
  const g=source.geometry.clone().applyMatrix4(source.matrixWorld);
  g.computeBoundingBox();
  const centre=g.boundingBox.getCenter(new T.Vector3());
  g.translate(-centre.x,-centre.y,-centre.z).rotateX(Math.PI/2);
  const pond=new Reflector(g,{clipBias:.00012,shader:waterShader(zones.lights),
    multisample:0,textureWidth:small?512:1024,textureHeight:small?512:704});
  source.visible=false;
  pond.name='Natural pond';
  pond.camera.layers.enable(3);
  pond.rotation.x=-Math.PI/2;
  pond.position.copy(centre);
  pond.renderOrder=3;
  aoMasks.push(pond);
  scene.add(pond);
  const draw=pond.onBeforeRender;
  const underwater=aquaticScene(source,ctx,zones,centre.y,small);
  pond.material.uniforms.beneath.value=underwater.target.texture;
  const lastView=new T.Matrix4(),lastLens=new T.Matrix4();
  let lastSky=null;
  pond.onBeforeRender=function(renderer,world,view){
    if(view!==camera || world.overrideMaterial || view.position.y<=centre.y)return;
    const u=pond.material.uniforms;
    u.elapsed.value=ctx.pondClock();
    u.solar.value.subVectors(sunLight.position,sunLight.target.position).normalize();
    u.daylight.value.copy(sunLight.color).multiplyScalar(sunLight.intensity);
    u.skyLight.value=.215*sunLight.intensity+.73*world.environmentIntensity;
    u.dusk.value=ctx.outdoorMood.value;
    if(!lastView.equals(view.matrixWorld)||!lastLens.equals(view.projectionMatrix)||lastSky!==world.background){
      lastView.copy(view.matrixWorld);lastLens.copy(view.projectionMatrix);
      lastSky=world.background;
      draw.call(this,renderer,world,view);
    }
    underwater.draw(renderer,view,u.elapsed.value,u.skyLight.value);
  };
}
