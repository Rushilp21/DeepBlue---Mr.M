import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { evaluate } from '../src/rules.ts'

const scenario = JSON.parse(readFileSync(new URL('../public/demo/scenario.json', import.meta.url), 'utf8'))
const at = (time) => evaluate(scenario, time)
const unattended = (result) => result.events.filter(({ kind }) => kind === 'unattended')

test('absence starts at 10s and creates exactly one alert at 15s', () => {
  assert.equal(at(9.99).state, 'Verified present')
  assert.equal(at(10).state, 'Not detected')
  assert.equal(at(10).remaining, 5)
  assert.equal(at(14).remaining, 1)
  assert.equal(unattended(at(14)).length, 0)
  assert.equal(unattended(at(15)).length, 1)
  assert.equal(unattended(at(19.99)).length, 1)
  assert.equal(unattended(at(20))[0].recoveredAt, 20)
})

test('approved break suppresses absence and task tap appears once at return', () => {
  assert.equal(at(26).state, 'Approved break')
  assert.equal(at(35.99).state, 'Approved break')
  assert.equal(unattended(at(35.99)).length, 1)
  assert.equal(at(36).state, 'Verified present')
  assert.equal(at(60).events.filter(({ kind }) => kind === 'task').length, 1)
})

test('blocked camera takes priority over nearby Bluetooth and approved breaks', () => {
  assert.equal(at(42).observation.bluetooth, 'nearby')
  assert.equal(at(42).state, 'Cannot verify')
  assert.equal(at(42).observation.peopleCount, null)
  assert.equal(at(50).events.find(({ kind }) => kind === 'camera').recoveredAt, 50)
  const blocked = { ...at(42).observation, time: 0, approvedBreak: true, bluetooth: 'away' }
  assert.equal(evaluate({ ...scenario, observations: [blocked] }, 5).state, 'Cannot verify')
  assert.equal(unattended(at(49.99)).length, 1)
})

test('conflicting camera and Bluetooth signals cannot verify presence', () => {
  const observations = [{ ...scenario.observations[0], bluetooth: 'away' }]
  const result = evaluate({ ...scenario, observations }, 8)
  assert.equal(result.state, 'Cannot verify')
  assert.equal(result.events.length, 1)
  assert.equal(result.events[0].kind, 'conflict')
})

test('visitor alert coexists with verified caregiver presence', () => {
  assert.equal(at(53.99).events.some(({ kind }) => kind === 'visitor'), false)
  assert.equal(at(54).state, 'Verified present')
  assert.equal(at(59).events.filter(({ kind }) => kind === 'visitor').length, 1)
})

test('backward seeking and replay reconstruct the same incident IDs', () => {
  const ids = at(60).events.map(({ id }) => id)
  assert.equal(new Set(ids).size, 4)
  assert.deepEqual(at(12).events, [])
  assert.deepEqual(at(60).events.map(({ id }) => id), ids)
})
