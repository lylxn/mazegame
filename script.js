/* ── state ── */
let maze=[],W=0,H=0;
let player={x:1.5,y:1.5};
let angle=Math.PI/2;
let mode='2d';
let gameRunning=false;
let startTime=0,stepCount=0,timerInterval=null,animId=null,lastFrame=0;
const keys={};
const dpadState={up:false,down:false,left:false,right:false};
const dpadIntervals={};

/* ── canvas refs ── */
const c2=document.getElementById('canvas2d');
const c3=document.getElementById('canvas3d');
const mm=document.getElementById('minimap');
const ctx2=c2.getContext('2d');
const ctx3=c3.getContext('2d');
const ctxm=mm.getContext('2d');

/* ── mode selection (locked once game starts) ── */
function selectMode(m){
  if(gameRunning)return;
  mode=m;
  document.getElementById('btn2d').classList.toggle('active',m==='2d');
  document.getElementById('btn3d').classList.toggle('active',m==='3d');
}

function lockMode(){
  document.getElementById('mode-pick').classList.add('locked');
}

/* ── size slider sync ── */
function sizeSliderInput(v){
  v=parseInt(v);
  if(v%2===0)v++;
  document.getElementById('size-slider').value=v;
  document.getElementById('size-num').value=v;
}
function sizeNumInput(v){
  v=parseInt(v)||5;
  v=Math.max(5,Math.min(71,v));
  if(v%2===0)v++;
  document.getElementById('size-slider').value=v;
  document.getElementById('size-num').value=v;
}
function getSize(){
  let v=parseInt(document.getElementById('size-slider').value)||51;
  if(v%2===0)v++;
  return Math.max(5,Math.min(71,v));
}

/* ── home ── */
function goHome(){
  gameRunning=false;
  clearInterval(timerInterval);
  if(animId){cancelAnimationFrame(animId);animId=null;}
  document.getElementById('win-overlay').style.display='none';
  document.getElementById('overlay').style.display='flex';
  document.getElementById('mode-pick').classList.remove('locked');
  c2.style.display='none';
  c3.style.display='none';
  mm.style.display='none';
  document.getElementById('crosshair').style.display='none';
  document.getElementById('dpad').style.display='none';
}

/* ── canvas sizing ── */
function setupCanvases(){
  const wrap=document.getElementById('game-wrap');
  const W2=wrap.clientWidth,H2=wrap.clientHeight;

  c2.width=W2; c2.height=H2;
  c3.width=W2; c3.height=H2;

  c2.style.display=mode==='2d'?'block':'none';
  c3.style.display=mode==='3d'?'block':'none';
  document.getElementById('crosshair').style.display=mode==='3d'?'block':'none';

  const mmSize=Math.min(130,Math.floor(W2/5));
  mm.width=mmSize; mm.height=mmSize;
  mm.style.display=mode==='3d'?'block':'none';

  // dpad: always in DOM, CSS hides on mouse devices
  document.getElementById('dpad').style.display='flex';
}

/* ── maze generation (recursive backtracker) ── */
/* ── maze uses cell grid with wall flags ──
   CW×CH cells, each cell has walls: N=1 S=2 E=4 W8=8
   bit SET = wall present, bit CLEAR = passage open        */
let CW=0,CH=0,cells=[];

function generateMaze(size){
  CW=size; CH=size;
  W=CW*2+1; H=CH*2+1;

  cells=Array.from({length:CH},()=>new Uint8Array(CW).fill(15));
  maze=Array.from({length:H},()=>new Uint8Array(W).fill(1));

  const visited=Array.from({length:CH},()=>new Uint8Array(CW).fill(0));
  const N=1,S=2,E=4,W8=8;
  const OPP={[N]:S,[S]:N,[E]:W8,[W8]:E};
  const MOVE={[N]:[0,-1],[S]:[0,1],[E]:[1,0],[W8]:[-1,0]};

  visited[0][0]=1;
  const stack=[[0,0]];
  while(stack.length){
    const[cx,cy]=stack[stack.length-1];
    const dirs=[N,S,E,W8].sort(()=>Math.random()-0.5);
    let moved=false;
    for(const d of dirs){
      const[dx,dy]=MOVE[d];
      const nx=cx+dx,ny=cy+dy;
      if(nx>=0&&nx<CW&&ny>=0&&ny<CH&&!visited[ny][nx]){
        cells[cy][cx]&=~d;
        cells[ny][nx]&=~OPP[d];
        visited[ny][nx]=1;
        stack.push([nx,ny]);
        moved=true;
        break;
      }
    }
    if(!moved)stack.pop();
  }

  // dead end erosion
  for(let pass=0;pass<14;pass++){
    for(let cy=0;cy<CH;cy++){
      for(let cx=0;cx<CW;cx++){
        if(cx===0&&cy===0)continue;
        if(cx===CW-1&&cy===CH-1)continue;
        const c=cells[cy][cx];
        let open=0;
        if(!(c&N))open++;
        if(!(c&S))open++;
        if(!(c&E))open++;
        if(!(c&W8))open++;
        if(open===1&&Math.random()<0.80){
          if(!(c&N)&&cy>0)   {cells[cy][cx]|=N; cells[cy-1][cx]|=S;}
          if(!(c&S)&&cy<CH-1){cells[cy][cx]|=S; cells[cy+1][cx]|=N;}
          if(!(c&E)&&cx<CW-1){cells[cy][cx]|=E; cells[cy][cx+1]|=W8;}
          if(!(c&W8)&&cx>0)  {cells[cy][cx]|=W8;cells[cy][cx-1]|=E;}
        }
      }
    }
  }

  // rebuild binary maze for raycaster collision
  for(let cy=0;cy<CH;cy++){
    for(let cx=0;cx<CW;cx++){
      const mx=cx*2+1,my=cy*2+1;
      maze[my][mx]=0;
      const c=cells[cy][cx];
      if(!(c&N)&&cy>0)   maze[my-1][mx]=0;
      if(!(c&S)&&cy<CH-1)maze[my+1][mx]=0;
      if(!(c&E)&&cx<CW-1)maze[my][mx+1]=0;
      if(!(c&W8)&&cx>0)  maze[my][mx-1]=0;
    }
  }

  maze[1][1]=0;maze[2][1]=0;maze[1][2]=0;
  maze[H-2][W-2]=0;maze[H-3][W-2]=0;maze[H-2][W-3]=0;
}

/* ── game start / reset ── */
function newGame(){
  const s=getSize();
  generateMaze(s);

  player={x:1.5,y:1.5};
  vel={x:0,y:0};
  trail=[];
  angle=Math.PI*0.5;
  stepCount=0;
  document.getElementById('steps').textContent='0';
  document.getElementById('timer').textContent='0:00';

  clearInterval(timerInterval);
  startTime=Date.now();
  timerInterval=setInterval(updateTimer,500);

  document.getElementById('win-overlay').style.display='none';
  document.getElementById('overlay').style.display='none';

  gameRunning=true;
  lockMode();
  setupCanvases();

  if(animId)cancelAnimationFrame(animId);
  lastFrame=performance.now();
  animId=requestAnimationFrame(loop);
}

function startGame(){newGame();}

/* ── timer ── */
function updateTimer(){
  if(!gameRunning)return;
  const s=Math.floor((Date.now()-startTime)/1000);
  document.getElementById('timer').textContent=
    `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;
}

/* ── win check ── */
function checkWin(){
  if(Math.floor(player.x)===W-2&&Math.floor(player.y)===H-2){
    gameRunning=false;
    clearInterval(timerInterval);
    const s=Math.floor((Date.now()-startTime)/1000);
    document.getElementById('win-msg').textContent=
      `Time: ${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}  ·  Steps: ${stepCount}`;
    document.getElementById('win-overlay').style.display='flex';
    document.getElementById('mode-pick').classList.remove('locked');
  }
}

/* ── collision ── */
function isWall(x,y){
  const gx=Math.floor(x),gy=Math.floor(y);
  if(gx<0||gx>=W||gy<0||gy>=H)return true;
  return maze[gy][gx]===1;
}

/* ── 2D movement — velocity + friction ── */
const spd2D=96;
const friction=0.88;
let vel={x:0,y:0};
let trail=[];

function move2D(dt){
  if(!gameRunning)return;
  const pad=0.18;
  let ax=0,ay=0;
  if(keys['ArrowUp']  ||keys['w']||keys['W']||dpadState.up)   ay-=1;
  if(keys['ArrowDown']||keys['s']||keys['S']||dpadState.down) ay+=1;
  if(keys['ArrowLeft']||keys['a']||keys['A']||dpadState.left) ax-=1;
  if(keys['ArrowRight']||keys['d']||keys['D']||dpadState.right)ax+=1;
  if(ax!==0&&ay!==0){ax*=0.707;ay*=0.707;}

  vel.x=(vel.x+ax*spd2D*dt)*friction;
  vel.y=(vel.y+ay*spd2D*dt)*friction;

  // x
  if(Math.abs(vel.x)>0.001){
    const nx=player.x+vel.x*dt;
    const xEdge=vel.x>0?nx+pad:nx-pad;
    if(!isWall(xEdge,player.y+pad)&&!isWall(xEdge,player.y-pad))
      player.x=nx;
    else vel.x=0;
  }
  // y
  if(Math.abs(vel.y)>0.001){
    const ny=player.y+vel.y*dt;
    const yEdge=vel.y>0?ny+pad:ny-pad;
    if(!isWall(player.x+pad,yEdge)&&!isWall(player.x-pad,yEdge))
      player.y=ny;
    else vel.y=0;
  }

  // trail
  trail.push({x:player.x,y:player.y,t:1});
  if(trail.length>28)trail.shift();

  if(ax!==0||ay!==0){
    stepCount++;
    document.getElementById('steps').textContent=stepCount;
  }
  checkWin();
}

/* ── 3D movement (smooth) ── */
function move3D(dt){
  const spd=3.8*dt;
  const tspd=2.5*dt;
  const pad=0.28;

  if(keys['ArrowLeft'] ||keys['a']||keys['A']||dpadState.left) angle-=tspd;
  if(keys['ArrowRight']||keys['d']||keys['D']||dpadState.right)angle+=tspd;

  let mx=0,my=0;
  if(keys['ArrowUp']  ||keys['w']||keys['W']||dpadState.up)  {mx+=Math.cos(angle)*spd;my+=Math.sin(angle)*spd;}
  if(keys['ArrowDown']||keys['s']||keys['S']||dpadState.down){mx-=Math.cos(angle)*spd;my-=Math.sin(angle)*spd;}

  if(mx!==0||my!==0){
    const nx=player.x+mx, ny=player.y+my;
    if(!isWall(nx+pad,player.y)&&!isWall(nx-pad,player.y)) player.x=nx;
    if(!isWall(player.x,ny+pad)&&!isWall(player.x,ny-pad)) player.y=ny;
    stepCount++;
    document.getElementById('steps').textContent=stepCount;
    checkWin();
  }
}

/* ── main loop ── */
function loop(ts){
  if(!gameRunning){animId=null;return;}
  const dt=Math.min((ts-lastFrame)/1000,0.05);
  lastFrame=ts;
  if(mode==='2d'){
    move2D(dt);
    draw2D();
  } else {
    move3D(dt);
    draw3D();
    drawMinimap();
  }
  animId=requestAnimationFrame(loop);
}

/* ── 2D renderer ── */
function draw2D(){
  const W2=c2.width,H2=c2.height;
  const pad=24;
  const cs=Math.max(4,Math.min(Math.floor((W2-pad*2)/CW),Math.floor((H2-pad*2)/CH)));
  const ox=Math.floor((W2-cs*CW)/2);
  const oy=Math.floor((H2-cs*CH)/2);
  const wt=Math.max(1,Math.round(cs*0.13));

  // bg
  ctx2.fillStyle='#080b12';
  ctx2.fillRect(0,0,W2,H2);

  // maze bg panel
  ctx2.fillStyle='#0c1018';
  ctx2.fillRect(ox,oy,cs*CW,cs*CH);

  // subtle grid lines for passage cells (every 2 cells = 1 passage)
  ctx2.strokeStyle='rgba(30,50,80,0.35)';
  ctx2.lineWidth=0.5;
  for(let cy=0;cy<=CH;cy++){
    ctx2.beginPath();
    ctx2.moveTo(ox,oy+cy*cs);
    ctx2.lineTo(ox+CW*cs,oy+cy*cs);
    ctx2.stroke();
  }
  for(let cx=0;cx<=CW;cx++){
    ctx2.beginPath();
    ctx2.moveTo(ox+cx*cs,oy);
    ctx2.lineTo(ox+cx*cs,oy+CH*cs);
    ctx2.stroke();
  }

  // walls
  const N=1,S=2,E=4,W8=8;
  ctx2.strokeStyle='#3a7bd5';
  ctx2.lineWidth=wt;
  ctx2.lineCap='square';
  for(let cy=0;cy<CH;cy++){
    for(let cx=0;cx<CW;cx++){
      const c=cells[cy][cx];
      const x1=ox+cx*cs, y1=oy+cy*cs;
      const x2=x1+cs,    y2=y1+cs;
      ctx2.beginPath();
      if(c&N){ctx2.moveTo(x1,y1);ctx2.lineTo(x2,y1);}
      if(c&S){ctx2.moveTo(x1,y2);ctx2.lineTo(x2,y2);}
      if(c&E){ctx2.moveTo(x2,y1);ctx2.lineTo(x2,y2);}
      if(c&W8){ctx2.moveTo(x1,y1);ctx2.lineTo(x1,y2);}
      ctx2.stroke();
    }
  }

  // outer border glow
  ctx2.shadowColor='#3a7bd5';
  ctx2.shadowBlur=12;
  ctx2.strokeStyle='#5a9bf5';
  ctx2.lineWidth=wt*2;
  ctx2.strokeRect(ox,oy,cs*CW,cs*CH);
  ctx2.shadowBlur=0;

  // goal — pulsing orange
  const pulse=0.75+0.25*Math.sin(Date.now()*0.004);
  const gx=ox+(CW-0.5)*cs;
  const gy=oy+(CH-0.5)*cs;
  const gr=Math.max(3,cs*0.32);
  ctx2.shadowColor='#ff6b35';
  ctx2.shadowBlur=gr*3*pulse;
  ctx2.beginPath();ctx2.arc(gx,gy,gr*pulse,0,Math.PI*2);
  ctx2.fillStyle='#ff6b35';ctx2.fill();
  ctx2.shadowBlur=0;

  // trail
  for(let i=0;i<trail.length;i++){
    const t=trail[i];
    const a=(i/trail.length)*0.45;
    const tx=ox+((t.x-1)/2)*cs;
    const ty=oy+((t.y-1)/2)*cs;
    const tr2=Math.max(1,cs*0.12*(i/trail.length));
    ctx2.beginPath();ctx2.arc(tx,ty,tr2,0,Math.PI*2);
    ctx2.fillStyle=`rgba(0,180,255,${a.toFixed(2)})`;
    ctx2.fill();
  }

  // player
  const px=ox+((player.x-1)/2)*cs;
  const py=oy+((player.y-1)/2)*cs;
  const pr=Math.max(3,cs*0.28);
  // outer glow
  ctx2.shadowColor='#00d4ff';
  ctx2.shadowBlur=pr*3;
  ctx2.beginPath();ctx2.arc(px,py,pr*1.4,0,Math.PI*2);
  ctx2.fillStyle='rgba(0,212,255,0.18)';ctx2.fill();
  // core
  ctx2.beginPath();ctx2.arc(px,py,pr,0,Math.PI*2);
  ctx2.fillStyle='#00d4ff';ctx2.fill();
  // bright center
  ctx2.shadowBlur=0;
  ctx2.beginPath();ctx2.arc(px,py,pr*0.4,0,Math.PI*2);
  ctx2.fillStyle='#ffffff';ctx2.fill();
}

/* ── 3D raycaster ── */
function draw3D(){
  const W2=c3.width,H2=c3.height;
  const HALF=H2>>1;

  // sky
  ctx3.fillStyle='#06060b';
  ctx3.fillRect(0,0,W2,HALF);
  // floor gradient
  const fg=ctx3.createLinearGradient(0,HALF,0,H2);
  fg.addColorStop(0,'#0d1018');
  fg.addColorStop(1,'#080a10');
  ctx3.fillStyle=fg;
  ctx3.fillRect(0,HALF,W2,HALF);

  const FOV=Math.PI/2.2;
  const MAX_DIST=18;

  for(let i=0;i<W2;i++){
    const rayA=angle-FOV/2+(FOV*i/W2);
    const rdx=Math.cos(rayA),rdy=Math.sin(rayA);

    let mx=Math.floor(player.x),my=Math.floor(player.y);
    const sx=rdx>0?1:-1,sy=rdy>0?1:-1;
    const dtx=Math.abs(1/rdx||1e10),dty=Math.abs(1/rdy||1e10);
    let tmx=rdx>0?(mx+1-player.x)*dtx:(player.x-mx)*dtx;
    let tmy=rdy>0?(my+1-player.y)*dty:(player.y-my)*dty;

    let hit=false,side=0,dist=0;
    for(let s=0;s<MAX_DIST*2&&!hit;s++){
      if(tmx<tmy){tmx+=dtx;mx+=sx;side=0;}
      else        {tmy+=dty;my+=sy;side=1;}
      if(mx<0||mx>=W||my<0||my>=H)break;
      if(maze[my][mx]===1){hit=true;dist=side===0?tmx-dtx:tmy-dty;}
    }
    if(!hit)continue;

    // fix fisheye
    dist*=Math.cos(rayA-angle);
    if(dist<0.05)dist=0.05;

    const lineH=Math.min(H2*3,Math.floor(H2/dist));
    const top=Math.max(0,HALF-(lineH>>1));
    const bot=Math.min(H2,HALF+(lineH>>1));

    // colour: distance + side shading
    const bright=Math.max(0,1-dist/MAX_DIST);
    const dim=side===0?1:0.6;
    // wall hit position for stripe texture
    let wallX=side===0?(player.y+dist*rdy):(player.x+dist*rdx);
    wallX-=Math.floor(wallX);
    const stripe=Math.floor(wallX*4); // 0-3 bands for subtle texture
    const tex=stripe%2===0?1:0.88;

    const rv=Math.floor(28*bright*dim*tex);
    const gv=Math.floor(44*bright*dim*tex);
    const bv=Math.floor(70*bright*dim*tex+bright*22);

    ctx3.fillStyle=`rgb(${rv},${gv},${bv})`;
    ctx3.fillRect(i,top,1,bot-top);

  }
}

/* ── minimap ── */
function drawMinimap(){
  const mW=mm.width,mH=mm.height;
  ctxm.fillStyle='rgba(8,8,14,0.88)';
  ctxm.fillRect(0,0,mW,mH);
  const cs=Math.min(mW/W,mH/H);
  for(let y=0;y<H;y++){
    for(let x=0;x<W;x++){
      ctxm.fillStyle=maze[y][x]===1?'#1c2a38':'#0b1018';
      ctxm.fillRect(Math.floor(x*cs),Math.floor(y*cs),Math.ceil(cs),Math.ceil(cs));
    }
  }
  ctxm.fillStyle='#ff6b35';
  ctxm.fillRect(Math.floor((W-2)*cs),Math.floor((H-2)*cs),Math.ceil(cs*1.5),Math.ceil(cs*1.5));
  ctxm.fillStyle='#00d4ff';
  const px=player.x*cs,py=player.y*cs;
  ctxm.beginPath();
  ctxm.arc(px,py,Math.max(2,cs*1.1),0,Math.PI*2);
  ctxm.fill();
  // direction indicator
  ctxm.strokeStyle='rgba(0,212,255,0.7)';
  ctxm.lineWidth=1.5;
  ctxm.beginPath();
  ctxm.moveTo(px,py);
  ctxm.lineTo(px+Math.cos(angle)*cs*2.5,py+Math.sin(angle)*cs*2.5);
  ctxm.stroke();
}

/* ── keyboard ── */
document.addEventListener('keydown',e=>{
  keys[e.key]=true;
  if(!gameRunning)return;
  if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(e.key))e.preventDefault();
});
document.addEventListener('keyup',e=>{keys[e.key]=false;});

/* ── d-pad ── */
function dpadDown(dir){
  const el=document.getElementById('dp-'+dir);
  if(el)el.classList.add('pressed');
  dpadState[dir]=true;
}
function dpadUp(dir){
  const el=document.getElementById('dp-'+dir);
  if(el)el.classList.remove('pressed');
  dpadState[dir]=false;
  clearInterval(dpadIntervals[dir]);
}

/* ── 3D touch-look (swipe to turn) ── */
let touchStart={x:0,y:0};
const gw=document.getElementById('game-wrap');
gw.addEventListener('touchstart',e=>{
  // only handle swipe-look in 3d, dpad handles movement
  if(e.target.closest('#dpad'))return;
  touchStart={x:e.touches[0].clientX,y:e.touches[0].clientY};
},{passive:true});
gw.addEventListener('touchmove',e=>{
  if(mode!=='3d'||!gameRunning)return;
  if(e.target.closest('#dpad'))return;
  const dx=e.touches[0].clientX-touchStart.x;
  angle+=dx*0.006;
  touchStart={x:e.touches[0].clientX,y:e.touches[0].clientY};
  e.preventDefault();
},{passive:false});

/* ── resize ── */
window.addEventListener('resize',()=>{if(gameRunning)setupCanvases();});
window.addEventListener('orientationchange',()=>{setTimeout(()=>{if(gameRunning)setupCanvases();},250);});