// Plan metres only. The map is extracted from Blender with phase1/land/map.py.
const byId=id=>document.getElementById(id);
const map=byId('map'),pin=byId('pin'),fly=byId('fly');
const embedded=parent!==window;
const params=new URLSearchParams(location.search);
const emit=(message)=>parent.postMessage(message,location.origin);
const clamp=(v,a,b)=>Math.max(a,Math.min(v,b));
const meter=(v,digits=1)=>(v>.05?'+':'')+v.toLocaleString('uk-UA',{minimumFractionDigits:digits,maximumFractionDigits:digits})+' м';
const place=(el,x,y)=>{el.style.left=(x*100)+'%';el.style.top=(y*100)+'%'};
const presets=[[11.025,-10.5],[-114,19],[11.025,-152],[13.,31.]];
let selected=presets[2],view;
if(embedded){
  byId('back').textContent='Закрити ×';
  byId('back').onclick=e=>{e.preventDefault();emit({type:'map-close'})};
  window.addEventListener('keydown',e=>{
    if(e.code==='Escape'||e.code==='KeyM')emit({type:'map-close'});
  });
}
function profile(data){
  const pos=x=>31+(x+220)*.935;
  const h=y=>37-y*6.3;
  const a=data.profile.filter(([x,z])=>x<data.south && z!==null);
  const b=data.profile.filter(([x,z])=>x>data.north && z!==null);
  const label=(x,y,s,align='start')=>'<text x="'+x+'" y="'+y+'" text-anchor="'+align+'">'+s+'</text>';
  let svg='';
  for(const level of [0,-5,-10]){
    svg+='<path d="M31 '+h(level)+'H425" stroke="#bac9bd" fill="none" stroke-dasharray="'+(level?'3 4':'none')+'"/>';
    svg+=label(22,h(level)+4,String(level),'end');
  }
  svg+='<rect x="'+pos(data.south)+'" y="21" width="'+((data.north-data.south)*.935)+'" height="85" rx="1" fill="#b85c3922"/>';
  for(const run of [a,b]){
    const line='M'+run.map(([x,z])=>pos(x).toFixed(1)+' '+h(z).toFixed(1)).join('L');
    svg+='<path d="'+line+'L'+pos(run.at(-1)[0])+' 106 H'+pos(run[0][0])+'Z" fill="#64917322"/>';
    svg+='<path d="'+line+'" fill="none" stroke="#21574b" stroke-width="2.1"/>';
  }
  const min=a.reduce((o,k)=>k[1]<o[1]?k:o);
  const max=b.reduce((o,k)=>k[1]>o[1]?k:o);
  for(const [x,z] of [min,max]){
    svg+='<circle cx="'+pos(x)+'" cy="'+h(z)+'" r="3.6" fill="#225848"/>';
    svg+=label(pos(x),h(z)+(x<0?-13:-10),meter(z),'middle');
  }
  svg+=label(pos(9.5),13,'Двір','middle')+label(31,126,'До поля')+label(425,126,'За будинком','end');
  byId('graph').innerHTML=svg;
}
function ready(data,grid){
  const {origin:[left,top],dimension:n,step,cx,cy}=data;
  const span=step*(n-1);
  const pixel=([x,y])=>[(x-left)/span,(top-y)/span];
  const xy=(u,v)=>[left+span*u,top-span*v];
  byId('north').lastElementChild.style.transform='rotate('+data.angle+'deg)';
  byId('lo').textContent=meter(Math.round(data.min),0);
  byId('hi').textContent=meter(Math.round(data.max),0);
  const camera=pixel([+params.get('x'),+params.get('y')]);
  if(params.has('x')&&params.has('y')&&camera.every(k=>k>=0&&k<=1)){
    place(byId('me'),...camera);
    byId('me').style.display='block';
    byId('mylabel').hidden=false;
  }
  function set(point,active){
    const [u,v]=pixel(point).map(t=>clamp(t,0,1));
    const [x,y]=selected=xy(u,v);
    place(pin,u,v);
    const lot=x>=data.west&&x<=data.east&&y>=data.south&&y<=data.north;
    const gate=active===0;
    const z=grid[Math.round(v*(n-1))*n+Math.round(u*(n-1))];
    const near=lot||z===-32768;
    const elevation=near?0:z*data.heightScale;
    const distance=Math.hypot(x-cx,y-cy);
    byId('value').textContent=gate?'0,0 м':near?'Ділянка':meter(elevation);
    byId('distance').textContent=gate?'В’їзд':near?'Рівні проєкту':Math.round(distance)+' м до центру';
    view=gate?{view:11}:near?{view:9}:{
      px:+x.toFixed(2),pz:+(-y).toFixed(2),py:+(data.level+clamp(.25*distance+18,23,98)+elevation).toFixed(2),
      yaw:+Math.atan2(x-cx,cy-y).toFixed(5),mode:'fly',visit:1,
      fov:distance>230?37:53
    };
    if(!near&&!gate)view.pitch=+Math.atan2(7.1-view.py,distance).toFixed(5);
    document.querySelectorAll('[data-view]').forEach((e,j)=>e.classList.toggle('on',j===active));
  }
  map.addEventListener('click',e=>{
    if(e.target.closest('button'))return;
    const b=map.getBoundingClientRect();
    set(xy((e.clientX-b.left)/b.width,(e.clientY-b.top)/b.height));
  });
  map.addEventListener('keydown',e=>{
    if(e.target!==map)return;
    const k={ArrowUp:[0,10],ArrowDown:[0,-10],ArrowRight:[10,0],ArrowLeft:[-10,0]}[e.code];
    if(k){e.preventDefault();set(selected.map((x,i)=>x+k[i]));}
    if(e.code==='Enter')fly.click();
  });
  document.querySelectorAll('[data-view]').forEach((el,i)=>el.onclick=()=>set(presets[i],i));
  byId('line').onclick=e=>{
    const on=e.currentTarget.getAttribute('aria-pressed')==='true';
    byId('axis').style.display=on?'none':'block';
    e.currentTarget.setAttribute('aria-pressed',String(!on));
    e.currentTarget.textContent=on?'Показати розріз':'Сховати розріз';
  };
  fly.disabled=false;
  fly.onclick=()=>{
    if(embedded)emit({type:'map-fly',view});
    else location.assign('../?'+new URLSearchParams(view));
  };
  profile(data);set(selected,2);
}
async function read(name){
  const r=await fetch(name);
  if(!r.ok)throw Error(name);
  return name.endsWith('.bin')?new Int16Array(await r.arrayBuffer()):r.json();
}
Promise.all([read('layout.json'),read('field.bin')]).then(([data,grid])=>{
  if(grid.length!==data.dimension**2)throw Error('Incomplete terrain');
  ready(data,grid);
}).catch(err=>{byId('warn').style.display='block';console.error(err)});
