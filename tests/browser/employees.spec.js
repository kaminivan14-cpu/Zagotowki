import { test, expect } from '@playwright/test'
const uid = '00000000-0000-0000-0000-000000000001'
async function setup(page, { actor = null, commandError = null } = {}) {
 // These legacy flows assert Polish labels; do not depend on the application's default locale.
 await page.addInitScript(() => localStorage.setItem('zagotowki.locale', 'pl'))
  const employees = [
    { id: 1, name: 'Admin', role: 'administrator', active: true, location_id: null, auth_user_id: uid, archived_at: null },
    { id: 2, name: 'Manager A', role: 'su-chef', active: true, location_id: 1, auth_user_id: 'test-linked', archived_at: null },
  ]
  const calls = [], commands = [], legacySaves = []; let fail = false
  await page.addInitScript(uid => {
    const exp = Math.floor(Date.now()/1000)+3600
    const token = `${btoa('{}')}.${btoa(JSON.stringify({sub:uid,exp}))}.test`
    localStorage.setItem('sb-auth-tests-auth-token',JSON.stringify({access_token:token,refresh_token:'test',expires_at:exp,user:{id:uid}}))
  }, uid)
  await page.routeWebSocket(/.*/, socket => socket.close())
  await page.route('**/*', async route => {
    const url = new URL(route.request().url())
    if (url.origin === 'http://127.0.0.1:5173') return route.continue()
    if (url.hostname !== 'auth-tests.supabase.co') return route.abort()
    let data = []
    const path = url.pathname
    if (path.endsWith('/auth_capabilities')) data = ['production.access']
    else if (path.endsWith('/auth_employee_profile')) data = [actor || employees[0]]
    else if (path.endsWith('/rpc/tasks_command')) {
      const body = route.request().postDataJSON(); commands.push(body)
      if (commandError) return route.fulfill({ status: 400, json: { code: 'P0001', message: commandError } })
      const id = employees.length + 10
      employees.push({ id, name: body.p_args.name, role: body.p_args.role, active: true, location_id: body.p_args.location_id, auth_user_id: null, archived_at: null })
      data = { id }
    } else if (path.endsWith('/rpc/auth_save_employee')) { legacySaves.push(route.request().postDataJSON()); data = route.request().postDataJSON().p_employee_id }
    else if (path.endsWith('/Locations')) data = [{id:1,name:'Lokal A',active:true}]
    else if (path.endsWith('/auth_list_employees')) data = employees
    else if (path.endsWith('/auth_employee_lifecycle')) {
      const body = route.request().postDataJSON(); calls.push(body)
      await new Promise(r=>setTimeout(r,200))
      if (fail) return route.fulfill({status:403,json:{message:'sensitive internal failure'}})
      const e = employees.find(e=>e.id===body.p_employee_id)
      if (body.p_action==='archive') {e.active=false;e.archived_at='2026-09-30T10:00:00Z'}
      if (body.p_action==='restore') {e.active=false;e.archived_at=null}
      if (body.p_action==='activate') e.active=true
      if (body.p_action==='deactivate') e.active=false
      data = null
    } else if (path.endsWith('/Plans')) {
      expect(url.searchParams.get('order')).toBe('plan_date.desc,created_at.desc.nullslast,id.desc')
      expect(url.searchParams.get('location_id')).toBe('eq.1')
      expect(route.request().method()).toBe('GET')
      data = [
        {id:2,plan_date:'2026-09-30',created_at:'2026-09-01',Plan_items:[]},
        {id:1,plan_date:'2026-09-29',created_at:'2026-09-30',Plan_items:[]},
      ]
    }
    await route.fulfill({json:data})
  })
  return { calls, commands, legacySaves, fail:()=>{fail=true} }
}
const card = page => page.locator('.produkt').filter({has:page.getByText('Manager A',{exact:true})})
test('employee actions: cancel, deactivate, activate, archive, restore and no duplicate submission', async ({page}) => {
  const {calls} = await setup(page); await page.goto('/')
  await page.getByText('Narzędzia ▾',{exact:true}).click();await page.getByRole('button',{name:'Pracownicy',exact:true}).click()
  await expect(card(page)).toBeVisible()
  await card(page).getByRole('button',{name:'Dezaktywuj',exact:true}).click()
  await page.getByRole('dialog').getByRole('button',{name:'Anuluj'}).click(); expect(calls).toHaveLength(0)
  await card(page).getByRole('button',{name:'Dezaktywuj',exact:true}).click()
  await page.getByRole('dialog').getByRole('button',{name:'Dezaktywuj',exact:true}).evaluate(b=>{b.click();b.click()})
  await expect(card(page).getByText(/^Nieaktywny ·/)).toBeVisible()
  await expect(card(page).getByRole('button',{name:'Aktywuj',exact:true})).toBeVisible()
  expect(calls.filter(c=>c.p_action==='deactivate')).toHaveLength(1)
  await expect(card(page).getByRole('button',{name:'Nadaj / resetuj PIN'})).toBeDisabled()
  await card(page).getByRole('button',{name:'Aktywuj',exact:true}).click()
  await expect(card(page).getByText(/^Aktywny ·/)).toBeVisible()
  await expect(card(page).getByRole('button',{name:'Dezaktywuj',exact:true})).toBeVisible()
  await card(page).getByRole('button',{name:'Usuń',exact:true}).click()
  await page.getByRole('dialog').getByRole('button',{name:'Anuluj'}).click(); expect(calls).toHaveLength(2)
  await card(page).getByRole('button',{name:'Usuń',exact:true}).click()
  await page.getByRole('dialog').getByRole('button',{name:'Usuń konto'}).evaluate(b=>{b.click();b.click()})
  await expect(page.getByRole('dialog').getByRole('button',{name:'Usuń konto'})).toBeDisabled()
  await expect(page.getByRole('dialog')).toHaveCount(0); await expect(card(page)).toHaveCount(0)
  expect(calls.filter(c=>c.p_action==='archive')).toHaveLength(1)
  await page.getByLabel('Widok pracowników').selectOption('archived')
  await card(page).getByRole('button',{name:'Przywróć'}).click(); await expect(card(page)).toHaveCount(0)
  await page.getByLabel('Widok pracowników').selectOption('all'); await expect(card(page)).toBeVisible()
  await expect(card(page).getByText(/^Nieaktywny ·/)).toBeVisible()
  await expect(card(page).getByRole('button',{name:'Aktywuj',exact:true})).toBeVisible()
  expect(calls.map(c=>c.p_action)).toEqual(['deactivate','activate','archive','restore'])
})
test('failed archive keeps employee and confirmation, with generic error', async ({page}) => {
  const state=await setup(page); state.fail(); await page.goto('/')
  await page.getByText('Narzędzia ▾',{exact:true}).click();await page.getByRole('button',{name:'Pracownicy',exact:true}).click()
  await card(page).getByRole('button',{name:'Usuń',exact:true}).click()
  await page.getByRole('dialog').getByRole('button',{name:'Usuń konto'}).click()
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('Nie udało się')
  await expect(page.getByText('sensitive internal failure')).toHaveCount(0)
  await page.getByRole('dialog').getByRole('button',{name:'Anuluj'}).click()
  await expect(card(page)).toBeVisible()
})
test('plan request orders by plan date then creation and id, keeping location restriction', async ({page}) => {
  await setup(page); await page.goto('/')
  await page.getByRole('button',{name:'Lokal A',exact:true}).click()
  await expect(page.getByRole('heading',{name:'📋 Zaplanowane plany'})).toBeVisible()
  const dates = await page.locator('.produkty .produkt strong').allTextContents()
  expect(dates[0]).toContain('30.09.2026'); expect(dates[1]).toContain('29.09.2026')
})

test('inline PIN keeps employee context, prevents duplicate reset and preserves retry ID on network uncertainty',async({page})=>{
 await setup(page);const attempts=[]
 await page.route('**/functions/v1/manage-employee-pin',async route=>{
  attempts.push(route.request().postDataJSON())
  await new Promise(r=>setTimeout(r,100))
  if(attempts.length===1) return route.abort()
  if(attempts.length===2) return route.fulfill({status:409,json:{code:'PIN_UNAVAILABLE',retry_same_operation:false,request_id:'11111111-1111-4111-8111-111111111111'}})
  return route.fulfill({json:{success:true}})
 })
 await page.goto('/');await page.getByText('Narzędzia ▾',{exact:true}).click();await page.getByRole('button',{name:'Pracownicy',exact:true}).click()
 await card(page).getByRole('button',{name:'Nadaj / resetuj PIN',exact:true}).click()
 const form=card(page).getByRole('form',{name:'PIN: Manager A'})
 await expect(form.getByText('su-chef · Lokal A')).toBeVisible()
 await form.getByLabel('Nowy PIN').fill('0091')
 await form.getByRole('button',{name:'Nadaj / resetuj PIN',exact:true}).evaluate(b=>{b.click();b.click()})
 await expect(form.getByRole('alert')).toContainText('ten sam PIN')
 expect(attempts).toHaveLength(1)
 await form.getByLabel('Nowy PIN').fill('0091');await form.getByRole('button',{name:'Nadaj / resetuj PIN',exact:true}).click()
 await expect(form.getByRole('alert')).toContainText('Ten PIN jest już zajęty')
 expect(attempts[1].operation_id).toBe(attempts[0].operation_id)
 await form.getByLabel('Nowy PIN').fill('0092');await form.getByRole('button',{name:'Nadaj / resetuj PIN',exact:true}).click()
 await expect(form).toHaveCount(0);await expect(page.getByText('PIN został nadany.')).toBeVisible()
 expect(attempts[2].operation_id).not.toBe(attempts[1].operation_id)
})
for(const width of [1024,768,1440,390]) test(`Employees PIN visual audit ${width}`,async({page})=>{
 await page.setViewportSize({width,height:900});await page.emulateMedia({colorScheme:'dark'});await setup(page);await page.goto('/')
 await page.getByText('Narzędzia ▾',{exact:true}).click();await page.getByRole('button',{name:'Pracownicy',exact:true}).click();await card(page).getByRole('button',{name:'Nadaj / resetuj PIN',exact:true}).click()
 await expect(card(page).getByRole('form',{name:'PIN: Manager A'})).toBeVisible()
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true)
 await page.screenshot({path:`tmp/pin-audit.local/employees-${width}.png`,fullPage:true})
})

// РБ-028 (202611210001, owner decision «Managers in canonical form»): employees are created only in Work → Адмін панель.
// «Pracownicy» keeps editing, PIN and deactivation and offers no creation of its own. Mocked API: UI only — the server
// rules are verified in tests/plan2-remediation.test.mjs and on TEST.
const openEmployees = async page => { await page.goto('/'); await page.getByText('Narzędzia ▾',{exact:true}).click(); await page.getByRole('button',{name:'Pracownicy',exact:true}).click() }
for (const actor of [null, { id: 5, name: 'Kierownik', role: 'manager', active: true, location_id: 1, auth_user_id: uid, archived_at: null }])
test(`РБ-028 «Pracownicy» has no creation entry; editing stays (${actor ? 'manager' : 'administrator'})`, async ({page}) => {
 const { commands, legacySaves } = await setup(page, { actor }); await openEmployees(page)
 await expect(page.getByRole('heading',{name:'Pracownicy',exact:true})).toBeVisible()
 await expect(page.getByRole('button',{name:'Dodaj pracownika',exact:true})).toHaveCount(0)
 await expect(page.getByRole('form',{name:'Dodaj pracownika'})).toHaveCount(0)
 await expect(page.getByRole('note')).toContainText('Panel administracyjny')
 await card(page).getByRole('button',{name:'Edytuj',exact:true}).click()
 await expect(page.getByRole('heading',{name:'Edytuj: Manager A'})).toBeVisible()
 await page.getByRole('button',{name:'Zapisz',exact:true}).click()
 await expect.poll(() => legacySaves.length).toBe(1)
 expect(legacySaves[0].p_employee_id).toBe(2)
 expect(commands).toHaveLength(0)
})
