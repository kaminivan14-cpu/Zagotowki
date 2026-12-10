import { test, expect } from '@playwright/test'
const uid=n=>`10000000-0000-4000-8000-${String(n).padStart(12,'0')}`
const caps={administrator:['orders.delete','orders.access','production.access','employees.manage','orders.dispatch','orders.work','orders.cut','orders.issue','orders.rates.manage','orders.finance','orders.history.local','orders.test.generate'],manager:['orders.delete','orders.access','production.access','orders.dispatch','orders.test.generate','orders.history.local'], 'sushi-master':['orders.access','production.access','orders.work','orders.history.own'],'su-chef':['orders.access','production.access','orders.cut','orders.issue','orders.history.local'],'shift-manager':['orders.access','production.access','orders.cut','orders.issue','orders.history.local'],crafter:['production.access']}
const now=()=>new Date().toISOString()
function state(){return {orders:[],shifts:[],calls:[],operations:new Map(),serial:1}}
async function setup(page,s,id,role,location=1){
 // These legacy flows assert Polish labels; do not depend on the application's default locale.
 await page.addInitScript(locale => localStorage.setItem('zagotowki.locale', locale),s.locale || 'pl')
 const user={id:uid(id),aud:'authenticated',role:'authenticated',email:'synthetic@example.invalid'}
 const b64=v=>Buffer.from(JSON.stringify(v)).toString('base64url'),exp=Math.floor(Date.now()/1000)+3600
 const session={access_token:`${b64({alg:'HS256'})}.${b64({sub:user.id,exp,role:'authenticated'})}.synthetic`,refresh_token:'synthetic-refresh',expires_at:exp,expires_in:3600,token_type:'bearer',user}
 await page.addInitScript(saved=>localStorage.setItem('sb-auth-tests-auth-token',JSON.stringify(saved)),session)
 await page.routeWebSocket(/.*/,socket=>socket.close())
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url());if(url.origin==='http://127.0.0.1:5173')return route.continue();if(url.hostname!=='auth-tests.supabase.co')return route.abort()
  const name=url.pathname.split('/').pop(),args=route.request().postDataJSON()||{};let data=[]
  const employee={id,name:`Person ${id}`,role,location_id:location,active:true,auth_user_id:user.id}
  if(name==='auth_employee_profile')data=[employee]
  else if(name==='auth_capabilities')data=s.functionMode?[...new Set([...caps[role],'worktime.self','orders.access','orders.work','orders.cut','orders.issue'])]:caps[role]
  else if(name==='user')data=user
  else if(name==='Locations')data=[{id:location,name:`Lokal ${location}`,active:true}]
  else if(name==='orders_notifications'){if(args.p_ack)s.notices=(s.notices||[]).filter(n=>n.id!==args.p_ack);data=s.notices||[]}
  else if(name==='worktime_current')data=s.shifts.find(x=>x.employee_id===id&&!x.ended_at)||null
  else if(name==='worktime_command'){
   s.calls.push({rpc:name,...args});const a=args.p_action,v=args.p_args
   let shift=s.shifts.find(x=>x.employee_id===id&&!x.ended_at)
   if(a==='start'&&!shift){shift={id:s.serial++,employee_id:id,location_id:location,started_at:now(),current_shift_function:v.function};s.shifts.push(shift)}
   if(a==='function'){shift.current_shift_function=v.function;s.functionEvents=(s.functionEvents||0)+1}
   data={shift_id:shift?.id}
  }
  else if(name==='orders_catalog')data=s.catalog || [{id:1,name:'Philadelphia Salmon',active:true,is_test:true,...(role==='administrator'?{work_rate_minor:200,currency:'PLN'}:{})}]
  else if(name==='orders_shifts')data=s.shifts.filter(x=>x.employee_id===id)
  else if(name==='orders_board')data=s.orders.filter(x=>x.location_id===args.p_location)
  else if(name==='orders_shift_summary')data={shift_id:args.p_shift,started_at:now(),ended_at:now(),products:[{name:'Philadelphia Salmon',quantity:6}],total_units:6,total_amount_minor:1200}
  else if(name==='orders_shift_history')data=s.orders.flatMap(o=>o.items.flatMap(i=>i.assignments.flatMap(w=>w.cuttings.filter(c=>c.issued_at&&c.employee_id===id).map(c=>({order:o.display_number,product:i.name,quantity:c.quantity,maker:w.employee_name,cutter:c.employee_name,issuer:c.employee_name,claimed_at:w.claimed_at,ready_at:w.ready_for_cutting_at,cutting_started_at:c.started_at,cutting_completed_at:c.completed_at,issued_at:c.issued_at})))))
  else if(name==='order_delete' || name==='orders_delete_bulk'){
   s.calls.push({rpc:name,...args})
   if(s.deleteError)return route.fulfill({status:400,contentType:'application/json',body:JSON.stringify({code:'P0001',message:s.deleteError})})
   if(s.operations.has(args.p_operation))data=s.operations.get(args.p_operation)
   else {
    const ids=name==='order_delete'?[args.p_order_id]:args.p_order_ids
    const removed=s.orders.filter(o=>o.location_id===args.p_location_id && ids.includes(o.id))
    data={success:true,deleted_count:removed.length};s.orders=s.orders.filter(o=>!removed.includes(o));s.operations.set(args.p_operation,data)
   }
  }
  else if(name==='orders_command'){
   s.calls.push(args);const {p_action:a,p_args:v,p_operation:op}=args
   if(s.operations.has(op))data=s.operations.get(op)
   else {
    const order=s.orders.find(o=>o.id===v.order_id),all=s.orders.flatMap(o=>o.items.flatMap(i=>i.assignments)),w=all.find(w=>w.id===v.assignment_id),c=all.flatMap(w=>w.cuttings).find(c=>c.id===v.cutting_id)
    data={}
    if(a==='create_test'){s.orders.push({id:1,display_number:'TEST-000001',location_id:v.location_id,received_at:now(),status:'NEW',items:[{id:1,name:'Philadelphia Salmon',quantity:v.items[0].quantity,available:v.items[0].quantity,issued:0,assignments:[]}]});data={order_id:1}}
    if(a==='send'){order.status='TO_DO';order.sent_to_kitchen_at=now()}
    if(a==='open_shift'){let shift=s.shifts.find(x=>x.employee_id===id&&!x.ended_at);if(!shift){shift={id:s.serial++,employee_id:id,location_id:location,started_at:now()};s.shifts.push(shift)}data={shift_id:shift.id}}
    if(a==='claim'||a==='claim_all'){
     const rows=a==='claim_all'?order.items.filter(i=>i.available).map(i=>({item_id:i.id,quantity:i.available})):v.items
     for(const row of rows){const i=order.items.find(i=>i.id===row.item_id);i.available-=row.quantity;i.assignments.push({id:s.serial++,employee_id:id,employee_name:employee.name,quantity:row.quantity,claimed_at:now(),ready_for_cutting_at:null,cutting_available:row.quantity,cuttings:[]})}order.status='IN_PROGRESS'
    }
    if(a==='release'){w.released_at=now();const item=s.orders.flatMap(o=>o.items).find(i=>i.assignments.includes(w));item.available+=w.quantity}
    if(a==='ready'){w.ready_for_cutting_at=now();s.orders[0].status='READY_FOR_CUTTING'}
    if(a==='start_cutting'){w.cutting_available-=v.quantity;w.cuttings.push({id:s.serial++,employee_id:id,employee_name:employee.name,quantity:v.quantity,started_at:now(),completed_at:null,issued_at:null});s.orders[0].status='CUTTING'}
    if(a==='complete_cutting')c.completed_at=now()
    if(a==='issue'){c.issued_at=now();s.orders[0].items[0].issued+=c.quantity;if(s.orders[0].items[0].issued===s.orders[0].items[0].quantity)s.orders[0].status='COMPLETED'}
    if(a==='end_shift')s.shifts.find(x=>x.id===v.shift_id).ended_at=now()
    s.operations.set(op,data)
   }
  }
  return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)})
 })
 await page.goto('/')
}
async function enter(page){await page.getByRole('button',{name:/🍣 ЗАМОВЛЕННЯ/}).click()}
test('Orders operational flow: generator, dispatch, split work, cutting, issue, history and private summary',async({browser})=>{
 const s=state(),contexts=[]
 const open=async(id,role)=>{const context=await browser.newContext();contexts.push(context);const page=await context.newPage();await setup(page,s,id,role);await enter(page);return page}
 try{
  const admin=await open(1,'administrator');await admin.getByRole('button',{name:'Generator UAT',exact:true}).click();await admin.getByLabel('Produkt z katalogu',{exact:true}).selectOption('1');await admin.getByLabel('Ilość pozycji',{exact:true}).fill('10');await admin.getByRole('button',{name:'Utwórz zamówienie',exact:true}).click();await expect(admin.getByRole('status')).toHaveText('Zapisano.')
  const manager=await open(2,'manager');await manager.getByRole('button',{name:/^Oczekujące/}).click();await manager.getByRole('button',{name:'Przekaż na kuchnię'}).click();await manager.getByRole('button',{name:/^Wszystkie \(/}).click();await expect(manager.getByRole('heading', {name:'TEST-000001'})).toBeVisible();await expect(manager.getByText('Katalog i stawki',{exact:true})).toHaveCount(0)
  const maker=await open(4,'sushi-master');await maker.getByRole('button',{name:'Rozpocznij zmianę',exact:true}).click();await maker.getByRole('button',{name:'Inna',exact:true}).click();await maker.getByLabel('Ilość — Philadelphia Salmon').fill('6');await maker.getByRole('button',{name:'Weź',exact:true}).click();await maker.getByRole('button',{name:'Moje zadania',exact:true}).click();await maker.getByRole('button',{name:'Oddaj zadanie',exact:true}).click();await maker.getByRole('button',{name:'Potwierdź oddanie',exact:true}).click();await expect(maker.locator('.order-column')).toHaveCount(0);await maker.getByRole('button',{name:/^Wszystkie \(/}).click();await maker.getByRole('button',{name:'Inna',exact:true}).click();await maker.getByLabel('Ilość — Philadelphia Salmon').fill('6');await maker.getByRole('button',{name:'Weź',exact:true}).click();await expect(maker.getByRole('button',{name:'Gotowe',exact:true})).toBeEnabled();await maker.reload();await enter(maker);await expect(maker.getByRole('button',{name:'Zakończ zmianę',exact:true})).toBeVisible();await maker.getByRole('button',{name:'Moje zadania',exact:true}).click();await maker.getByRole('button',{name:'Gotowe',exact:true}).click();await expect(maker.getByRole('button',{name:'Gotowe',exact:true})).toHaveCount(0)
  const maker2=await open(5,'sushi-master');await maker2.getByRole('button',{name:'Rozpocznij zmianę',exact:true}).click();await maker2.getByRole('button',{name:'Weź całe zamówienie'}).click();await maker2.getByRole('button',{name:'Moje zadania',exact:true}).click();await maker2.getByRole('button',{name:'Gotowe',exact:true}).click()
  const chef=await open(3,'su-chef');await chef.getByRole('button',{name:'Rozpocznij zmianę',exact:true}).click();await expect(chef.getByText('Person 4 ×6',{exact:true})).toBeVisible()
  for(const qty of [6,4]){await chef.getByRole('button',{name:`Rozpocznij krojenie ×${qty}`,exact:true}).click();await chef.getByRole('button',{name:'Zakończ krojenie',exact:true}).click();await chef.getByRole('button',{name:'Wydane',exact:true}).click()}
  await expect(chef.getByText('Wydane',{exact:true})).toBeVisible()
  await chef.getByRole('button',{name:'Zmiany / historia'}).click();await chef.getByRole('button',{name:/Historia zmiany/}).click();await expect(chef.getByText(/Wykonał: Person 4; kroił: Person 3/)).toBeVisible();await expect(chef.getByText(/Zarobiono/)).toHaveCount(0)
  await maker.getByRole('button',{name:'Zakończ zmianę',exact:true}).click();await maker.getByRole('button',{name:'Zmiany / historia'}).click();await maker.getByRole('button',{name:/Podsumowanie zmiany/}).click();await expect(maker.getByText('Zarobiono: 12,00 zł')).toBeVisible();await expect(maker.getByText('Stawka w groszach')).toHaveCount(0)
  expect(s.orders[0].items[0].assignments.filter(w=>!w.released_at).map(w=>w.quantity)).toEqual([6,4])
 }finally{await Promise.allSettled(contexts.map(c=>c.close()))}
})
test('crafter skips module selector and cannot open Orders UI',async({page})=>{await setup(page,state(),6,'crafter');await expect(page.getByRole('button',{name:'Lokal 1',exact:true})).toBeVisible();await expect(page.getByRole('button',{name:/ZAMÓWIENIA/})).toHaveCount(0)})
test('shift manager gets operational screens, no catalog rates; local board only',async({page})=>{const s=state();s.orders=[{id:99,location_id:2,display_number:'OTHER-LOCATION',status:'TO_DO',items:[]}];await setup(page,s,7,'shift-manager');await enter(page);await expect(page.getByRole('button',{name:/^Wszystkie \(/})).toBeVisible();await expect(page.getByText('OTHER-LOCATION')).toHaveCount(0);await expect(page.getByRole('button',{name:'Katalog i stawki'})).toHaveCount(0)})

test('dispatch double click submits one operation',async({page})=>{
 const s=state();s.orders=[{id:1,display_number:'TEST-DOUBLE',location_id:1,received_at:now(),status:'NEW',items:[]}]
 await setup(page,s,2,'manager');await enter(page);await page.getByRole('button',{name:/^Oczekujące/}).click()
 await page.getByRole('button',{name:'Przekaż na kuchnię'}).evaluate(button=>{button.dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1}));button.dispatchEvent(new MouseEvent('click',{bubbles:true,detail:2}))})
 await expect(page.getByRole('status').filter({hasText:'Zapisano.'})).toHaveCount(1)
 expect(s.calls.filter(c=>c.p_action==='send')).toHaveLength(1)
})

test('manager monitors cutting and issued work without production actions or finance',async({page})=>{
 const s=state(),timestamp=now()
 const cutting={id:1,employee_id:3,employee_name:'Chef A',quantity:2,started_at:timestamp,completed_at:null,issued_at:null}
 s.orders=[{id:1,display_number:'TEST-MONITOR',location_id:1,received_at:timestamp,status:'CUTTING',sent_to_kitchen_at:timestamp,items:[{id:1,name:'Philadelphia Salmon',quantity:2,available:0,issued:0,assignments:[{id:1,employee_id:4,employee_name:'Maker A',quantity:2,claimed_at:timestamp,ready_for_cutting_at:timestamp,cutting_available:0,cuttings:[cutting]}]}]}]
 await setup(page,s,2,'manager');await enter(page)
 await expect(page.getByText('Krojenie',{exact:true})).toBeVisible()
 await expect(page.getByText(/KROJENIE: Chef A ×2/)).toBeVisible()
 await expect(page.getByText(/Maker A ×2/)).toBeVisible()
 const deniedButtons=/^(Weź|Gotowe|Rozpocznij krojenie|Zakończ krojenie|Wydane|Katalog i stawki|Podsumowanie zmiany)/
 await expect(page.getByRole('button',{name:deniedButtons})).toHaveCount(0)
 cutting.completed_at=timestamp;cutting.issued_at=timestamp;s.orders[0].items[0].issued=2;s.orders[0].status='COMPLETED'
 await page.getByRole('button',{name:/^Wszystkie \(/}).click()
 await expect(page.getByText('Wydane',{exact:true})).toBeVisible({timeout:10000})
 await expect(page.getByText('Zakończone',{exact:true})).toBeVisible()
 await expect(page.getByRole('button',{name:deniedButtons})).toHaveCount(0)
 await expect(page.getByText(/Zarobiono|Stawka w groszach/)).toHaveCount(0)
 expect(s.calls).toHaveLength(0)
})

for (const viewport of [{width:1024,height:768},{width:768,height:1024},{width:1440,height:900},{width:375,height:844}]) {
 test(`Orders visual audit ${viewport.width}x${viewport.height}`,async({page})=>{
  await page.setViewportSize(viewport);await page.emulateMedia({colorScheme:'dark'})
  const s=state();s.orders=[{id:1,display_number:'TEST-000123',location_id:1,received_at:now(),status:'TO_DO',items:Array.from({length:6},(_,n)=>({id:n+1,name:['Philadelphia Salmon','California Ebi','Futomaki Tuna','Hosomaki Cucumber','Premium Set','Tempura Roll'][n],quantity:10,available:10,issued:0,assignments:[]}))}]
  await setup(page,s,1,'administrator');await enter(page)
  await expect(page.getByRole('heading',{name:'TEST-000123'})).toBeVisible()
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true)
  const rows=page.locator('.compact-item');expect(await rows.count()).toBe(6)
  const bounds=await rows.evaluateAll(els=>els.map(e=>e.getBoundingClientRect().x));expect(new Set(bounds).size).toBe(1)
  await page.screenshot({path:`tmp/pin-audit.local/orders-${viewport.width}.png`,fullPage:true})
  await page.getByRole('button',{name:'Katalog i stawki',exact:true}).click()
  await page.getByLabel('Stawka w zł — Philadelphia Salmon').fill('12,50')
  await page.getByRole('button',{name:'Zapisz stawkę',exact:true}).click()
  await expect(page.getByRole('status').filter({hasText:'Zapisano.'})).toHaveCount(1)
  expect(s.calls.find(c=>c.p_action==='rate').p_args.rate_minor).toBe(1250)
  await page.screenshot({path:`tmp/pin-audit.local/rates-${viewport.width}.png`,fullPage:true})
  await page.getByText('Narzędzia ▾',{exact:true}).click();await page.getByRole('button',{name:'Pracownicy',exact:true}).click()
  await expect(page.getByRole('heading',{name:'Pracownicy',exact:true})).toBeVisible()
  await page.getByRole('button',{name:'← Powrót',exact:true}).click()
  await page.getByRole('button',{name:'← Moduły',exact:true}).click()
  await expect(page.getByRole('heading',{name:'Wybierz moduł',exact:true})).toBeVisible()
 })
}


for (const width of [375,768,1440]) test(`compact horizontal board, sets and deadlines ${width}`,async({page})=>{
 await page.setViewportSize({width,height:900})
 const s=state(),base=Date.now(),line=(id,name,type='product')=>({id,name,item_type:type,quantity:2,available:2,issued:0,assignments:[]})
 s.orders=Array.from({length:5},(_,n)=>({id:n+1,display_number:`BOARD-${n+1}`,location_id:1,status:'TO_DO',ready_at:n?new Date(base+([0,29,9,-12,90][n])*60000).toISOString():null,estimated_prep_minutes:n?18:null,items:[line(100*n+1,'Roll'),line(100*n+2,'Sos','addon'),line(100*n+3,'Ukryty napój','drink')]}))
 s.orders[0].items.unshift({...line(80,'Lunch','set'),quantity:2})
 s.orders[0].items[1].parent_item_id=80;s.orders[0].items[2].parent_item_id=80
 await setup(page,s,4,'sushi-master');await enter(page)
 await page.getByRole('button',{name:'Rozpocznij zmianę',exact:true}).click()
 const rail=page.getByRole('region',{name:'Tablica zamówień'})
 expect(await rail.evaluate(e=>e.scrollWidth>e.clientWidth)).toBe(true)
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
 await expect(page.getByText('Ukryty napój',{exact:true})).toHaveCount(0)
 await expect(page.getByText('Sos',{exact:true})).toHaveCount(5)
 const first=page.locator('.order-column[data-order-id="1"]')
 await expect(first.getByText(/Wydać o|Czas przygotowania|Po czasie/)).toHaveCount(0)
 await expect(page.locator('.deadline-warning')).toHaveCount(1)
 await expect(page.locator('.deadline-urgent')).toHaveCount(1)
 await expect(page.locator('.deadline-overdue')).toHaveCount(1)
 await expect(first.locator('.set-components')).toBeVisible()
 await first.getByRole('button',{name:'Zwiń zestaw'}).click();await expect(first.locator('.set-components')).toHaveCount(0)
 await first.getByRole('button',{name:'Rozwiń zestaw'}).click()
 await first.getByLabel('Zaznacz Lunch').check()
 await expect(first.getByRole('button',{name:'Weź zaznaczone (2)'})).toBeEnabled()
 await first.getByRole('button',{name:'Weź zaznaczone (2)'}).click()
 expect(s.calls.find(c=>c.p_action==='claim').p_args.items).toEqual([{item_id:1,quantity:2},{item_id:2,quantity:2}])
 await page.screenshot({path:`tmp/orders-board.local/board-${width}.png`,fullPage:true})
})

test('chef notification persists once as a badge and dismissal survives reload',async({page})=>{
 const s=state();s.notices=[{id:1,order_id:12,event_type:'DEADLINE_30',display_number:'TEST-000012'}]
 await setup(page,s,3,'su-chef');await enter(page)
 await expect(page.getByText('TEST-000012 · do wydania za 30 min',{exact:true})).toHaveCount(1)
 await page.getByRole('button',{name:'Przeczytane',exact:true}).click()
 await expect(page.getByText('Uwaga dla su-chefa')).toHaveCount(0)
 await page.reload();await enter(page);await expect(page.getByText('Uwaga dla su-chefa')).toHaveCount(0)
})
test('set quantity buttons send one-set and full-set intents through the same command RPC',async({page})=>{
 const s=state();s.orders=[{id:1,display_number:'LUNCH',location_id:1,status:'TO_DO',items:[
 {id:1,name:'Lunch',item_type:'set',quantity:2,available:2,issued:0,assignments:[]},
 {id:2,name:'Roll',item_type:'product',parent_item_id:1,quantity:4,available:4,issued:0,assignments:[]},
 ]}]
 await setup(page,s,4,'sushi-master');await enter(page);await page.getByRole('button',{name:'Rozpocznij zmianę',exact:true}).click()
 await page.getByRole('button',{name:'Weź 1/2 zestawów',exact:true}).click()
 await expect(page.getByRole('status').filter({hasText:'Zapisano.'})).toHaveCount(1)
 expect(s.calls.find(c=>c.p_action==='claim_set').p_args).toEqual({order_id:1,set_id:1,quantity:1})
 await page.getByRole('button',{name:'Weź cały zestaw (2)',exact:true}).click()
 await expect(page.getByRole('status').filter({hasText:'Zapisano.'})).toHaveCount(1)
 expect(s.calls.filter(c=>c.p_action==='claim_set').at(-1).p_args.quantity).toBe(2)
})

for(const width of [375,768,1440]) test(`time themes and compact notice focus ${width}`,async({page})=>{
 await page.setViewportSize({width,height:900})
 const s=state(),base=Date.now()
 s.orders=[40,29,9,-12].map((minutes,n)=>({id:n+1,display_number:`THEME-${n+1}`,location_id:1,status:'IN_PROGRESS',lifecycle:'partial',ready_at:new Date(base+minutes*60000).toISOString(),items:[{id:n+1,name:'Roll',quantity:4,available:2,issued:0,assignments:[{id:n+1,employee_id:1,employee_name:'Test',quantity:2,cuttings:[]}]}]}))
 s.notices=[{id:1,order_id:4,event_type:'DEADLINE_OVERDUE',display_number:'THEME-4'}]
 await setup(page,s,1,'administrator');await enter(page);await page.getByRole('button',{name:'Rozpocznij zmianę',exact:true}).click()
 await expect(page.locator('.order-claim-buttons button').first()).toBeEnabled()
 const colors=await page.locator('.order-column').evaluateAll(cards=>cards.map(c=>({bg:getComputedStyle(c).backgroundColor,button:getComputedStyle(c.querySelector('.order-claim-buttons button')).backgroundColor})))
 expect(new Set(colors.map(c=>c.bg)).size).toBe(4);expect(new Set(colors.map(c=>c.button)).size).toBe(4)
 await expect(page.locator('.operational-chips').first().getByText('Do zrobienia',{exact:true})).toBeVisible()
 await page.getByRole('button',{name:'Oczekujące (0)',exact:true}).click()
 await page.getByRole('button',{name:'Zobacz zamówienie',exact:true}).click()
 await expect(page.locator('[data-order-id="4"]')).toBeFocused();await expect(page.locator('[data-order-id="4"]')).toHaveClass(/order-highlight/)
 await page.screenshot({path:`tmp/orders-board.local/themes-${width}.png`,fullPage:true})
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
 await page.getByRole('button',{name:'Zamknij i oznacz jako przeczytane'}).click()
 await expect(page.locator('.order-notice')).toHaveCount(0)
})
test('generator searches existing IDs, builds per-set quantities, removes components and validates empty sets',async({page})=>{
 const s=state();s.catalog=[{id:15,name:'Premium Set'},{id:1,name:'California'},{id:2,name:'Philadelphia'},{id:3,name:'Avocado'}].map(p=>({...p,active:true,is_test:true,item_type:'product'}))
 await setup(page,s,2,'manager');await enter(page);await page.getByRole('button',{name:'Generator UAT',exact:true}).click()
 const line=page.getByRole('region',{name:'Pozycja 1',exact:true})
 await line.getByLabel('Typ pozycji',{exact:true}).selectOption('set')
 await line.getByLabel('Nazwa zestawu',{exact:true}).selectOption('15')
 await line.getByLabel('Ilość zestawów',{exact:true}).fill('2')
 await expect(page.getByRole('button',{name:'Utwórz zamówienie',exact:true})).toBeDisabled()
 for(const [index,id,quantity] of [[1,'1','1'],[2,'2','2'],[3,'3','1']]){
  await line.getByRole('button',{name:'+ Dodaj rolkę',exact:true}).click()
  const component=page.getByLabel(`Komponent ${index}`,{exact:true})
  await component.getByLabel('Szukaj produktu',{exact:true}).fill(s.catalog.find(p=>String(p.id)===id).name)
  await expect(component.getByRole('option')).toHaveCount(5) // select placeholder + match + three type options
  await component.getByLabel('Produkt komponentu',{exact:true}).selectOption(id)
  await component.getByLabel('Ilość na 1 zestaw',{exact:true}).fill(quantity)
 }
 await expect(page.getByText('Łącznie: 4 szt.',{exact:true})).toBeVisible()
 await line.getByLabel('Ilość zestawów',{exact:true}).fill('3');await expect(page.getByText('Łącznie: 6 szt.',{exact:true})).toBeVisible()
 await line.getByLabel('Ilość zestawów',{exact:true}).fill('2')
 await page.getByLabel('Komponent 3',{exact:true}).getByRole('button',{name:'Usuń komponent'}).click()
 await page.getByRole('button',{name:'Utwórz zamówienie',exact:true}).click()
 await expect(page.getByRole('status').filter({hasText:'Zapisano.'})).toHaveCount(1)
 expect(s.calls.find(c=>c.p_action==='create_test').p_args.items).toEqual([{product_id:15,item_type:'set',quantity:2,children:[{product_id:1,item_type:'product',quantity:1},{product_id:2,item_type:'product',quantity:2}]}])
})

for (const role of ['sushi-master','su-chef']) test(`Orders mode switch restores general board and operational view for ${role}`,async({page})=>{
 const s=state()
 await setup(page,s,4,role);await enter(page)
 const modes=page.getByRole('group',{name:'Tryb pracy Zamówień'})
 await expect(modes.getByRole('button',{name:'Tryb ogólny',exact:true})).toHaveAttribute('aria-pressed','true')
 await modes.getByRole('button',{name:'Tryb operacyjny',exact:true}).click()
 await expect(page.getByRole('heading',{name:'Moje aktywne · 0',exact:true})).toBeVisible()
 await modes.getByRole('button',{name:'Tryb ogólny',exact:true}).click()
 await expect(page.getByRole('navigation',{name:'Widoki zamówień'})).toBeVisible()
 expect(s.calls).toHaveLength(0)
})
test('Orders mode switching preserves partial work, split input, pending UUID and capability restrictions',async({page})=>{
 const s=state();s.orders=[{id:1,display_number:'MODE-1',location_id:1,status:'TO_DO',items:[{id:1,name:'Roll',item_type:'product',quantity:10,available:10,issued:0,assignments:[]}]}]
 await setup(page,s,4,'sushi-master');await enter(page)
 await page.getByRole('button',{name:'Rozpocznij zmianę',exact:true}).click()
 const general=page.getByRole('button',{name:'Tryb ogólny',exact:true}),operational=page.getByRole('button',{name:'Tryb operacyjny',exact:true})
 await operational.click()
 await page.getByRole('button',{name:'Podziel',exact:true}).click()
 await page.getByRole('button',{name:'Inna',exact:true}).click()
 await page.locator('.production-keypad').getByRole('button',{name:'3',exact:true}).click()
 await general.click();await expect(page.locator('.order-column:visible')).toBeVisible()
 await operational.click();await expect(page.getByLabel('Wybrana ilość')).toHaveText('3 / 10')
 await page.getByRole('button',{name:'Weź 3 szt.',exact:true}).click()
 await expect(page.getByRole('button',{name:'Gotowe',exact:true})).toBeEnabled()
 await general.click();await expect(page.locator('.order-column:visible')).toContainText('Person 4 ×3')
 await operational.click();await expect(page.getByRole('heading',{name:'Moje aktywne · 1',exact:true})).toBeVisible()
 expect(s.calls.filter(c=>c.p_action==='claim')).toHaveLength(1)
 await page.route('**/rest/v1/rpc/orders_command',route=>route.abort())
 await page.getByRole('button',{name:'Gotowe',exact:true}).click()
 await expect(page.getByRole('button',{name:'Ponów tę samą operację',exact:true})).toBeEnabled()
 const pending=await page.evaluate(()=>JSON.stringify(sessionStorage))
 await general.click();await expect(page.getByRole('button',{name:'Ponów tę samą operację',exact:true})).toBeVisible()
 await operational.click();expect(await page.evaluate(()=>JSON.stringify(sessionStorage))).toBe(pending)
 await page.unroute('**/rest/v1/rpc/orders_command')
 await page.getByRole('button',{name:'Ponów tę samą operację',exact:true}).click()
 await expect(page.getByRole('heading',{name:'Moje aktywne · 0',exact:true})).toBeVisible()
 expect(s.calls.filter(c=>c.p_action==='ready')).toHaveLength(1)
})
test('Orders monitoring-only role cannot enter operational mode',async({page})=>{
 await setup(page,state(),2,'manager');await enter(page)
 await expect(page.getByRole('button',{name:'Tryb operacyjny',exact:true})).toHaveCount(0)
 await expect(page.getByRole('navigation',{name:'Widoki zamówień'})).toBeVisible()
})

for(const width of [375,768,1440]) test(`operational board groups orders, sets and deadline themes at ${width}`,async({page})=>{
 await page.setViewportSize({width,height:1000})
 const s=state()
 const work=(id,name,parent=null)=>({id,name,parent_item_id:parent,item_type:'product',quantity:2,available:0,issued:0,assignments:[{id:id+100,employee_id:4,employee_name:'Person 4',quantity:2,cuttings:[]}]})
 s.orders=[{id:1,display_number:'OP-1',location_id:1,status:'IN_PROGRESS',ready_at:new Date(Date.now()+29*60000).toISOString(),items:[{id:10,name:'Premium Set',item_type:'set',quantity:2,assignments:[]},work(11,'Salmon',10),work(12,'Ebi',10),work(13,'California')]},
 {id:2,display_number:'OP-2',location_id:1,status:'IN_PROGRESS',ready_at:new Date(Date.now()+9*60000).toISOString(),items:[work(21,'Avocado'),work(22,'Tuna')]}]
 s.shifts=[{id:99,employee_id:4,location_id:1,started_at:now()}]
 await setup(page,s,4,'sushi-master');await enter(page)
 await expect(page.locator('.order-column')).toHaveCount(2)
 const generalColors=await page.locator('.order-column').evaluateAll(cards=>cards.map(c=>getComputedStyle(c).backgroundColor))
 await page.getByRole('button',{name:'Tryb operacyjny',exact:true}).click()
 const board=page.getByRole('region',{name:'Operacyjna tablica zamówień'})
 await expect(board.locator('.order-column')).toHaveCount(2)
 const one=board.locator('[data-order-id="1"]'),two=board.locator('[data-order-id="2"]')
 await expect(one.locator('.production-task')).toHaveCount(3)
 await expect(two.locator('.production-task')).toHaveCount(2)
 await expect(one).toContainText('Salmon');await expect(one).not.toContainText('Tuna')
 await expect(two).toContainText('Tuna');await expect(two).not.toContainText('Salmon')
 await expect(one.locator('.operator-set')).toContainText('Premium Set')
 await expect(one.locator('.set-components .production-task')).toHaveCount(2)
 await expect(one).toHaveClass(/deadline-warning/);await expect(two).toHaveClass(/deadline-urgent/)
 expect(await board.locator('.order-column').evaluateAll(cards=>cards.map(c=>getComputedStyle(c).backgroundColor))).toEqual(generalColors)
 const buttons=await board.locator('.order-column').evaluateAll(cards=>cards.map(c=>getComputedStyle(c.querySelector('.production-primary')).backgroundColor))
 expect(new Set(buttons).size).toBe(2)
 const box=await board.evaluate(el=>({scroll:el.scrollWidth,client:el.clientWidth,overflow:getComputedStyle(el).overflowX}))
 expect(box.client).toBeGreaterThan(width-80)
 expect(box.overflow).toBe('auto');if(width<768)expect(box.scroll).toBeGreaterThan(box.client)
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
 await one.locator('[data-work-key="work:111"]').getByRole('button',{name:'Gotowe',exact:true}).click()
 await expect(one.locator('.production-task')).toHaveCount(2)
 expect(s.calls.filter(c=>c.p_action==='ready').map(c=>c.p_args)).toEqual([{assignment_id:111}])
 await page.getByRole('button',{name:'Tryb ogólny',exact:true}).click()
 await page.getByRole('button',{name:'Tryb operacyjny',exact:true}).click()
 await expect(one.locator('.production-task')).toHaveCount(2)
 s.orders[1].ready_at=new Date(Date.now()-8*60000).toISOString()
 await expect(two).toHaveClass(/deadline-overdue/,{timeout:8000})
 const overdueColor=await two.evaluate(el=>getComputedStyle(el).backgroundColor)
 expect(overdueColor).not.toBe(generalColors[1])
 expect(await two.locator('.production-primary').first().evaluate(el=>getComputedStyle(el).backgroundColor)).not.toBe(buttons[1])
 await expect(two).toContainText('Po czasie')
 await expect(two).toContainText('Wydać o')
 await page.screenshot({path:`tmp/orders-board.local/operational-${width}.png`,fullPage:true})
})
test('operational column keeps cutting and issue commands and omits missing deadline',async({page})=>{
 const s=state();s.orders=[{id:1,display_number:'CUT-1',location_id:1,status:'CUTTING',items:[{id:1,name:'Roll',item_type:'product',quantity:2,available:0,issued:0,assignments:[{id:101,employee_id:4,employee_name:'Maker',quantity:2,ready_for_cutting_at:now(),cutting_available:0,cuttings:[{id:201,employee_id:3,quantity:2,started_at:now()}]}]}]}]
 s.shifts=[{id:99,employee_id:3,location_id:1,started_at:now()}]
 await setup(page,s,3,'su-chef');await enter(page)
 await page.getByRole('button',{name:'Tryb operacyjny',exact:true}).click()
 const board=page.getByRole('region',{name:'Operacyjna tablica zamówień'})
 await expect(board.locator('.order-column')).toHaveClass(/deadline-normal/)
 await expect(board.locator('.deadline-badge')).toHaveCount(0)
 await board.getByRole('button',{name:'Gotowe',exact:true}).click()
 await expect(board.getByRole('button',{name:'Wydane',exact:true})).toBeEnabled()
 await page.getByRole('button',{name:'Tryb ogólny',exact:true}).click()
 await page.getByRole('button',{name:'Tryb operacyjny',exact:true}).click()
 await board.getByRole('button',{name:'Wydane',exact:true}).click()
 await expect(board.locator('.order-column')).toHaveCount(0)
 expect(s.calls.map(c=>[c.p_action,c.p_args])).toEqual([['complete_cutting',{cutting_id:201}],['issue',{cutting_id:201}]])
})

for(const width of [375,768,1440])test(`shared urgency order, filter, timer and compact header ${width}`,async({page})=>{
 await page.setViewportSize({width,height:1000})
 const instant=new Date('2026-10-03T12:00:00Z');await page.clock.install({time:instant})
 const at=n=>new Date(+instant+n*60000).toISOString(),s=state()
 s.orders=[['NULL',null],['NORMAL',60],['WARNING',20],['URGENT',8],['OVERDUE',-3]].map(([name,minutes],i)=>({id:i+1,display_number:name,location_id:1,status:'TO_DO',received_at:at(-50),sent_to_kitchen_at:at(-18),estimated_prep_minutes:20,ready_at:minutes===null?null:at(minutes),items:[{id:i+1,name:'Roll '+name,item_type:'product',quantity:2,available:2,issued:0,assignments:[]}]}))
 await setup(page,s,1,'administrator');await enter(page)
 const general=page.getByRole('region',{name:'Tablica zamówień',exact:true}),operational=page.getByRole('region',{name:'Operacyjna tablica zamówień'})
 const order=['OVERDUE','URGENT','WARNING','NORMAL','NULL']
 await expect(general.locator('.order-heading h2')).toHaveText(order)
 await expect(general.getByText('Czas przygotowania: 18 min',{exact:true})).toHaveCount(5)
 await expect(general.getByText('Przewidywany czas przygotowania ~20 min',{exact:true})).toHaveCount(5)
 await page.getByRole('button',{name:'Tryb operacyjny',exact:true}).click()
 await expect(operational.locator('.order-heading h2')).toHaveText(order)
 const filters=page.getByRole('navigation',{name:'Pilność zamówień'})
 for(const [label,names] of [['Po czasie',['OVERDUE']],['≤ 10 min',['URGENT']],['≤ 30 min',['WARNING']],['Pozostałe',['NORMAL','NULL']]]) {
  await filters.getByRole('button',{name:label,exact:true}).click();await expect(operational.locator('.order-heading h2')).toHaveText(names)
  await page.getByRole('button',{name:'Tryb ogólny',exact:true}).click();await expect(general.locator('.order-heading h2')).toHaveText(names)
  await page.getByRole('button',{name:'Tryb operacyjny',exact:true}).click()
 }
 await filters.getByRole('button',{name:'Po czasie',exact:true}).click()
 await page.clock.fastForward(9*60000)
 await expect(operational.locator('.order-heading h2')).toHaveText(['OVERDUE','URGENT'])
 await expect(operational.getByText('Czas przygotowania: 27 min',{exact:true})).toHaveCount(2)
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
 await page.screenshot({path:`tmp/orders-board.local/cleanup-${width}.png`,fullPage:true})
 await expect(page.getByRole('button',{name:'Pracownicy',exact:true})).toBeHidden()
 await page.getByText('Narzędzia ▾',{exact:true}).focus();await page.keyboard.press('Enter')
 await expect(page.getByRole('button',{name:'Pracownicy',exact:true})).toBeVisible()
 await page.keyboard.press('Escape');await expect(page.getByRole('button',{name:'Pracownicy',exact:true})).toBeHidden()
 await page.getByText('Konto ▾',{exact:true}).click();await expect(page.getByRole('button',{name:'Wyloguj',exact:true})).toBeVisible()
})

for(const width of [375,768,1440])test(`external title and comments in both Kitchen modes ${width}`,async({page})=>{
 await page.setViewportSize({width,height:1000})
 const s=state()
 s.orders=[{id:1,display_number:'ORDER-1',integration_sbid:'SB-123456',location_id:1,status:'TO_DO',comment:'general order comment',sent_to_kitchen_at:now(),items:[{id:11,name:'External Salmon <b>literal</b>',item_type:'product',is_external:true,external_sku:'UNKNOWN',quantity:2,available:2,issued:0,comment:'bez cebuli',assignments:[]}]}]
 s.shifts=[{id:99,employee_id:4,location_id:1,started_at:now()}]
 await setup(page,s,4,'sushi-master');await enter(page)
 for(const mode of ['Tryb ogólny','Tryb operacyjny']){
  await page.getByRole('button',{name:mode,exact:true}).click()
  const card=page.locator('.order-column:visible')
  await expect(card.getByText('general order comment',{exact:true})).toBeVisible()
  await expect(card.getByText('bez cebuli',{exact:true})).toBeVisible()
  await expect(card.getByText('External Salmon <b>literal</b>',{exact:true})).toBeVisible()
  await expect(card.locator('b')).toHaveCount(0)
  await expect(card.getByText('SB-123456',{exact:true})).toBeVisible()
 }
})

const deleteOrder=(id,location=1,lifecycle='new')=>({id,location_id:location,display_number:`DELETE-${id}`,integration_sbid:`SB-DELETE-${id}`,status:'TO_DO',lifecycle,received_at:now(),items:[{id:id*10,name:'Synthetic',quantity:1,available:1,issued:0,assignments:[]}]})
for(const role of ['administrator','manager'])test(`Orders delete single: ${role} confirms metadata and refreshes`,async({page})=>{
 const s=state();s.orders=[deleteOrder(900)];await setup(page,s,role==='manager'?2:1,role);await enter(page)
 await page.locator('.order-column summary').click();await page.getByRole('button',{name:'Usuń zamówienie',exact:true}).click()
 const modal=page.getByRole('dialog');await expect(modal).toContainText('900');await expect(modal).toContainText('SB-DELETE-900');await expect(modal).toContainText('Lokal 1')
 expect(s.calls).toHaveLength(0)
 await modal.getByRole('button',{name:'Potwierdź usunięcie'}).click();await expect(modal).toHaveCount(0);await expect(page.locator('.order-column')).toHaveCount(0)
 expect(s.calls[0]).toMatchObject({rpc:'order_delete',p_location_id:1,p_order_id:900});await expect(page.getByRole('status')).toHaveText('Usunięto zamówienia: 1.')
})
test('Orders bulk requires typed confirmation and preserves filtered/other/new arrivals',async({page})=>{
 const s=state();s.orders=[deleteOrder(901),deleteOrder(902,1,'done'),deleteOrder(903,2)];await setup(page,s,2,'manager');await enter(page)
 await page.getByRole('button',{name:/^Oczekujące/}).click();await page.locator('.module-header summary').filter({hasText:'…'}).click();await page.getByRole('button',{name:'Usuń wszystkie zamówienia',exact:true}).click()
 const modal=page.getByRole('dialog'),confirm=modal.getByRole('button',{name:'Potwierdź usunięcie'})
 await expect(confirm).toBeDisabled();await expect(modal).toContainText('Oczekujące');await expect(modal).toContainText('Lokal 1')
 s.orders.push(deleteOrder(904));await modal.getByRole('textbox').fill('usun');await expect(confirm).toBeDisabled();await modal.getByRole('textbox').fill('USUŃ');await confirm.click()
 await expect(modal).toHaveCount(0);expect(s.calls[0]).toMatchObject({rpc:'orders_delete_bulk',p_location_id:1,p_order_ids:[901]});expect(s.orders.map(o=>o.id)).toEqual([902,903,904])
})
test('Orders delete errors remain visible and cancellation does not submit',async({page})=>{
 const s=state();s.orders=[deleteOrder(905)];s.deleteError='CALLBACK_IN_FLIGHT';await setup(page,s,2,'manager');await enter(page)
 await page.locator('.order-column summary').click();await page.getByRole('button',{name:'Usuń zamówienie',exact:true}).click()
 const modal=page.getByRole('dialog');await modal.getByRole('button',{name:'Anuluj'}).click();expect(s.calls).toHaveLength(0)
 await page.locator('.order-column summary').click();await page.getByRole('button',{name:'Usuń zamówienie',exact:true}).click();await modal.getByRole('button',{name:'Potwierdź usunięcie'}).click()
 await expect(modal.getByRole('alert')).toContainText('w trakcie wysyłki');await expect(page.locator('.order-column')).toHaveCount(1)
 s.deleteError=null;await modal.getByRole('button',{name:'Potwierdź usunięcie'}).click();await expect(modal).toHaveCount(0)
})
test('Orders deletion labels use Ukrainian locale',async({page})=>{
 const s=state();s.locale='uk';s.orders=[deleteOrder(906)];await setup(page,s,2,'manager');await enter(page)
 await page.locator('.order-column summary').click();await page.getByRole('button',{name:'Видалити замовлення',exact:true}).click();await expect(page.getByRole('dialog')).toContainText('Ви впевнені')
})
// Safari does not focus a pressed button: focus goes to the nearest focusable ancestor (the order card, tabIndex=-1).
// The card menu closed on that blur before the click and «Usuń zamówienie» did nothing (owner report 2026-11-30).
test('Orders card menu action works when the press moves focus to the card (Safari focus model)',async({page,browserName})=>{
 const s=state();s.orders=[deleteOrder(908)];await setup(page,s,1,'administrator');await enter(page)
 await page.evaluate(()=>document.addEventListener('mousedown',e=>{const b=e.target instanceof Element&&e.target.closest('.module-menu-items button');if(b){e.preventDefault();b.closest('[tabindex]').focus({preventScroll:true})}},true))
 await page.locator('.order-column summary').click();await page.getByRole('button',{name:'Usuń zamówienie',exact:true}).click()
 await expect(page.getByRole('dialog')).toContainText('SB-DELETE-908')
 await page.getByRole('dialog').getByRole('button',{name:'Anuluj'}).click();await expect(page.getByRole('dialog')).toHaveCount(0)
 // keyboard focus leaving the menu (Tab) still closes it; Safari's Tab skips buttons by default, so not in WebKit
 if(browserName==='webkit')return
 const menu=page.locator('.order-column .module-menu');await menu.locator('summary').focus();await page.keyboard.press('Enter');await expect(menu).toHaveAttribute('open','')
 await page.keyboard.press('Tab');await page.keyboard.press('Tab');await expect(menu).not.toHaveAttribute('open','')
})
test('Orders deletion is hidden from other roles even with accidental capability',async({page})=>{
 const s=state();s.orders=[deleteOrder(907)];caps['su-chef'].push('orders.delete')
 try{await setup(page,s,3,'su-chef');await enter(page);await expect(page.locator('.order-column')).toHaveCount(1);await expect(page.locator('.order-column summary')).toHaveCount(0);await expect(page.getByRole('button',{name:/Usuń/})).toHaveCount(0)}finally{caps['su-chef']=caps['su-chef'].filter(x=>x!=='orders.delete')}
})

for(const width of [1440,768,390])for(const locale of ['pl','uk'])test(`shift function + cutter ${width} ${locale}`,async({page},testInfo)=>{
 await page.setViewportSize({width,height:1000})
 const s=state();s.functionMode=true;s.locale=locale
 s.orders=[{id:1,location_id:1,display_number:'SYNTHETIC-CUTTER',status:'IN_PROGRESS',sent_to_kitchen_at:now(),items:[{id:1,item_type:'product',name:'Synthetic roll',quantity:2,available:0,issued:0,assignments:[{id:1,employee_id:99,employee_name:'Synthetic maker',quantity:2,ready_for_cutting_at:null,cutting_available:2,cuttings:[]}]}]}]
 await setup(page,s,4,'sushi-master');await enter(page)
 const select=page.getByRole('combobox',{name:locale==='pl'?'Funkcja':'Функція',exact:true})
 await select.selectOption('sushi');await page.getByRole('button',{name:'Rozpocznij zmianę',exact:true}).click()
 await expect(select).toHaveValue('sushi');const initial={...s.shifts[0]}
 await select.selectOption('cutter');await expect(page.getByRole('button',{name:locale==='pl'?'Do krojenia':'До нарізки',exact:true})).toHaveAttribute('aria-pressed','true')
 await expect(page.getByRole('heading',{name:'SYNTHETIC-CUTTER'})).toBeVisible()
 await page.getByRole('button',{name:'Tryb operacyjny',exact:true}).click();await expect(page.getByRole('heading',{name:'SYNTHETIC-CUTTER'})).toBeVisible();await expect(page.locator('.production-mode').getByText('Synthetic roll',{exact:true})).toBeVisible();await page.getByRole('button',{name:'Tryb ogólny',exact:true}).click()
 expect(s.shifts[0].id).toBe(initial.id);expect(s.shifts[0].started_at).toBe(initial.started_at);expect(s.functionEvents).toBe(1)
 for(const size of ['normal','large','xlarge']){
  await page.evaluate(size=>document.documentElement.style.setProperty('--app-font-scale',String({normal:1,large:1.1,xlarge:1.2}[size])),size)
  await expect(select).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true)
  await page.screenshot({path:testInfo.outputPath(`cutter-${size}.png`),fullPage:true})
 }
 await select.selectOption('prep');await expect(page.getByRole('button',{name:'Weź całe zamówienie'})).toHaveCount(0)
})

test('legacy active shift has no invented function and selecting prep preserves its time',async({page})=>{
 const s=state();s.functionMode=true;s.shifts=[{id:55,employee_id:4,location_id:1,started_at:now(),current_shift_function:null}]
 const started=s.shifts[0].started_at;await setup(page,s,4,'sushi-master');await enter(page)
 const select=page.getByRole('combobox',{name:'Funkcja',exact:true});await expect(select).toHaveValue('')
 await select.selectOption('prep');await expect(select).toHaveValue('prep')
 expect(s.shifts[0].id).toBe(55);expect(s.shifts[0].started_at).toBe(started);expect(s.functionEvents).toBe(1)
})
