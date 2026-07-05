# Website / App Kaise Chalayein? 📘

Is file me saaf saaf likha hai ke aap ye Attendance system kaise chala aur kisi (teacher/dost/school) ko de sakte hain.

Ab **teen** tareeqe hain. Sab se aasan pehle likha hai.

---

## ⭐ Tareeqa 1 — Desktop App (Download karke chalao) — NEW

Ab ye ek asli **desktop app** ban gaya hai. Bilkul normal software ki tarah double-click karke khulta hai. **Koi Node.js install nahi karna**, koi command nahi likhni.

### Mac (Apple computer) par:
1. File **`Attendance System-1.0.0-arm64.dmg`** ko double-click karo.
2. **Attendance System** icon ko **Applications** folder me drag karo.
3. Applications me se app kholo.
4. Pehli dafa agar Mac kahe *"unidentified developer"* — to app par **right-click → Open → Open** dabao. (App safe hai, bas signed nahi hai.)

### Windows (PC) par:
1. GitHub project me **Actions** tab kholo.
2. "Build desktop apps" ki latest run me se **`attendance-windows`** ZIP download karo.
3. ZIP se `.exe` nikaal kar install karo.
4. Agar "Windows protected your PC" aaye → **More info → Run anyway** dabao. (Safe hai.)

> Windows `.exe` banane ke liye: GitHub par ek tag `v1.0.0` push karo, ya Actions tab me **Run workflow** dabao. App khud ban jayega.

**Faida:** Bilkul software ki tarah, offline chalti hai, kuch install nahi karna.

---

## 🌐 Tareeqa 2 — Online Link (Website ki tarah)

Website ko **Render** (free hosting) par upload karte hain, aur aap sirf ek **link** dete hain (jaise `https://attendance-app.onrender.com`). Jise dena hai wo bas link kholega — kuch install nahi karega.

> Ye best hai agar aap chahte hain ke sab ka data **ek hi jagah** rahe aur mobile par bhi chale.

---

## 💻 Tareeqa 3 — Code File De Kar

Aap project folder (code) doge aur dusra banda apne computer par chalayega. Us ke computer par **Node.js** (https://nodejs.org) hona chahiye.

```bash
cd attendance-system
npm install     # sirf pehli dafa
npm start
```

Phir browser me kholo: **http://localhost:3000**

---

## 👩‍🏫 App Kaise Use Karein (pehli dafa)

1. **Create account** — username aur password banao.
2. Login page par jao → **usi username/password se login** karo.
3. **Students register karo** — apni class aur har student (registration number + naam) add karo. Ye save ho jayega.
4. **Take Attendance** — class aur date choose karo, har student ko **Present / Absent / Leave** mark karo, phir **Save**.
5. **Student Lookup** — registration number likho → us student ka pura record aur attendance % dikh jayega.
6. **Reports** — har student ka present percentage; **Download summary / Download records** se data CSV (Excel) me save karo.
7. Agli dafa app kholo to sab saved students khud aa jayenge.

---

## 📂 Data Kahan Save Hota Hai?

- **Desktop app:** data aap ke computer par app ke user-data folder me safe rehta hai (file ka naam `attendance.db`). App band karne par bhi rehta hai.
- **Date ke hisaab se** sab attendance records isi me save rehte hain.
- **Download** button se jab chahe backup CSV file bana lo.

> ⚠️ Note: Desktop app aur code-file tareeqe me data **usi computer** par hota hai. Agar sab ka data ek jagah chahiye to **Tareeqa 2 (online link)** best hai.

---

## 🤔 Kaun Sa Choose Karun?

| Aap ka maqsad | Best tareeqa |
|---|---|
| Software ki tarah download karke chalana | **Tareeqa 1 — Desktop App** |
| Sab ka data ek jagah + mobile par chale | **Tareeqa 2 — Online Link** |
| Sirf apne computer par test karna | Tareeqa 3 — Code |
