import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { StringLines, StringOutput } from '../src/cli/io.js';

describe('Reading lines', () => {
  it('hands back lines in order, then reports the end', () => {
    const lines = new StringLines('one\ntwo\n');
    assert.equal(lines.readLine(), 'one');
    assert.equal(lines.readLine(), 'two');
    assert.equal(lines.readLine(), null);
    assert.equal(lines.readLine(), null, 'and keeps reporting it');
  });

  it('treats a missing trailing newline as a final line', () => {
    const lines = new StringLines('only');
    assert.equal(lines.readLine(), 'only');
    assert.equal(lines.readLine(), null);
  });

  it('keeps blank lines the user actually typed', () => {
    const lines = new StringLines('\n\nx\n');
    assert.equal(lines.readLine(), '');
    assert.equal(lines.readLine(), '');
    assert.equal(lines.readLine(), 'x');
  });

  it('reports empty input as ended immediately', () => {
    assert.equal(new StringLines('').readLine(), null);
  });

  it('collects everything written to it', () => {
    const out = new StringOutput();
    out.write('a');
    out.write('b\n');
    assert.equal(out.shown, 'ab\n');
    assert.equal(new StringOutput().shown, '');
  });
});
