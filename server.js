const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const crypto = require("crypto");

const app = express();
const server = http.createServer(app);
const io = new Server(server);
const PORT = process.env.PORT || 3000;

app.use(express.static("public"));
app.get("/health", (_req, res) => res.json({ ok: true }));

const rooms = new Map();
const WORDS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const randomCode = () => Array.from({length:5}, () => WORDS[crypto.randomInt(WORDS.length)]).join("");
const shuffle = a => {
  const x = [...a];
  for (let i=x.length-1;i>0;i--) { const j=crypto.randomInt(i+1); [x[i],x[j]]=[x[j],x[i]]; }
  return x;
};
const cleanName = s => String(s || "").trim().replace(/[<>]/g, "").slice(0,18);

function roomPublic(room) {
  return {
    code: room.code,
    status: room.status,
    hostName: room.players.find(p => p.id === room.hostId)?.name || "Vert",
    players: room.players.map(p => ({name:p.name, isHost:p.id===room.hostId, alive:p.alive})),
    playerCount: room.players.length,
    round: room.round || 0,
    jedi: room.jedi || 0,
    sith: room.sith || 0,
    failedVotes: room.failedVotes || 0,
    president: room.presidentId ? room.players.find(p=>p.id===room.presidentId)?.name : null,
    chancellor: room.chancellorId ? room.players.find(p=>p.id===room.chancellorId)?.name : null,
    lastMessage: room.lastMessage || ""
  };
}
function broadcast(room) {
  io.to(room.code).emit("room:update", roomPublic(room));
}
function tell(room, playerId, event, data) {
  const p = room.players.find(x=>x.id===playerId);
  if (p) io.to(p.socketId).emit(event, data);
}
function tellAll(room, event, data) {
  room.players.forEach(p => io.to(p.socketId).emit(event, data));
}
function errorTo(socket, message) { socket.emit("app:error", message); }

function makeRoles(n) {
  // Tilpassa 5–20 spelarar: éin Palpatine, resten Sith Lord/Jedi Knight.
  const sith = n <= 6 ? 1 : n <= 9 ? 2 : n <= 12 ? 3 : n <= 15 ? 4 : n <= 18 ? 5 : 6;
  return shuffle(["PALPATINE", ...Array(sith).fill("SITH LORD"), ...Array(n-sith-1).fill("JEDI KNIGHT")]);
}
function newDeck() { return shuffle([...Array(6).fill("JEDI"), ...Array(11).fill("SITH")]); }
function alivePlayers(room) { return room.players.filter(p=>p.alive); }
function playerById(room,id) { return room.players.find(p=>p.id===id); }
function eligibleChancellors(room) {
  const alive = alivePlayers(room);
  let eligible = alive.filter(p => p.id !== room.presidentId &&
    p.id !== room.lastPresidentId && p.id !== room.lastChancellorId);
  if (eligible.length === 0) eligible = alive.filter(p=>p.id!==room.presidentId);
  return eligible;
}
function nextPresident(room, forcedId=null) {
  if (forcedId && playerById(room,forcedId)?.alive) room.presidentId = forcedId;
  else {
    const alive = alivePlayers(room);
    if (!alive.length) return;
    let idx = room.players.findIndex(p=>p.id===room.presidentId);
    for (let k=0;k<room.players.length;k++) {
      idx=(idx+1)%room.players.length;
      if (room.players[idx].alive) { room.presidentId=room.players[idx].id; break; }
    }
  }
  room.round++;
  room.chancellorId = null;
  room.votes = {};
  room.phase = "nominate";
  room.forcedPresidentId = null;
  broadcast(room);
  tellAll(room,"game:state",gameState(room));
}
function gameState(room) {
  return {
    phase: room.phase, round: room.round, jedi: room.jedi, sith: room.sith,
    failedVotes: room.failedVotes, president: playerById(room,room.presidentId)?.name || "",
    chancellor: playerById(room,room.chancellorId)?.name || "",
    players: room.players.map(p=>({id:p.id,name:p.name,alive:p.alive})),
    eligible: room.phase==="nominate" ? eligibleChancellors(room).map(p=>({id:p.id,name:p.name})) : [],
    voteCount: Object.keys(room.votes||{}).length,
    lastMessage: room.lastMessage || ""
  };
}
function sendState(room) {
  broadcast(room);
  tellAll(room,"game:state",gameState(room));
}
function endGame(room, winner, reason) {
  room.status="ended"; room.phase="ended"; room.winner=winner; room.lastMessage=reason;
  sendState(room);
  tellAll(room,"game:ended",{winner,reason,roles:room.players.map(p=>({name:p.name,role:p.role}))});
}
function beginGame(room) {
  const roles = makeRoles(room.players.length);
  room.players.forEach((p,i)=>{p.role=roles[i];p.alive=true;});
  room.status="playing"; room.phase="reveal"; room.round=1; room.jedi=0; room.sith=0;
  room.failedVotes=0; room.deck=newDeck(); room.presidentId=room.players[0].id;
  room.chancellorId=null; room.lastPresidentId=null; room.lastChancellorId=null;
  room.votes={}; room.investigated=[]; room.forcedPresidentId=null; room.roleSeen=new Set(); room.lastMessage="Spelet har starta.";
  room.players.forEach(p=>{
    let known=[];
    if (p.role==="PALPATINE" || p.role==="SITH LORD") {
      known=room.players.filter(q=>q.role==="PALPATINE"||q.role==="SITH LORD").map(q=>({name:q.name,role:q.role}));
    }
    tell(room,p.id,"game:privateRole",{role:p.role,knownSith:known});
  });
  sendState(room);
}
function finishVote(room) {
  const votes = Object.values(room.votes);
  const yes = votes.filter(Boolean).length;
  const total = alivePlayers(room).length;
  const passed = yes > total/2;
  const pres = playerById(room,room.presidentId);
  const chanc = playerById(room,room.chancellorId);
  room.lastMessage = `Valresultat: ${yes} JA – ${total-yes} NEI.`;
  if (passed) {
    room.failedVotes=0;
    // Hitler-liknande regel: Palpatine vald til keisar etter minst 3 Sith-vedtak.
    if (room.sith >= 3 && chanc.role==="PALPATINE") {
      endGame(room,"SITH",`${chanc.name} er Palpatine og blei vald til keisar etter minst 3 Sith Holocron.`);
      return;
    }
    room.lastPresidentId=pres.id; room.lastChancellorId=chanc.id;
    room.phase="presidentPolicy";
    room.deck = room.deck.length < 3 ? newDeck() : room.deck;
    const hand=room.deck.splice(-3);
    room.policyHand=hand;
    tell(room,pres.id,"game:policyHand",{cards:hand,stage:"president"});
    tell(room,chanc.id,"game:waiting",{message:"Vent medan møteleiaren vel eitt kort."});
    room.lastMessage="Regjeringa blei godkjend.";
  } else {
    room.failedVotes++;
    room.phase="voteResult";
    if (room.failedVotes>=3) {
      const policy=room.deck.pop() || newDeck().pop();
      room.failedVotes=0;
      room.lastMessage += ` Tre val blei avviste: ${policy==="JEDI"?"Jedi":"Sith"} Holocron blei vedteke automatisk.`;
      applyPolicy(room,policy,false);
      return;
    }
  }
  sendState(room);
}
function applyPolicy(room, policy, powers=true) {
  if (policy==="JEDI") room.jedi++; else room.sith++;
  room.lastMessage = policy==="JEDI" ? "Eit Jedi Holocron blei vedteke." : "Eit Sith Holocron blei vedteke.";
  if (room.jedi>=5) return endGame(room,"JEDI","Fem Jedi Holocron er vedtekne.");
  if (room.sith>=6) return endGame(room,"SITH","Seks Sith Holocron er vedtekne.");
  if (!powers) { sendState(room); return nextPresident(room); }
  if (policy==="SITH" && [2,3].includes(room.sith)) {
    room.phase="investigate";
    tell(room,room.presidentId,"game:power",{type:"investigate",targets:alivePlayers(room).filter(p=>p.id!==room.presidentId).map(p=>({id:p.id,name:p.name}))});
    sendState(room); return;
  }
  if (policy==="SITH" && room.sith===4) {
    room.phase="specialElection";
    tell(room,room.presidentId,"game:power",{type:"specialElection",targets:alivePlayers(room).filter(p=>p.id!==room.presidentId).map(p=>({id:p.id,name:p.name}))});
    sendState(room); return;
  }
  if (policy==="SITH" && room.sith===5) {
    room.phase="execute";
    tell(room,room.presidentId,"game:power",{type:"execute",targets:alivePlayers(room).filter(p=>p.id!==room.presidentId).map(p=>({id:p.id,name:p.name}))});
    sendState(room); return;
  }
  sendState(room);
  nextPresident(room);
}
function resetToLobby(room) {
  room.status="lobby"; room.phase="lobby"; room.players.forEach(p=>{delete p.role;p.alive=true;});
}

io.on("connection", socket => {
  socket.on("room:create", ({name}) => {
    name=cleanName(name);
    if (!name) return errorTo(socket,"Skriv inn namnet ditt.");
    let code; do { code=randomCode(); } while(rooms.has(code));
    const player={id:crypto.randomUUID(),socketId:socket.id,name,alive:true};
    const room={code,hostId:player.id,players:[player],status:"lobby",phase:"lobby",createdAt:Date.now()};
    rooms.set(code,room); socket.join(code);
    socket.emit("room:joined",{code,playerId:player.id,isHost:true});
    broadcast(room);
  });
  socket.on("room:join", ({code,name}) => {
    code=String(code||"").trim().toUpperCase(); name=cleanName(name);
    const room=rooms.get(code);
    if (!room) return errorTo(socket,"Fann ikkje spelrommet. Sjekk spelkoden.");
    if (!name) return errorTo(socket,"Skriv inn namnet ditt.");
    if (room.status!=="lobby") return errorTo(socket,"Spelet har allereie starta.");
    if (room.players.length>=20) return errorTo(socket,"Det er fullt (maks 20 spelarar).");
    if (room.players.some(p=>p.name.toLowerCase()===name.toLowerCase())) return errorTo(socket,"Namnet er allereie i bruk i dette rommet.");
    const player={id:crypto.randomUUID(),socketId:socket.id,name,alive:true};
    room.players.push(player); socket.join(code);
    socket.emit("room:joined",{code,playerId:player.id,isHost:false});
    broadcast(room);
  });
  socket.on("room:start", () => {
    const room=[...rooms.values()].find(r=>r.players.some(p=>p.socketId===socket.id));
    if (!room) return errorTo(socket,"Du er ikkje i eit spelrom.");
    if (room.hostId!==room.players.find(p=>p.socketId===socket.id)?.id) return errorTo(socket,"Berre verten kan starte spelet.");
    if (room.players.length<5) return errorTo(socket,"De må vere minst 5 spelarar.");
    if (room.players.length>20) return errorTo(socket,"Maks 20 spelarar.");
    beginGame(room);
  });
  socket.on("game:roleSeen", () => {
    const room=[...rooms.values()].find(r=>r.players.some(p=>p.socketId===socket.id));
    if (!room || room.status!=="playing" || room.phase!=="reveal") return;
    const actor=room.players.find(p=>p.socketId===socket.id);
    if (!actor) return;
    room.roleSeen.add(actor.id);
    tell(room,actor.id,"game:waiting",{message:"Rolla er skjult. Vent til alle har sett rolla si."});
    if (room.roleSeen.size===room.players.length) {
      room.phase="nominate";
      room.lastMessage="Alle har sett rollene sine. Første møteleiar kan nominere.";
      sendState(room);
    }
  });
  socket.on("game:nominate", ({targetId}) => {
    const room=[...rooms.values()].find(r=>r.players.some(p=>p.socketId===socket.id));
    if (!room || room.status!=="playing" || room.phase!=="nominate") return;
    const actor=room.players.find(p=>p.socketId===socket.id);
    if (actor.id!==room.presidentId) return errorTo(socket,"Berre møteleiaren kan nominere.");
    if (!eligibleChancellors(room).some(p=>p.id===targetId)) return errorTo(socket,"Ugyldig kandidat.");
    room.chancellorId=targetId; room.votes={}; room.phase="vote";
    tellAll(room,"game:voteRequest",{president:playerById(room,room.presidentId).name,chancellor:playerById(room,targetId).name});
    sendState(room);
  });
  socket.on("game:vote", ({yes}) => {
    const room=[...rooms.values()].find(r=>r.players.some(p=>p.socketId===socket.id));
    if (!room || room.phase!=="vote") return;
    const actor=room.players.find(p=>p.socketId===socket.id);
    if (!actor?.alive || Object.hasOwn(room.votes,actor.id)) return;
    room.votes[actor.id]=!!yes;
    tell(room,actor.id,"game:voteReceived",{});
    if (Object.keys(room.votes).length===alivePlayers(room).length) finishVote(room);
    else sendState(room);
  });
  socket.on("game:policyDiscard", ({index}) => {
    const room=[...rooms.values()].find(r=>r.players.some(p=>p.socketId===socket.id));
    if (!room || room.phase!=="presidentPolicy") return;
    const actor=room.players.find(p=>p.socketId===socket.id);
    if (actor.id!==room.presidentId || !Number.isInteger(index) || index<0 || index>2) return;
    const cards=room.policyHand; if (!cards || cards.length!==3) return;
    cards.splice(index,1); room.policyHand=cards; room.phase="chancellorPolicy";
    tell(room,room.chancellorId,"game:policyHand",{cards,stage:"chancellor"});
    tell(room,room.presidentId,"game:waiting",{message:"Du har sendt to kort til keisaren. Vent på valet."});
    sendState(room);
  });
  socket.on("game:policyEnact", ({index}) => {
    const room=[...rooms.values()].find(r=>r.players.some(p=>p.socketId===socket.id));
    if (!room || room.phase!=="chancellorPolicy") return;
    const actor=room.players.find(p=>p.socketId===socket.id);
    if (actor.id!==room.chancellorId || !Number.isInteger(index) || index<0 || index>1) return;
    const policy=room.policyHand[index]; room.policyHand=null;
    applyPolicy(room,policy,true);
  });
  socket.on("game:powerChoice", ({targetId}) => {
    const room=[...rooms.values()].find(r=>r.players.some(p=>p.socketId===socket.id));
    if (!room || !["investigate","specialElection","execute"].includes(room.phase)) return;
    const actor=room.players.find(p=>p.socketId===socket.id);
    if (actor.id!==room.presidentId) return;
    const target=playerById(room,targetId);
    if (!target?.alive || target.id===actor.id) return errorTo(socket,"Ugyldig mål.");
    const power=room.phase;
    if (power==="investigate") {
      tell(room,actor.id,"game:investigationResult",{name:target.name,side:target.role==="JEDI KNIGHT"?"JEDI":"SITH"});
      room.lastMessage=`${actor.name} undersøkte ein spelar.`;
      sendState(room); nextPresident(room);
    } else if (power==="specialElection") {
      room.lastMessage=`${actor.name} kalla inn til eit spesialval.`;
      sendState(room); nextPresident(room,target.id);
    } else {
      target.alive=false;
      if (target.role==="PALPATINE") return endGame(room,"JEDI",`${target.name} var Palpatine og blei eliminert.`);
      room.lastMessage=`${target.name} blei eliminert.`;
      sendState(room); nextPresident(room);
    }
  });
  socket.on("disconnect", () => {
    for (const room of rooms.values()) {
      const p=room.players.find(x=>x.socketId===socket.id);
      if (!p) continue;
      p.connected=false;
      // Behald spelaren i rommet. Det gjer at ei mellombels fråkopling ikkje øydelegg spelet.
      broadcast(room);
    }
  });
});

server.listen(PORT, () => console.log(`Galaksens skjebne køyrer på port ${PORT}`));
