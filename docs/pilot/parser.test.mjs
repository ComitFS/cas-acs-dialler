import { readFile } from "node:fs/promises";
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseImportJson, parseSpeakerbusJson, parseTraderGroupJson } from "./parser.js";

test("imports waves independently using their users arrays", () => {
  const row = {
    "Extension / DID": "2122141287", "CLI": "2122141287", "Phase": "Wave2",
    "Associated Actual Name": "Ahmer Khan", "Associated Username": "k087357",
    "Trader Group(s)": "1002 FXTrading Non-Dollar", "Button Label": "Khan A 1287"
  };
  const waves = parseImportJson({
    view: "checked",
    waves: {
      "Wave 2": { phase: "Wave2", users: [row] },
      "Wave 3": { phase: "Wave3", users: [{ ...row, "Extension / DID": "3322040576" }] },
      "Empty": { users: [] }
    }
  });
  assert.deepEqual(waves.map(w => w.name), ["Wave 2", "Wave 3", "Empty"]);
  assert.equal(waves[0].groups[0].users[0].personalDdi, "2122141287");
  assert.equal(waves[1].groups[0].users[0].personalDdi, "3322040576");
  assert.deepEqual(waves[2].groups, []);
});

test("rejects malformed waves and reports the wave containing an invalid row", () => {
  assert.throws(() => parseImportJson({ waves: [] }), /Waves must be an object/);
  assert.throws(() => parseImportJson({ waves: {} }), /No waves found/);
  assert.throws(() => parseImportJson({ waves: { Bad: {} } }), /Wave Bad: users must be an array/);
  assert.throws(() => parseImportJson({ waves: { Bad: { users: [{ "Extension / DID": "" }] } } }),
    /Wave Bad: Row 1: Extension \/ DID is required/);
});

test("imports flat arrays and single records under All Users", () => {
  const row = { "Extension / DID": "123", "Trader Group(s)": "A" };
  for (const raw of [[row], row]) {
    const [wave] = parseImportJson(raw);
    assert.equal(wave.name, "All Users");
    assert.equal(wave.groups[0].users[0].lines[0].number, "123");
  }
});

test("imports the trader group fixture as group lines and a personal DDI", async () => {
  const rows = JSON.parse(await readFile(new URL("./test2.json", import.meta.url), "utf8"));
  const groups = parseTraderGroupJson(rows);
  assert.equal(groups.length, 5);
  for (const group of groups) {
    const placeholder = group.users.find(user => user.name === "Any User");
    assert.equal(placeholder.personalDdi, null);
    assert.deepEqual(placeholder.lines.map(({ number, label }) => ({ number, label })), [
      { number: "1634251467", label: "Line 1467" }
    ]);
  }
  const user = groups[0].users.find(user => user.logon === "K171585");
  assert.equal(user.name, "Dele Olajide");
  assert.equal(user.personalDdi, "7825589457");
  assert.deepEqual(user.lines, []);
});

test("combines group lines per placeholder and assigns users only to the first group", () => {
  const rows = [
    { "Extension / DID": "123", "Trader Group(s)": " A / B / A ", "Button Label": "Line 123" },
    { "Extension / DID": "456", "Trader Group(s)": "B / A", "Button Label": "Line 456" },
    { "Extension / DID": "123", "Trader Group(s)": "A", "Button Label": "Duplicate" },
    { "Extension / DID": "789", "Trader Group(s)": " B / A ", "Associated Username": "user", "Associated Actual Name": "Test User" },
    { "Extension / DID": "789", "Trader Group(s)": "B", "Associated Username": "user", "Associated Actual Name": "Test User" }
  ];
  const [a, b] = parseTraderGroupJson(rows);
  assert.deepEqual(a.users[0].lines.map(line => line.number), ["123", "456"]);
  assert.deepEqual(b.users[0].lines.map(line => line.number), ["123", "456"]);
  assert.equal(a.users.length, 1);
  assert.equal(b.users.length, 2);
  assert.equal(b.users[1].personalDdi, "789");
});

test("rejects conflicting personal DDIs rather than silently discarding one", () => {
  const row = { "Trader Group(s)": "A", "Associated Username": "user", "Associated Actual Name": "Test User" };
  assert.throws(() => parseTraderGroupJson([
    { ...row, "Extension / DID": "123" },
    { ...row, "Extension / DID": "456" }
  ]), /Multiple personal DDIs/);
});

test("handles blank groups and reports missing required values", () => {
  const [group] = parseTraderGroupJson([{ "Extension / DID": "123", "Associated Username": "  " }]);
  assert.equal(group.name, "Unassigned Group");
  assert.equal(group.users[0].lines[0].label, "123");
  assert.throws(() => parseTraderGroupJson([{ "Extension / DID": "" }]), /Extension \/ DID is required/);
  assert.throws(() => parseTraderGroupJson([
    { "Extension / DID": "123", "Associated Username": "user" }
  ]), /Associated Actual Name is required/);
});

test("continues to import the original Speakerbus fixture", async () => {
  const rows = JSON.parse(await readFile(new URL("./test.json", import.meta.url), "utf8"));
  const groups = parseSpeakerbusJson(rows);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].users.length, 2);
  assert.equal(groups[0].users[0].personalDdi, "1634251467");
  assert.equal(groups[0].users[1].personalDdi, "7825589457");
});
