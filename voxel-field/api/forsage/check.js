const {createHash,createHmac,timingSafeEqual}=require('node:crypto')
const hash=s=>createHash('sha256').update(s).digest()
module.exports=async function check(req,res){
  res.setHeader('Cache-Control','private, no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  const respond=(n,data)=>{
    if(!req.headers.accept?.includes('text/html')) return res.status(n).json(data)
    res.setHeader('Content-Type','text/plain; charset=utf-8')
    res.setHeader('Content-Disposition','inline')
    res.statusCode=n
    res.end(data.error || (data.binance==='OK'
      ? 'Binance OK — публичный API доступен. Постоянный IP не подтверждён.'
      : JSON.stringify(data,null,2)))
  }
  const fail=(n,error)=>respond(n,{error})
  const {FORSAGE_CHECK_PASSWORD,FORSAGE_BINANCE_KEY,FORSAGE_BINANCE_SECRET}=process.env
  res.setHeader('Cross-Origin-Resource-Policy','same-origin')
  res.setHeader('X-Frame-Options','DENY')
  if(req.headers['sec-fetch-mode'] && req.headers['sec-fetch-mode']!=='navigate') return fail(403,'Open directly')
  if(req.method!=='GET') return fail(405,'GET only')
  if(!FORSAGE_CHECK_PASSWORD) return fail(503,'Set FORSAGE_CHECK_PASSWORD')
  const appleFormat=/^(?=.*[A-Z])(?=.*[a-z])(?=.*[0-9])[A-Za-z0-9]{6}(?:-[A-Za-z0-9]{6}){2}$/
  if(FORSAGE_CHECK_PASSWORD.length<32 && !appleFormat.test(FORSAGE_CHECK_PASSWORD))
    return fail(503,'Use an iPhone generated password (6-6-6) or 32+ random characters')
  const expected='Basic '+Buffer.from('dot:'+FORSAGE_CHECK_PASSWORD).toString('base64')
  if(!timingSafeEqual(hash(req.headers.authorization||''),hash(expected))){
    res.setHeader('WWW-Authenticate','Basic realm="Forsage"')
    return fail(401,'Login required')
  }
  const get=async(url,headers={})=>{
    const response=await fetch(url,{headers,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(5500)})
    if(!response.ok) throw Object.assign(new Error(),{upstream:response.status})
    return response.json()
  }
  const base='https://api.binance.com'
  let stage='Binance time'
  try{
    const {serverTime}=await get(base+'/api/v3/time')
    if(!Number.isSafeInteger(serverTime)) throw new SyntaxError()
    if(!FORSAGE_BINANCE_KEY && !FORSAGE_BINANCE_SECRET){
      const ip=await get('https://api.ipify.org?format=json').catch(()=>({}))
      return respond(200,{binance:'OK',observedIP:ip.ip||'unknown',staticIPConfirmed:false})
    }
    if(!FORSAGE_BINANCE_KEY||!FORSAGE_BINANCE_SECRET||process.env.VERCEL_ENV!=='production') return fail(503,'Production credentials required')
    const signed=async path=>{
      const params='recvWindow=5000&timestamp='+Date.now()
      const sig=createHmac('sha256',FORSAGE_BINANCE_SECRET).update(params).digest('hex')
      return get(base+path+'?'+params+'&signature='+sig,{'X-MBX-APIKEY':FORSAGE_BINANCE_KEY})
    }
    stage='Binance key permissions'
    const p=await signed('/sapi/v1/account/apiRestrictions')
    if(p.ipRestrict!==true || p.enableReading!==true || p.enableSpotAndMarginTrading!==false ||
       p.enableWithdrawals!==false || Object.entries(p).some(([k,v])=>v===true && k!=='ipRestrict' && k!=='enableReading'))
      return fail(403,'Require IP restriction and read-only permissions')
    stage='Spot balance'
    const {balances}=await signed('/api/v3/account')
    return respond(200,{spot:balances.filter(b=>+b.free||+b.locked).map(({asset,free,locked})=>({asset,free,locked}))})
  } catch (err) {
    const status=err.upstream
    const summary={
      451:'Ограничение доступа по правовым причинам. Проверь условия Binance.',
      403:'Доступ отклонён. Проверь ограничения Binance.',
      429:'Лимит запросов. Не повторяй запрос сразу.',
      418:'Временная блокировка IP. Не повторяй запрос сразу.'
    }
    const reason=status ? 'HTTP '+status+' '+(summary[status]||'Ошибка ответа Binance.')
      : ['TimeoutError','AbortError'].includes(err.name) ? 'TIMEOUT — истекло время ожидания.'
      : err instanceof SyntaxError ? 'FORMAT — неожиданный формат ответа.'
      : 'NETWORK — не удалось выполнить запрос.'
    return fail(502,stage+' — '+reason+' Регион Vercel: '+(process.env.VERCEL_REGION||'неизвестен'))
  }
}
