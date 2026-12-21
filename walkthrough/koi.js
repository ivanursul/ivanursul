/** Koi for the private pond. Mesh coordinates are fractions of body length,
 * nose toward +X, dorsal ridge toward +Y, left and right along Z. */
import * as T from './vendor/build/three.module.js';

const {sin,cos,PI,atan2,hypot,pow,max,min}=Math;
const tau=PI*2;
const clamp=v=>max(0,min(v,1));
const linear=hex=>new T.Color(hex).toArray();
const mix=(a,b,t)=>a.map((k,j)=>k+(b[j]-k)*t);
const tint=(c,a)=>c.map(v=>v*a);
const ivory=linear(0xf5eee1),red=linear(0xf65319),gold=linear(0xffb027),
      sumi=linear(0x1b2220),orange=linear(0xff7115),cream=linear(0xffebbc);
const sizes=[.618,.471,.578,.713,.52,.655,.542,.493];
const morphs=['kohaku','gold','sanke','showa','tancho','orange','sanke','kohaku'];

// Continuously differentiable paths. Fish follow the long outer shelf and
// counter-rotate over deeper water. Perturb speed and depth independently.
export function course(id,t){
  const outer=id<5;
  const phase=(outer?id/5:(id-5)/3)*tau;
  const a=(outer?.139:-.208)*t+phase+(outer?.89:2.14)+
      .158*sin(.32*t+id*5.143)+.074*cos(.61*t+id);
  const w=(outer?2.555:1.35)+.142*sin(.316*t+phase*3.2);
  const h=(outer?2.366:1.302)+.178*sin(.244*t+phase*2.1);
  const x=8.186+w*cos(a)+.093*sin(2*a+phase);
  const y=23.895+h*sin(a)+.12*cos(3*a+phase);
  const z=.246+.057*sin(.45*t+id*1.3)+.021*cos(1.04*t+phase)+
        .13*clamp((y-23.2)/1.8)*(.5+.5*cos(.28*t+id));
  return [x,y,z];
}
function markings(id,s,q,h){
  const a=id*1.48;
  const speckle=.092*sin(s*122+q*11)+.066*cos(s*233-q*9);
  const field=sin(28*s+a+.78*q)+.45*sin(12*s-.82*a+1.92*q)+.31*sin(56*s+3.19*q)+speckle;
  const black=cos(s*43+q*3-a*.8)+.41*sin(s*19+q*4.1+a)+speckle;
  let c;
  switch(morphs[id]){
    case 'gold':c=mix(gold,cream,.09+.35*(1-h));break;
    case 'orange':c=mix(orange,gold,.23+.16*cos(15*s+q));break;
    case 'tancho':c=mix(ivory,red,clamp(15*(1-((s-.128)/.077)**2-(q/.69)**2)));break;
    case 'sanke':case 'showa':
      c=mix(ivory,orange,clamp(8*(field+.02)));
      c=mix(c,sumi,clamp(15*(black-(morphs[id]==='showa'?.4:.871))));break;
    default:
      c=mix(ivory,red,clamp(10*(field+.22)));
  }
  return tint(mix(c,ivory,clamp((.04-h)*1.3)),.84+.21*max(0,h));
}

function carp(id){
  const p=[],color=[],faces=[],fin=[],pattern=[];
  function vertex(x,y,z,c,flex=0,a=0,scales=0){
    p.push(x,y,z);color.push(...c);fin.push(flex);pattern.push(a,scales);
    return p.length/3-1;
  }
  function quad(a,b,c,d){faces.push(a,b,d,b,c,d)}
  const n=76,m=38;
  // Broad head, fuller shoulder, paired gill covers and narrowing peduncle.
  const profile=[
    [0,.019,.018,-.029],[.03,.046,.035,-.02],[.098,.069,.064,-.011],
    [.159,.079,.079,-.005],[.214,.082,.088,-.001],[.284,.091,.104,.002],
    [.355,.093,.109,.003],[.45,.084,.100,.000],[.552,.068,.081,-.004],
    [.63,.051,.059,-.008],[.73,.033,.038,-.008],[.80,.022,.028,-.005],
    [.825,.019,.026,-.003]
  ];
  const section=new T.CatmullRomCurve3(profile.map(([s,w,h])=>new T.Vector3(s,w,h)));
  const flesh=1+.064*sin(id*1.53);
  for(let i=0;i<=n;i++){
    const u=i/n,coord=section.getPoint(u),s=coord.x;
    const j=min(profile.length-2,Math.floor(u*(profile.length-1)));
    const z=profile[j][3]+(profile[j+1][3]-profile[j][3])*(u*(profile.length-1)-j);
    for(let k=0;k<m;k++){
      const a=k*tau/m,h=cos(a),q=sin(a);
      const ridge=clamp((s-.19)*9)*clamp((.78-s)*12)*pow(max(0,h),9);
      const gill=s-.194-.024*h+.02*h*h;
      const g=1-.108*Math.exp(-gill*gill*24000)*q*q;
      const c=tint(markings(id,s,q,h),g*g);
      const idx=vertex(.463-s,z+coord.z*h*(1+ridge*.033),coord.y*q*flesh*g,c,0,
        atan2(q,h),clamp((s-.195)*22)*clamp((.826-s)*11));
      if(i){
        const l=k===0?idx+m-1:idx-1;
        quad(l-m,l,idx,idx-m);
      }
    }
  }
  for(let k=1;k<m-1;k++){
    faces.push(0,k,k+1,n*m,n*m+k+1,n*m+k);
  }
  // Fin membranes are fluted between rays, with swept tips and a deep
  // median fork on the tail. Both sides of every membrane are rendered.
  function sheet(rows,cols,point){
    for(let i=0;i<=rows;i++)for(let j=0;j<=cols;j++){
      const l=point(i/rows,j/cols,j);
      if(i&&j)quad(l-cols-2,l-1,l,l-cols-1);
    }
  }
  const membrane=mix(ivory,markings(id,.614,.04,.95),.38);
  const ray=(j,t)=>tint(membrane,(j%3===0?.96:.69)*(.64+t*.39));
  sheet(7,22,(t,v,j)=>{
    const q=2*v-1;
    const length=.126+.079*pow(Math.abs(q),1.33);
    return vertex(-.313-t*length,-.004+q*(.026+.097*t)+.004*t*sin(4*v),.003*sin(j*2)*t,ray(j,t));
  });
  sheet(3,18,(t,v,j)=>vertex(.2-.33*v-t*.037,
    .093-.031*v+.018*sin(PI*v)+t*(.012+.064*pow(sin(PI*v),.68)*(1.2-v)),
    .004*sin(j*2)*t,ray(j,t)));
  function oval(x,y,z,a,b,d,c){
    const lat=6,lon=10;
    sheet(lat,lon,(u,v)=>{
      const f=PI*(u-.5);
      return vertex(x+a*cos(f)*cos(tau*v),y+b*sin(f),z+d*cos(f)*sin(tau*v),c);
    });
  }
  for(const side of [-1,1]){
    for(let pair=0;pair<2;pair++){
      const k=pair?.61:1;
      sheet(5,13,(t,v,j)=>{
        const span=pow(sin(v*PI),.65);
        return vertex(.265-pair*.27-k*(.096*v+.085*t),
          -.029-.016*pair+.019*t*(.55-v)+.004*cos(j*3)*t,
          side*(.069-.026*pair+k*(.03+.094*span)*t),ray(j,t),side*t);
      });
    }
    // Eyes set laterally, with an iris, pupil and catchlight.
    oval(.354,.005,side*.068,.014,.014,.008,linear(0xca9f57));
    oval(.356,.007,side*.072,.011,.011,.007,linear(0x0c1415));
    oval(.36,.013,side*.077,.0025,.0025,.0025,ivory);
    sheet(4,1,(t,v)=>vertex(.454-.039*t,-.028-.024*t+(v-.5)*.003,side*(.014+.036*t),cream));
  }
  oval(.46,-.031,0,.006,.009,.018,linear(0xca946e));
  const g=new T.BufferGeometry();
  const bind=(key,values,size)=>g.setAttribute(key,new T.Float32BufferAttribute(values,size));
  bind('position',p,3);bind('color',color,3);bind('flex',fin,1);bind('scales',pattern,2);
  g.setIndex(faces);g.computeVertexNormals();
  return g;
}
export function makeKoi(scene,surface,submerge=()=>{}){
  const bodies=sizes.map((length,id)=>{
    const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.44,
        side:T.DoubleSide,metalness:.025});
    const phase={value:0},bend={value:0};
    material.onBeforeCompile=shader=>{
      shader.uniforms.stroke=phase;
      shader.uniforms.curve=bend;
      shader.vertexShader=`attribute float flex;
        attribute vec2 scales;
        uniform float stroke;
        uniform float curve;
        varying vec3 vScale;
        float wiggle(float s){
          return sin(s*7.45-stroke)*(.004+.126*s*s*s)+curve*(s-.32)*(s-.32);
        }
      `+shader.vertexShader
        .replace('#include <beginnormal_vertex>',`
          #include <beginnormal_vertex>
          float along=.463-position.x;
          float slope=(wiggle(along+.002)-wiggle(along-.002))*250.;
          objectNormal.xz=normalize(mat2(1.,-slope,slope,1.)*objectNormal.xz+vec2(1.e-7))*length(objectNormal.xz);
        `).replace('#include <begin_vertex>',`
          #include <begin_vertex>
          vScale=vec3(along,scales);
          transformed.z+=wiggle(along);
          transformed.x+=slope*position.z+max(0.,along-.36)*.029;
          transformed.y+=abs(flex)*.026*sin(stroke*.62+flex*.37+along*7.);
        `);
      shader.fragmentShader='varying vec3 vScale;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        vec2 cells=vec2(vScale.x*38.,vScale.y*4.35);
        cells.x+=mod(floor(cells.y),2.)*.5;
        vec2 q=fract(cells);
        float lip=fract(q.x+.92*(q.y-.5)*(q.y-.5));
        float weight=1.-smoothstep(.14,.98,fwidth(cells.y));
        diffuseColor.rgb*=1.+vScale.z*weight*(.125*lip-.15*(1.-smoothstep(.02,.17,lip)));
      `);
      submerge(shader);
    };
    const mesh=new T.Mesh(carp(id),material);
    mesh.name='Koi '+(id+1)+' · '+morphs[id];
    mesh.scale.setScalar(length);
    scene.add(mesh);
    return {mesh,phase,bend};
  });
  return t=>{
    bodies.forEach(({mesh,phase,bend},i)=>{
      const a=course(i,t-.07),b=course(i,t+.07),[x,y,d]=course(i,t);
      const h=atan2(b[1]-a[1],b[0]-a[0]);
      const speed=hypot(b[1]-a[1],b[0]-a[0])/.14;
      mesh.position.set(x,surface-d,-y);
      mesh.rotation.set(.06*sin(t*.9+i),h,atan2(a[2]-b[2],.14*speed),'YXZ');
      phase.value=6.8*t+.82*sin(t*1.26+i)+i*2.53;
      bend.value=(i<5?-.134:.155)+.044*sin(t*.8+i);
    });
  };
}
