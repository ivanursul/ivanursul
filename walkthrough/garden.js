/** The pond, deck, furniture, shoreline and all contact surfaces come from
 * the Blender export. Render plentiful small botanical details from its plan
 * outlines, without tessellating hundreds of thousands of blades in the GLB.
 */
import * as T from 'three';
import {pondSurface} from './pond.js?v=e81215083174';

const TAU = Math.PI*2, {sin,cos,sqrt,abs,floor,min,max,hypot} = Math;
const compact = matchMedia('(pointer: coarse)').matches;
const hashGL = `
float gardenHash(vec2 p){
  vec3 p3=fract(p.xyx*vec3(.1031,.1030,.0973));
  p3+=dot(p3,p3.yzx+33.33);
  return fract((p3.x+p3.y)*p3.z);
}
float field(vec2 p){
  vec2 i=floor(p),u=fract(p);
  u=u*u*(3.-2.*u);
  return mix(mix(gardenHash(i),gardenHash(i+vec2(1,0)),u.x),
             mix(gardenHash(i+vec2(0,1)),gardenHash(i+1.),u.x),u.y);
}`;

function decking(shader) {
  // Millimetre shadow lines, short bevel highlights and staggered end grain.
  // Project the measured scan down the length of each 139 mm plank.
  shader.fragmentShader=hashGL+"\n"+shader.fragmentShader.replace('#include <map_fragment>',`
    vec2 xy=vLot.y>20.?vec2(vLot.y-27.491,vLot.x-4.13):vLot.xy-vec2(14.25,.01);
    float row=floor(xy.y/.143);
    float tone=gardenHash(vec2(row,3.12));
    vec2 board=vec2(xy.x/2.91+tone,xy.y/.143);
    vec2 cellId=floor(board);
    float boardTone=gardenHash(cellId);
    vec2 edge=(.5-abs(fract(board)-.5))*vec2(2.91,.143);
    float dist=min(edge.x,edge.y);
    vec2 fw=max(fwidth(xy),vec2(.0001));
    float filterW=min(.025,edge.x<edge.y?fw.x:fw.y)*.65;
    float line=smoothstep(.002-filterW,.002+filterW,dist);
    float lip=1.-smoothstep(.002,.004+filterW,dist);
    float scuff=.77+.28*boardTone+.071*tone;
    vec2 coord=vec2(xy.y*.81,xy.x*.384)+vec2(tone,boardTone*.38);
    vec4 texel=textureGrad(map,coord,dFdx(xy.yx)*vec2(.81,.384),dFdy(xy.yx)*vec2(.81,.384));
    diffuseColor.rgb*=texel.rgb*scuff*mix(.105,1.+.21*lip,line);
    float nearEdge=min(19.55-vLot.x,vLot.y);
    float skirt=min(abs(vLot.x-15.42)+abs(vLot.y-4.52),abs(vLot.x-19.65)+abs(vLot.y-6.7));
    diffuseColor.rgb*=1.-.17*exp(-4.*max(nearEdge,0.))-.3*exp(-4.*skirt);
  `);
}

const treated = new WeakSet();
export function gardenFinish(obj,m,k,api) {
  const name=k.replace(/^mat_garden_/,'');
  const {groundMaps,rusticPBR,honeyPBR,fabricPBR,plasterPBR,projectFinish,terraceSurface,outsideLighting}=api;
  const first=!treated.has(m);
  treated.add(m);
  if(first)m.onBeforeCompile=obj.name.includes('Terrace_')||name==='mat_counter_stone'?terraceSurface:outsideLighting;
  function pbr(maps,width,length,mean,relief,rough,axis='vertical'){
    projectFinish(obj,width,length,axis);
    if(!first)return;
    m.map=maps.map;m.normalMap=maps.normalMap;
    m.normalScale.setScalar(relief);
    m.roughness=rough;
    m.roughnessMap=maps.roughnessMap||null;
    const c=new T.Color().fromArray(mean.map(n=>n/255)).convertSRGBToLinear();
    m.color.r/=c.r;m.color.g/=c.g;m.color.b/=c.b;
  }
  switch(name){
    case 'water':obj.castShadow=false;break;
    case 'gravel':
      pbr(groundMaps('gravel'),1.67,1.67,[179,172,161],1.24,.96);
      m.onBeforeCompile=shader=>{
        terraceSurface(shader);
        // The six recessed strips graze the stones. The broad amber bounce
        // fades independently from the narrow pool directly under each box.
        shader.fragmentShader=hashGL+"\n"+shader.fragmentShader.replace('#include <opaque_fragment>',`
          vec2 qPlot=abs(vLot.xy-vec2(-.21,24.9));
          float dxBed=abs(qPlot.x-1.53);
          float dyBed=min(qPlot.y,min(abs(vLot.y-22.),abs(vLot.y-27.71)));
          vec2 deltaBed=max(vec2(dxBed,dyBed)-vec2(.58,.945),vec2(0.));
          float dBed=length(deltaBed);
          vec2 doorSeat=max(abs(vLot.xy-vec2(-.21,28.776))-vec2(.91,.243),vec2(0.));
          float dBench=length(doorSeat);
          float dull=field(vLot.xy*2.924);
          float chip=mix(field(vLot.xy*74.),.5,smoothstep(.005,.022,length(fwidth(vLot.xy))));
          outgoingLight*=.84+.17*dull+.13*chip;
          outgoingLight*=.64+.36*smoothstep(.0,.29,dBed);
          outgoingLight*=.54+.46*smoothstep(.0,.48,dBench);
          float led=3.35*exp(-18.*dBed)+.455*exp(-4.52*dBed);
          float arch=abs(vLot.x+.21);
          led+=.103*exp(-.75*arch*arch)*(1.-smoothstep(3.75,4.87,qPlot.y));
          led+=.21*exp(-1.66*dBench);
          vec3 toneBed=vec3(1.,.371,.082)*(.71+chip*.53);
          led+=.049*exp(-.9*length(max(abs(vLot.xy-vec2(3.01,28.62))-vec2(.87,.13),vec2(0.))));
          outgoingLight+=dusk*diffuseColor.rgb*vec3(.09,.035,.012);
          outgoingLight+=dusk*toneBed*led*(.49+diffuseColor.rgb*1.49);
          #include <opaque_fragment>`);
      };break;
    case 'bedsoil':
      pbr(groundMaps('gravel'),.69,.69,[163,151,141],1.27,.99);
      m.onBeforeCompile=shader=>{
        terraceSurface(shader);
        shader.fragmentShader=hashGL+"\n"+shader.fragmentShader.replace('#include <opaque_fragment>',`
          // Soft vertical shadow under the cap and shallow raked furrows.
          float a=abs(abs(vLot.x+.21)-1.53);
          float b=min(abs(vLot.y-22.),min(abs(vLot.y-24.90),abs(vLot.y-27.71)));
          float edge=min(.52-a,.884-b);
          float tilt=field(vLot.xy*8.83);
          float rake=.86+.14*cos(49.8*vLot.x+tilt*1.76);
          float dirt=field(vLot.xy*36.);
          float soilContact=mix(.29,1.,smoothstep(.0,.12,edge));
          outgoingLight=(outgoingLight+diffuseColor.rgb*dusk*vec3(.42,.24,.093))*rake*soilContact*(.72+dirt*.87);
          #include <opaque_fragment>`);
      };break;
    case 'pondstairs':case 'submerged':
      pbr(groundMaps('rock',true),1.55,1.47,[161,152,137],.59,.85);break;
    case 'stone':case 'basin':case 'bank':
      pbr(groundMaps('gravel'),1.37,1.37,[174,170,159],.83,.93);break;
    case 'boards':case 'dock':
      pbr(rusticPBR,1.22,2.52,[112,93,73],.29,.97);
      m.roughnessMap=null;
      m.onBeforeCompile=shader=>{terraceSurface(shader);decking(shader)};
      break;
    case 'boulder':
      pbr(groundMaps('rock',true),1.54,1.21,[166,154,141],1.23,.95);
      m.onBeforeCompile=shader=>{
        outsideLighting(shader);
        // A smooth rock crosses the three projection axes. Weight its scan
        // and the normal slopes in world space to avoid stretched UV seams.
        shader.fragmentShader=hashGL+"\n"+shader.fragmentShader
          .replace('#include <map_fragment>',`
            vec3 stoneP=(vec4(-vViewPosition,1.)*viewMatrix).xyz+cameraPosition;
            vec3 stoneN=inverseTransformDirection(normalize(vNormal),viewMatrix);
            vec3 stoneW=pow(abs(stoneN),vec3(4.));
            stoneW/=max(.0001,dot(stoneW,vec3(1.)));
            vec3 coord=stoneP*vec3(.72,.91,.72);
            vec2 uvX=coord.zy,uvY=coord.xz,uvZ=coord.xy;
            vec3 scan=texture2D(map,uvX).rgb*stoneW.x+
                      texture2D(map,uvY).rgb*stoneW.y+
                      texture2D(map,uvZ).rgb*stoneW.z;
            float vein=stoneP.y*25.+3.*stoneP.x+1.7*field(stoneP.xz*4.);
            diffuseColor.rgb*=scan*(.738+.097*sin(vein)+.29*field(stoneP.xz*9.));
            diffuseColor.rgb*=mix(vec3(.34,.38,.22),vec3(1.),smoothstep(2.9,3.21,stoneP.y));
          `)
          .replace('#include <normal_fragment_maps>',`
            vec2 nx=texture2D(normalMap,uvX).rg*2.-1.;
            vec2 ny=texture2D(normalMap,uvY).rg*2.-1.;
            vec2 nz=texture2D(normalMap,uvZ).rg*2.-1.;
            vec3 slope=vec3(0.,nx.y,nx.x)*stoneW.x+vec3(ny.x,0.,ny.y)*stoneW.y+
                       vec3(nz,0.)*stoneW.z;
            slope-=stoneN*dot(slope,stoneN);
            normal=normalize(normal+mat3(viewMatrix)*slope*1.05);
          `)
          .replace('#include <roughnessmap_fragment>',`
            float roughnessFactor=roughness*(.38+.74*texture2D(roughnessMap,uvY).g);
          `);
      };break;
    case 'parasol':
      pbr(fabricPBR,.83,.83,[159,173,196],.19,.94);
      m.roughnessMap=null;break;
    case 'sunbed':case 'inlay':
    case 'foldingchair':
      pbr(rusticPBR,.48,1.39,[119,92,74],.28,.86,'horizontal');
      m.roughnessMap=null;break;
    case 'landing':case 'slate':case 'slate1':case 'slate2':case 'slate3':case 'slate4':
      pbr(groundMaps('rock',true),1.13,1.17,[175,164,150],.86,.94);break;
    case 'slats':
      pbr(rusticPBR,1.11,1.96,[114,91,74],.26,.9);
      m.roughnessMap=null;
      m.onBeforeCompile=shader=>{
        terraceSurface(shader);
        shader.fragmentShader=hashGL+"\n"+shader.fragmentShader.replace('#include <opaque_fragment>',`
          float variation=.88+.21*gardenHash(vec2(floor((vLot.x+.244)/.068),12.35));
          outgoingLight*=variation;
          float rimR=abs(length(vLot.xz-vec2(-.21,4.201))-.373);
          float halo=1.83*exp(-17.*rimR)+.36*exp(-4.4*rimR);
          float bounce=.19*exp(-1.95*length(vLot.xz-vec2(-.21,3.58)));
          bounce+=.058*exp(-1.06*length(vLot.xz-vec2(3.15,3.62)));
          outgoingLight+=(vec3(.43,.13,.036)+diffuseColor.rgb)*dusk*(halo+bounce);
          #include <opaque_fragment>`);
      };break;
    case 'worktop':
      pbr(groundMaps('rock',true),.58,.58,[168,162,149],.26,.65);
      m.onBeforeCompile=shader=>{
        terraceSurface(shader);
        shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
          float sinkBase=length(vLot.xy-vec2(2.707,28.837))-.143;
          float potBase=min(length(vLot.xy-vec2(3.62,28.902))-.074,length(vLot.xy-vec2(3.466,28.749))-.053);
          float baseDist=min(min(sinkBase,potBase),length(vLot.xy-vec2(3.189,28.921))-.116);
          outgoingLight+=diffuseColor.rgb*dusk*vec3(.38,.19,.069);
          outgoingLight*=.18+.82*smoothstep(-.02,.075,baseDist);
          #include <opaque_fragment>`);
      };break;
    case 'relief':case 'copper':case 'faucet':case 'fillet':
      if(name==='copper'){
        m.normalMap=plasterPBR.normalMap;projectFinish(obj,.24);
        m.normalScale.setScalar(.29);
      }
      m.onBeforeCompile=shader=>{
        terraceSurface(shader);
        shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
          float glint=smoothstep(.42,.91,abs(dot(normal,normalize(vViewPosition))));
          outgoingLight+=(.086+dusk*(.36+.29*glint))*vec3(.71,.286,.065)*(.26+diffuseColor.rgb);
          #include <opaque_fragment>`);
      };break;
    case 'pots':
      m.normalMap=plasterPBR.normalMap;projectFinish(obj,.42);
      m.normalScale.setScalar(.22);break;
    case 'steel':
      m.onBeforeCompile=shader=>{
        terraceSurface(shader);
        shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
          outgoingLight+=dusk*vec3(1.,.44,.122)*.83*exp(-33.*abs(vLot.z-2.975));
          #include <opaque_fragment>`);
      };break;
    case 'larch':case 'capping':
      pbr(rusticPBR,1.24,2.16,[108,88,68],.21,.82,'horizontal');
      m.roughnessMap=null;
      m.onBeforeCompile=shader=>{
        terraceSurface(shader);
        shader.fragmentShader=hashGL+"\n"+shader.fragmentShader.replace('#include <map_fragment>',`
          #include <map_fragment>
          float plank=floor((vLot.z-2.994)/((vLot.x<0.?.594:.504)-.076)*4.);
          float warm=gardenHash(floor(vLot.xy*vec2(.213,.33))+plank*3.135);
          diffuseColor.rgb*=.91+.187*warm;
          float lip=vLot.x<0.?3.512:3.422;
          float bottom=smoothstep(2.998,3.214,vLot.z);
          diffuseColor.rgb*=.59+.41*bottom;
          if(vLot.z<lip)diffuseColor.rgb*=1.-.28*exp(-33.*(lip-vLot.z));
        `).replace('#include <opaque_fragment>',`
          float wash=.56*exp(-29.*abs(vLot.z-2.969))+.164;
          float pillar=min(abs(vLot.y-21.28),min(abs(vLot.y-24.15),abs(vLot.y-26.98)));
          wash+=.11*exp(-2.7*pillar);
          outgoingLight+=vec3(1.,.485,.19)*dusk*wash*(diffuseColor.rgb+.048);
          #include <opaque_fragment>`);
      };break;
    case 'fascia':
    case 'deck':
      pbr(rusticPBR,.98,2.1,[115,93,72],.3,.89,'horizontal');
      m.roughnessMap=null;break;
    case 'cordwood':case 'firewood':pbr(groundMaps('bark'),.48,.82,[78,64,55],.68,.95,'horizontal');break;
    case 'cut':
      if(first)m.color.setHex(0xba8046);
      pbr(honeyPBR,.41,.28,[173,128,84],.75,.97);break;
    case 'endgrain':pbr(honeyPBR,.34,.29,[167,128,86],.5,.85);break;
    case 'pads':case 'sage':case 'bolster':case 'canvas':case 'linen':case 'olive':case 'oat':
      pbr(fabricPBR,.534,.534,[151,177,208],.31,.95);
      m.roughnessMap=null;
      m.onBeforeCompile=shader=>{
        terraceSurface(shader);
        shader.fragmentShader=hashGL+"\n"+shader.fragmentShader.replace('#include <map_fragment>',`
          #include <map_fragment>
          float wrinkle=field(vLot.xy*vec2(86.,32.)+vLot.z*12.);
          float weave=field(vLot.yz*vec2(15.,24.)-vLot.x*19.);
          diffuseColor.rgb*=.943+wrinkle*.065+.06*weave;
          if(vLot.y>28.3&&vLot.x<.81){
            totalEmissiveRadiance+=diffuseColor.rgb*dusk*vec3(.29,.128,.048);
          }
        `);
      };
      break;
    case 'cups':case 'stoneware':case 'clay':
      m.normalMap=plasterPBR.normalMap;projectFinish(obj,.31);
      m.normalScale.setScalar(.18);m.roughness=.39;break;
    case 'mat_counter_stone':
      m.color.setHex(0xada99d);
      pbr(groundMaps('rock',true),1.56,1.56,[169,156,145],.32,.72);break;
    case 'reeds':m.roughness=.92;break;
  }
  if(first)m.needsUpdate=true;
}

export function addGarden(ctx) {
  const source=ctx.root.getObjectByName('G_FULL_EXT_Garden_Water');
  if(!source)return;
  const zones=JSON.parse(source.userData.garden_zones);
  plantGarden(zones,ctx);
  pondSurface(source,ctx,zones);
}



// A compact height index for root, pebble and gravel placement. Read the exact
// exported triangle slopes, including the half-buried edge of the drive beds.
function groundIndex(root){
  const layers={}, cells=new Map(),v=new T.Vector3();
  root.traverse(o=>{
    const key=/EXT_(?:Yard_(?:Walk_)?|Garden_)(Lawn|Bank|Mulch|Basin|Stone|Dock|Gravel)$/.exec(o.name)?.[1];
    if(!key)return;
    const g=o.geometry,points=[];
    for(let i=0;i<g.attributes.position.count;i++){
      v.fromBufferAttribute(g.attributes.position,i).applyMatrix4(o.matrixWorld);
      points.push([v.x,-v.z,v.y]);
    }
    for(let i=0;i<g.index.count;i+=3){
      const [a,b,c]=[0,1,2].map(j=>points[g.index.getX(i+j)]);
      const ab=b.map((p,i)=>p-a[i]),ac=c.map((p,i)=>p-a[i]);
      const det=ab[0]*ac[1]-ac[0]*ab[1];
      if(det<=1e-10)continue;
      const tri={key,a,b,c,ab,ac,det};
      (layers[key]??=[]).push(tri);
      for(let x=floor(min(a[0],b[0],c[0])*2);x<=floor(max(a[0],b[0],c[0])*2);x++){
        for(let y=floor(min(a[1],b[1],c[1])*2);y<=floor(max(a[1],b[1],c[1])*2);y++){
          const k=x+y*128;
          if(!cells.has(k))cells.set(k,[]);
          cells.get(k).push(tri);
        }
      }
    }
  });
  return {layers,at(x,y){
    for(const tri of cells.get(floor(x*2)+floor(y*2)*128)||[]){
      const {a,ab,ac,det,key}=tri;
      const u=((x-a[0])*ac[1]-(y-a[1])*ac[0])/det;
      const v=((y-a[1])*ab[0]-(x-a[0])*ab[1])/det;
      if(u>=-.0001&&v>=-.0001&&u+v<=1.0001)return {key,z:a[2]+u*ab[2]+v*ac[2]};
    }
  }};
}

const rgb=hex=>new T.Color(hex).toArray();
const scale=(c,n)=>[c[0]*n,c[1]*n,c[2]*n];
const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
const pt=(p,r,a,z=0)=>[p[0]+r*cos(a),p[1]+r*sin(a),p[2]+z];
const blend=(a,b,t)=>[a[0]*(1-t)+b[0]*t,a[1]*(1-t)+b[1]*t,a[2]*(1-t)+b[2]*t];
const palette=s=>s.split(' ').map(v=>rgb(parseInt(v,16)));
const gold=2.3999632297;
let state=19784;
function random(){state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296}
const between=(a,b)=>a+(b-a)*random();
const pick=array=>array[floor(random()*array.length)];
const spin=()=>random()*TAU;
const inLoop=([x,y],loop)=>{
  let hit=false;
  for(let j=loop.length-1,i=0;i<loop.length;j=i++){
    const a=loop[j],b=loop[i];
    if((a[1]>y)!==(b[1]>y) && x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])hit=!hit;
  }
  return hit;
};
const contains=(zones,x,y)=>zones.some(path=>inLoop([x,y],path));

// All dimensions within a template are metres in the same coordinate frame
// as the plan. Each instance is rotated, tinted and scaled independently.
class Form {
  p=[];c=[];idx=[];n=[];
  vertex(p,c,n){
    this.p.push(p[0],p[2],-p[1]);
    this.c.push(...c);
    if(n)this.n.push(n[0],n[2],-n[1]);
    return this.p.length/3-1;
  }
  tri(a,b,c){this.idx.push(a,b,c)}
  quad(a,b,c,d){this.idx.push(a,b,c,a,c,d)}
  strip(a,b,r,c,d=c,phi=0,tip=.75){
    const m=this.vertex(pt(a,r,phi),c);
    this.vertex(pt(a,-r,phi),c);
    this.vertex(pt(b,-r*tip,phi),d);
    this.vertex(pt(b,r*tip,phi),d);
    this.quad(m,m+1,m+2,m+3);
  }
  // A lanceolate, gently cupped blade. Narrow evergreens and irises can
  // have a raised midrib while the distant grass uses fewer triangles.
  leaf(origin,angle,rise,radius,droop,width,color,segments=4,curve=.5,rib=0,twist=.5){
    const dir=angle+Math.PI/2;
    let prev;
    for(let j=0;j<=segments;j++){
      const t=j/segments,offset=radius*t*(1-curve+curve*t);
      const mid=pt(origin,offset,angle,rise*t-droop*t*t);
      const w=width*(.25+.8*sin(Math.PI*(.12+.83*t)))*(1-t**4);
      const hue=scale(color,(.19+.83*t));
      if(j===segments){
        const k=this.vertex(mid,hue);
        this.tri(prev,prev+1,k);
        if(rib)this.tri(prev+1,prev+2,k);
        break;
      }
      const f=dir+t*twist;
      const k=this.vertex(pt(mid,-w,f,.24*w),hue);
      if(rib)this.vertex(pt(mid,0,f,rib*w),scale(hue,1.18));
      this.vertex(pt(mid,w,f,.29*w),scale(hue,.86));
      if(j){
        this.quad(prev,prev+1,k+1,k);
        if(rib)this.quad(prev+1,prev+2,k+2,k+1);
      }
      prev=k;
    }
  }
  finish(){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(this.p,3));
    g.setAttribute('color',new T.Float32BufferAttribute(this.c,3));
    g.setIndex(this.idx);
    if(this.n.length===this.p.length)g.setAttribute('normal',new T.Float32BufferAttribute(this.n,3));
    else g.computeVertexNormals();
    return g;
  }
}

function vegetation(ctx){
  const m=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.89});
  m.onBeforeCompile=shader=>{
    ctx.outsideLighting(shader);
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',`
      #include <normal_fragment_begin>
      // A leaf transmits light as well as reflecting it. Blend the response
      // across the blade with light from above to avoid black, razor-thin tips.
      vec3 gardenUp=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz);
      normal=normalize(normal*.54+gardenUp*(.73-.17*dot(normal,gardenUp)));
    `);
  };
  return m;
}

function nursery(ctx){
  const green=vegetation(ctx);
  const mineral=new T.MeshStandardMaterial({vertexColors:true,roughness:.91});
  mineral.onBeforeCompile=ctx.outsideLighting;
  const species=new Map(),templates=new Map();
  const transform=new T.Object3D(),tint=new T.Color();
  const addType=(name,geometry,style='green',casts=true)=>{
    templates.set(name,{geometry,mat:style==='green'?green:mineral,casts});
  };
  function plant(type,x,y,z,w,h,theta=spin(),light=1,depth=w,zone=''){
    const key=zone+'/'+type;
    const row=species.get(key)??{type,list:[]};
    row.list.push(x,y,z,w,h,theta,light,depth);
    species.set(key,row);
  }
  function commit(){
    const group=new T.Group();
    ctx.camera.layers.enable(2);
    ctx.camera.layers.enable(3);
    group.name='Botanical detail';
    for(const [key,{type,list}]of species){
      const {geometry,mat,casts}=templates.get(type);
      const mesh=new T.InstancedMesh(geometry,mat,list.length/8);
      for(let i=0;i<list.length;i+=8){
        transform.position.set(list[i],list[i+2],-list[i+1]);
        transform.scale.set(list[i+3],list[i+4],list[i+7]);
        transform.rotation.y=list[i+5];
        transform.updateMatrix();
        mesh.setMatrixAt(i/8,transform.matrix);
        const gain=list[i+6];
        mesh.setColorAt(i/8,tint.setRGB(gain,gain,gain));
      }
      mesh.name='EXT_Yard_Foliage_Detail'+key;
      // Reflect silhouettes and flowers in the pond. Skip little stones
      // and individual lawn blades in all secondary cameras.
      mesh.layers.set(casts?3:2);
      mesh.castShadow=casts;
      mesh.receiveShadow=true;
      mesh.computeBoundingSphere();
      // Sub-centimetre details already have shaded roots. Keep the normal
      // pass for the architecture and the broad forms under the planting.
      ctx.aoMasks.push(mesh);
      group.add(mesh);
    }
    ctx.scene.add(group);
  }
  return {plant,addType,commit};
}


const green=palette('64782c 879143 6f8437 6b7829 859848 697935 a5a451');
const leafy=palette('355123 405d31 506632 4c6226 586f32 698340');
const silver=palette('607644 75a073 819458 728154 8ba172 91a473');
const straw=palette('c6ad6e c6ae81 cfba85 d6be90 e0d6a8');
const flower=palette('eee7ce fbf6dd f2efda f4f4e5 fbf6e8');
const purple=palette('5b3d8f 6f51ab 7252a6 8367b8 8867ba 644792');
const iris=palette('7363bb 65509e 594799 6f63b9 7458b0');
const grasses=palette('6b7828 758337 82963d 778942 536526 6d7f2f 71833b 8b903d');

// From the ground outward. The tight lawn is short and clipped, while the
// long culms along the pond include curved blades and branched panicles.
function lawnTuft(){
  const t=new Form();
  for(let j=0;j<(compact?14:24);j++){
    const a=spin(),r=.119*sqrt(random());
    const p=[r*cos(a),r*sin(a),-.006];
    const h=between(.026,.069),d=spin(),s=between(.0023,.0058);
    const c=pick(random()<.008?straw:grasses),n=[cos(a)*.25,sin(a)*.25,1];
    const l=t.vertex(pt(p,s,d),scale(c,.29),n);
    t.vertex(pt(p,-s,d),scale(c,.4),n);
    t.vertex(pt(p,between(.01,.045),d+1.47,h),scale(c,between(.78,1.42)),n);
    t.tri(l,l+1,l+2);
  }
  return t.finish();
}
function tuft(kind){
  const t=new Form();
  const rush=kind==='rush',plume=kind==='air',edge=kind==='edge';
  const n=edge?32:rush?69:plume?64:44;
  for(let j=0;j<n;j++){
    const r=sqrt(random()),a=j*gold+between(-.15,.15);
    const start=pt([0,0,-.013],r*(edge?.099:.113),a);
    const colour=pick(random()<.033?straw:rush?green:plume?grasses:green);
    const h=between(.68,1.13);
    if(edge){
      t.leaf(start,a,h*.24,.025+.083*r,h*(.036+.087*r),between(.003,.007),colour,2,1);
    }else if(rush){
      t.leaf(start,a,h*.69,.027+.203*r,h*(.044+.35*r*r),between(.0042,.011),colour,4,.87,0,between(-1.1,1));
    }else{
      t.leaf(start,a,.70*h,.066+r*.277,(.57*r*r+.092)*h,between(.0034,.008),colour,4,.8,0,between(-1.3,1.3));
    }
  }
  if(plume){
    for(let j=0;j<13;j++){
      const a=j*gold,r=between(.066,.28);
      const q=pick(straw),s=pick(green);
      const base=pt([0,0,-.013],r*.39,a);
      const top=pt(base,r*.62,a,between(.49,.87));
      t.strip(base,top,.0017,scale(s,.29),q,a+1.7,.57);
      const tip=pt(top,r*.39,a,.225);
      t.strip(top,tip,.0014,q,scale(q,1.2),a+1,.26);
      for(let l=0;l<7;l++){
        const th=a+l*gold;
        const start=blend(top,tip,.112*l);
        const end=pt(start,between(.016,.077)*(1-.07*l),th,between(.047,.127));
        t.strip(start,end,.00098,q,scale(q,1.15),th+1.53,.55);
        t.leaf(blend(start,end,.48),th,.061,.022,.012,.0041,q,2,.2);
      }
    }
  }
  return t.finish();
}

function salvia(){
  const t=new Form();
  for(let j=0;j<38;j++){
    const a=j*gold,r=sqrt(random());
    t.leaf(pt([0,0,-.018],.067*r,a),a,between(.19,.36),.094+r*.12,.09*r,.026,pick(leafy),3,.19,-.22);
  }
  for(let i=0;i<13;i++){
    const a=i*gold,d=between(.023,.156);
    const origin=pt([0,0,-.01],d*.5,a);
    const p=pt(origin,d*.63,a,between(.27,.54)),q=pt(p,.048,a,between(.16,.25));
    const stem=rgb(0x473446),base=pick(purple);
    t.strip(origin,p,.0029,scale(pick(leafy),.49),stem,a+1.1);
    t.strip(p,q,.0051,stem,base,a,.61);
    for(let j=0;j<6;j++)t.leaf(blend(origin,p,.25+.127*j),a+Math.PI*j,.059,.084-.008*j,.022,.012,pick(leafy),2,.43);
    for(let j=0;j<12;j++){
      const bloom=blend(p,q,j/12),size=.019*(1-.042*j),f=a+gold*j;
      const hue=scale(base,between(.81,1.47));
      for(let side=0;side<2;side++){
        let b=f+Math.PI*side;
        const k=t.vertex(bloom,scale(hue,.51));
        t.vertex(pt(bloom,size,b-.64,.008),hue);
        t.vertex(pt(bloom,size*1.18,b,.015),scale(hue,1.22));
        t.vertex(pt(bloom,size,b+.64,.009),hue);
        t.quad(k,k+1,k+2,k+3);
      }
    }
  }
  return t.finish();
}
function umbel(){
  const t=new Form();
  for(let i=0;i<34;i++){
    const a=i*gold;
    t.leaf(pt([0,0,-.013],.112*random(),a),a,.33,.08+.145*random(),between(.066,.25),.016,pick(silver),3,.42);
  }
  for(let i=0;i<9;i++){
    const a=i*gold,d=between(.055,.215);
    const p=pt([0,0,-.01],d*.48,a),q=pt(p,d*.66,a,between(.32,.581));
    const c=pick(silver);
    t.strip(p,q,.0025,scale(c,.28),c,a+1.4);
    for(let j=0;j<5;j++)
      t.leaf(blend(p,q,.31+.12*j),a+2.4*j,.082,.078,.035,.009,c,2,.17);
    const tilt=between(-.016,.016);
    for(let j=0;j<12;j++){
      const f=j*gold+a,r=.019*sqrt(j),h=.069-r*.184+tilt*cos(f);
      const head=pt(q,r,f,h);
      t.strip(q,head,.00112,c,pick(flower),f+.85);
      const w=between(.012,.022),shade=pick(flower);
      const core=t.vertex(head,scale(shade,.83));
      for(let l=0;l<7;l++)t.vertex(pt(head,w*between(.79,1.1),f+l*TAU/7,between(-.011,.002)),shade);
      for(let l=0;l<7;l++)t.tri(core,core+l+1,core+(l+1)%7+1);
    }
  }
  return t.finish();
}
function flagIris(){
  const t=new Form();
  for(let j=0;j<37;j++){
    const a=j*gold;
    t.leaf(pt([0,0,-.014],.091*random(),a),a,between(.51,.8),between(.03,.22),
           between(.059,.29),between(.008,.016),pick(leafy),5,.81,.18);
  }
  for(let i=0;i<6;i++){
    const a=i*gold,p=pt([0,0,-.012],.118*random(),a),q=pt(p,.062,a,between(.56,.827));
    const hue=pick(iris),c=pick(leafy);
    t.strip(p,q,.004,scale(c,.64),c,a+1.2);
    t.strip(p,q,.004,scale(c,.42),c,a+.35);
    const bud=pt(blend(p,q,.946),.029,a+1.85,.066);
    t.strip(blend(p,q,.82),bud,.0031,c,pick(green),a);
    t.leaf(bud,a,.033,.01,0,.009,hue,3,.16);
    for(let j=0;j<3;j++){
      const d=a+j*TAU/3;
      t.leaf(q,d,.054,.022,0,.013,scale(hue,1.22),4,.1,-.27);
      t.leaf(q,d+1,.044,.058,.064,.023,scale(hue,between(.84,1.18)),5,.41,.23);
      t.leaf(pt(q,0,0,.002),d+1,.027,.033,.024,.005,rgb(0xf4e7ad),3,.2);
    }
  }
  return t.finish();
}


function stone(c){
  const geometry=new T.IcosahedronGeometry(1,0);
  const p=geometry.attributes.position,colors=[];
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    const s=.97+.108*sin(x*25+y*9.32+z*13);
    p.setXYZ(i,x*s,y*s,z*s);
    colors.push(...scale(c,between(.85,1.1)*(.58+max(0,y)*.49)));
  }
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals();
  return geometry;
}

function plantGarden(zones,ctx) {
  const site=groundIndex(ctx.root);
  const {plant,addType,commit}=nursery(ctx);
  state=19784;
  addType('lawn',lawnTuft(),'green',false);
  addType('rush',tuft('rush'));
  addType('hair',tuft('hair'));
  addType('air',tuft('air'));
  addType('edge',tuft('edge'),'green',false);
  addType('sage',salvia());
  addType('white',umbel());
  addType('iris',flagIris());
  const stoneColours=palette('817568 716255 c7b69b a59b88 938579 685d48 93866f');
  stoneColours.forEach((c,i)=>addType('rock'+i,stone(c),'rock',false));

  // Draw roots on actual turf faces. The number per triangle is proportional
  // to its plan area, so the density is continuous across the old survey grid.
  for(const name of ['Lawn']){
    for(const {a,ab,ac,det}of site.layers[name]){
      const n=floor(det*.5*(compact?10:21)+random());
      for(let k=0;k<n;k++){
        const u=sqrt(random()),v=u*random();
        const x=a[0]+ab[0]*(u-v)+ac[0]*v,y=a[1]+ab[1]*(u-v)+ac[1]*v;
        const z=a[2]+ab[2]*(u-v)+ac[2]*v;
        if(x>26.36 && y< -6.21)continue;
        const trimmed=x<16&&y>17&&contains(zones.mown,x,y);
        const shade=.93+.088*sin(x*1.4+cos(y))+.065*cos(y*3.23+x*.4);
        const h=(trimmed?.59:.92)*between(.76,1.24);
        const w=between(.72,1.31);
        plant('lawn',x,y,z,w,h,spin(),shade*between(.82,1.31),w,
          floor((x+4)/9)+'.'+floor((y+11)/10));
      }
    }
  }
  // Irregular groups of small rounded stone through the shallows. Their
  // bases intersect the actual underwater shelf and the dry gravel.
  const pebble=(x,y,r)=>{
    const p=site.at(x,y);
    if(!p)return;
    const i=floor(random()*stoneColours.length);
    plant('rock'+i,x,y,p.z-r*.13,r,r*between(.42,.86),spin(),between(.68,1.32),r*between(.66,1.04));
  };
  const [left,middle,right,rear]=zones.swim;
  const south=zones.south;
  for(let j=0;j<(compact?420:930);j++){
    const along=between(0,7+2*(middle-south));
    const edge=along<middle-south?0:along<middle-south+7?1:2;
    const x=edge===1?left+along-(middle-south):edge===0?left:right;
    const y=edge===1?south:edge===0?middle-along:south+along-(middle-south+7);
    const f=[Math.PI,-Math.PI/2,0][edge],r=between(.009,.287);
    const u=x+r*cos(f),v=y+r*sin(f);
    const h=site.at(u,v);
    if(!h||h.key!=='Bank')continue;
    if(j%2===0)pebble(u,v,between(.007,.046));
    if(j%4===0 && u>left+.3)plant('edge',u,v,h.z,.68,between(.17,.59));
  }
  for(let j=0;j<310;j++){
    const x=between(left-.48,right+.48),y=between(south-.36,rear+.36);
    const h=site.at(x,y);
    if(h?.key==='Stone')pebble(x,y,between(.009,.024));
  }

  // The same sweeps as the drawn plan. Group plants in drifts rather than
  // distributing flowers uniformly. Keep open turf between the terrace and seat.
  function place(name,x,y,size,zone,light=1){
    const h=site.at(x,y);
    if(!h||!['Lawn','Bank','Mulch'].includes(h.key))return;
    if((x<4.82&&y>19.87)||(x>23.84&&y< -5.91))return;
    const width=size*between(.87,1.18);
    plant(name,x,y,h.z-.002,width,size*between(.83,1.14),spin(),light*between(.71,1.12),width,zone);
  }
  function drift(name,x,y,size,count,spread,zone,shape){
    const phase=spin();
    for(let i=0;i<count;i++){
      const d=spread*sqrt(i/count),phi=phase+i*gold;
      const a=x+cos(phi)*d,b=y+sin(phi)*d*between(.57,1.24);
      if(shape&&!contains(shape,a,b))continue;
      place(name,a,b,size*between(.76,1.16),zone);
    }
  }
  for(const [x,y,type,s,n,r] of [
    [12.1,21.29,'iris',.63,3,.23],[12.39,21.62,'white',.57,4,.34],
    [12.54,22.38,'hair',.61,4,.43],[12.31,26.07,'air',.78,4,.36]
  ])drift(type,x,y,s,n,r,'water',zones.margins);
  for(let j=0;j<245;j++){
    const x=between(11.89,13.),y=between(20.92,26.94);
    if(contains(zones.margins,x,y))place(random()<.65?'hair':'rush',x,y,between(.29,.71),'water');
  }
  for(let j=0;j<(compact?1130:2970);j++){
    const x=between(-3.1,4.53),y=between(20.281,29.25);
    if(site.at(x,y)?.key==='Gravel')pebble(x,y,between(.005,.018));
  }
  const zoneOf=(x,y)=>y<0?'drive':y>22?'rear':x>18?'east':'west';
  const spot=(x,y)=>sin(x*1.2-.3*y)+cos(y*1.68+x*.37)+.5*sin(4.1*x+y);
  for(let i=0;i<(compact?2450:3750);i++){
    const x=between(-2.84,27.31),y=between(-10,29.06);
    if(!contains(zones.border,x,y)||contains(zones.hedges,x,y))continue;
    const zone=zoneOf(x,y);
    const v=spot(x,y);
    const height=between(.66,1.27)*(zone==='west'?.74:1);
    place(v>1.36?'air':v<-.84?'hair':pick(['hair','hair','rush']),x,y,height,zone);
    if(random()<.17){
      const name=v>.71?'white':v<-.83?'sage':random()<.5?'air':'white';
      drift(name,x,y,height*.94,3,.54,zone,zones.border);
    }
  }
  for(const [x,y,name,n,height]of [
    [14.43,27.65,'air',9,1.43],
    [18.42,26.71,'white',6,1.23],[20.14,24.61,'sage',12,1.26],
    [21.02,23.57,'air',9,1.24],[21.84,18.06,'air',7,1.32],
    [22.71,16.58,'white',9,1.23],[22.97,14.40,'sage',12,1.15],
    [23.78,12.81,'air',7,1.34],[24.11,10.31,'white',6,1.05],
    [6.08,-4.68,'sage',8,1.07],[4.53,-5.16,'white',6,1.02],
    [4.02,-3.24,'air',6,1.14],[7.03,-1.53,'white',6,1.12],
    [15.24,-3.44,'sage',8,1.08],[17.18,-3.51,'white',7,1.14],
    [18.69,-1.86,'air',7,1.19],[19.10,-2.81,'sage',6,.99]
  ])drift(name,x,y,height,n,.84,zoneOf(x,y),y<0?zones.bed:zones.border);
  for(let i=0;i<420;i++){
    const x=between(3.06,19.96),y=between(-6.14,-.054);
    if(contains(zones.bed,x,y))
      place(pick(['sage','air','hair','white','hair','rush']),x,y,between(.42,.99),'drive');
  }
  commit();
}

// Six plan-space lightmaps, sampled on the receiver planes that were traced
// against this exact house. Keep the incoming sun and the fixtures separate.
const shelter={value:new T.DataTexture(new Uint8Array([255]),1,1,T.RedFormat)};
shelter.value.needsUpdate=true;
export const shelterReady=fetch(new URL('./shelter.bin?v=aaf10fc33d77',import.meta.url))
  .then(async response=>{
    if(!response.ok)throw Error('No garden lightmap');
    const bytes=new Uint8Array(await response.arrayBuffer());
    if(bytes.length!==512*512*6)throw Error('Incomplete garden lightmap');
    const map=new T.DataTexture(bytes,512,512*6,T.RedFormat);
    map.magFilter=map.minFilter=T.LinearFilter;
    map.needsUpdate=true;
    shelter.value.dispose();
    shelter.value=map;
  }).catch(e=>console.warn(e.message));
export function shelterLight(shader){
  shader.uniforms.sheltered=shelter;
  shader.fragmentShader=`
    uniform sampler2D sheltered;
    float skyAccess(vec3 p){
      float tile=-1.;
      vec2 uv=vec2(0.);
      if(abs(p.z-3.28)<.013&&p.x>11.&&p.y>=0.&&p.y<7.325){
        tile=0.; uv=(p.xy-vec2(11.,0.))/vec2(9.,7.325);
      }else if(p.y>15.&&p.z<3.088&&p.x<17.4){
        tile=1.; uv=(p.xy-vec2(-3.25,15.))/vec2(20.65,14.5);
      }else if(abs(p.y-(p.x<3.03?15.052:p.x<10.115?16.182:15.009))<.088&&p.z>2.918){
        tile=2.; uv=(p.xz-vec2(-.25,2.85))/vec2(15.,7.4);
      }else if(abs(p.x-14.575)<.086&&p.y>6.3&&p.z>2.918){
        tile=3.; uv=(p.yz-vec2(6.3,2.85))/vec2(9.1,7.4);
      }else if(abs(p.y)<.055&&p.z>3.){
        tile=4.; uv=(p.xz-vec2(2.9,3.))/vec2(11.5,7.24);
      }else if(p.z<2.96&&p.x>14.38){
        tile=5.; uv=(p.xy-vec2(14.38,-10.5))/vec2(13.37,40.);
      }
      if(tile<0.||any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.))))return 1.;
      vec2 k=clamp(uv,.001,.999);
      float weight=texture2D(sheltered,vec2(k.x,(tile+k.y)/6.)).r;
      float edge=min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y));
      return 1.-(1.-weight)*smoothstep(.0002,.011,edge);
    }
  `+shader.fragmentShader.replace('#include <aomap_fragment>',`
    #include <aomap_fragment>
    float exposureLot=skyAccess(vLot);
    reflectedLight.indirectDiffuse*=mix(.139,1.,exposureLot);
    reflectedLight.indirectSpecular*=mix(.17,1.,exposureLot);
  `);
}
// Mix two broad growing patterns across the cut grass. The path follows the
// right bank and bends gently into the deck. All coordinates are in metres.
export function lawnFinish(shader) {
  shader.fragmentShader=hashGL+"\n"+shader.fragmentShader.replace('#include <map_fragment>',`
    #include <map_fragment>
    vec2 pLot=vLot.xy;
    float lawnA=field(pLot*.43+.46*field(pLot*.72));
    float lawnB=field(pLot*1.82+.22*field(pLot*2.9));
    float lawnC=field(pLot*5.83+.24*field(pLot*8.97));
    float pathAxis=15.15-1.43*smoothstep(17.96,22.31,pLot.y)-1.48*smoothstep(22.74,27.84,pLot.y);
    float path=(1.-smoothstep(.39,.81,abs(pLot.x-pathAxis)+.115*(lawnB-.5)))*
               smoothstep(16.,18.,pLot.y)*(1.-smoothstep(27.83,28.5,pLot.y));
    float wheat=smoothstep(.48,.88,.43*lawnA+.38*lawnB+.19*lawnC);
    diffuseColor.rgb*=mix(vec3(.86,.89,.91),vec3(1.39,1.12,.884),wheat);
    diffuseColor.rgb*=.837+.221*lawnB+.133*lawnC+.073*path+.026*sin(3.92*pLot.x);
    diffuseColor.rgb+=path*vec3(.012,.007,.002);
  `);
}
