# Pawtential - Adoption Appeal & Fundraiser Studio

A zero-cost, client-side demo built for **PetFinder.my - AI Fur Good** (Kaggle Research Hackathon).

**Live demo:** https://jcll520.github.io/pawtential/

Pawtential turns a rescue pet's profile into:

1. **Adoption appeal score** - a 0-100 percentile from a compact in-browser ML model, plus a predicted AdoptionSpeed band.
2. **Model-based what-if suggestions** - each edit is re-scored by the same model; the UI only shows edits that raise the score and reminds users to apply only true changes.
3. **A ready-to-share fundraiser page** - story, appeal badge, goal/progress, donor wall, and a **simulated** donation checkout hook.

Everything runs in the browser after loading five static files. No server, no API keys, no paid inference, and no live PetFinder.my scraping.

## Model card

| Item | Value |
|---|---|
| Target | `AdoptionSpeed` 0 (fastest) - 4 (slowest), treated as an adoption-appeal proxy |
| Training data | PetFinder.my Adoption Prediction starter `train.csv` (14,993 profiles, 5,595 rescuers) |
| Validation | 5-fold `GroupKFold` grouped by `RescuerID`, `shuffle=True`, seed 42 |
| Features | 16 numeric profile/description-shape features + 157 one-hot categorical features |
| Model | LightGBM L2 regression, 400 trees, `num_leaves=31`, learning rate 0.05 |
| Decoding | 4 cut thresholds fitted on other folds' OOF scores: `1.52 / 2.05 / 2.52 / 2.90` |
| Linear baseline | TF-IDF + one-hot logistic regression (`class_weight=balanced`): QWK **0.252** |
| Compact model | Nested-threshold QWK **0.362**; shipped-threshold OOF QWK **0.365**; accuracy 0.349; macro-F1 0.297 |
| Fold QWK (shipped thresholds) | 0.388 / 0.325 / 0.373 / 0.382 / 0.363 |
| Browser export | `model.js`, 400 trees / 24,400 nodes, ~508 KB; JS vs Python max error ~5.5e-6 |

A 32-dimensional text SVD probe scored 0.336 QWK under the same folds, worse than the no-text compact model, so the shipped browser model uses profile metadata and description length/shape statistics only.

### Limitations & honest claims

- `AdoptionSpeed` is an **adoption-speed proxy**, not measured donation conversion. We do not claim real fundraising lift from the model score.
- Rare class 0 recall is low (~0.08).
- No pet images are used; description enters via length, word count and punctuation statistics, not deep semantic understanding.
- What-if lifts are observational model associations, not causal effects.
- Payments are simulated demo-only. No card data is collected and no real charge is made.
- Data comes from the provided Kaggle starter dataset; the live PetFinder.my site is never queried.

## Cost model

Static hosting on GitHub Pages free tier plus in-browser inference:

- Server/hosting: **RM 0/month** on the free public-repo tier.
- Inference: **RM 0 per 1,000 active users**; the model runs on the user's device and makes 0 API calls.
- No paid LLM/API, database, or image pipeline is required for this demo.

## Run locally

Open `index.html` directly in a browser, or serve the folder:

```bash
python -m http.server 8000
# open http://localhost:8000/
```

## Deploy to GitHub Pages

The repository is designed to be served from the `main` branch root.

```bash
# from competitions/petfinder_ai_fur_good/
python deploy_github_pages.py
```

The deploy script uses the locally stored GitHub credential via `git credential fill` (never written to disk or printed), pushes the static files, enables Pages, waits for the build, and verifies the public URL.

### Custom domain configuration (template only)

A real custom domain must be one you control. **Do not add an active `CNAME` for a domain you do not own**, because GitHub Pages will redirect the working `https://jcll520.github.io/pawtential/` URL to that domain.

Files and flags prepared for this:

- `CNAME.example` - template; the deploy script does not copy it as `CNAME` unless a custom domain is supplied.
- `python deploy_github_pages.py --custom-domain pawtential.example.com --dry-run` - validates the domain and shows what would be staged (no push, no Pages changes).
- `python deploy_github_pages.py --custom-domain <your-domain>` - writes `CNAME`, pushes, updates the GitHub Pages custom domain, and verifies `https://<your-domain>/`.

DNS setup (at your domain registrar):

- **Subdomain** (recommended), e.g. `pawtential.example.com`: add a `CNAME` record pointing to `jcll520.github.io`.
- **Apex domain**, e.g. `example.com`: add GitHub Pages `A` records to `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`; optionally add a `CNAME` for `www` to `jcll520.github.io`.
- Wait for DNS propagation, then GitHub Pages provisions HTTPS automatically (Let's Encrypt). Keep the previous `jcll520.github.io` URL until DNS and HTTPS are verified.

## Repository layout

```text
index.html        Page shell, form, score card, fundraiser preview
styles.css        Responsive styling
model.js          Exported compact tree model + category maps + CV summary
inference.js      Pure JS feature builder, tree traversal, appeal percentile, what-if engine
app.js            Form binding, UI rendering, simulated donation modal, copy summary
CNAME.example     Placeholder custom-domain file (inactive)
LICENSE           MIT license
```

## License

MIT - see [LICENSE](LICENSE).
