<div align="center">

<img src="https://oybek2009-chess.github.io/img/komiks-ai.webp" alt="Komiks AI skrinshoti" width="100%">

# 🎨 Komiks AI

**Komiksni bir tugma bilan yarating: ssenariy yozing, AI sahnalarni chizadi.**

[![Ochish](https://img.shields.io/badge/Ochish-oybek2009--chess.github.io%2Fkomiks--ai%2F-7c3aed?style=for-the-badge&logo=googlechrome&logoColor=white)](https://oybek2009-chess.github.io/komiks-ai/)
[![Portfolio](https://img.shields.io/badge/Portfolio-oybek2009--chess.github.io-4f46e5?style=for-the-badge&logo=github&logoColor=white)](https://oybek2009-chess.github.io/)
![HTML5](https://img.shields.io/badge/HTML5-E34F26?style=flat-square&logo=html5&logoColor=white) ![CSS3](https://img.shields.io/badge/CSS3-1572B6?style=flat-square&logo=css3&logoColor=white) ![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=flat-square&logo=javascript&logoColor=black) ![Cloudflare Workers](https://img.shields.io/badge/Cloudflare_Workers-F38020?style=flat-square&logo=cloudflare&logoColor=white) ![Gemini](https://img.shields.io/badge/Gemini-8E75B2?style=flat-square&logo=googlegemini&logoColor=white) ![Litsenziya](https://img.shields.io/badge/litsenziya-himoyalangan-64748b?style=flat-square)

</div>

## ✨ Imkoniyatlar
- **Ssenariy:** o'zingiz yozasiz yoki g'oyadan AI yaratadi.
- **Personajlar:** ism, tavsif, rasm (yuklash yoki AI bilan yaratish) va barqaror ko'rinish uchun seed.
- **Uslub va joylar** tanlash.
- **Sahifa shablonlari:** 1, 2, 3, 4 yoki 6 panel.
- **Generatsiya:** AI sahnalarni chizadi, ilova pufakchalarni joylashtiradi.
- **Pufakchalar:** sudrab ko'chirish va matnini tahrirlash.
- **Qayta chizish:** bitta panelni yoki faqat qolganlarini chizish.
- **Eksport:** PNG (har bir sahifa), PDF va loyiha `.json` (import ham bor).
- **Maxfiylik:** hamma narsa brauzeringizda (IndexedDB) saqlanadi.

## 🛠️ Texnologiyalar
- Build kerak emas: oddiy HTML, CSS va ES modullar.
- Server: **Cloudflare Worker** (`worker/`); matn va rasm uchun Gemini, Cloudflare Workers AI (FLUX.1 schnell, Llama 3.3 70B), Together AI va Pollinations navbat bilan ishlatiladi.
- Boshqa yo'llar: o'z Gemini yoki OpenAI kalitingiz, AI Horde, Puter.

## 🚀 Ishga tushirish
Saytni oching: **[oybek2009-chess.github.io/komiks-ai](https://oybek2009-chess.github.io/komiks-ai/)**.

Mahalliy ishga tushirish:

```bash
node serve.mjs        # http://127.0.0.1:5173
npm test              # testlar (Node 20+)
```

<details>
<summary>AI xizmatlari va bepul yo'llar</summary>

Ilova xizmatlarni navbat bilan sinaydi; biri tugasa yoki limitga yetsa, keyingisiga o'tadi:

1. **Komiks server** — Cloudflare Worker (`worker/`). Gemini kaliti serverda yashirin saqlanadi, brauzerga hech qachon tushmaydi. Matn: Gemini → Cloudflare Workers AI (Llama 3.3 70B) → Pollinations. Rasmlar: Gemini → Cloudflare Workers AI (bepul kunlik limit) → Together AI (kalit qo'yilgan bo'lsa) → Pollinations.
2. **Gemini** — o'z kalitingiz bilan (Sozlamalar).
3. **OpenAI** — o'z kalitingiz bilan, pullik (har safar so'raladi).
4. **Pollinations (bepul, kalitsiz)** — brauzerdan to'g'ridan-to'g'ri; rasmlarda kichik "pollinations.ai" belgisi bo'ladi.
5. **AI Horde (bepul, navbat)** — ko'ngillilar tarmog'i, anonim; sekin, lekin cheklanmagan.
6. **Puter** — "foydalanuvchi to'laydi": yuqoridagi barcha bepul yo'llar limiti tugagandagina, roziligingiz bilan, o'z bepul Puter hisobingiz orqali chiziladi.
7. **Pollinations** — zaxira (token bilan).

| Yo'l | Nima uchun | Limit |
|---|---|---|
| Cloudflare Workers AI `/cf/image` (FLUX.1 schnell) | rasm | kuniga ~10 000 neyron (taxminan 100–175 rasm), hamma uchun umumiy |
| Cloudflare Workers AI `/cf/text` (Llama 3.3 70B fp8-fast) | matn | o'sha kunlik neyron limiti |
| Together AI `/together/image` (FLUX.1 schnell Free) | rasm | daqiqasiga 10 ta rasm; serverga `TOGETHER_API_KEY` qo'yilganda |
| Pollinations (bepul, kalitsiz) | rasm, matn | 15 soniyada 1 rasm, 45 soniyada 1 javob (IP bo'yicha) |
| AI Horde (bepul, navbat) | rasm | cheksiz, lekin navbat: ~20 soniyadan bir necha daqiqagacha (6 daqiqadan keyin bekor qilinadi) |
| Puter | rasm, matn | sizning bepul Puter hisobingiz limiti |
| Komiks server (umumiy) | hammasi | IP bo'yicha 10 daqiqada 60 ta so'rov |

Sozlamalarda (Provayderlar tartibi) har bir yo'lni o'chirib qo'yish mumkin.

**Puter haqida (uchinchi tomon skripti).** `https://js.puter.com/v2/` skripti faqat "Puter bilan davom etish" tugmasini bosganingizdan keyin (yoki Sozlamalarda Puter'ga ulanishda) qo'shiladi. U sahifa ichida ishlagani uchun nazariy jihatdan localStorage'dagi ma'lumotlarni (jumladan API kalitlarini) o'qiy oladi, shuning uchun oldindan yuklanmaydi. Puter'ga faqat rasm tavsifi (prompt) yuboriladi.

Sozlamalarda kiritilgan kalitlar faqat brauzeringizda (localStorage) saqlanadi va eksport fayllariga qo'shilmaydi.
</details>

<details>
<summary>Server (Cloudflare Worker) o'rnatish</summary>

```bash
cd worker
npx wrangler@4 deploy
npx wrangler@4 secret put GEMINI_API_KEY        # Google AI Studio kaliti
npx wrangler@4 secret put POLLINATIONS_TOKEN    # ixtiyoriy, enter.pollinations.ai
npx wrangler@4 secret put TOGETHER_API_KEY      # ixtiyoriy, api.together.ai (bepul FLUX.1 schnell)
```

Server faqat `ALLOWED_ORIGINS` dagi saytlardan keladigan brauzer so'rovlariga javob beradi, faqat `gemini-*flash*` modellarini o'tkazadi va IP bo'yicha so'rovlar sonini cheklaydi (10 daqiqada 60 ta). Kalitingiz uchun Google Cloud'da xarajat limiti qo'yib qo'yish tavsiya etiladi.
</details>

## 📄 Litsenziya
© 2026 Oybek. Barcha huquqlar himoyalangan. Saytdan bepul foydalanish mumkin; kodni nusxalash, o'zgartirish yoki tarqatish uchun muallif ruxsati kerak. Batafsil: [LICENSE](LICENSE)

Uchinchi tomon xizmatlari (Cloudflare Workers AI — FLUX.1 schnell va Llama 3.3 70B, Gemini, Together AI, Pollinations, AI Horde, Puter) o'z shartlari bo'yicha ishlaydi.

---

<div align="center">
<sub>Muallif: <b>Oybek</b> · <a href="https://t.me/x3_stone">Telegram @x3_stone</a> · <a href="https://oybek2009-chess.github.io/">Portfolio</a></sub>
</div>
