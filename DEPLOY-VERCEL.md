# Deploy on Vercel & GitHub

## Push to GitHub

From your project folder (where `index.html`, `style1.css`, `style1.js` are):

```bash
git remote add origin https://github.com/Vaibkan/invoicefrontendupdated.git
git add index.html style1.css style1.js vercel.json
git commit -m "Frontend: Document OCR dashboard with Insights"
git push -u origin main
```

If the repo already has content and you're replacing it:

```bash
git remote add origin https://github.com/Vaibkan/invoicefrontendupdated.git
git add index.html style1.css style1.js vercel.json DEPLOY-VERCEL.md
git commit -m "Frontend: Document OCR dashboard with Insights"
git branch -M main
git push -u origin main --force
```

Use `--force` only if you intend to overwrite the existing repo.

---

## Vercel

1. In [Vercel](https://vercel.com), import the repo: **Add New** → **Project** → **Import** `Vaibkan/invoicefrontendupdated`.
2. **Framework Preset:** Other (no build).
3. **Root Directory:** leave blank.
4. Deploy. Vercel will serve `index.html` at the root.

Your site will be at `https://your-project.vercel.app`.

---

## CORS (so Load Analytics / Login work from Vercel)

The app runs on a Vercel URL (e.g. `https://invoicefrontendupdated.vercel.app`). It calls your AWS APIs; the browser treats that as cross-origin.

**Enable CORS on API Gateway** for your APIs (upload, results, login, signup):

- **Access-Control-Allow-Origin:** set to `*` or your Vercel URL, e.g.  
  `https://invoicefrontendupdated.vercel.app`
- **Access-Control-Allow-Headers:** include `Content-Type`

Without this, "Load Analytics" and login may be blocked by the browser. See `FIX-CORS-FOR-S3.md` for step-by-step (same idea; use your Vercel origin instead of S3).
