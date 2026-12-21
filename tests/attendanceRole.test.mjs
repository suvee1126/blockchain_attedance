import { test } from 'node:test'
import assert from 'node:assert/strict'
import { approvedRole, protectedDestination } from '../src/attendanceRole.js'
const verified={id:'user-1',email_confirmed_at:'2026-12-21'}
const member={user_id:'user-1',role:'teacher',active:true}
test('anonymous and unconfirmed blocked',()=>{assert.equal(approvedRole(null,member),null);assert.equal(approvedRole({id:'user-1'},member),null)})
test('missing, pending, wrong owner and unexpected role blocked',()=>{for(const row of [null,{...member,active:false},{...member,user_id:'other'},{...member,role:'owner'}])assert.equal(approvedRole(verified,row),null)})
test('every approved role maps only to its own route',()=>{for(const role of ['student','teacher','admin'])assert.equal(protectedDestination(verified,{...member,role}),'/'+role)})
test('user metadata is ignored',()=>assert.equal(approvedRole({...verified,user_metadata:{role:'admin'}},null),null))
