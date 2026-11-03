# lexeme.toolforge.org — হালনাগাদ ও ডেটা

সাইট চলে Toolforge-এ, টুলের নাম `lexeme`। কোড GitHub-এ (`aishikrehman/Lexeme`), ডেটা টুলের স্থায়ী ফোল্ডারে।

## ডেটা কোথায় থাকে

`$TOOL_DATA_DIR/lexeme-data/` (অর্থাৎ `/data/project/lexeme/lexeme-data/`):

| ফাইল | কী |
|---|---|
| `lexeme.db` | বক্তা, সেটিংস, শব্দ-তালিকা, আপলোডের ইতিহাস, ফিডব্যাক, সাইটের সেটিংস |
| `sessions.json` | লগ ইন (রিস্টার্টেও সবাই লগ ইন থাকে) |
| `cache/` | শব্দ-সূচি (রিস্টার্টের পর অনুসন্ধান সঙ্গে সঙ্গে দ্রুত) |
| `backups/` | প্রতিদিনের কপি, শেষ ১৪ দিনের |
| `import/` | এখানে রাখা যেকোনো `.db` একবার মিলিয়ে নেওয়া হয় |

কোড আপডেটে এই ফোল্ডারে হাত পড়ে না।

## আগের ডেটা নতুন ডাটাবেজে

নতুন সংস্করণ প্রথম চালু হলে আগের জায়গাগুলোর ডাটাবেজ **মিলিয়ে নেয়** (কপি করে; পুরোনো ফাইল যেমন আছে থাকে, কিছু মোছে না):
`~/www/lexeme-data/lexeme.db`, `~/www/js/data/lexeme.db`, `~/data/lexeme.db`, আর `lexeme-data/import/`-এর সব `.db`।
নতুন ডাটাবেজে যা আছে তা-ই থাকে; পুরোনো থেকে শুধু যা নেই তা যোগ হয়। একই ফাইল দুবার মেলানো হয় না।

**আগের সংস্করণ build service-এ চললে** তার ডেটা ছিল কন্টেইনারের ভেতরে, যা নতুন build চালু হলেই মুছে যায়। তাই **আপডেটের আগে** একবার বের করে নিন (bastion-এ, `become lexeme`-এর পর):

```bash
kubectl get pods
```
```bash
mkdir -p ~/lexeme-data/import && kubectl cp <pod-এর-নাম>:/workspace/data/lexeme.db ~/lexeme-data/import/before-update.db
```

(ফাইলটা `/workspace/data/` বা `/lexeme-data/`-এ থাকতে পারে; `kubectl exec <pod> -- ls /workspace/data /lexeme-data` দিয়ে দেখুন।) এরপর আপডেট করলে নতুন সংস্করণ এটা নিজে মিলিয়ে নেবে।

## আপডেট

```bash
toolforge build start https://github.com/aishikrehman/Lexeme
```
```bash
toolforge webservice buildservice restart --mount=all
```

`--mount=all` ছাড়া টুলের স্থায়ী ফোল্ডার পাওয়া যায় না — তখন ডেটা কন্টেইনারে থেকে রিস্টার্টে হারাবে।
প্রথমবার চালু করতে `restart`-এর বদলে `start`।

## গোপন সেটিংস

```bash
toolforge envvars list
```

লাগে: `OAUTH_CONSUMER_KEY`, `OAUTH_CONSUMER_SECRET`, `PUBLIC_URL` (= `https://lexeme.toolforge.org`)।
ঐচ্ছিক: `ADMIN_USERS` (কমা দিয়ে উইকিমিডিয়া নাম; `Aishik Rehman` এমনিতেই অ্যাডমিন), `STORE_DIR` (ডেটার ফোল্ডার নিজে ঠিক করতে)।

## যাচাই

- `https://lexeme.toolforge.org/auth/me` — `"missing": []`
- `/admin` → সারসংক্ষেপ: ডাটাবেজের পথ `…/lexeme-data/lexeme.db` আর অ্যাকাউন্ট/বক্তার সংখ্যা আগের মতো
- লগ: `toolforge webservice logs` বা `/admin` → সার্ভার লগ (“merged old database …” লাইন দেখাবে কোনটা মেলানো হলো)
