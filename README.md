# 🏆 Tournament Registration Bot

A Discord bot with a **button → modal → photo upload** registration flow. Teams must have exactly **4 players** and can upload a logo image directly in Discord.

---

## ✨ Features

| Feature | Description |
|---|---|
| 📋 `/setup` | Posts the registration panel in any channel |
| 📝 Modal (step 1) | Team name + 4 individual player fields |
| 📸 Photo upload (step 2) | Members upload their logo as an image — no URL needed |
| ⏭️ Skip Logo button | Optional — register without a logo |
| ✅ Public confirmation embed | Shows team name, roster, and logo thumbnail |
| 📊 `/registrations` | Admins see all teams with timestamps |
| 🏅 `/my-team` | Members view their own registration |
| 🗑️ `/remove-team` | Admins remove a team by name |
| 🔒 Duplicate protection | Prevents double registration by user AND team name |
| ⏳ 5-min timeout | Pending logo uploads expire automatically |

---

## 🚀 Setup Guide

### 1. Create a Discord Bot

1. Go to https://discord.com/developers/applications
2. Click **New Application** → name it
3. Go to **Bot** → click **Reset Token** → copy your token
4. Enable these **Privileged Gateway Intents**:
   - MESSAGE CONTENT INTENT (required for photo upload detection)
5. Go to **OAuth2 > URL Generator**:
   - Scopes: `bot`, `applications.commands`
   - Bot Permissions: `Send Messages`, `Embed Links`, `Manage Messages`, `Read Message History`
6. Open the generated URL to invite the bot to your server

---

### 2. Run Locally

```bash
npm install
cp .env.example .env
# Paste your bot token inside .env
npm start
```

---

## ☁️ Hosting 24/7 on Railway (Free)

1. Create a free account at https://railway.app
2. Push your code to GitHub:
   ```bash
   git init && git add . && git commit -m "init"
   git remote add origin https://github.com/YOUR_NAME/tournament-bot.git
   git push -u origin main
   ```
3. In Railway: **New Project → Deploy from GitHub repo** → select your repo
4. Go to **Variables** → add `BOT_TOKEN` = your token
5. Done! Railway keeps it online 24/7 and auto-restarts on crashes.

Railway gives $5 free credit/month — more than enough for a Discord bot.

---

## 🔄 Registration Flow

```
Click "Register Your Team"
      ↓
  Modal (step 1/2):
  Team Name, Player 1, Player 2, Player 3, Player 4
      ↓
Bot: "Upload your team logo!" + [Skip Logo] button
      ↓
Member uploads an image in the channel
      ↓
Public confirmation embed with logo thumbnail ✅
```

---

## ⚙️ Commands

| Command | Who | Description |
|---|---|---|
| `/setup` | Admins | Post the registration panel |
| `/registrations` | Admins | List all teams |
| `/remove-team [name]` | Admins | Remove a team |
| `/my-team` | Everyone | View your registration |
