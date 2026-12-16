import {test,expect} from '@playwright/test'
import {readFile,mkdir} from 'node:fs/promises'
import { isStage4, stage4Data } from './stage4-mock.js'
const sample=JSON.parse(await readFile('tests/fixtures/new-menu-process.json','utf8'))
async function setup(page,{admin=true,accessError=false,manager=false,saveError=null}={}){
 let invited=false;let orgVersions=[],orgAssignments=[{employee_id:6,department_id:1,manager_employee_id:1},{employee_id:8,department_id:1,manager_employee_id:6},{employee_id:9,department_id:1,manager_employee_id:8}],orgDirectors=[]
 const calls=[],user={id:'20000000-0000-4000-8000-000000000001',email:'admin@example.invalid',aud:'authenticated',role:'authenticated'},caps=manager?['tasks.access','tasks.create.self','worktime.self','employees.manage']:['tasks.access','tasks.create.self','worktime.self',...(admin?['tasks.admin','employees.manage','employees.read','dictionaries.manage','dictionaries.read','processes.read','processes.manage','processes.launch']:[])]
 const exp=Math.floor(Date.now()/1000)+3600,b=v=>Buffer.from(JSON.stringify(v)).toString('base64url')
 await page.addInitScript(s=>localStorage.setItem('sb-auth-tests-auth-token',JSON.stringify(s)),{access_token:`${b({alg:'HS256'})}.${b({sub:user.id,exp,role:'authenticated'})}.test`,refresh_token:'test',expires_at:exp,expires_in:3600,token_type:'bearer',user})
 let employees=[{id:1,name:'Іван',role:'owner',active:true,linked:true,department_id:1,location_id:1,capabilities:caps},{id:6,name:'Олена',role:'manager',active:true,linked:true,department_id:1,location_id:1,capabilities:['tasks.access']}],categories=[{id:1,name:'Операційні',sort_order:1,active:true,parent_id:null}],versions=[{id:1,template_id:1,number:1,status:'draft',revision:1,definition:structuredClone(sample)}],templates=[{id:1,name:sample.name}],instances=[]
 employees.push({id:8,name:'Працівник A',role:'specialist',active:true},{id:9,name:'Працівник B',role:'specialist',active:false});
 const departments=[{id:1,code:'marketing',name:'Маркетинг',active:true},{id:2,code:'production',name:'Виробничий',active:true}],locations=[{id:1,name:'Локал A'}]
 await page.routeWebSocket(/.*/,s=>s.close())
 await page.route('**/*',async r=>{
  const req=r.request(),url=new URL(req.url());if(url.origin==='http://127.0.0.1:5173')return r.continue();if(url.hostname!=='auth-tests.supabase.co')return r.abort()
  const name=url.pathname.split('/').at(-1),args=req.postDataJSON()||{};calls.push({name,args});let data
  // РБ-028 (202611190006) is absent on this mocked server: answer like PostgREST for a missing function, so the legacy invite flow is used
  if(name==='tasks_employee_access')return r.fulfill({status:404,contentType:'application/json',body:JSON.stringify({code:'PGRST202',message:'Could not find the function public.tasks_employee_access',details:null,hint:null})})
  if(name==='user')data=user
  else if(name==='auth_employee_profile')data=[manager?{id:6,name:'Олена',role:'manager',active:true,location_id:1,auth_user_id:user.id}:{...employees[0],auth_user_id:user.id}]
  else if(name==='auth_capabilities')data=caps
  else if(name==='auth_email_access'&&accessError)return r.fulfill({status:404,json:{code:'PGRST202',message:'missing RPC'}})
  else if(name==='auth_email_access')data=[{employee_id:6,access_state:invited?'invited':'none',can_invite:!invited}]
  else if(name==='invite-employee'){invited=true;data={success:true}}
  else if(name==='worktime_current')data=null
  else if(name==='tasks_context')data={employee_id:manager?6:1,today:'2026-10-04',capabilities:caps,categories:categories.filter(c=>c.active),category_history:categories,departments,settings:{company_timezone:'Europe/Warsaw'}}
  else if(name==='tasks_assignable_people')data=employees
  else if(name==='tasks_execution_state')data={current:null,next:null,critical:[],locations,task_count:0,planned_minutes:0,capacity_minutes:360}
  else if(name==='tasks_result_inbox')data=[]
  else if(name==='tasks_admin_directory')data={employees,categories,departments,locations,reporting_lines:[],scope_grants:[],audit:[]}
  else if(name==='tasks_admin_state')data={scope_grants:[],reporting_lines:[],capacity:[],recurring:[]}
  else if(name==='organization_structure')data={version_id:args.p_version||null,today:'2026-10-04',can_manage:true,versions:orgVersions,employees,departments,assignments:orgAssignments,directors:orgDirectors,events:[]}
  else if(name==='organization_move_department'){const p=args.p_args;orgAssignments=orgAssignments.map(a=>a.employee_id===p.employee_id?{...a,department_id:p.department_id}:a);data={id:100}}
  else if(name==='organization_command'){
   const p=args.p_args,a=args.p_action
   if(a==='create')orgVersions.push({id:1,name:p.name,status:'draft',effective_status:'draft',revision:1,created_at:'2026-10-04T10:00:00Z'})
   if(a==='assignment'){orgAssignments=[...orgAssignments.filter(x=>x.employee_id!==p.employee_id),p];orgVersions[0].revision++}
   if(a==='director'){orgDirectors=[p];orgVersions[0].revision++}
   if(a==='schedule'){orgVersions[0].status='scheduled';orgVersions[0].effective_status='scheduled';orgVersions[0].effective_from=p.effective_from;orgVersions[0].revision++}
   if(a==='cancel'){orgVersions[0].status='cancelled';orgVersions[0].effective_status='cancelled';orgVersions[0].revision++}
   data={id:1,revision:orgVersions[0].revision}
  }
  else if(name==='tasks_processes')data={templates,versions,instances}
  else if(name==='tasks_command'){
   const p=args.p_args,a=args.p_action;data={}
   if(a==='admin_employee_save'&&saveError)return r.fulfill({status:400,contentType:'application/json',body:JSON.stringify({code:'P0001',details:null,hint:null,message:saveError})})
   if(a==='admin_employee_save'){const id=p.id||employees.length+10;employees=[...employees.filter(e=>e.id!==id),{...p,id,linked:false,capabilities:[]}];data={id}}
   if(a==='category_save'){const id=p.id||categories.length+1;categories=[...categories.filter(c=>c.id!==id),{...p,id,active:p.active??true}];data={id}}
   if(a==='process_create'){const id=versions.length+1;templates.push({id,name:p.definition.name});versions.push({id,template_id:id,number:1,revision:1,status:'draft',definition:p.definition});data={version_id:id,template_id:id}}
   if(a==='process_save'){const v=versions.find(v=>v.id===p.version_id);v.definition=p.definition;v.revision++;data={version_id:v.id,template_id:v.template_id}}
   if(a==='process_publish'){versions.find(v=>v.id===p.version_id).status='published';data={version_id:p.version_id}}
   if(a==='process_version'||a==='process_duplicate'){const old=versions.find(v=>v.id===p.version_id),v={...structuredClone(old),id:versions.length+1,number:old.number+1,revision:1,status:'draft'};versions.push(v);data={version_id:v.id,template_id:v.template_id}}
   if(a==='process_launch'){const v=versions.find(v=>v.id===p.version_id);instances.push({id:instances.length+1,version_id:v.id,number:v.number,name:v.definition.name,owner_employee_id:1,starts_on:p.starts_on,tasks:v.definition.stages.flatMap(s=>s.tasks.map((t,i)=>({id:i+10,title:t.title,status:'planned',stage:s.name})))});data={instance_id:instances.length}}
  }
  else if(name==='tasks_notifications_unread')data=0
  // Stage 3 (РБ-041): «Завдання» is the landing section, so the list loads first
  else if(name==='tasks_list')data={items:[],total:0,matching:0,page:1,page_size:10,counts:{all:0,active:0,completed:0,overdue:0},views:{my:0,team:0,relevant:0,all:0},show_closed:false,team_available:false,assignees:[],departments:[]}
  else if(name==='tasks_notifications')data={items:[],unread:0,latest_id:null}
  else if(name==='tasks_parent_candidates')data=[]
  else if(name==='Locations')data=locations
  else if(isStage4(name))data=stage4Data(name,args,{employeeId:1})
  else throw Error('Unexpected request '+name)
  await r.fulfill({contentType:'application/json',body:JSON.stringify(data)})
 });await page.goto('/');return calls
}

for(const width of [375,768,1440])test(`organization current/future/history and keyboard ${width}`,async({page})=>{
 await page.setViewportSize({width,height:1000});const calls=await setup(page)
 await page.getByRole('button',{name:'Обліковий запис',exact:true}).click();await page.getByRole('button',{name:'Адмін панель',exact:true}).click();await page.getByRole('button',{name:'Структура',exact:true}).click()
 await expect(page.getByRole('heading',{name:'Власники',exact:true})).toBeVisible()
 await expect(page.locator('.org-owners').getByText('Іван',{exact:true})).toBeVisible()
 const department=page.locator('.org-department').filter({hasText:'Маркетинг'})
 await expect(department.getByText('Олена',{exact:true})).toBeVisible()
 const person=department.locator('.org-person details').first();await person.locator(':scope > summary').focus();await page.keyboard.press('Enter');await expect(person.getByText('Працівник A',{exact:true})).toBeHidden();await page.keyboard.press('Space');await expect(person.getByText('Працівник B',{exact:true})).toBeVisible()
 await department.locator(':scope > summary').focus();await page.keyboard.press('Enter');await expect(department.getByText('Олена',{exact:true})).toBeHidden()
 await page.keyboard.press('Space');await expect(department.getByText('Олена',{exact:true})).toBeVisible()
 await expect(page.locator('.org-department').getByText('Директора не призначено',{exact:true}).first()).toBeVisible()
 await page.getByRole('button',{name:'Майбутня структура',exact:true}).click();await page.getByRole('button',{name:'Створити майбутню структуру',exact:true}).click()
 let dialog=page.getByRole('dialog');await dialog.getByLabel('Назва версії',{exact:true}).fill('Листопад');await dialog.getByRole('button',{name:'Зберегти',exact:true}).click()
 await expect(page.getByRole('dialog')).toHaveCount(0);await page.getByRole('combobox',{name:'Назва версії',exact:true}).selectOption('1')
 await page.getByRole('button',{name:'Редагувати зв’язки: Олена',exact:true}).click();dialog=page.getByRole('dialog');await dialog.getByLabel('Керівник',{exact:true}).selectOption('');await dialog.getByRole('button',{name:'Зберегти',exact:true}).click()
 await expect(page.getByRole('dialog')).toHaveCount(0);await page.getByRole('button',{name:'Призначити директора: Маркетинг',exact:true}).click();await page.getByRole('dialog').getByRole('combobox',{name:'Директор',exact:true}).selectOption('6');await page.getByRole('dialog').getByRole('button',{name:'Зберегти',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);await expect(page.getByText('Директор: Олена',{exact:true})).toBeVisible()
 await page.getByRole('button',{name:'Запланувати',exact:true}).click();dialog=page.getByRole('dialog');await dialog.getByLabel('Дата набуття чинності',{exact:true}).fill('01.11.2026');await dialog.getByRole('button',{name:'Зберегти',exact:true}).click()
 expect(calls.find(c=>c.name==='organization_command'&&c.args.p_action==='schedule').args.p_args.effective_from).toBe('2026-11-01')
 await expect(page.getByRole('button',{name:'Редагувати зв’язки: Олена',exact:true})).toHaveCount(0)
 await page.getByRole('button',{name:'Скасувати версію',exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:'Зберегти',exact:true}).click()
 await page.getByRole('button',{name:'Історія',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);await page.getByRole('combobox',{name:'Назва версії',exact:true}).selectOption('1');await expect(page.getByRole('heading',{name:'Листопад',exact:true})).toBeVisible()
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
 await mkdir('tmp/org-structure-v2/screenshots',{recursive:true});await page.screenshot({path:`tmp/org-structure-v2/screenshots/${width}.png`,fullPage:true})
})
test('organization mutation network retry retains operation UUID',async({page})=>{
 await setup(page);const attempts=[];let fail=true
 await page.route('**/rest/v1/rpc/organization_command',async route=>{
  attempts.push(route.request().postDataJSON())
  if(fail){fail=false;return route.fulfill({status:503,json:{message:'Synthetic transient failure'}})}
  return route.fallback()
 })
 await page.getByRole('button',{name:'Обліковий запис',exact:true}).click();await page.getByRole('button',{name:'Адмін панель',exact:true}).click();await page.getByRole('button',{name:'Структура',exact:true}).click()
 await page.getByRole('button',{name:'Майбутня структура',exact:true}).click();await page.getByRole('button',{name:'Створити майбутню структуру',exact:true}).click()
 const dialog=page.getByRole('dialog');await dialog.getByLabel('Назва версії',{exact:true}).fill('Retry');await dialog.getByRole('button',{name:'Зберегти',exact:true}).click()
 await dialog.getByRole('button',{name:'Повторити',exact:true}).click();await expect(dialog).toHaveCount(0)
 expect(attempts).toHaveLength(2);expect(attempts[0]).toEqual(attempts[1])
})

for(const width of [375,768,1440])test(`organization current move and unassigned ${width}`,async({page})=>{
 await page.setViewportSize({width,height:1000});const calls=await setup(page)
 await page.getByRole('button',{name:'Обліковий запис',exact:true}).click();await page.getByRole('button',{name:'Адмін панель',exact:true}).click();await page.getByRole('button',{name:'Структура',exact:true}).click()
 await expect(page.getByRole('button',{name:'Поточна структура',exact:true})).toHaveAttribute('aria-pressed','true')
 await expect(page.locator('.org-empty-departments').getByText('Виробничий',{exact:true})).toBeVisible()
 await page.getByRole('button',{name:'Змінити відділ: Олена',exact:true}).click()
 await page.getByRole('dialog').getByLabel('Відділ',{exact:true}).selectOption('2');await page.getByRole('dialog').getByRole('button',{name:'Зберегти',exact:true}).click()
 await expect(page.getByRole('dialog')).toHaveCount(0)
 const department=page.locator('.org-department').filter({has:page.locator('summary strong').getByText('Виробничий',{exact:true})})
 await expect(department.getByText('Олена',{exact:true})).toBeVisible()
 await expect(page.locator('.org-person strong').getByText('Олена',{exact:true})).toHaveCount(1)
 await page.getByRole('button',{name:'Змінити відділ: Олена',exact:true}).click()
 await page.getByRole('dialog').getByLabel('Відділ',{exact:true}).selectOption('');await page.getByRole('dialog').getByRole('button',{name:'Зберегти',exact:true}).click()
 await expect(page.locator('.org-unassigned strong').getByText('Олена',{exact:true})).toBeVisible()
 expect(calls.filter(c=>c.name==='organization_move_department').at(-1).args.p_args.department_id).toBeNull()
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
 await mkdir('tmp/org-tree/screenshots',{recursive:true});await page.screenshot({path:`tmp/org-tree/screenshots/${width}.png`,fullPage:true})
})
test('employee photo uploads, retries same operation, deletes old only after attach',async({page})=>{
 await setup(page);const calls=[];let failed=true
 await page.route('**/storage/v1/**',async r=>{calls.push({kind:'storage',method:r.request().method(),url:r.request().url()});if(r.request().url().includes('/object/sign/'))return r.fulfill({json:{signedURL:'/object/sign/employee-avatars/mock?token=synthetic'}});return r.fulfill({json:{Key:'test'}})})
 await page.route('**/rest/v1/rpc/employee_avatar_set',async r=>{calls.push({kind:'set',args:r.request().postDataJSON()});if(failed){failed=false;return r.fulfill({status:503,json:{message:'Synthetic retry'}})}return r.fulfill({json:{path:r.request().postDataJSON().p_path,old_path:r.request().postDataJSON().p_expected}})})
 await page.getByRole('button',{name:'Обліковий запис',exact:true}).click();await page.getByRole('button',{name:'Адмін панель',exact:true}).click()
 await page.getByRole('row').filter({has:page.locator('td:first-child').filter({hasText:/^Олена/})}).getByRole('button',{name:'Редагувати',exact:true}).click()
 const dialog=page.getByRole('dialog'),png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j9xoAAAAASUVORK5CYII=','base64')
 await dialog.getByLabel('Додати / змінити фото').setInputFiles({name:'face.png',mimeType:'image/png',buffer:png})
 await dialog.getByRole('button',{name:'Повторити фото',exact:true}).click();await expect(dialog.getByText('Фото збережено',{exact:true})).toBeVisible()
 const attempts=calls.filter(c=>c.kind==='set');expect(attempts).toHaveLength(2);expect(attempts[0].args).toEqual(attempts[1].args)
 expect(calls.filter(c=>c.kind==='storage'&&c.method==='POST'&&!c.url.includes('/sign/'))).toHaveLength(1)
 await dialog.getByRole('button',{name:'Видалити фото',exact:true}).click();await expect(dialog.getByRole('button',{name:'Видалити фото',exact:true})).toHaveCount(0)
 await expect.poll(()=>calls.some(c=>c.kind==='storage'&&c.method==='DELETE')).toBe(true)
 expect(calls.findIndex(c=>c.kind==='set'&&c.args.p_path===null)).toBeLessThan(calls.findIndex(c=>c.kind==='storage'&&c.method==='DELETE'))
})
test('employee creation keeps the same Employee open for photo attachment',async({page})=>{
 const calls=await setup(page);await page.getByRole('button',{name:'Обліковий запис',exact:true}).click();await page.getByRole('button',{name:'Адмін панель',exact:true}).click();await page.getByRole('button',{name:'Додати працівника',exact:true}).click()
 await page.getByRole('dialog').getByLabel('Ім’я',{exact:true}).fill('Нова людина')
 // РБ-028: the e-mail is mandatory for a new employee (shared EmployeeCreateForm)
 await page.getByRole('dialog').getByRole('button',{name:'Зберегти й додати фото',exact:true}).click()
 expect(calls.filter(c=>c.name==='tasks_command'&&c.args.p_action==='admin_employee_save')).toHaveLength(0)
 await page.getByRole('dialog').getByLabel('Електронна пошта',{exact:true}).fill('nova.lyudyna@example.com')
 await page.getByRole('dialog').getByRole('button',{name:'Зберегти й додати фото',exact:true}).click()
 await expect(page.getByRole('dialog').getByLabel('Додати / змінити фото')).toBeVisible()
 await expect(page.getByRole('dialog').getByLabel('Ім’я',{exact:true})).toHaveValue('Нова людина')
 expect(calls.filter(c=>c.name==='tasks_command'&&c.args.p_action==='admin_employee_save')).toHaveLength(1)
 expect(calls.find(c=>c.args.p_action==='admin_employee_save').args.p_args).toMatchObject({id:null,name:'Нова людина',email:'nova.lyudyna@example.com',department_id:null,manager_id:null})
})

for(const width of [375,768,1440])test(`employee department uses current structure and safe writer ${width}`,async({page})=>{
 await page.setViewportSize({width,height:900});const calls=await setup(page)
 await page.getByRole('button',{name:'Обліковий запис',exact:true}).click();await page.getByRole('button',{name:'Адмін панель',exact:true}).click()
 const row=()=>page.getByRole('row').filter({has:page.locator('td:first-child').filter({hasText:/^Олена/})})
 await row().getByRole('button',{name:'Редагувати',exact:true}).click()
 await expect(page.getByRole('dialog').getByLabel('Відділ',{exact:true})).toBeDisabled()
 await page.getByRole('dialog').getByRole('button',{name:'Змінити відділ',exact:true}).click()
 await expect(page.getByRole('dialog')).toContainText('Олена')
 await page.getByRole('dialog').getByLabel('Відділ',{exact:true}).selectOption('2')
 await page.getByRole('dialog').getByRole('button',{name:'Зберегти',exact:true}).click()
 await expect(page.getByText('Зміни збережено',{exact:true})).toBeVisible()
 await page.getByRole('button',{name:'Працівники',exact:true}).click()
 await expect(row()).toContainText('Виробничий')
 await row().getByRole('button',{name:'Редагувати',exact:true}).click()
 await expect(page.getByRole('dialog').getByLabel('Відділ',{exact:true})).toHaveValue('2')
 await page.getByRole('dialog').getByLabel('Ім’я',{exact:true}).fill('Олена змінена')
 await page.getByRole('dialog').getByRole('button',{name:'Зберегти',exact:true}).click()
 await expect(row()).toContainText('Виробничий')
 expect(calls.filter(c=>c.name==='organization_move_department')).toHaveLength(1)
 const saved=calls.filter(c=>c.args.p_action==='admin_employee_save').at(-1).args.p_args
 // D-56 (audit 2026-11-21): the profile save carries today's structure (department 2 after the versioned move, manager
 // of the current assignment), so the server sees no structural change and never moves the employee back
 expect(saved.department_id).toBe(2);expect(saved.manager_id).toBe(1)
 await page.reload();await page.getByRole('button',{name:'Обліковий запис',exact:true}).click();await page.getByRole('button',{name:'Адмін панель',exact:true}).click()
 await expect(row()).toContainText('Виробничий')
})

// РБ-028 «Managers in canonical form»: a manager (employees.manage, no tasks.admin) opens Work → Адмін панель and gets only
// the canonical creation form — production roles, own location, no structure fields, no admin directory request.
test('manager: the admin panel offers only the canonical employee creation',async({page})=>{
 const calls=await setup(page,{manager:true})
 await page.getByRole('button',{name:'Обліковий запис',exact:true}).click();await page.getByRole('button',{name:'Адмін панель',exact:true}).click()
 await expect(page.getByRole('heading',{name:'Працівники',exact:true})).toBeVisible()
 await expect(page.getByRole('button',{name:'Довідники',exact:true})).toHaveCount(0)
 expect(calls.some(c=>c.name==='tasks_admin_directory')).toBe(false)
 await page.getByRole('button',{name:'Додати працівника',exact:true}).click()
 const form=page.getByRole('form',{name:'Додати працівника'})
 expect(await form.getByLabel('Роль у системі',{exact:true}).locator('option').evaluateAll(o=>o.map(x=>x.value))).toEqual(['crafter','sushi-master','shift-manager','su-chef'])
 await expect(form.getByLabel('Локація / приміщення',{exact:true})).toBeDisabled()
 await expect(form.getByLabel('Локація / приміщення',{exact:true})).toHaveValue('1')
 await expect(form.getByLabel('Відділ',{exact:true})).toHaveCount(0)
 await expect(form.getByLabel('Керівник',{exact:true})).toHaveCount(0)
 await form.getByLabel('Ім’я',{exact:true}).fill('Новий кухар')
 await form.getByRole('button',{name:'Зберегти',exact:true}).click()
 expect(calls.filter(c=>c.args.p_action==='admin_employee_save')).toHaveLength(0)
 await form.getByLabel('Електронна пошта',{exact:true}).fill(' kuhar@example.com ')
 await form.getByLabel('Роль у системі',{exact:true}).selectOption('sushi-master')
 await form.getByRole('button',{name:'Зберегти',exact:true}).click()
 await expect(page.getByText('Працівника «Новий кухар» додано.',{exact:true})).toBeVisible()
 expect(calls.filter(c=>c.args.p_action==='admin_employee_save').map(c=>c.args.p_args)).toEqual([{id:null,name:'Новий кухар',email:'kuhar@example.com',role:'sushi-master',active:true,location_id:1,position:null}])
})

// РБ-028: a server refusal of the e-mail (here EMAIL_TAKEN, 400 P0001) is shown under the e-mail field, which is focused
// and marked invalid; editing the address clears it. Nothing is created.
for(const manager of [false,true])test(`EMAIL_TAKEN is shown under the e-mail field (${manager?'manager':'administrator'})`,async({page})=>{
 const calls=await setup(page,{manager,saveError:'EMAIL_TAKEN'})
 await page.getByRole('button',{name:'Обліковий запис',exact:true}).click();await page.getByRole('button',{name:'Адмін панель',exact:true}).click()
 await page.getByRole('button',{name:'Додати працівника',exact:true}).click()
 const form=page.getByRole('form',{name:'Додати працівника'}),email=form.getByLabel('Електронна пошта',{exact:true})
 await form.getByLabel('Ім’я',{exact:true}).fill('Дубль')
 await email.fill('taken@example.com')
 if(!manager)await form.getByLabel('Роль у системі',{exact:true}).selectOption('specialist')
 await form.getByRole('button',{name:'Зберегти',exact:true}).click()
 const message=form.locator('#employee-create-email-error')
 await expect(message).toHaveText('Ця адреса електронної пошти вже використовується іншим працівником.')
 await expect(email).toHaveAttribute('aria-invalid','true')
 await expect(email).toBeFocused()
 await expect(message).toBeInViewport()
 expect(calls.filter(c=>c.args.p_action==='admin_employee_save')).toHaveLength(1)
 await email.fill('free@example.com')
 await expect(message).toHaveCount(0)
 await expect(email).not.toHaveAttribute('aria-invalid','true')
})
