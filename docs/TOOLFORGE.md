# lexeme.toolforge.org — হালনাগাদ ও ডেটা

সাইট চলে Toolforge-এ, টুলের নাম `lexeme`। কোড GitHub-এ (`aishikrehman/Lexeme`, ব্রাঞ্চ `main`), ডেটা টুলের স্থায়ী ফোল্ডারে।

## কীভাবে চলে

- কোড: `~/www/js` — GitHub-এর `main`-এর git clone (অন্য কোনো ব্রাঞ্চ নেই)
- Node: `~/node` (Node 24; Toolforge-এর স্টক ইমেজে Node 20)
- চালু করে `~/start-lexeme.sh` (`webservice` ধরন `trixie`)

## আপডেট

নিয়ম: আগে GitHub-এ `main`-এ পুশ, তারপর Toolforge-এ (`ssh login.toolforge.org`, তারপর `become lexeme`):

```bash
cd ~/www/js && git pull --ff-only
```
```bash
toolforge webservice restart
```

ডেটার ফোল্ডারে এতে হাত পড়ে না।

## ডেটা কোথায় থাকে

`$TOOL_DATA_DIR/lexeme-data/` (অর্থাৎ `/data/project/lexeme/lexeme-data/`):

| ফাইল | কী |
|---|---|
| `lexeme.db` | বক্তা, সেটিংস, শব্দ-তালিকা, আপলোডের ইতিহাস, ফিডব্যাক, সাইটের সেটিংস |
| `sessions.json` | লগ ইন (রিস্টার্টেও সবাই লগ ইন থাকে) |
| `cache/` | শব্দ-সূচি (রিস্টার্টের পর অনুসন্ধান সঙ্গে সঙ্গে দ্রুত) |
| `backups/` | প্রতিদিনের কপি, শেষ ১৪ দিনের |
| `import/` | এখানে রাখা যেকোনো `.db` একবার মিলিয়ে নেওয়া হয় |

## আগের ডেটা

চালু হওয়ার সময় আগের জায়গাগুলোর ডাটাবেজ **মিলিয়ে নেয়** (কপি করে; পুরোনো ফাইল যেমন আছে থাকে):
`~/www/lexeme-data/lexeme.db`, `~/www/js/data/lexeme.db`, `~/data/lexeme.db`, আর `lexeme-data/import/`-এর সব `.db`।
নতুন ডাটাবেজে যা আছে তা-ই থাকে; পুরোনো থেকে শুধু যা নেই তা যোগ হয়। একই ফাইল দুবার মেলানো হয় না।

## গোপন সেটিংস

```bash
toolforge envvars list
```

লাগে: `OAUTH_CONSUMER_KEY`, `OAUTH_CONSUMER_SECRET`, `PUBLIC_URL` (= `https://lexeme.toolforge.org`)।
ঐচ্ছিক: `ADMIN_USERS` (কমা দিয়ে উইকিমিডিয়া নাম; `Aishik Rehman` এমনিতেই অ্যাডমিন), `STORE_DIR` (ডেটার ফোল্ডার নিজে ঠিক করতে)।

## যাচাই

- `https://lexeme.toolforge.org/auth/me` — `"missing": []`
- `/admin` → সারসংক্ষেপ: ডাটাবেজের পথ `…/lexeme-data/lexeme.db` আর অ্যাকাউন্ট/বক্তার সংখ্যা আগের মতো
- লগ: `kubectl logs deploy/lexeme` বা `/admin` → সার্ভার লগ
