// 초기 퀘스트 형식 검사.
// 제타 제작 화면 기준: 퀘스트 최대 8개, 한 칸 최대 80자, 이모지로 시작하라고 안내함.
// 브라우저(사이드 패널)와 Node(테스트) 양쪽에서 쓴다.

const MAX_QUESTS = 8;
const MAX_LENGTH = 80;
const MAX_ENDINGS = 3;

// 제타 글자 수 표시와 맞추려고 JavaScript 문자열 길이(UTF-16 단위)를 쓴다.
// 화면에서 "🏛 길드하우스 방문"이 11/80으로 보였다: 이모지 2 + 나머지 9.
function questLength(text) {
  return text.length;
}

function startsWithEmoji(text) {
  return /^\p{Extended_Pictographic}/u.test(text);
}

// 반환: [{ index, message }] — index가 -1이면 목록 전체에 대한 오류
function validateQuests(quests) {
  const errors = [];

  if (quests.length === 0) {
    errors.push({ index: -1, message: "퀘스트가 하나도 없어요." });
  }
  if (quests.length > MAX_QUESTS) {
    errors.push({ index: -1, message: `퀘스트는 최대 ${MAX_QUESTS}개예요. 지금 ${quests.length}개.` });
  }

  const seen = new Map();
  quests.forEach((raw, i) => {
    const text = raw.trim();
    if (!text) {
      errors.push({ index: i, message: "비어 있어요." });
      return;
    }
    if (questLength(text) > MAX_LENGTH) {
      errors.push({ index: i, message: `${MAX_LENGTH}자를 넘어요. 지금 ${questLength(text)}자.` });
    }
    if (!startsWithEmoji(text)) {
      errors.push({ index: i, message: "이모지로 시작해야 해요." });
    }
    const key = text.replace(/\s+/g, " ").toLowerCase();
    if (seen.has(key)) {
      errors.push({ index: i, message: `${seen.get(key) + 1}번과 같아요.` });
    } else {
      seen.set(key, i);
    }
  });

  return errors;
}

function validateEndings(endings) {
  const filled = endings.map((e) => e.trim()).filter(Boolean);
  if (filled.length === 0) return ["결말을 하나 이상 적어 주세요."];
  if (filled.length > MAX_ENDINGS) return [`결말은 최대 ${MAX_ENDINGS}개예요.`];
  return [];
}

if (typeof module !== "undefined") {
  module.exports = { validateQuests, validateEndings, questLength, startsWithEmoji, MAX_QUESTS, MAX_LENGTH, MAX_ENDINGS };
}
