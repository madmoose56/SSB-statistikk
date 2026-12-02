'use strict';
var test = require('node:test');
var assert = require('node:assert');
var format = require('../js/format.js');

test('formatNumber bruker komma og hardt mellomrom', function () {
  assert.strictEqual(format.formatNumber(1234.5, 1), '1\u00a0234,5');
  assert.strictEqual(format.formatNumber(0.05, 2), '0,05');
  assert.strictEqual(format.formatNumber(-1234567, 0), '-1\u00a0234\u00a0567');
});

test('formatNumber gir tankestrek for null', function () {
  assert.strictEqual(format.formatNumber(null, 1), '\u2013');
});

test('formatDate gir dd.mm.åååå', function () {
  assert.strictEqual(format.formatDate(new Date(2026, 11, 2)), '02.12.2026');
});
