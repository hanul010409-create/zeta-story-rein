// 실행: node --test
const test = require("node:test");
const assert = require("node:assert");
const { validateQuests, validateEndings, questLength } = require("../validate.js");
const { buildTemplate } = require("../template.js");

test("제타 화면과 같은 글자 수로 센다", () => {
  assert.strictEqual(questLength("🏛 길드하우스 방문"), 11);
});

test("정상 목록은 오류가 없다", () => {
  assert.deepStrictEqual(validateQuests(["🚪 문 열기", "🗝️ 열쇠 찾기"]), []);
});

test("빈 목록, 9개 초과를 잡는다", () => {
  assert.strictEqual(validateQuests([])[0].index, -1);
  const nine = Array.from({ length: 9 }, (_, i) => `🚪 퀘스트 ${i}`);
  assert.ok(validateQuests(nine).some((e) => e.index === -1));
});

test("80자 초과, 이모지 없음, 빈 칸, 중복을 잡는다", () => {
  const errors = validateQuests(["🚪 " + "가".repeat(80), "문 열기", "  ", "🚪 문  열기", "🚪 문 열기"]);
  const byIndex = (i) => errors.filter((e) => e.index === i).map((e) => e.message);
  assert.ok(byIndex(0).some((m) => m.includes("80자")));
  assert.ok(byIndex(1).some((m) => m.includes("이모지")));
  assert.ok(byIndex(2).some((m) => m.includes("비어")));
  assert.ok(byIndex(4).some((m) => m.includes("같아요")));
});

test("결말은 1~3개", () => {
  assert.strictEqual(validateEndings(["", " "]).length, 1);
  assert.strictEqual(validateEndings(["a", "b", "c"]).length, 0);
  assert.strictEqual(validateEndings(["a", "b", "c", "d"]).length, 1);
});

test("틀은 결말 수만큼 결말 퀘스트를 만들고 검사를 통과한다", () => {
  const quests = buildTemplate(["함께 탈출한다", "", "그의 곁에 남는다"]);
  assert.strictEqual(quests.length, 5);
  assert.deepStrictEqual(validateQuests(quests), []);
});
