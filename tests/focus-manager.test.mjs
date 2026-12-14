/**
 * tests/focus-manager.test.mjs
 *
 * Unit tests for FocusManager spatial navigation (plan item C1).
 *
 * FocusManager is a singleton instantiated at import time, so the DOM shim
 * must be installed BEFORE the dynamic import below. The module under test
 * uses: document.querySelectorAll('.focusable'), window.getComputedStyle,
 * element.getBoundingClientRect(), classList, focus/blur, scrollIntoView.
 *
 * Run with: node tests/focus-manager.test.mjs
 */

import assert from 'assert';
import { installDom, makeFocusable, FakeEl } from './dom-helpers.mjs';

const dom = installDom();

// Suppress console noise unless TEST_VERBOSE is set
if (!process.env.TEST_VERBOSE) {
    console.log  = () => {};
    console.warn = () => {};
    console.error = () => {};
}

const { FocusManager } = await import('../src/ui/FocusManager.js');
const { RemoteController } = await import('../src/ui/RemoteController.js');

let testCount  = 0;
let passCount  = 0;
const failures = [];

async function test(name, fn) {
    testCount++;
    try {
        await fn();
        passCount++;
        process.stdout.write(`  ✓ ${name}\n`);
    } catch (err) {
        failures.push({ name, err });
        process.stdout.write(`  ✗ ${name}\n    → ${err.message}\n`);
    }
}

/** Reset the focusable pool and the manager state between tests. */
function resetPool() {
    dom.focusables.length = 0;
    FocusManager.currentFocused = null;
    FocusManager.enable();
}

process.stdout.write('\nFocusManager Tests\n────────────────────\n');

// ── initFocus ─────────────────────────────────────────────────────────────────

await test('initFocus prefers the element marked data-default-focus', () => {
    resetPool();
    const a = makeFocusable('card-a', { left: 0, top: 0 });
    const b = makeFocusable('card-b', { left: 200, top: 0, defaultFocus: true });
    dom.focusables.push(a, b);

    FocusManager.initFocus();
    assert.strictEqual(FocusManager.currentFocused, b, 'default-focus element must win');
    assert.ok(b._classes.has('focused'), 'winner must carry the focused class');
    assert.ok(!a._classes.has('focused'), 'loser must not carry the focused class');
});

await test('initFocus falls back to the first focusable when none is default', () => {
    resetPool();
    const a = makeFocusable('card-a', { left: 0, top: 0 });
    const b = makeFocusable('card-b', { left: 200, top: 0 });
    dom.focusables.push(a, b);

    FocusManager.initFocus();
    assert.strictEqual(FocusManager.currentFocused, a, 'first element must receive focus');
});

await test('initFocus with no focusables leaves currentFocused null (edge)', () => {
    resetPool();
    FocusManager.initFocus();
    assert.strictEqual(FocusManager.currentFocused, null);
});

await test('invisible elements (display:none / visibility:hidden) are excluded', () => {
    resetPool();
    const hiddenDefault = makeFocusable('hidden', { left: 0, top: 0, defaultFocus: true, display: 'none' });
    const hiddenVis = makeFocusable('hidden2', { left: 0, top: 0, visibility: 'hidden' });
    const visible = makeFocusable('visible', { left: 100, top: 0 });
    dom.focusables.push(hiddenDefault, hiddenVis, visible);

    FocusManager.initFocus();
    assert.strictEqual(FocusManager.currentFocused, visible, 'only the visible element may receive focus');
});

// ── navigate: spatial geometry ────────────────────────────────────────────────

await test('navigate RIGHT moves to the nearest candidate to the right', () => {
    resetPool();
    const a = makeFocusable('a', { left: 0,   top: 0 });   // center x=50
    const b = makeFocusable('b', { left: 300, top: 0 });   // center x=350
    const c = makeFocusable('c', { left: 150, top: 0 });   // center x=200 (nearest right)
    dom.focusables.push(a, b, c);

    FocusManager.focus(a);
    FocusManager.navigate('RIGHT');
    assert.strictEqual(FocusManager.currentFocused, c, 'nearest element to the right must win');

    FocusManager.navigate('RIGHT');
    assert.strictEqual(FocusManager.currentFocused, b, 'next RIGHT press reaches the far element');
});

await test('navigate LEFT/UP/DOWN respect the directional half-planes', () => {
    resetPool();
    const center = makeFocusable('center', { left: 100, top: 100 });       // center (150,120)
    const left   = makeFocusable('left',   { left: 0,   top: 100 });       // dx<0
    const right  = makeFocusable('right',  { left: 300, top: 100 });       // dx>0
    const up     = makeFocusable('up',     { left: 100, top: 0 });         // dy<0
    const down   = makeFocusable('down',   { left: 100, top: 300 });       // dy>0
    dom.focusables.push(center, left, right, up, down);

    FocusManager.focus(center);
    FocusManager.navigate('LEFT');
    assert.strictEqual(FocusManager.currentFocused, left);
    FocusManager.focus(center);
    FocusManager.navigate('RIGHT');
    assert.strictEqual(FocusManager.currentFocused, right);
    FocusManager.focus(center);
    FocusManager.navigate('UP');
    assert.strictEqual(FocusManager.currentFocused, up);
    FocusManager.focus(center);
    FocusManager.navigate('DOWN');
    assert.strictEqual(FocusManager.currentFocused, down);
});

await test('orthogonal penalty favours aligned jumps over near-diagonal ones (edge)', () => {
    resetPool();
    const current = makeFocusable('current', { left: 0, top: 0, width: 100, height: 40 }); // center (50,20)
    // Far but perfectly aligned: distance = |dx| = 400
    const aligned = makeFocusable('aligned', { left: 400, top: 0, width: 100, height: 40 });
    // Closer but badly aligned: distance = |dx| + 4*|dy| = 200 + 4*200 = 1000
    const diagonal = makeFocusable('diagonal', { left: 200, top: 200, width: 100, height: 40 });
    dom.focusables.push(current, aligned, diagonal);

    FocusManager.focus(current);
    FocusManager.navigate('RIGHT');
    assert.strictEqual(FocusManager.currentFocused, aligned,
        'the 4x orthogonal penalty must prefer the aligned element even though it is farther');
});

await test('navigate in a dead-end direction keeps the current focus (edge)', () => {
    resetPool();
    const a = makeFocusable('a', { left: 0, top: 0 });
    const b = makeFocusable('b', { left: 200, top: 0 });
    dom.focusables.push(a, b);

    FocusManager.focus(a);
    FocusManager.navigate('UP'); // nothing above
    assert.strictEqual(FocusManager.currentFocused, a, 'focus must not move when no candidate exists');
    FocusManager.navigate('LEFT'); // nothing to the left
    assert.strictEqual(FocusManager.currentFocused, a);
});

await test('overlapping elements (identical centers) are not valid directional targets (edge)', () => {
    resetPool();
    const a = makeFocusable('a', { left: 0, top: 0 });
    const b = makeFocusable('b', { left: 0, top: 0 }); // same center → within the ±2px deadband
    dom.focusables.push(a, b);

    FocusManager.focus(a);
    FocusManager.navigate('DOWN');
    assert.strictEqual(FocusManager.currentFocused, a, 'same-center candidate must be filtered out');
});

await test('navigate while disabled is a no-op', () => {
    resetPool();
    const a = makeFocusable('a', { left: 0, top: 0 });
    const b = makeFocusable('b', { left: 200, top: 0 });
    dom.focusables.push(a, b);

    FocusManager.focus(a);
    FocusManager.disable();
    assert.ok(!a._classes.has('focused'), 'disable() must drop the focused class');

    FocusManager.navigate('RIGHT');
    assert.strictEqual(FocusManager.currentFocused, a, 'disabled manager must not move focus');
});

await test('navigate with nothing focused bootstraps focus to the first element', () => {
    resetPool();
    const a = makeFocusable('a', { left: 0, top: 0 });
    const b = makeFocusable('b', { left: 200, top: 0 });
    dom.focusables.push(a, b);

    FocusManager.currentFocused = null;
    FocusManager.navigate('RIGHT');
    assert.strictEqual(FocusManager.currentFocused, a, 'first navigation must initialize focus');
});

// ── remote integration ────────────────────────────────────────────────────────

await test('ENTER remote action clicks the focused element', () => {
    resetPool();
    const a = makeFocusable('a', { left: 0, top: 0 });
    dom.focusables.push(a);

    let clicks = 0;
    a.addEventListener('click', () => { clicks++; });

    FocusManager.focus(a);
    RemoteController.trigger('ENTER');
    assert.strictEqual(clicks, 1, 'ENTER must click the focused element');

    FocusManager.disable();
    RemoteController.trigger('ENTER');
    assert.strictEqual(clicks, 1, 'ENTER must not click while disabled');
});

await test('directional remote actions route through FocusManager.navigate', () => {
    resetPool();
    const a = makeFocusable('a', { left: 0, top: 0 });
    const b = makeFocusable('b', { left: 300, top: 0 });
    dom.focusables.push(a, b);

    FocusManager.focus(a);
    RemoteController.trigger('RIGHT');
    assert.strictEqual(FocusManager.currentFocused, b, 'RIGHT key event must move focus');
});

process.stdout.write(`\n────────────────────\n`);
if (failures.length === 0) {
    process.stdout.write(`✅ All ${passCount}/${testCount} tests passed.\n\n`);
    process.exit(0);
} else {
    process.stdout.write(`❌ ${failures.length} test(s) failed.\n\n`);
    process.exit(1);
}
