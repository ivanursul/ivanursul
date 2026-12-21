// Plan coordinates are x east, y north and h above the garage, all in metres.
// Every support surface and obstacle comes from the exported Blender triangles.
import {Triangle,Vector3} from './vendor/build/three.module.js';

const R=.202, FURNITURE_R=.182, BODY=1.50, EYE=1.65, STEP=.217, EYE_RATE=2.95;
const GRID=.12;
// Leave room for negative site coordinates and the full driveway.
const cellKey=(i,j,h)=>(i+512+1024*(j+512))*256+Math.round(h*10)+32;
const ground=/^EXT_(?:terrace|porch)_stairs$|^L\d_(?:Slab|Stairs|Floor_Convectors|Convector_Case|Floor_Oak_Planks|Floor_Tiles_120x120|Sunken_Slab|Sunken_Steps|Terrace_Teak|Detail_BalcSlate|Detail_BathTiles|Bath1_FloorTiles|Spiral_Oak_Treads|Attic_Floor_Oak)$/;
const stairs=/^EXT_(?:terrace|porch)_stairs$|Stairs$|Sunken_Steps|Spiral_Oak_Treads/;
const structure=/Walls?|Slab|Shell|Lintel|Header|Door|Arch_Details|Stairs|Railing|Spiral|Window|Glass|Liners|Attic|^EXT_/;
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const probe=new Vector3(), closest=new Vector3();
const empty={floors:[],faces:[]};
function intersect(t,x,y){
  if(x<t.l-.00002 || x>t.r+.00002 || y<t.s-.00002 || y>t.n+.00002 || !t.det)return NaN;
  const {a,b,c}=t;
  const u=((x-a.x)*(c.y-a.y)-(y-a.y)*(c.x-a.x))/t.det;
  const v=((y-a.y)*(b.x-a.x)-(x-a.x)*(b.y-a.y))/t.det;
  if(u<-.00003 || v<-.00003 || u+v>1.00003)return NaN;
  return a.z+u*(b.z-a.z)+v*(c.z-a.z);
}

export class World{
  grid=new Map();
  last='';
  add(objectName,vertices,indices){
    const name=objectName.replace(/^(G_)?FULL_(L[0-3]_)?/,'');
    if(name==='EXT_Garden_Water'||name==='EXT_Site_Context'||/^EXT_(?:Distant_|Yard_Foliage_)/.test(name))return; // Scenic backdrop, outside the walk volume
    const net=name==='L2_Loft_Hammock_Net';
    const rim=name==='L3_Attic_Net_Frame';
    const yard=name.startsWith('EXT_Yard_Walk_');
    const steps=stairs.test(name), surface=ground.test(name)||net||rim||yard;
    const radius=structure.test(name)?R:FURNITURE_R;
    const body=/Foliage/.test(name)?1.81:BODY;
    const points=[];
    for(let i=0;i<vertices.length;i+=3)
      points.push(new Vector3(vertices[i],-vertices[i+2],vertices[i+1]));
    for(let i=0;i<(indices?.length??points.length);i+=3){
      const a=points[indices?.[i]??i],b=points[indices?.[i+1]??i+1],c=points[indices?.[i+2]??i+2];
      const l=Math.min(a.x,b.x,c.x),r=Math.max(a.x,b.x,c.x),
        s=Math.min(a.y,b.y,c.y),n=Math.max(a.y,b.y,c.y),
        lo=Math.min(a.z,b.z,c.z),hi=Math.max(a.z,b.z,c.z);
      const det=(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
      const floor=surface && (name!=='L1_Terrace_Teak' || hi<3.30);
      const support=floor && det>1e-11 && hi-lo < (net ? .04 : rim ? .18 : yard ? .40 : .001);
      // Allow the foot to overlap an adjacent riser. Support still has to
      // be on a real tread within STEP of the current one.
      const riser=floor || name==='EXT_Yard_CourtRisers' || name==='EXT_Garden_Landing' || name==='EXT_Garden_Liner' || name==='EXT_Garden_Submerged' || name==='EXT_Garden_Fascia' || name==='EXT_Garden_DockBase' || name==='L1_Stair_Liners' || name==='L0_StairInlays' || name==='L1_Sunken_Riser' || (name==='L3_Attic_White_Ceil' && hi<9.88);
      const toe=riser ? .416 : .079;
      const t={a,b,c,det,l,r,s,n,lo,hi,name,steps,net,radius,toe,body,tri:new Triangle(a,b,c)};
      for(let u=Math.floor((l-R)*2);u<=Math.floor((r+R)*2);u++)
        for(let v=Math.floor((s-R)*2);v<=Math.floor((n+R)*2);v++){
          const key=u+256*v;
          let cell=this.grid.get(key);
          if(!cell)this.grid.set(key,cell={faces:[],floors:[]});
          cell.faces.push(t);
          if(support)cell.floors.push(t);
        }
    }
  }
  cell(x,y){return this.grid.get(Math.floor(x*2)+256*Math.floor(y*2))??empty}
  support(x,y,h,range=STEP){
    let best;
    for(const t of this.cell(x,y).floors){
      if(t.lo>h+range || t.hi<h-range || (best&&t.hi<=best.z))continue;
      // A sole can straddle a mesh opening. Use the nearest real cord
      // under that sole, including the slope and sag of the Blender net.
      let z;
      if(t.net){
        const u=clamp(x,t.l,t.r),v=clamp(y,t.s,t.n);
        if((x-u)**2+(y-v)**2>.028**2)continue;
        z=intersect(t,u,v);
      }else z=intersect(t,x,y);
      if(z>=h-range && z<=h+range && (!best||z>best.z))best={z,steps:t.steps,name:t.name};
    }
    return best;
  }
  // Test arbitrary placement against the component reached from the entry.
  // A small capsule can fit *inside* some solid walls and roof voids. Face
  // distance alone cannot distinguish those poses from standing in a room.
  // The grid only gates teleports. Ordinary walking uses exact triangles.
  connect(x,y,h){
    const visited=new Set(), reachable=this.reachable=new Set(), queue=[];
    const visit=(i,j,z)=>{
      const a=i*GRID,b=j*GRID,ground=this.support(a,b,z);
      if(!ground)return;
      const key=cellKey(i,j,ground.z);
      if(visited.has(key))return;
      visited.add(key);
      if(this.contact(a,b,ground.z).depth>1e-6)return;
      reachable.add(key);
      queue.push({i,j,z:ground.z});
    };
    visit(Math.round(x/GRID),Math.round(y/GRID),h);
    for(let n=0;n<queue.length;n++){
      const {i,j,z}=queue[n];
      visit(i+1,j,z);visit(i-1,j,z);
      visit(i,j+1,z);visit(i,j-1,z);
    }
    this.last='';
    return reachable.size;
  }
  // Decode reachability samples for deterministic navigation sweeps.
  *landings(){
    for(const key of this.reachable){
      const cell=Math.floor(key/256);
      const x=((cell%1024)-512)*GRID,y=(Math.floor(cell/1024)-512)*GRID;
      const floor=this.support(x,y,((key%256)-32)/10,.051);
      if(!floor)throw Error('Lost support in reachability grid');
      yield [x,y,floor.z];
    }
  }
  canLand(x,y,h){
    const a=Math.round(x/GRID),b=Math.round(y/GRID);
    for(let i=a-1;i<=a+1;i++)for(let j=b-1;j<=b+1;j++){
      if((x-i*GRID)**2+(y-j*GRID)**2>R*R)continue;
      const ground=this.support(i*GRID,j*GRID,h);
      if(ground && this.reachable.has(cellKey(i,j,ground.z)))return true;
    }
    return false;
  }
  // Highest safe eye position under the nearby triangles. A vertical ray
  // misses the sides of the head on a slope and along the edges of treads.
  // Sweep a sphere upward, including tangencies to each edge and vertex.
  ceiling(x,y,h){
    const r=.133,rr=r*r;
    let cap=h+2.12;
    for(const t of this.cell(x,y).faces){
      if(t.lo>cap+r || t.hi<h+1.25 || x<t.l-r || x>t.r+r || y<t.s-r || y>t.n+r)continue;
      const {a,b,c}=t;
      if(t.det){
        // The upward face normal locates the actual point of tangency.
        const nx=(b.y-a.y)*(c.z-a.z)-(b.z-a.z)*(c.y-a.y);
        const ny=(b.z-a.z)*(c.x-a.x)-(b.x-a.x)*(c.z-a.z);
        const k=r*Math.sign(t.det)/Math.sqrt(nx*nx+ny*ny+t.det*t.det);
        const z=intersect(t,x+nx*k,y+ny*k)-t.det*k;
        if(z>h+1.2 && z<cap)cap=z;
      }
      for(let j=0;j<3;j++){
        const p=j===0?a:j===1?b:c,q=j===0?b:j===1?c:a;
        const dx=x-p.x,dy=y-p.y,u=q.x-p.x,v=q.y-p.y,w=q.z-p.z,L=u*u+v*v;
        let z;
        if(L<1e-15){
          const delta=rr-dx*dx-dy*dy;
          if(delta<=0)continue;
          z=Math.min(p.z,q.z)-Math.sqrt(delta);
        }else{
          const side=dx*v-dy*u;
          const disc=rr*L-side*side;
          if(disc<=0)continue;
          const f=clamp((dx*u+dy*v-w*Math.sqrt(disc/(L+w*w)))/L,0,1);
          const px=dx-u*f,py=dy-v*f;
          const delta=rr-px*px-py*py;
          if(delta<=0)continue;
          z=p.z+f*w-Math.sqrt(delta);
        }
        if(z>h+1.2 && z<cap)cap=z;
      }
    }
    return cap;
  }
  contact(x,y,h){
    // Distance from the vertical capsule spine to each triangle. The nearest
    // point is at an end cap or on an edge, except for a face crossing.
    let depth=0,nx=0,ny=0,name='';
    for(const t of this.cell(x,y).faces){
      const r=t.radius,bot=h+t.toe,top=h+t.body;
      if(t.hi<=bot || t.lo>=top || x<t.l-r || x>t.r+r || y<t.s-r || y>t.n+r)continue;
      const z0=bot+r,z1=top-r;
      let best=r*r-1e-10,bx,by,bz;
      for(let j=0;j<2;j++){
        const z=j?z1:z0;
        t.tri.closestPointToPoint(probe.set(x,y,z),closest);
        const dx=x-closest.x,dy=y-closest.y,dz=z-closest.z;
        const d=dx*dx+dy*dy+dz*dz;
        if(d<best){best=d;bx=dx;by=dy;bz=dz}
      }
      for(let j=0;j<3;j++){
        const a=j===0?t.a:j===1?t.b:t.c, b=j===0?t.b:j===1?t.c:t.a;
        const u=b.x-a.x,v=b.y-a.y,d=u*u+v*v;
        const f=d>1e-18?clamp(((x-a.x)*u+(y-a.y)*v)/d,0,1):0;
        const z=a.z+f*(b.z-a.z);
        if(d>1e-18 ? z<z0 || z>z1 : Math.max(a.z,b.z)<z0 || Math.min(a.z,b.z)>z1)continue;
        const dx=x-a.x-u*f,dy=y-a.y-v*f,k=dx*dx+dy*dy;
        if(k<best){best=k;bx=dx;by=dy;bz=0}
      }
      if(bx===undefined){
        // A thin horizontal face can cross the middle of the capsule
        // without touching either of its spherical caps or a triangle edge.
        const cut=intersect(t,x,y);
        if(cut>z0 && cut<z1){
          this.last=t.name;
          return {depth:r,nx:0,ny:0,name:t.name};
        }
        continue;
      }
      const horizontal=Math.hypot(bx,by);
      const push=Math.sqrt(Math.max(0,r*r-bz*bz))-horizontal;
      if(push>depth){
        depth=push;name=t.name;
        nx=horizontal>1e-8?bx/horizontal:0;
        ny=horizontal>1e-8?by/horizontal:0;
      }
    }
    if(depth)this.last=name;
    return {depth,nx,ny,name};
  }
}

export class Walker{
  constructor(world){this.world=world}
  stop(){this.vx=this.vy=0}
  warp(x,y,h,range=.25){
    const ground=this.world.support(x,y,h,range);
    if(!ground || !this.world.canLand(x,y,ground.z) || this.world.contact(x,y,ground.z).depth>1e-6)return false;
    this.x=x;this.y=y;this.h=this.viewFloor=ground.z;
    this.steps=ground.steps;this.phase=0;this.stop();this.resting=true;
    this.height=Math.min(EYE,this.world.ceiling(x,y,this.h)-this.h-.024);
    this.eye=this.h+this.height;
    return true;
  }
  tryMove(dx,dy,originX=this.x,originY=this.y,budget=Math.hypot(dx,dy)){
    let x=this.x+dx,y=this.y+dy;
    for(let i=0;i<5;i++){
      // Projections onto an oblique wall can point along the same tangent
      // on both axis retries. Share one substep and recheck the limited pose.
      const ox=x-originX,oy=y-originY;
      if(ox*ox+oy*oy>budget*budget+1e-14){
        const fraction=budget/Math.hypot(ox,oy);
        x=originX+ox*fraction;y=originY+oy*fraction;
      }
      const g=this.world.support(x,y,this.h);
      if(!g)return false;
      const {depth,nx,ny}=this.world.contact(x,y,g.z);
      if(depth<1e-6){
        this.x=x;this.y=y;this.h=g.z;this.steps=g.steps;
        return true;
      }
      x+=nx*(depth+.00015);y+=ny*(depth+.00015);
      const toward=Math.min(0,this.vx*nx+this.vy*ny);
      this.vx-=nx*toward;this.vy-=ny*toward;
    }
    return false;
  }
  ahead(scale){
    const x=this.x+this.vx*scale, y=this.y+this.vy*scale;
    const cap=this.world.ceiling(x,y,this.h);
    // Probe only where we could actually walk. A high cabinet or a wall
    // beyond a turn must not cause an unnecessary crouch.
    if(cap<this.h+EYE+.024){
      const g=this.world.support(x,y,this.h);
      if(!g || this.world.contact(x,y,g.z).depth>1e-6)return Infinity;
    }
    return cap;
  }
  update(x,y,sprint,dt,pace=1){
    if(dt<=0)return;
    if(!x&&!y&&!this.vx&&!this.vy && this.resting)return;
    this.resting=false;
    dt=Math.min(dt,.10);
    const rate=clamp(pace,1,3);
    const targetSpeed=Math.min(7.8,(sprint?4.45:2.23)*rate);
    // Keep horizontal substeps short at full sprint even at low frame rates.
    const count=Math.ceil(dt*Math.max(120,Math.max(targetSpeed,Math.hypot(this.vx,this.vy))/.036)),t=dt/count;
    const input=Math.hypot(x,y);
    const brake=Math.max(rate,Math.hypot(this.vx,this.vy)/4.45);
    const smooth=1-Math.exp(-(input?14*rate:21*brake)*t);
    for(let i=0;i<count;i++){
      // On treads keep the same measured safe cadence at every boost.
      const cap=this.steps ? Math.min(2.15,(sprint?2.15:1.5)*rate) : targetSpeed;
      const k=cap/Math.max(1,input);
      this.vx+=(x*k-this.vx)*smooth;
      this.vy+=(y*k-this.vy)*smooth;
      if(this.steps && rate>1) {
        const f=Math.min(1,2.15/Math.max(.01,Math.hypot(this.vx,this.vy)));
        this.vx*=f; this.vy*=f;
      }
      const dx=this.vx*t,dy=this.vy*t;
      const previousX=this.x,previousY=this.y,previousH=this.h,previousSteps=this.steps;
      if(Math.abs(dx)+Math.abs(dy)>1e-7 && !this.tryMove(dx,dy)){
        if(!dx||!this.tryMove(dx,0))this.vx=0;
        if(!dy||!this.tryMove(0,dy,previousX,previousY,Math.hypot(dx,dy)))this.vy=0;
      }
      // When a sharp turn reveals a low edge, slow the approach while
      // crouching. Neither the head nor the near plane can cross a face.
      const ceiling=this.world.ceiling(this.x,this.y,this.h);
      let now=ceiling;
      if(ceiling<this.eye-EYE_RATE*t){
        const mx=this.x-previousX,my=this.y-previousY;
        let lo=0,hi=1;
        this.x=previousX;this.y=previousY;this.h=previousH;this.steps=previousSteps;
        now=this.world.ceiling(this.x,this.y,this.h);
        for(let j=0;j<6;j++){
          const f=(lo+hi)/2,x=previousX+f*mx,y=previousY+f*my;
          const g=this.world.support(x,y,previousH);
          const limit=g?this.world.ceiling(x,y,g.z):-Infinity;
          if(limit<this.eye-EYE_RATE*t || this.world.contact(x,y,g.z).depth>1e-6)hi=f;
          else {
            lo=f;this.x=x;this.y=y;this.h=g.z;this.steps=g.steps;now=limit;
          }
        }
      }
      const speed=Math.hypot(this.vx,this.vy);
      this.viewFloor+=clamp((this.h-this.viewFloor)*(1-Math.exp(-13*t)),-2.65*t,2.65*t);
      const scale=.34/Math.max(1,speed);
      const soon=speed>.01?this.ahead(scale):now;
      const mid=speed>.01?this.ahead(scale*.5):now;
      const target=clamp(Math.min(ceiling,mid,soon)-this.h-.024,1.32,EYE);
      this.height+=(target-this.height)*(1-Math.exp(-(target<this.height?17:7)*t));
      this.phase+=t*speed*7.5;
      const goal=this.viewFloor+this.height+Math.sin(this.phase)*.007*Math.min(1,speed);
      this.eye=Math.min(now,this.eye+clamp(Math.min(ceiling,goal)-this.eye,-EYE_RATE*t,EYE_RATE*t));
      if(!input && speed<.00001 && Math.abs(this.viewFloor-this.h)<.00001 &&
         Math.abs(target-this.height)<.00001 && Math.abs(this.eye-goal)<.00001){
        this.stop();this.resting=true;
        break;
      }
    }
  }
}
