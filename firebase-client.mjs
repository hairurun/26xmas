import {initializeApp} from 'firebase/app';
import {getAuth,signInAnonymously} from 'firebase/auth';
import {getDatabase,set,ref,onValue,runTransaction} from 'firebase/database';
import {newNode,processRequests} from './sync.mjs';

const random=n=>Array.from(crypto.getRandomValues(new Uint8Array(n)),x=>x.toString(16).padStart(2,'0')).join('');
async function connect(){
  const response=await fetch('/__/firebase/init.json');
  if(!response.ok)throw Error('Firebase Hosting の設定を確認してください');
  const config=await response.json();
  if(!config.databaseURL)throw Error('Realtime Database を作成してください');
  const app=initializeApp(config);
  const auth=getAuth(app);
  await auth.authStateReady();
  const {uid}=auth.currentUser??(await signInAnonymously(auth)).user;
  return {db:getDatabase(app),uid};
}
let session, current;
const ready=()=>session??=connect().catch(e=>{session=null;throw e});
const notify=message=>document.getElementById('sync').textContent=message;

async function watch(id,render){
  const {db,uid}=await ready();
  const path='rooms/'+id;
  const at=s=>ref(db,path+s);
  const owner=await new Promise((resolve,reject)=>onValue(at('/owner'),s=>resolve(s.val()),reject,{onlyOnce:true}));
  if(!owner)throw Error('部屋が見つかりません');
  const fail=e=>notify('同期エラー ・ '+e.message);
  let pending,personal;
  function draw(json){
    current=JSON.parse(json);
    render(current);
  }
  onValue(at('/views/'+uid),snap=>{
    const data=snap.val();
    if(data?.json){personal=true;draw(data.json)}
    if(pending && data?.ack===pending.token){
      const p=pending;
      pending=null;
      clearTimeout(p.timer);
      if(data.error)p.reject(Error(data.error));
      else p.resolve(current);
    }
  },fail);
  onValue(at('/public'),snap=>{
    if(!personal && snap.exists())draw(snap.val());
  },fail);
  if(uid===owner){
    // Multiple tabs may observe the same command. Only the first transaction
    // that still sees it in the queue can apply it.
    onValue(at(''),snap=>{
      if(snap.hasChild('requests')){
        runTransaction(at(''),processRequests,{applyLocally:false}).catch(fail);
      }
    },fail);
  }
  onValue(ref(db,'.info/connected'),snap=>{
    notify(snap.val()?(uid===owner?'主催者はこの画面を開いたままにしてください。':''):'再接続中…');
  });
  send=body=>new Promise((resolve,reject)=>{
    const token=random(16);
    function stop(error){
      if(pending?.token!==token)return;
      clearTimeout(pending.timer);
      pending=null;
      reject(error);
    }
    const timer=setTimeout(()=>stop(Error('処理待ちです。主催者が部屋を開いているか確認してください。')),15000);
    pending={token,resolve,reject,timer};
    set(at('/requests/'+uid),JSON.stringify({token,body})).catch(stop);
  });
}

let send;
async function request(id,body){
  if(id==='new'){
    const {db,uid}=await ready();
    const key=random(10);
    await set(ref(db,'rooms/'+key),newNode(uid,body));
    return {id:key};
  }
  return send(body);
}
window.roomBackend={watch,request};
