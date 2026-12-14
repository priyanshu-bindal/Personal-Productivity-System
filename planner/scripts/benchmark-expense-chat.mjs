import { strict as assert } from 'node:assert'
import { createServer } from 'node:http'
import next from 'next'

// Run after next build. The app's outbound fetch is stubbed before Next starts.
// Only the test driver uses the native fetch, exclusively on the loopback address.
const request=globalThis.fetch
let unexpected=0
globalThis.fetch=async (input,init)=>{
  const {pathname,searchParams}=new URL(input.url??input)
  const token=new Headers(init?.headers??input.headers).get('authorization')
  if(token==='Bearer fixture'){
    if(pathname==='/auth/v1/user')return Response.json({id:'fixture',aud:'authenticated',role:'authenticated'})
    if(searchParams.get('user_id')==='eq.fixture'){
      if(pathname==='/rest/v1/expenses')return Response.json([{id:'1',description:'Latte',expense_date:'2026-12-14',amount:11.22,category:'food'}])
      if(pathname==='/rest/v1/budgets')return Response.json([{category:'food',monthly_limit:50}])
      if(pathname==='/rest/v1/savings_goals')return Response.json([{id:'g',name:'Laptop',saved_amount:10,target_amount:100}])
      if(pathname==='/rest/v1/item_classifications')return Response.json([])
    }
  }
  unexpected++
  return Response.json({},{status:403})
}
process.env.EXPENSE_RETRIEVAL='local'
process.env.EXPENSE_CHAT_PROVIDER='off'
const app=next({dev:false,hostname:'127.0.0.1'})
await app.prepare()
const server=createServer(app.getRequestHandler())
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
const url='http://127.0.0.1:'+server.address().port+'/api/expense-agent/chat'
const questions=[
  ['How much have I spent this month?','11.22'],
  ['How are my budgets looking?','38.78'],
  ['What were my top items this week?','Latte'],
  ['How close am I to my savings goals?','90 to go'],
  ['Find coffee this month','Related record'],
  ['Compare food spending this month and last month','no change']
]
async function turn([content,expected]){
  const start=performance.now()
  const response=await request(url,{method:'POST',headers:{authorization:'Bearer fixture','content-type':'application/json'},
    body:JSON.stringify({messages:[{role:'user',content}]})})
  const text=await response.text()
  assert.equal(response.status,200)
  assert.ok(text.startsWith('Money records') && text.includes(expected) && !text.includes('AI'))
  return Math.round((performance.now()-start)*10)/10
}
try{
  const cold=await turn(questions[0])
  const times=[]
  for(let i=0;i<60;i++)times.push(await turn(questions[i%questions.length]))
  times.sort((a,b)=>a-b)
  assert.equal(unexpected,0)
  console.log('Benchmark',JSON.stringify({cold_ms:cold,warm_p50_ms:times[29],warm_p95_ms:times[56],turns:times.length,unexpected}))
}finally{
  server.close()
  await app.close()
}
