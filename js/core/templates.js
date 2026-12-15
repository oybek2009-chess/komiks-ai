// "Shablonlar": ready starters of the new-project form. Each one fills the idea, the style, the
// page count, the tone and the audience (tone/audience are kept on the project: project.story).
import { DEFAULTS } from './defaults.js';
import { STORY } from './comicextra.js';
import { clampPageCount } from './uihelpers.js';

// Labels of the story options (settings "Ssenariy va g'oya" and the new-project form).
export const TONE_LABELS = [['any', 'Har qanday'], ['funny', 'Kulgili'], ['drama', 'Dramatik'], ['adventure', 'Sarguzasht'], ['horror', "Qo'rqinchli"], ['kids', 'Bolalar uchun']];
export const AUDIENCE_LABELS = [['any', 'Har qanday'], ['kids', 'Bolalar'], ['teens', "O'smirlar"], ['adults', 'Kattalar']];

export const TEMPLATES = [
  { id: 'hero', name: 'Superqahramon', style: 'Amerika komiksi', pages: 10, tone: 'adventure', audience: 'teens',
    idea: "Toshkentlik kuryer Jasur bir kuni elektr toki urib, chaqmoqdek tez yugurish kuchini oladi. Shahar chiroqlarini o'g'irlayotgan sirli Soyaning izidan tushadi, ammo Soya uning eng yaqin do'sti bo'lib chiqadi." },
  { id: 'school', name: 'Maktab hikoyasi', style: 'Multfilm', pages: 10, tone: 'funny', audience: 'kids',
    idea: "7-sinf o'quvchisi Malika maktab olimpiadasiga tayyorlanayotganda sinfdagi robot-o'qituvchi to'satdan faqat she'r bilan gapira boshlaydi. Malika va do'stlari imtihondan oldin uni tuzatishga ulgurishi kerak." },
  { id: 'tale', name: 'Ertak', style: 'Akvarel', pages: 10, tone: 'kids', audience: 'kids',
    idea: "Kambag'al cho'pon bola Alpomish tog'da gapiradigan oq qushni qutqaradi. Qush unga uchta tilak beradi, lekin har bir tilakning narxi bor: bola qishlog'ini qurg'oqchilikdan qutqarish uchun to'g'ri tanlov qilishi kerak." },
  { id: 'detective', name: 'Detektiv', style: 'Qora-oq noir', pages: 12, tone: 'drama', audience: 'adults',
    idea: "Yomg'irli Samarqandda iste'fodagi tergovchi Rustam qadimiy qo'lyozma o'g'irlangan muzeyga chaqiriladi. Har bir guvoh boshqa vaqtni aytadi, izlar esa tergovchining o'z o'tmishiga olib boradi." },
  { id: 'space', name: 'Kosmik sarguzasht', style: 'Realistik', pages: 12, tone: 'adventure', audience: 'teens',
    idea: "Yosh muhandis Nilufar yuk kemasida yolg'iz uyg'onadi: ekipaj g'oyib bo'lgan, kema esa noma'lum sayyoraga qo'nmoqda. Sayyoradagi signal uning ismini takrorlayapti." },
  { id: 'horror', name: "Qo'rqinchli kecha", style: 'Qora-oq noir', pages: 10, tone: 'horror', audience: 'teens',
    idea: "To'rt do'st bobosining tashlandiq qishloq uyida tunashga qaror qiladi. Yarim tunda eski soat orqaga yura boshlaydi va har zarbda bittadan do'st boshqa yilga tushib qoladi." },
  { id: 'comedy', name: 'Hazil', style: 'Multfilm', pages: 10, tone: 'funny', audience: 'any',
    idea: "Tandirchi Sobir aka yangi aqlli pechka sotib oladi, pechka esa o'zini mashhur oshpaz deb hisoblaydi. To'y arafasida ular kim zo'r non yopishi ustida bahslashib, butun mahallani ostin-ustun qiladi." },
  { id: 'history', name: 'Tarixiy', style: 'Akvarel', pages: 14, tone: 'drama', audience: 'any',
    idea: "XV asr Samarqandi: yosh shogird Ali Qushchi Ulug'bek rasadxonasida yulduzlar jadvalini tugatishga shoshiladi. Saroydagi fitna rasadxonani yo'q qilishga tayyorlanayotganda u bilimni qutqarishning yo'lini topishi kerak." },
];

// A starter with every field valid (unknown values fall back to the defaults).
export function normalizeTemplate(t) {
  const o = t && typeof t === 'object' ? t : {};
  return {
    id: String(o.id ?? ''),
    name: String(o.name ?? ''),
    idea: typeof o.idea === 'string' ? o.idea.trim() : '',
    style: DEFAULTS.styles.includes(o.style) ? o.style : DEFAULTS.styles[0],
    pages: clampPageCount(o.pages),
    tone: STORY.tone.includes(o.tone) ? o.tone : 'any',
    audience: STORY.audience.includes(o.audience) ? o.audience : 'any',
  };
}
