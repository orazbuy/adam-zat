# Адам Зат — Деплой нұсқаулығы

## Қажетті нәрселер (бәрі тегін):
1. GitHub аккаунты — github.com
2. Railway аккаунты — railway.app
3. MongoDB Atlas аккаунты — mongodb.com/cloud/atlas

---

## 1-қадам: MongoDB Atlas (деректер базасы)

1. mongodb.com/cloud/atlas сайтына кір
2. "Try Free" → тіркел
3. "Build a Database" → **M0 Free** таңда
4. Region: **AWS / Frankfurt** (жақын)
5. Cluster Name: `adamzat`
6. "Create" басқан соң:
   - **Username**: `adamzat`
   - **Password**: өз паролін жаз (есте сақта!)
   - "Create User"
7. "Add My Current IP" → "Finish and Close"
8. Cluster жасалған соң → **Connect** → **Drivers**
9. Connection string көшір, мысалы:
   ```
   mongodb+srv://adamzat:<password>@cluster0.xxxxx.mongodb.net/adamzat
   ```
   `<password>` орнына өз паролін қой

---

## 2-қадам: GitHub-қа жүктеу

1. github.com → "New repository"
2. Name: `adam-zat`, Public, "Create repository"
3. Компьютерде terminal/cmd ашып, adam-zat папкасына кір:
   ```bash
   cd adam-zat
   git init
   git add .
   git commit -m "initial commit"
   git remote add origin https://github.com/СЕНІҢ_ЛОГИНІҢ/adam-zat.git
   git push -u origin main
   ```

---

## 3-қадам: Railway деплой

1. railway.app → "Login with GitHub"
2. "New Project" → "Deploy from GitHub repo"
3. `adam-zat` репозиторийін таңда
4. "Deploy Now" басқаннан кейін → **Variables** қойындысына кір
5. Мына environment variables қос:

   | KEY | VALUE |
   |-----|-------|
   | `MONGO_URI` | mongodb+srv://... (2-қадамдағы link) |
   | `JWT_SECRET` | кез-келген ұзын кездейсоқ жол, мысалы: `mySecretKey2024xyzABC` |
   | `PORT` | `3000` |

6. Railway өзі қайта деплой жасайды
7. "Settings" → "Domains" → **Generate Domain** басқан соң:
   ```
   https://adam-zat-production-xxxx.up.railway.app
   ```
   Осы линкті достарыңа жібер!

---

## Ойынды тексеру

1. Линкті браузерде аш
2. Тіркел, логин жаса
3. "Жаңа ойын жасау" → код шықты
4. Досыңа линк + код жібер
5. Ойнайсыңдар!

---

## Баллдар жүйесі

| Жағдай | Балл |
|--------|------|
| Тек сен ғана жазған (ешкім жазбаған) | **15 балл** |
| Уникальный жауап | **10 балл** |
| Басқа ойыншымен сәйкес келген | **5 балл** |
| Бос | **0 балл** |

---

## Проблема болса?

Railway логтарын тексер: **Deployments → View Logs**
