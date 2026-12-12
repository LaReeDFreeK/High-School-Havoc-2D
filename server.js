const express=require("express");
const http=require("http");
const {Server}=require("socket.io");
const app=express(),server=http.createServer(app),io=new Server(server);
app.use(express.static(__dirname));
const WORLD={w:1600,h:1200},players={},inputs={},npcs=[];
const first=["Alex","Jake","Oliver","Noah","Ethan","Lucas","Max","Charlie","Daniel","Ryan","Sam","Leo","Mason","Tyler","Oscar","Liam","Ben","Kai","Zoe","Emma","Mia","Ava","Chloe","Ruby","Sophie","Lily","Grace","Ella","Amelia","Jade"];
const last=["Smith","Johnson","Brown","Wilson","Taylor","Anderson","Thomas","White","Martin","Clark","Walker","Hall","Young","King","Scott","Green","Adams","Baker","Hill","Cooper"];
const colors=["#d95763","#4779ce","#48a76b","#d6a63a","#a35ec5","#e77b39","#4eb6ba","#eeeeee"];
const rand=(a,b)=>Math.random()*(b-a)+a,pick=a=>a[Math.floor(Math.random()*a.length)];
const makeName=()=>pick(first)+" "+pick(last),dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const notice=(id,text)=>io.to(id).emit("notice",{text});
function remove(id){delete players[id];delete inputs[id]}
function makeNPC(type,i){return{id:type+i,name:type==="teacher"?"Teacher "+makeName():makeName(),type,x:rand(80,1520),y:rand(60,1160),color:type==="teacher"?"#282d48":pick(colors),health:100,dir:rand(0,6.28),cooldown:0,stun:0,alerted:false}}
for(let i=0;i<44;i++)npcs.push(makeNPC("student",i));
for(let i=0;i<7;i++)npcs.push(makeNPC("teacher",i));

function cleanName(s){return String(s||"").replace(/[^a-zA-Z0-9 _-]/g,"").trim().slice(0,18)||makeName()}
function outside(p){return p.y>900}
io.on("connection",socket=>{
 socket.on("join",data=>{
  if(players[socket.id])return;
  const p={id:socket.id,name:cleanName(data&&data.name),type:"player",x:800+rand(-35,35),y:740+rand(-35,35),color:"#3178ec",health:100,reputation:0,warnings:0,alert:0,cooldown:0,stun:0,expelled:false,outside:false};
  players[socket.id]=p;inputs[socket.id]={};socket.emit("joined",{player:p});notice(socket.id,"Welcome! The south gate leads to the town. Sneak past staff.");
 });
 socket.on("input",d=>{if(players[socket.id]&&d)inputs[socket.id]=d});
 socket.on("interact",()=>{
  const p=players[socket.id];if(!p||p.expelled)return;
  const gate={x:800,y:836};
  if(dist(p,gate)<75){
   if(p.outside){p.x=800;p.y=790;p.outside=false;notice(socket.id,"You slipped back onto campus.");}
   else if(p.alert>55){notice(socket.id,"Too suspicious! Lose the staff before leaving.");}
   else{p.x=800;p.y=890;p.outside=true;notice(socket.id,"You snuck out! Explore the town.");}
  }else if(p.outside&&p.y<900&&p.y>810){p.x=800;p.y=790;p.outside=false;notice(socket.id,"Back at school.");}
  else notice(socket.id,"Find the SOUTH SCHOOL GATE to sneak out or return.");
 });
 socket.on("punch",()=>{
  const p=players[socket.id];if(!p||p.expelled||p.cooldown>0)return;
  const target=[...npcs,...Object.values(players).filter(q=>q.id!==socket.id)].filter(t=>dist(p,t)<43).sort((a,b)=>dist(p,a)-dist(p,b))[0];
  p.cooldown=7;if(!target)return;
  target.health-=22;target.stun=8;p.reputation+=target.type==="teacher"?12:5;
  if(target.type==="teacher"){p.alert=Math.min(100,p.alert+45);p.warnings++;notice(socket.id,"You attacked a teacher! Warning "+p.warnings+"/3");}
  else{notice(socket.id,"You hit "+target.name+"!");if(target.type==="player")notice(target.id,p.name+" punched you!");}
  if(target.type==="player"&&target.health<=0){target.health=100;target.x=800;target.y=740;target.stun=25;notice(target.id,"Knocked out! You woke up on campus.");}
  if(target.type!=="player"&&target.health<=0){const ix=npcs.indexOf(target);if(ix>=0){npcs.splice(ix,1);setTimeout(()=>npcs.push(makeNPC("student",Date.now())),6000)}}
  if(p.warnings>=3){p.expelled=true;io.to(socket.id).emit("expelled");remove(socket.id)}
 });
 socket.on("leave",()=>remove(socket.id));socket.on("disconnect",()=>remove(socket.id));
});

setInterval(()=>{
 for(const p of Object.values(players)){
  if(p.cooldown>0)p.cooldown--;if(p.stun>0){p.stun--;continue}
  const i=inputs[p.id]||{};let dx=(i.right?1:0)-(i.left?1:0),dy=(i.down?1:0)-(i.up?1:0),len=Math.hypot(dx,dy)||1;
  const sneaking=!!i.sneak,speed=sneaking?0.85:(i.sprint?3.0:1.85);
  p.x=Math.max(12,Math.min(WORLD.w-12,p.x+dx/len*speed));p.y=Math.max(12,Math.min(WORLD.h-12,p.y+dy/len*speed));
  p.outside=outside(p);
  // Alert rises when running or causing trouble near staff, falls while hiding / away.
  const nearestTeacher=npcs.filter(n=>n.type==="teacher").reduce((best,n)=>Math.min(best,dist(p,n)),9999);
  if(nearestTeacher<180&&!sneaking&&(!p.outside||nearestTeacher<110))p.alert=Math.min(100,p.alert+(i.sprint?0.75:0.28));
  else p.alert=Math.max(0,p.alert-(sneaking?0.55:0.18));
  if(p.alert>=100){p.warnings++;p.alert=35;notice(p.id,"A teacher spotted you! Warning "+p.warnings+"/3");}
  if(p.warnings>=3){p.expelled=true;io.to(p.id).emit("expelled");remove(p.id)}
 }
 // Staff patrol the campus; if alert is high, they chase the player.
 for(const n of npcs){
  if(n.cooldown>0)n.cooldown--;if(n.stun>0){n.stun--;continue}
  let target=null;
  if(n.type==="teacher"){
   target=Object.values(players).filter(p=>p.alert>30&&(!p.outside||dist(n,p)<145)).sort((a,b)=>dist(n,a)-dist(n,b))[0]||null;
  }else if(Math.random()<0.001)n.alerted=!n.alerted;
  if(target&&dist(n,target)<250){
   const a=Math.atan2(target.y-n.y,target.x-n.x);n.x+=Math.cos(a)*1.15;n.y+=Math.sin(a)*1.15;
   if(dist(n,target)<25&&n.cooldown<=0){n.cooldown=20;target.health-=8;target.alert=Math.min(100,target.alert+15);target.stun=4;notice(target.id,"A teacher grabbed you!");if(target.health<=0){target.health=100;target.x=800;target.y=740;target.alert=0;target.stun=20;notice(target.id,"You were escorted back to school.");}}
  }else{
   n.dir+=rand(-.07,.07);n.x+=Math.cos(n.dir)*(n.type==="teacher"?.42:.34);n.y+=Math.sin(n.dir)*(n.type==="teacher"?.42:.34);
  }
  n.x=Math.max(12,Math.min(WORLD.w-12,n.x));n.y=Math.max(12,Math.min(WORLD.h-12,n.y));
 }
 for(const id of Object.keys(players))io.to(id).emit("state",{id,players,npcs});
},50);

const PORT=process.env.PORT||3000;server.listen(PORT,()=>console.log(`High School Havoc V3 running at http://localhost:${PORT}`));
