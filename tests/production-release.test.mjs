import test from 'node:test'
import assert from 'node:assert/strict'
import { moduleAllowed, generatorAllowed } from '../src/orders/environment.js'
import { canDeleteOrders } from '../src/orders/delete.js'
import { productionReleaseSteps, productionReleaseSql } from '../scripts/lib/production-release.mjs'
test('Production module policy requires capability and explicit role access',()=>{
 for(const role of ['administrator','manager','su-chef','shift-manager','sushi-master','crafter','employee','director','expert','specialist','owner']){
  for(const module of ['orders','tasks']){
   assert.equal(moduleAllowed('production',role,module,[`${module}.access`]),(['owner','administrator','manager'].includes(role) || (module==='tasks' && ['owner','director','expert','specialist'].includes(role)) || (module==='orders' && ['su-chef','shift-manager','sushi-master','crafter'].includes(role))))
   assert.equal(moduleAllowed('production',role,module,[]),false)
   assert.equal(moduleAllowed('uat',role,module,[`${module}.access`]),true)
  }
  assert.equal(moduleAllowed('production',role,'production',['production.access']),true)
 }
})
// owner ⊇ administrator (D-66): the owner sees «ЗАМОВЛЕННЯ» on Production and may delete orders like the administrator
test('Owner gets the Orders module and order deletion on Production like the administrator',()=>{
 for(const role of ['owner','administrator']){
  assert.equal(moduleAllowed('production',role,'orders',['orders.access']),true,role)
  assert.equal(canDeleteOrders({role},['orders.delete']),true,role)
  assert.equal(canDeleteOrders({role},[]),false,role)
 }
 for(const role of ['director','expert','specialist','su-chef'])assert.equal(canDeleteOrders({role},['orders.delete']),false,role)
})
test('Generator requires UAT and capability, production always denies',()=>{
 for(const environment of ['uat','production','development'])for(const capability of [true,false])assert.equal(generatorAllowed(environment,capability?['orders.test.generate']:[]),environment==='uat'&&capability)
})
test('Production upgrade excludes conversion and test seed, commits policy atomically',async()=>{
 const steps=await productionReleaseSteps(),names=steps.map(s=>s.name)
 assert.equal(names[0],'upgrades/production/05_orders_roles.sql')
 assert.equal(names.at(-1),'upgrades/production/06_release_policy.sql')
 for(const name of ['202610010002_crafter.sql','202610030002_orders_uat_generator.sql','202610060002_new_menu_process.sql'])assert.equal(names.some(n=>n.endsWith(name)),false)
 const sql=await productionReleaseSql()
 assert.equal((sql.match(/^BEGIN;$/gm)||[]).length,1);assert.equal((sql.match(/^COMMIT;$/gm)||[]).length,1)
 assert.equal(sql.includes("SET role='crafter' WHERE role='employee'"),false)
})

test('Application release never owns Storage policies; separate step preserves only insert/select',async()=>{
 const {readFile}=await import('node:fs/promises')
 const sql=await productionReleaseSql()
 assert.doesNotMatch(sql,/CREATE POLICY\s+\w+\s+ON storage\.objects/i)
 const policies=await readFile('supabase/storage/tasks-private-policies.sql','utf8')
 assert.equal((policies.match(/CREATE POLICY /g)||[]).length,2)
 assert.match(policies,/FOR INSERT TO authenticated/)
 assert.match(policies,/FOR SELECT TO authenticated/)
 assert.doesNotMatch(policies,/FOR (UPDATE|DELETE|ALL)|ALTER TABLE|GRANT |SET ROLE/i)
})
