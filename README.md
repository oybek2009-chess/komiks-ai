# Komiks AI

Komiksni bir tugma bilan yaratadigan veb-ilova. Ssenariy yozasiz (yoki AI yozib beradi), personajlar va uslubni qo'shasiz, **Generatsiya** tugmasini bosasiz: AI sahnalarni chizadi, ilova pufakchalarni joylashtiradi.

**Sayt:** https://oybek2009-chess.github.io/komiks-ai/

## Imkoniyatlar

- Ssenariyni o'zingiz yozish yoki g'oyadan AI bilan yaratish
- Personajlar: ism, tavsif, rasm (yuklash yoki AI bilan yaratish), barqaror ko'rinish uchun seed
- Uslub va joylar
- Sahifa shablonlari: 1, 2, 3, 4 yoki 6 panel
- Pufakchalarni sudrab ko'chirish va matnini tahrirlash
- Bitta panelni qayta chizish, faqat qolganlarini chizish
- Eksport: PNG (har bir sahifa), PDF, loyiha `.json` (import ham bor)
- Hamma narsa brauzeringizda saqlanadi (IndexedDB)

## AI xizmatlari

Ilova xizmatlarni navbat bilan sinaydi; biri tugasa yoki limitga yetsa, keyingisiga o'tadi:

1. **Komiks server** — Cloudflare Worker (`worker/`). Gemini kaliti serverda yashirin saqlanadi, brauzerga hech qachon tushmaydi. Matn: Gemini → Cloudflare Workers AI (Llama 3.3 70B) → Pollinations. Rasmlar: Gemini → Cloudflare Workers AI (bepul kunlik limit) → Together AI (kalit qo'yilgan bo'lsa) → Pollinations.
2. **Gemini** — o'z kalitingiz bilan (Sozlamalar).
3. **OpenAI** — o'z kalitingiz bilan, pullik (har safar so'raladi).
4. **Pollinations (bepul, kalitsiz)** — brauzerdan to'g'ridan-to'g'ri, kalitsiz; rasmlarda kichik "pollinations.ai" belgisi bo'ladi.
5. **AI Horde (bepul, navbat)** — ko'ngillilar tarmog'i, anonim; sekin, lekin cheklanmagan.
6. **Puter** — "foydalanuvchi to'laydi": faqat yuqoridagi barcha bepul yo'llar limiti tugaganda, roziligingiz bilan, o'z bepul Puter hisobingiz orqali chiziladi.
7. **Pollinations** — zaxira (token bilan).

### Bepul yo'llar

| Yo'l | Nima uchun | Limit |
|---|---|---|
| Cloudflare Workers AI `/cf/image` (FLUX.1 schnell) | rasm | kuniga ~10 000 neyron (taxminan 100–175 rasm), hamma uchun umumiy |
| Cloudflare Workers AI `/cf/text` (Llama 3.3 70B fp8-fast) | matn | o'sha kunlik neyron limiti |
| Together AI `/together/image` (FLUX.1 schnell Free) | rasm | daqiqasiga 10 ta rasm; faqat serverga `TOGETHER_API_KEY` qo'yilganda |
| Pollinations (bepul, kalitsiz) | rasm, matn | 15 soniyada 1 rasm, 45 soniyada 1 javob (IP bo'yicha); rasmda kichik belgi |
| AI Horde (bepul, navbat) | rasm | cheksiz, lekin navbat: bir rasm ~20 soniyadan bir necha daqiqagacha (6 daqiqadan keyin bekor qilinadi) |
| Puter | rasm, matn | sizning bepul Puter hisobingiz limiti |
| Komiks server (umumiy) | hammasi | IP bo'yicha 10 daqiqada 60 ta so'rov |

Sozlamalarda (Provayderlar tartibi) har bir yo'lni o'chirib qo'yish mumkin.

**Puter haqida (uchinchi tomon skripti).** `https://js.puter.com/v2/` skripti sahifaga faqat siz "Puter bilan davom etish" tugmasini bosganingizdan keyin (yoki Sozlamalarda Puter'ga ulanishda) qo'shiladi, har tashrifda emas. Skript sahifa ichida ishlaydi va nazariy jihatdan shu sahifaning localStorage'idagi ma'lumotlarni (jumladan Sozlamalardagi API kalitlarini) o'qiy oladi — shuning uchun u oldindan yuklanmaydi va Sozlamalarda o'chirib qo'yilishi mumkin. Puter'ga faqat rasm tavsifi (prompt) yuboriladi; bizning kalitlarimiz va server manzili hech qachon yuborilmaydi.

Sozlamalarda kiritilgan kalitlar faqat sizning brauzeringizda (localStorage) saqlanadi va eksport fayllariga qo'shilmaydi.

## Ishga tushirish (lokal)

```bash
node serve.mjs        # http://127.0.0.1:5173
npm test              # testlar (Node 20+)
```

Build kerak emas: oddiy HTML, CSS va ES modullar.

## Server (Cloudflare Worker)

```bash
cd worker
npx wrangler@4 deploy
npx wrangler@4 secret put GEMINI_API_KEY        # Google AI Studio kaliti
npx wrangler@4 secret put POLLINATIONS_TOKEN    # ixtiyoriy, enter.pollinations.ai
npx wrangler@4 secret put TOGETHER_API_KEY      # ixtiyoriy, api.together.ai (bepul FLUX.1 schnell)
```

Server faqat `ALLOWED_ORIGINS` dagi saytlardan keladigan brauzer so'rovlariga javob beradi, faqat `gemini-*flash*` modellarini o'tkazadi, IP bo'yicha so'rovlar sonini cheklaydi (10 daqiqada 60 ta). Kalitingiz uchun Google Cloud'da xarajat limiti qo'yib qo'yish tavsiya etiladi.
