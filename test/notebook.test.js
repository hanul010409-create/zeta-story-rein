const test = require("node:test");
const assert = require("node:assert");
const { findEvidence, makeNote, addNote } = require("../directive.js");
const { buildPrompt, parseDesign } = require("../import.js");

const step = { id: "s1", words: ["열쇠", "쇳조각"], icon: "🗝️" };

test("근거 문장을 돌려주고, 없다는 문장과 단어 없는 답은 거른다", () => {
  assert.deepStrictEqual(findEvidence(step, "문이 열렸다. *바닥에 쇳조각이 있었다.*"), { word: "쇳조각", sentence: "바닥에 쇳조각이 있었다" });
  assert.strictEqual(findEvidence(step, "열쇠 없어?"), null);
  assert.strictEqual(findEvidence(step, "아무 일도 없었다."), null);
  assert.strictEqual(findEvidence({ words: [] }, "열쇠다"), null);
});

test("수첩: 한 번만 담고, 거절한 문장은 다시 담지 않는다", () => {
  const a = makeNote(step, 0, { word: "쇳조각", sentence: "쇳조각이 있었다" }, 3, "d1");
  assert.strictEqual(a.name, "열쇠");
  const notes = addNote([], a);
  assert.strictEqual(addNote(notes, a), null);
  const rejected = [{ ...a, rejected: true }];
  assert.strictEqual(addNote(rejected, a), null);
  const b = makeNote(step, 0, { word: "열쇠", sentence: "열쇠를 주웠다" }, 5, "d1");
  assert.strictEqual(addNote(rejected, b).length, 2);
});

test("설계 읽기: 코드 블록이 섞여도 읽는다", () => {
  const { design, errors } = parseDesign('여기 있어요\n```json\n{"endings":["탈출"],"totalTurns":30,"steps":[{"goal":"🏚 탐방","clue":"열쇠","words":["열쇠"],"icon":"🗝️"}]}\n```');
  assert.deepStrictEqual(errors, []);
  assert.strictEqual(design.totalTurns, 30);
  assert.deepStrictEqual(design.steps[0].words, ["열쇠"]);
});

test("설계 읽기: 깨진 JSON, 단계 없음, 개수 초과는 채우지 않는다", () => {
  const many = JSON.stringify({ steps: Array(9).fill({ goal: "a" }) });
  for (const text of ["안녕", "{깨짐", '{"endings":["a"]}', many, '{"endings":["a","b","c","d"],"steps":[{}]}']) {
    const r = parseDesign(text);
    assert.strictEqual(r.design, null, text);
    assert.strictEqual(r.errors.length, 1);
  }
});

test("프롬프트에 플롯 내용이 들어간다", () => {
  assert.ok(buildPrompt("스프링힐 마을").includes("스프링힐 마을"));
});
