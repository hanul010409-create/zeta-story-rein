// API 키가 없을 때 쓰는 틀. 도입 → 단서 → 갈등 → 결말(결말 수만큼) 순서.
// 크리에이터가 ":" 뒤를 자기 이야기에 맞게 고쳐 쓴다.

function buildTemplate(endings) {
  const filled = endings.map((e) => e.trim()).filter(Boolean);
  const steps = [
    "🚪 도입: 이야기를 여는 사건 겪기",
    "🧩 단서: 결말로 이어지는 실마리 찾기",
    "⚔️ 갈등: 가장 큰 장애물과 마주하기",
  ];
  const endingSteps = filled.map((e, i) => `🏁 결말 ${i + 1}: ${e}`);
  return [...steps, ...endingSteps].slice(0, 8);
}

if (typeof module !== "undefined") {
  module.exports = { buildTemplate };
}
