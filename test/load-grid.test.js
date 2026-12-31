import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nextLoad, roundLoad, usableLoad } from '../src/domain/load-grid.js';

const BENCH = 'Tlaky · Obouruč · Rovná lavice';
const climb = (name, from, count) => Array.from({ length: count }).reduce((list) => [...list, nextLoad(list.at(-1), name)], [from]);

test('velká činka: osa 20 kg a na každou stranu 1,5 nebo 2,5 kg', () => {
  assert.deepEqual(climb(BENCH, 20, 8), [20, 23, 25, 28, 30, 33, 35, 38, 40]);
  assert.deepEqual([77.5, 74.25, 82.9999999999].map((weight) => roundLoad(weight, BENCH)), [75, 73, 83]);
  assert.equal(roundLoad(12, BENCH), 20);
  assert.equal(nextLoad(60, 'Dřepy · Multipres'), 63);
});

test('EZ činka má osu 8 kg', () => {
  assert.deepEqual(climb('Biceps · EZ', 28, 4), [28, 31, 33, 36, 38]);
  assert.equal(roundLoad(30, 'Biceps · EZ'), 28);
});

test('dvojice jednoruček 25 kg se přeskočí, jednou rukou zůstane', () => {
  const [both, single] = ['Tlaky · Jednoruč · Na ramena, V sedě', 'Tlaky · Jednoruč · Na ramena, Ve stoje, Jednou rukou'];
  assert.deepEqual(climb(both, 20, 3), [20, 22.5, 27.5, 30]);
  assert.deepEqual([25, 26.25, 27.5].map((weight) => roundLoad(weight, both)), [22.5, 22.5, 27.5]);
  assert.deepEqual(climb(single, 22.5, 2), [22.5, 25, 27.5]);
  assert.deepEqual([25, 28, null].map((weight) => usableLoad(weight, both)), [22.5, 28, null]);
  assert.equal(usableLoad(25, single), 25);
  assert.deepEqual([usableLoad(25, 'Tlaky · Obouruč'), usableLoad(25, 'Triceps · Kladky')], [25, 25]);
});

test('jednoručky jdou po 2,5 kg', () => {
  assert.deepEqual(climb('Tlaky · Jednoruč · Na ramena, V sedě', 15, 3), [15, 17.5, 20, 22.5]);
  assert.equal(roundLoad(13.8, 'Upažování · Jednoruč'), 12.5);
});

test('stroj má stejné váhy jako kladky', () => {
  assert.deepEqual(climb('Leg press · Stroj', 45, 4), [45, 47.5, 50, 55, 60]);
  assert.equal(nextLoad(50, 'Leg press · Stroj'), 55);
  assert.equal(roundLoad(64, 'Leg press · Stroj'), 60);
});

test('kladky pod 50 kg po 2,5 kg, od 50 kg po 5 kg', () => {
  assert.deepEqual(climb('Triceps · Kladky · Lano', 45, 4), [45, 47.5, 50, 55, 60]);
  assert.deepEqual([49, 54, 57.5].map((weight) => roundLoad(weight, 'Triceps · Lano za hlavou')), [47.5, 50, 55]);
});

test('ručně zapsaná váha mimo řadu se zvedne na nejbližší možnou', () => {
  assert.equal(nextLoad(61, BENCH), 63);
  assert.equal(nextLoad(77.5, BENCH), 78);
});

test('rozhoduje podskupina, ne modifikátor; neznámé náčiní jde po 2,5 kg', () => {
  assert.equal(nextLoad(50, 'Přítahy · Stroj · Obouruč'), 55);
  assert.equal(nextLoad(10, 'Vlastní název'), 12.5);
});
