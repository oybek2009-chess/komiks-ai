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

1. **Komiks server** — Cloudflare Worker (`worker/`). Gemini kaliti serverda yashirin saqlanadi, brauzerga hech qachon tushmaydi. Rasmlar: Gemini → Cloudflare Workers AI (bepul kunlik limit) → Pollinations.
2. **Gemini** — o'z kalitingiz bilan (Sozlamalar).
3. **OpenAI** — o'z kalitingiz bilan, pullik (har safar so'raladi).
4. **Puter** — "foydalanuvchi to'laydi": bepul limit tugaganda, roziligingiz bilan, o'z bepul Puter hisobingiz orqali chiziladi.
5. **Pollinations** — zaxira.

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
```

Server faqat `ALLOWED_ORIGINS` dagi saytlardan keladigan brauzer so'rovlariga javob beradi, faqat `gemini-*flash*` modellarini o'tkazadi, IP bo'yicha so'rovlar sonini cheklaydi (10 daqiqada 60 ta). Kalitingiz uchun Google Cloud'da xarajat limiti qo'yib qo'yish tavsiya etiladi.
