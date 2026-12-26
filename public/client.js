const socket = io();
const $ = id => document.getElementById(id);
let me=null, roomCode=null, isHost=false, myName="", gameStarted=false, latestState=null, privateRole=null, myVoteSent=false, pendingHand=null, pendingPower=null;

function showToast(message){const el=$("toast");el.textContent=message;el.classList.remove("hidden");setTimeout(()=>el.classList.add("hidden"),4200)}
function show(section){["home","lobby","game"].forEach(id=>$(id).classList.toggle("hidden",id!==section))}
function esc(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function button(label,cls,action){return `<button class="${cls}" data-action="${action}">${label}</button>`}
function setAction(html){$("action").innerHTML=html}
function track(el,count,max,kind){$(el).innerHTML=Array.from({length:max},(_,i)=>`<div class="slot ${i<count?`done ${kind}Slot`:i===count?"next":""}">${i<count?(kind==="blueSlot"?"JEDI":"SITH"):"HOLOCRON"}<br>${i+1}</div>`).join("")}
function renderLobby(data){
  $("roomCode").textContent=data.code;$("playerCount").textContent=data.playerCount;
  $("lobbyPlayers").innerHTML=data.players.map(p=>`<div class="player"><span>${esc(p.name)}</span><span class="tag">${p.isHost?"VERT":""}</span></div>`).join("");
  $("startBtn").classList.toggle("hidden",!isHost);$("startBtn").disabled=data.playerCount<5;
  $("hostHint").textContent=isHost?(data.playerCount<5?"Du treng minst 5 spelarar for å starte.":"Du kan starte når alle er klare."):"Vent på at verten startar spelet.";
  show("lobby");
}
function renderState(s){
  latestState=s;
  $("round").textContent=s.round;$("fails").textContent=`${s.failedVotes}/3`;$("myName").textContent=myName;
  $("jediCount").textContent=`${s.jedi}/5`;$("sithCount").textContent=`${s.sith}/6`;
  track("jediTrack",s.jedi,5,"blueSlot");track("sithTrack",s.sith,6,"redSlot");
  $("gamePlayers").innerHTML=s.players.map(p=>`<div class="player"><span>${esc(p.name)}${p.alive?"":" — eliminert"}</span><span class="tag">${p.id===me?"DEG":""}${p.name===s.president?" · MØTELEIAR":""}${p.name===s.chancellor?" · KEISAR":""}</span></div>`).join("");
  if(s.phase==="nominate" && s.president===myName){
    setAction(`<h2>Du er møteleiar</h2><p>Vel kven du vil nominere som keisar.</p><select id="candidate">${s.eligible.map(p=>`<option value="${p.id}">${esc(p.name)}</option>`).join("")}</select><button class="primary" data-action="nominate">Nominer keisar</button>`);
  } else if(s.phase==="nominate"){
    setAction(`<h2>Vent på møteleiaren</h2><p>${esc(s.president)} vel ein kandidat til keisar.</p>`);
  } else if(s.phase==="vote"){
    setAction(`<h2>Val av keisar</h2><p>${esc(s.president)} har nominert ${esc(s.chancellor)}. Stem JA eller NEI. Stemma di er hemmeleg.</p><div class="choice">${button("JA","primary","voteYes")}${button("NEI","danger","voteNo")}</div><p class="muted">${s.voteCount} av ${s.players.filter(p=>p.alive).length} har stemt.</p>`);
  } else if(s.phase==="voteResult"){
    setAction(`<h2>Regjeringsval avvist</h2><p>${esc(s.lastMessage)}</p><p>Vent på neste møteleiar.</p>`);
  } else if(s.phase==="presidentPolicy" || s.phase==="chancellorPolicy"){
    if(s.phase==="presidentPolicy" && s.president===myName) { setAction(`<h2>Vel eit kort å forkaste</h2><p>Berre du ser korta dine.</p><div id="hand" class="choice"></div>`); if(pendingHand) renderPrivateHand(pendingHand); }
    else if(s.phase==="chancellorPolicy" && s.chancellor===myName) { setAction(`<h2>Vel eit Holocron</h2><p>Berre du ser korta du har fått.</p><div id="hand" class="choice"></div>`); if(pendingHand) renderPrivateHand(pendingHand); }
    else setAction(`<h2>Regjeringa behandlar Holocron-korta</h2><p>Vent på at valet blir gjort.</p>`);
  } else if(s.phase==="investigate" || s.phase==="specialElection" || s.phase==="execute"){
    if(pendingPower) renderPower(pendingPower);
    else setAction(`<h2>Spesialhandling</h2><p>Vent på møteleiaren.</p>`);
  } else if(s.phase==="ended"){
    setAction(`<h2>Spelet er over</h2><p>${esc(s.lastMessage)}</p>`);
  }
}
function renderPrivateHand(data){
  pendingHand=data;
  const el=$("hand");if(!el)return;
  const stage=data.stage;
  el.innerHTML=data.cards.map((c,i)=>`<button class="secondary" data-card="${i}">${c==="JEDI"?"🔵 Jedi Holocron":"🔴 Sith Holocron"} — ${stage==="president"?"Forkast":"Vedta"}</button>`).join("");
}
function renderPower(data){
  pendingPower=data;
  const titles={investigate:"Undersøk ein spelar",specialElection:"Vel neste møteleiar",execute:"Eliminer ein spelar"};
  setAction(`<h2>${titles[data.type]}</h2><p>Vel ein spelar.</p><div class="choice">${data.targets.map(p=>`<button class="secondary" data-target="${p.id}">${esc(p.name)}</button>`).join("")}</div>`);
}
function showRole(data){
  privateRole=data;
  const roleNames={"PALPATINE":"PALPATINE","SITH LORD":"SITH LORD","JEDI KNIGHT":"JEDI KNIGHT"};
  const known=data.knownSith?.length?`<p class="notice">Andre Sith: ${data.knownSith.map(p=>esc(p.name)+" ("+esc(p.role)+")").join(", ")}</p>`:"";
  setAction(`<h2>Di hemmelege rolle</h2><p class="muted">Berre du skal sjå dette.</p><h1>${roleNames[data.role]}</h1>${data.role==="PALPATINE"||data.role==="SITH LORD"?known:"<p>Du er på Jedi-sida. Finn Sith og stopp Palpatine!</p>"}<button class="primary" data-action="hideRole">Skjul rolla</button>`);
}
$("createBtn").onclick=()=>{myName=$("hostName").value.trim();if(!myName)return showToast("Skriv inn namnet ditt først.");socket.emit("room:create",{name:myName})};
$("joinBtn").onclick=()=>{myName=$("joinName").value.trim();if(!myName)return showToast("Skriv inn namnet ditt først.");socket.emit("room:join",{name:myName,code:$("joinCode").value.trim().toUpperCase()})};
$("startBtn").onclick=()=>socket.emit("room:start");
$("copyCode").onclick=async()=>{try{await navigator.clipboard.writeText(roomCode);showToast("Spelkoden er kopiert.")}catch{showToast("Spelkode: "+roomCode)}};

document.addEventListener("click",e=>{
  const b=e.target.closest("button");if(!b)return;
  if(b.dataset.action==="nominate")socket.emit("game:nominate",{targetId:$("candidate").value});
  if(b.dataset.action==="voteYes")socket.emit("game:vote",{yes:true});
  if(b.dataset.action==="voteNo")socket.emit("game:vote",{yes:false});
  if(b.dataset.action==="hideRole"){socket.emit("game:roleSeen");setAction(`<h2>Rolla er skjult</h2><p>Vent til alle spelarane har sett rolla si.</p>`);}
  if(b.dataset.card!==undefined){const index=Number(b.dataset.card);if(latestState?.phase==="presidentPolicy")socket.emit("game:policyDiscard",{index});else socket.emit("game:policyEnact",{index});pendingHand=null;setAction("<h2>Valet er sendt</h2><p>Vent på dei andre spelarane.</p>")}
  if(b.dataset.target){socket.emit("game:powerChoice",{targetId:b.dataset.target});pendingPower=null;setAction("<h2>Valet er sendt</h2><p>Vent på resultatet.</p>")}
});

socket.on("connect",()=>{});
socket.on("app:error",showToast);
socket.on("room:joined",data=>{roomCode=data.code;me=data.playerId;isHost=data.isHost;socket.emit("noop");});
socket.on("room:update",data=>{if(!gameStarted)renderLobby(data)});
socket.on("game:privateRole",data=>{gameStarted=true;show("game");showRole(data)});
socket.on("game:state",s=>{gameStarted=true;show("game");renderState(s)});
socket.on("game:voteRequest",data=>{myVoteSent=false;});
socket.on("game:voteReceived",()=>setAction("<h2>Stemma di er registrert</h2><p>Ingen andre får sjå kva du stemte. Vent på resten.</p>"));
socket.on("game:policyHand",renderPrivateHand);
socket.on("game:waiting",data=>setAction(`<h2>Vent litt</h2><p>${esc(data.message)}</p>`));
socket.on("game:power",renderPower);
socket.on("game:investigationResult",data=>showToast(`Hemmelg undersøking: ${data.name} er ${data.side}.`));
socket.on("game:ended",data=>{
  const roles=data.roles.map(p=>`<div class="player"><span>${esc(p.name)}</span><b>${esc(p.role)}</b></div>`).join("");
  setAction(`<h2>${data.winner==="JEDI"?"JEDI SIGRAR!":"SITH SIGRAR!"}</h2><p>${esc(data.reason)}</p><h3>Hemmelige roller</h3>${roles}<p class="muted">Verten må opprette eit nytt rom for neste spel.</p>`);
});
socket.on("disconnect",()=>showToast("Mista kontakten med serveren. Prøver å kople til igjen …"));
