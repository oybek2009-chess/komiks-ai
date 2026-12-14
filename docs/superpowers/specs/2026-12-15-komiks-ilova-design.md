# Komiks yaratuvchi AI ilova — dizayn

Sana: 2026-12-15

## Maqsad va nima uchun

Foydalanuvchi ssenariy yozadi (yoki AI ga yozdiradi), personajlar va qo'shimchalarni
(uslub, joy/fon) kiritadi, so'ng **bitta "Generatsiya" tugmasi** bilan butun komiks
(barcha kadrlar rasmi + gap pufakchalari) tayyor bo'ladi. Ilova GitHub'da turadi va
GitHub Pages orqali bepul ochiladi.

Uchta AI xizmat bitta ilovada: biri limit/token tugasa, keyingisiga avtomatik o'tiladi —
shunda komiks baribir chiqadi.

## Maqsadlar

- Ssenariy: qo'lda yozish yoki AI bilan generatsiya (qisqa g'oyadan).
- AI ssenariyni kadrlarga ajratadi: har kadr uchun sahna tavsifi, qatnashgan personajlar,
  dialoglar (kim, nima deydi), ixtiyoriy hikoyachi matni.
- Personajlar: ism, tashqi ko'rinish tavsifi, ixtiyoriy namuna rasm (yuklash yoki
  AI bilan generatsiya qilib olish).
- Qo'shimchalar: uslub (manga, multfilm, komiks-amerikancha, qora-oq, akvarel va h.k.),
  joy/fon tavsiflari.
- Bitta tugma: barcha kadr rasmlarini generatsiya qiladi, pufakchalarni joylaydi.
- Tahrir: bitta kadrni qayta generatsiya qilish, kadr tavsifini o'zgartirish,
  pufakcha matnini/joyini/turini o'zgartirish (sudrab surish).
- Sahifa shabloni: bir sahifada 1/2/3/4/6 kadr; bir nechta sahifa.
- Eksport: har sahifa PNG; butun komiks PDF.
- Interfeys tili: o'zbekcha (lotin).

## Maqsad emas (non-goals)

- Server, ro'yxatdan o'tish, foydalanuvchi akkauntlari, bulutda saqlash.
- Qo'lda chizish vositalari (qalam/o'chirg'ich) — birinchi versiyada yo'q.
- Animatsiya, video.
- Bir nechta til interfeysi.

## Anti-maqsadlar (texnik ishlasa ham muvaffaqiyatsizlik hisoblanadi)

- API kalitlari brauzerdan tashqariga (GitHub repo, boshqa serverlar) chiqsa.
- AI rasm ichida buzilgan matn chizsa — matn har doim ilova tomonidan ustiga qo'yiladi.
- Bitta xizmat xato bersa butun generatsiya to'xtab qolsa.
- Generatsiya qilingan ish sahifa yangilanganda yo'qolsa.

## Cheklovlar

- Faqat statik fayllar (HTML/CSS/JS), build yo'q — GitHub Pages'da to'g'ridan-to'g'ri ishlaydi.
- Barcha API chaqiruvlari brauzerdan to'g'ridan-to'g'ri (CORS ruxsat beradigan endpointlar).
- Kalitlar `localStorage` da; loyihalar va rasmlar `IndexedDB` da (rasmlar katta bo'lgani uchun).

## Yondashuvlar

1. **Faqat bitta xizmat (Gemini).** Oddiy, lekin limit tugasa ish to'xtaydi.
2. **Foydalanuvchi qo'lda xizmat tanlaydi.** Moslashuvchan, lekin limit tugaganda
   qo'lda almashtirish kerak — bitta tugma g'oyasiga zid.
3. **Uchala xizmat + avtomatik zaxira (tanlangan).** Gemini → OpenAI → Pollinations
   navbati (foydalanuvchi o'zgartira oladi). Xato/limitda keyingisiga o'tadi.
   Pollinations bepul va kalitsiz — doim oxirgi zaxira.

Foydalanuvchi 3-yondashuvni tanladi.

## Foydalanuvchi qaror qilgan qismlar

- Uchta xizmat: Google Gemini, OpenAI, Pollinations — hammasi bitta ilovada.
- Avtomatik zaxira: limit/xato bo'lsa keyingi xizmatga o'tish; navbat sozlanadi.
- Har kadr qaysi xizmatda chizilgani ko'rsatiladi.
- Ssenariy generatsiyasi ham shu zaxira zanjiri orqali.
- Ilova GitHub'ga qo'yiladi, GitHub Pages'da ishlaydi.

## Claude qarorlari (foydalanuvchi e'tiroz bildirmadi)

- **Matnni AI chizmaydi:** rasm promptiga "matnsiz, pufakchasiz" deb qo'shiladi;
  pufakchalar va matn ilova tomonidan qatlam sifatida qo'yiladi.
- **Personaj bir xilligi:** Gemini va OpenAI ga personaj namuna rasmlari reference
  sifatida yuboriladi; Pollinations da har personaj uchun doimiy `seed` va
  batafsil tavsif ishlatiladi (bir xillik kafolatlanmaydi).
- Oddiy HTML/CSS/JS (ES modullar), framework va build yo'q.
- Ommaviy GitHub repo, `main` branchdan GitHub Pages.

- **Bitta tugma butun yo'lni bosadi:** ssenariy → kadrlarga ajratish → rasmlar →
  pufakchalar. Ajratilgan kadrlar loyihada saqlanadi va keyin ko'rinadi/tahrirlanadi
  (tavsif, dialog), alohida kadrni qayta generatsiya qilish mumkin. Ixtiyoriy
  "Avval kadrlarni ko'rib chiqish" belgisi: yoqilsa, tugma ajratishdan keyin to'xtaydi
  va "Rasmlarni chizish" tugmasi chiqadi.
- **Zaxira mantiqi:** 429 da bitta qisqa qayta urinish (Retry-After bo'lsa unga qarab,
  ko'pi bilan ~20 s). Yana xato bo'lsa xizmat shu ishga "tugagan" deb belgilanadi va
  **qolgan barcha kadrlar** keyingi xizmatga o'tadi (kadrma-kadr sakrash yo'q). Uslub
  bir xilligi uchun "Hammasini bitta xizmatda qayta chizish" tugmasi bor.
- **Xarajat ogohlantirishi:** generatsiyadan oldin oyna: nechta rasm chiziladi va
  pullik xizmat (OpenAI) ishlatilishi mumkinligi. "Pullik xizmatga o'tishdan oldin
  so'rash" sozlamasi (standart: yoqilgan).
- **Hamma xizmat ishlamasa:** chizilgan kadrlar saqlanib qoladi, chizilmaganlari
  aniq xato xabari bilan belgilanadi va keyin "Qolganlarini chizish" mumkin.
  Pollinations uchun ixtiyoriy token maydoni (agar anonim kirish cheklangan bo'lsa).
  "Doim bepul chiqadi" kafolat emas — README va sozlamalarda shu yoziladi.
- **Loyihalar:** bir nechta loyiha, bosh ekranda ro'yxat (yaratish, ochish, nusxa,
  o'chirish). Loyihani bitta `.json` faylga eksport/import (rasmlar ichida base64) —
  brauzer tozalanganda zaxira.
- **Sahifa shabloni:** har sahifa uchun alohida tanlanadi (standart: butun komiks
  uchun bitta). Rasm kadr shakliga yaqin o'lchamda so'raladi (xizmat qo'llagan
  eng yaqin nisbat); shablon o'zgarsa rasm qayta generatsiyasiz kadrga
  `object-fit: cover` bilan sig'diriladi, kerak bo'lsa foydalanuvchi o'zi qayta chizadi.
- **Til:** ssenariy va dialoglar foydalanuvchi yozgan tilda; AI generatsiyada
  standart — o'zbekcha (lotin), sozlamada o'zgartiriladi. Rasm promptlari ichkarida
  inglizchaga o'giriladi (rasm modellari inglizchani yaxshiroq tushunadi).

## Xizmatlar bo'yicha ma'lumot (builder tekshirishi kerak)

| Xizmat | Matn (ssenariy) | Rasm | Reference rasm | Kalit |
|---|---|---|---|---|
| Gemini | Gemini flash matn modeli | Gemini rasm modeli ("Nano Banana") | ha | Google AI Studio |
| OpenAI | GPT matn modeli | gpt-image modeli (`images/edits` reference bilan) | ha | platform.openai.com |
| Pollinations | text.pollinations.ai | image.pollinations.ai (seed) | yo'q | kerak emas |

Aniq model nomlari va endpointlar qurish vaqtidagi hujjatlardan olinadi; model nomlari
sozlamalarda o'zgartiriladigan bo'lsin (eskirib qolsa ham ilova ishlashi uchun).

Zaxiraga o'tish sabablari: 429 (limit), 401/403 (kalit yo'q/noto'g'ri), 5xx, tarmoq
xatosi, timeout, xavfsizlik filtri tufayli rad etish. Kalit kiritilmagan xizmat
navbatda o'tkazib yuboriladi.

## Ekranlar (taxminiy)

```
[Ssenariy] [Personajlar] [Uslub va joylar] [Komiks] [Sozlamalar]

Ssenariy:   g'oya maydoni + "AI bilan yozish" | katta matn maydoni | kadr soni
Personajlar: kartalar (ism, tavsif, namuna rasm, "rasm yaratish")
Komiks:     [ GENERATSIYA ] tugmasi, progress (3/8 kadr...),
            sahifalar to'ri, har kadrda: xizmat belgisi, "qayta", "tahrir"
Sozlamalar: kalitlar, xizmatlar navbati (yuqoriga/pastga), model nomlari
```

## Builderga qoldirilganlar

- Fayl tuzilishi, kod arxitekturasi, dizayn/ranglar.
- Pufakcha shakllari va avtomatik joylashuv algoritmi.
- PDF eksport usuli (masalan, jsPDF CDN orqali).
- Parallel generatsiya soni va timeout qiymatlari.
- Testlash usuli.
