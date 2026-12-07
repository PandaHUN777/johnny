// SPDX-License-Identifier: AGPL-3.0-or-later
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { test } = require("node:test");
const { createContext, runInContext } = require("node:vm");
const { join } = require("node:path");

const scriptRoot = join(__dirname, "..", "static", "script");
const scripts = [
    "classes/ram-store.js", "classes/micro-code-store.js", "utils/formatter.js",
    "utils/writing.js", "main.js", "microstep.js", "macrocode.js"
];

function simulator() {
    const alerts = [];
    const elements = new Map();
    const context = createContext({
        alert: (message) => alerts.push(message),
        console: { error() {} },
        document: {
            getElementById(id) {
                if (!elements.has(id)) {
                    const classes = new Set();
                    elements.set(id, {
                        innerText: "",
                        classList: {
                            add: (value) => classes.add(value),
                            remove: (value) => classes.delete(value),
                            contains: (value) => classes.has(value)
                        }
                    });
                }
                return elements.get(id);
            }
        },
        setTimeout: (callback) => callback(),
        updateMicrocodeTableHighlighting() {},
        updateRamTableHighlighting() {}
    });
    for (const script of scripts) {
        runInContext(readFileSync(join(scriptRoot, script), "utf8"), context, { filename: script });
    }
    const run = (source) => runInContext(source, context, { timeout: 1000 });
    run("ramStore = new RamStore(); microCodeStore = new MicroCodeStore();");
    return { run, alerts, elements };
}

for (const [left, right, expected] of [[55, 93, 0], [0, 1, 0], [93, 55, 38], [55, 55, 0]]) {
    test(`TAKE / SUB / HLT: ${left} - ${right} leaves ${expected}`, () => {
        const { run, alerts, elements } = simulator();
        run(`
            ramStore.set(0, 1010); // TAKE 10
            ramStore.set(1, 3011); // SUB 11
            ramStore.set(2, 10000); // HLT
            ramStore.set(10, ${left});
            ramStore.set(11, ${right});
            singleMacroStep();
            singleMacroStep();
        `);
        assert.deepEqual(alerts, []);
        assert.equal(run("accumulator"), expected);
        assert.equal(run("programCounter"), 2);
        assert.equal(run("isHlt"), false);
        assert.equal(elements.get("acc-field").innerText, expected === 0 ? "00.000" : "00.038");
        assert.equal(elements.get("overlay-equal-zero").classList.contains("active"), expected === 0);
        run("singleMacroStep()");
        assert.equal(run("isHlt"), true);
        assert.deepEqual(alerts, ["Program stopped."]);
    });
}

test("direct out-of-range accumulator writes are still rejected", () => {
    const { run, alerts } = simulator();
    run("writeToAccumulator(55); writeToAccumulator(-1);");
    assert.equal(run("accumulator"), 55);
    assert.deepEqual(alerts, ["Invalid accumulator value."]);
    assert.equal(run("isHlt"), true);
});
