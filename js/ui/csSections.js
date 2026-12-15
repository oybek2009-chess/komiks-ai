// The control rows of every "KOMIKS KO'RINISHI" section (comicSettings.js mounts them).
// at(group, key) -> [get, set]; bind(control) -> its row (registered for re-sync). Text only.
import { PAGE_PRESETS, LIMITS } from '../core/comicsettings.js';
import { EXTRA_LIMITS as X } from '../core/comicextra.js';
import { el } from './common.js';
import { seg, slider, colour, toggle, textField, hint, choice } from './csControls.js';
import { CF_IMAGE_MODELS, CF_TEXT_MODELS, HORDE_MODEL_CHOICES, BLEED_MM } from '../core/moreopts.js';
import { usageMeter } from './usageMeter.js';
import { readerRows } from './csReader.js';
import { TONE_LABELS, AUDIENCE_LABELS } from '../core/templates.js';

const SML = [['S', 'S'], ['M', 'M'], ['L', 'L']];
const FONTS = [['comic', 'Komiks'], ['sans', 'Sans'], ['serif', 'Serif'], ['hand', "Qo'lyozma"]];
const range = (lo, hi, step = 1) => Array.from({ length: Math.round((hi - lo) / step) + 1 }, (_, i) => Math.round((lo + i * step) * 10) / 10);

// -> [{ id, title, groups: [...], rows: [...] }]
export function comicSections({ at, bind, caps, setCaps, gen }) {
  const b = (control, help) => bind(help ? hint(control, help) : control);
  const models = (list) => Object.entries(list).map(([id, m]) => [id, m.label]);
  return [
    { id: 'sahifa', title: 'SAHIFA', groups: ['page'], rows: [
      b(seg("O'lcham", Object.entries(PAGE_PRESETS).map(([k, p]) => [k, p.label]), ...at('page', 'preset'))),
      b(slider('Chekka', LIMITS.margin, 'px', ...at('page', 'margin')), "Sahifa chetidan kadrlargacha bo'lgan bo'sh joy"),
      b(slider('Kadrlar orasi', LIMITS.gutter, 'px', ...at('page', 'gutter'))),
      b(seg('Fon', [['white', 'Oq'], ['cream', 'Krem'], ['black', 'Qora'], ['custom', 'Boshqa']], ...at('page', 'bg'))),
      b(colour('Boshqa fon rangi', ...at('page', 'bgCustom'))),
      b(seg('Fon teksturasi', [['none', "Yo'q"], ['grain', "Qog'oz donasi"], ['halftone', 'Rastr nuqtalar']], ...at('page', 'texture')), "Sahifa foniga nozik qog'oz yoki bosma nuqtalar naqshi chiziladi (eksportda ham)"),
      b(toggle('Sahifa raqamlari', ...at('page', 'numbers')), 'Ekranda, PNG va PDF eksportida har sahifa pastiga raqam yoziladi'),
      b(seg('Raqam joyi', [['center', "Pastda o'rtada"], ['outer', 'Pastda tashqi chetda']], ...at('page', 'numberPos')), "Tashqi chet: toq sahifada o'ngda, juft sahifada chapda"),
      b(seg('Raqam kattaligi', SML, ...at('page', 'numberSize'))),
      b(toggle('Xavfsiz hudud chizig\'ini ko\'rsatish', ...at('page', 'safeArea')), "Faqat ekranda: chekka chegarasi uzuq chiziq bilan ko'rsatiladi, eksportga chiqmaydi"),
    ] },
    { id: 'kadr', title: 'KADR', groups: ['panel'], rows: [
      b(slider('Chegara qalinligi', LIMITS.border, 'px', ...at('panel', 'border'))),
      b(colour('Chegara rangi', ...at('panel', 'borderColor'))),
      b(seg('Chegara uslubi', [['solid', 'Oddiy'], ['double', 'Qo\'sh chiziq'], ['rough', "Qo'pol siyoh"]], ...at('panel', 'borderStyle')), "Qo'pol siyoh: qo'lda chizilgandek notekis chiziq (har safar bir xil)"),
      b(seg('Qiyalik', [['flat', 'Tekis 0°'], ['mid', "O'rtacha"], ['sharp', 'Keskin ×1.5']], ...at('panel', 'angle')), 'DINAMIK sahifalardagi kesimlarning qiyaligi'),
      b(seg('Standart shablon', [['dyn', 'DINAMIK'], [1, '1'], [2, '2'], [3, '3'], [4, '4'], [6, '6']], ...at('panel', 'template'))),
      b(slider('Sahifadagi kadrlar (DINAMIK)', LIMITS.perPage, 'ta', ...at('panel', 'perPage'))),
      b(slider('Burchak yumaloqligi (to\'rtburchak kadr)', LIMITS.panelRadius, 'px', ...at('panel', 'radius'))),
      b(toggle('Kadr soyasi', ...at('panel', 'shadow')), "Har kadr ostiga pastga-o'ngga siljigan soya"),
      b(slider('Soya masofasi', X.shadowOffset, 'px', ...at('panel', 'shadowOffset'))),
      b(toggle("Ramkasiz katta kadrlarga ruxsat", ...at('panel', 'frameless')), "O'chirilsa, yangi DINAMIK sahifalarda chegarasiz (to'liq qonli) kadr ishlatilmaydi"),
      b(toggle("Ichki (ustma-ust) kadrlarga ruxsat", ...at('panel', 'inset')), "O'chirilsa, yangi DINAMIK sahifalarda boshqa kadr ustidagi kichik kadr ishlatilmaydi"),
    ] },
    { id: 'pufak', title: 'PUFAKCHA', groups: ['bubble', 'lettering'], caps: true, rows: [
      bind(toggle('Komiks harflari (BOSH HARF)', () => caps(), setCaps)),
      b(seg('Shrift', FONTS, ...at('bubble', 'font'))),
      b(seg('Harf kattaligi', SML, ...at('bubble', 'fontScale'))),
      b(toggle('Qalin harflar', ...at('lettering', 'bold'))),
      b(seg('Matn tekislash', [['center', "O'rtada"], ['left', 'Chapda']], ...at('lettering', 'align'))),
      b(slider('Qator oralig\'i', X.lineHeight, '×', ...at('lettering', 'lineHeight'), 0.1)),
      b(slider('Eng kichik harf', X.minFont, 'px', ...at('lettering', 'minFont')), "Matn sig'dirilganda harflar bundan kichraymaydi (sahifa pikselida; 18 = standart)"),
      b(seg('Ichki chekka', SML, ...at('lettering', 'padding')), "Pufak chizig'i va matn orasidagi bo'sh joy"),
      b(colour('Pufak foni', ...at('bubble', 'fill'))),
      b(colour('Matn va chiziq rangi', ...at('bubble', 'ink'))),
      b(slider('Chiziq qalinligi', X.stroke, 'px', ...at('lettering', 'stroke'))),
      b(slider('Pufak burchaklari', LIMITS.bubbleRadius, '%', ...at('bubble', 'radius'))),
      b(seg('Dum kengligi', SML, ...at('lettering', 'tail')), "Gap pufagi dumining asosi qanchalik keng"),
      b(toggle('Pufak soyasi', ...at('lettering', 'shadow'))),
    ] },
    { id: 'izoh', title: 'IZOH', groups: ['caption', 'captionStyle'], rows: [
      b(seg('Uslub', [['box', 'Quti'], ['strip', 'Butun en'], ['none', "Faqat matn"]], ...at('captionStyle', 'style')), "Butun en: izoh kadrning butun kengligida; Faqat matn: qutisiz, konturli harflar"),
      b(seg('Shrift', [['same', 'Pufak bilan bir xil'], ...FONTS], ...at('captionStyle', 'font'))),
      b(seg('Harf kattaligi', SML, ...at('captionStyle', 'size'))),
      b(toggle('Qiya (kursiv) harflar', ...at('captionStyle', 'italic'))),
      b(slider('Chegara qalinligi', X.captionBorder, 'px', ...at('captionStyle', 'border'))),
      b(colour('Izoh foni', ...at('caption', 'fill'))),
      b(colour('Izoh matni rangi', ...at('caption', 'ink'))),
      b(seg('Joylashuvi', [['top', 'Tepada'], ['bottom', 'Pastda']], ...at('caption', 'position'))),
    ] },
    { id: 'sfx', title: 'SFX', groups: ['sfx'], rows: [
      b(toggle('Ovoz effektlarini chizish', ...at('sfx', 'enabled'))),
      b(seg("O'lchami", SML, ...at('sfx', 'size'))),
      b(seg('Shrift', [['impact', 'Impact'], ['comic', 'Komiks'], ['hand', "Qo'lyozma"]], ...at('sfx', 'font'))),
      b(seg('Kontur qalinligi', [['S', 'Ingichka'], ['M', "O'rtacha"], ['L', 'Qalin']], ...at('sfx', 'outline'))),
      b(toggle('3D chuqurlik', ...at('sfx', 'depth')), "So'z ortida siljigan qalin nusxa: hajmli ko'rinish"),
      b(toggle('Qiyshaytirib chizish (burilgan)', ...at('sfx', 'rotate'))),
      b(seg('Ranglar', [['classic', 'Klassik'], ['mono', 'Oq-qora'], ['fire', 'Olov'], ['cool', 'Sovuq']], ...at('sfx', 'palette'))),
      b(seg('Sahifada ko\'pi bilan', [['all', 'Cheksiz'], ...range(0, 6).map((n) => [n, String(n)])], ...at('sfx', 'max')), "Ortiqcha effektlar (o'qish tartibida) chizilmaydi; o'chirilmaydi"),
    ] },
    { id: 'eksport', title: 'EKSPORT', groups: ['export'], rows: [
      b(seg('Sahifa rasmi', [['png', 'PNG'], ['jpeg', 'JPEG']], ...at('export', 'format'))),
      b(slider('JPEG sifati', X.jpegQuality, '%', ...at('export', 'jpegQuality')), "JPEG sahifa va PDF ichidagi rasmlar sifati (92 = standart)"),
      b(seg('PNG/JPEG masshtabi', [[1, '1×'], [2, '2×'], [3, '3×']], ...at('export', 'pngScale'))),
      b(slider('PDF chekkasi', X.pdfMargin, 'mm', ...at('export', 'pdfMargin')), "0 = sahifa PDF varag'ini to'liq egallaydi"),
      b(toggle('PDF muqova sahifasi', ...at('export', 'cover')), 'Birinchi PDF sahifasi: loyiha nomi va birinchi kadr rasmi'),
      b(seg('PDF bosma chekkasi (bleed)', BLEED_MM.map((n) => [n, `${n} mm`]), ...at('export', 'bleed')), "Bosmaxona uchun: PDF varag'i har tomondan shuncha kattalashadi va sahifa foni chetgacha cho'ziladi"),
      b(toggle('PDF: ikki sahifali yoyma', ...at('export', 'spread')), "Har PDF varag'ida ikki sahifa yonma-yon (kitob kabi: muqovadan keyin 2-3, 4-5 ...)"),
      (() => {
        const [get, set] = at('export', 'filename');
        const f = textField('Fayl nomi: {nom} {sana} {sahifa}', get, set, { max: 80 });
        f.row.append(el('span', { className: 'muted', textContent: "PDF sahifasi tanlangan o'lchamga mos keladi. Sahifa raqamlari SAHIFA sozlamasiga bo'ysunadi." }));
        return bind(f);
      })(),
    ] },
    { id: 'yaratish', title: 'YARATISH', groups: ['gen'], rows: [
      b(seg("Rasm yo'li", [['auto', 'Avtomatik'], ['quality', 'Faqat sifatli'], ['fast', 'Tezkor'], ['nopaid', 'Hech qachon pullik emas']], ...at('gen', 'imageRoute')), "Avtomatik: odatiy tartib. Faqat sifatli: belgili/past o'lchamli bepul yo'llar (Pollinations bepul, AI Horde) ishlatilmaydi — sifatli yo'llar tugasa to'xtaydi. Tezkor: avval Pollinations (bepul). Hech qachon pullik emas: Puter va pullik xizmatlar taklif qilinmaydi"),
      b(seg("Matn yo'li", [['auto', 'Avtomatik'], ['fast', 'Tezkor'], ['quality', 'Faqat sifatli']], ...at('gen', 'textRoute')), "Tezkor: avval Pollinations (bepul). Faqat sifatli: AI Horde matni (sekin, kichik model) ishlatilmaydi"),
      b(choice('Cloudflare rasm modeli', models(CF_IMAGE_MODELS), ...at('gen', 'cfImageModel')), "Komiks serveridagi bepul Workers AI modeli. FLUX.2 klein yangiroq, lekin har rasm ko'proq limit sarflaydi (kuniga ~95 ta)"),
      b(choice('Cloudflare matn modeli', models(CF_TEXT_MODELS), ...at('gen', 'cfTextModel')), "Gemini ishlamaganda ssenariy va kadrlarni yozadigan bepul Workers AI modeli"),
      b(choice('AI Horde rasm modeli', HORDE_MODEL_CHOICES.map((m) => [m, m]), ...at('gen', 'hordeModel')), "AI Horde'ga yuboriladigan SDXL modellar ro'yxatida birinchi turadigan model"),
      bind(usageMeter(gen)),
      b(seg('Rasm sifati', [['fast', 'Tez'], ['balanced', 'Muvozanat'], ['best', 'Sifatli']], ...at('gen', 'quality')), "Sifatli: kattaroq rasm va ko'proq qadam, lekin sekinroq"),
      b(seg('Ijodkorlik', [['auto', 'Standart'], ...range(0.2, 1.2, 0.2).map((t) => [t, t.toFixed(1)])], ...at('gen', 'temperature')), "Matn harorati (g'oya va ssenariy): past = aniq, yuqori = kutilmagan. Standart = xizmat o'zi tanlaydi"),
      b(seg('Bir vaqtda chiziladigan rasmlar', [[1, '1'], [2, '2'], [3, '3']], ...at('gen', 'concurrency')), "Bir nechta kadr parallel chiziladi: tezroq, lekin bepul limit tezroq tugashi mumkin"),
      b(slider("So'rov muddati", X.timeout, 's', ...at('gen', 'timeout')), "Javob shu vaqtda kelmasa keyingi xizmatga o'tiladi"),
      b(seg('Xato bo\'lsa qayta urinish', [[0, '0'], [1, '1'], [2, '2'], [3, '3']], ...at('gen', 'retries'))),
      b(toggle("Seed'ni qulflash", ...at('gen', 'lockSeed')), "Komiks qayta yaratilganda kadrlar bir xil seed ketma-ketligini oladi (o'xshash rasmlar)"),
      b(toggle('Rasmni avtomatik tekshirish', ...at('gen', 'autoCheck')), "Bepul AI har yangi rasmda yozuv, buzilgan qo'l yoki odamlar soni xatosini qidiradi va topsa kadrni bir marta qayta chizadi (bepul kunlik limitdan sarflanadi)"),
      b(toggle("Yangi loyihada avval kadrlarni ko'rib chiqish", ...at('gen', 'review'))),
      b(textField("Uslubga qo'shimcha", ...at('gen', 'styleExtra'), { placeholder: 'masalan: warm golden light, soft pastel colors' }), "Har bir rasm so'roviga qo'shiladi (inglizcha yaxshiroq, 200 belgigacha)"),
      b(textField('Rasmdan chiqarib tashlash', ...at('gen', 'negative'), { placeholder: 'masalan: blur, extra fingers' }), "Rasm so'roviga \"Avoid: ...\" bo'lib qo'shiladi"),
    ] },
    { id: 'ssenariy', title: "SSENARIY VA G'OYA", groups: ['story'], rows: [
      b(seg("G'oya uzunligi", [['3-4', '3-4 gap'], ['4-5', '4-5 gap'], ['6-8', '6-8 gap']], ...at('story', 'ideaLength'))),
      b(seg('Hikoya ohangi', TONE_LABELS, ...at('story', 'tone'))),
      b(seg('Auditoriya', AUDIENCE_LABELS, ...at('story', 'audience'))),
      b(seg('Dialog miqdori', [['low', 'Kam'], ['mid', "O'rta"], ['high', "Ko'p"]], ...at('story', 'dialogue')), "Ssenariy va kadrlarga bo'lishda gaplar qanchalik ko'p bo'lishi"),
      b(toggle("Pufakdagi so'zlarni cheklash", ...at('story', 'wordsLimit'))),
      b(slider("Pufakda ko'pi bilan", X.maxWords, "so'z", ...at('story', 'maxWords')), "Yoqilgan bo'lsa, AI har bir gapni shu so'zdan oshirmaydi"),
      b(toggle('Boblar', ...at('story', 'chapters')), "AI ssenariyni \"## 1-bob: Nomi\" qatorlari bilan boblarga bo'ladi; bob boshlangan sahifa tepasida bob nomi chizig'i chiziladi (eksportda ham)"),
    ] },
    { id: 'oqish', title: "O'QISH", groups: ['reader'], rows: readerRows(b, at) },
  ];
}
