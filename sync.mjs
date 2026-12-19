import {createRoom,update,view} from './room.mjs';

// The host processes commands in an RTDB transaction. JSON strings preserve
// empty arrays and numeric-keyed maps, which RTDB otherwise normalizes.
function publish(node,room) {
  node.state=JSON.stringify(room);
  node.public=JSON.stringify(view(room,null));
  node.views??={};
  for(const uid of new Set([room.host,...room.people.map(p=>p.key)])){
    node.views[uid]={...node.views[uid],json:JSON.stringify(view(room,uid))};
  }
  return node;
}

export function newNode(uid,body){
  return publish({owner:uid},createRoom(uid,body));
}

export function processRequests(node){
  if(!node?.requests)return;
  let room=JSON.parse(node.state);
  for(const [uid,message] of Object.entries(node.requests)){
    let ack;
    try{
      const {token,body}=JSON.parse(message);
      if(typeof token!=='string'||token.length!==32)continue;
      ack=token;
      const next=structuredClone(room);
      update(next,uid,body);
      room=next;
      node.views[uid]={ack};
    }catch(error){
      if(ack)node.views[uid]={...node.views[uid],ack,error:error.message};
    }
  }
  delete node.requests;
  return publish(node,room);
}
