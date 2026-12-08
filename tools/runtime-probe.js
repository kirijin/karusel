// Runtime-capability probe for the Qt 6 QJSEngine (qjscheck evaluates this
// file; the result string is echoed by the harness). Top-level statements
// run at evaluate; a SyntaxError fails the whole check. Add constructs the
// bundle relies on here so engine regressions surface at build time.
var __result = (function () {
    function* gen() { yield 1; yield 2; }
    const out = ["PROBE"];
    try { out.push("spread=" + [...gen(), ...new Set([3, 4])].join(",")); } catch (e) { out.push("spread=ERR:" + e); }
    try { out.push("includes=" + [1, 2, 3].includes(2)); } catch (e) { out.push("includes=ERR:" + e); }
    try { const m = new Map([["a", 1], ["b", 2]]); let s = ""; for (const [k, v] of m) { s += k + v; } out.push("mapforof=" + s); } catch (e) { out.push("mapforof=ERR:" + e); }
    try { let s = ""; for (const x of gen()) { s += x; } out.push("genforof=" + s); } catch (e) { out.push("genforof=ERR:" + e); }
    try { out.push("nullish=" + (null ?? 5)); } catch (e) { out.push("nullish=ERR:" + e); }
    try { out.push("optchain=" + ({ a: { b: 1 } })?.a?.b); } catch (e) { out.push("optchain=ERR:" + e); }
    try { out.push("objassign=" + Object.assign({}, { x: 7 }).x); } catch (e) { out.push("objassign=ERR:" + e); }
    try { out.push("arrayfrom=" + Array.from(new Set([9, 8])).length); } catch (e) { out.push("arrayfrom=ERR:" + e); }
    try { out.push("entries=" + JSON.stringify(Object.entries({ p: 1 }))); } catch (e) { out.push("entries=ERR:" + e); }
    return out.join(" | ");
})();