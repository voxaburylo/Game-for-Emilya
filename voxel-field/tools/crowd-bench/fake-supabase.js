// Подмена supabase для стенда: ни одного запроса наружу, все ответы пустые.
var supabase={createClient(){
    const query=new Proxy(function(){},{get:(t,k)=>k==='then'?(ok,no)=>Promise.resolve({data:null,error:null}).then(ok,no):()=>query,apply:()=>query});
    const nothing=async()=>({data:null,error:null});
    return {from:()=>query,rpc:nothing,functions:{invoke:nothing},removeChannel(){},removeAllChannels(){},
        auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),
            signInWithPassword:nothing,signOut:nothing,updateUser:nothing,getUser:async()=>({data:{user:null}})},
        channel(name){
            const c={on(kind,opts,fn){(__crowd.on[opts&&opts.event]??=[]).push(fn);return c;},
                subscribe(fn){setTimeout(()=>fn&&fn('SUBSCRIBED'),50);return c;},
                send:async()=>'ok',track:async()=>'ok',untrack(){},unsubscribe(){},presenceState:()=>({})};
            return c;
        }};
}};
