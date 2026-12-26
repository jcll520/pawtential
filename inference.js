/* Client-side inference for the compact PetFinder appeal model.
 * Pure JS, no network, no external dependencies. Works in browser and Node.
 */
(function (root) {
  "use strict";

  const EMPTY_NAMES = new Set(["", "no name yet", "noname", "no name"]);
  const BUCKETS = [
    { label: "Very high appeal", short: "AdoptionSpeed 0", tone: "best" },
    { label: "Strong appeal", short: "AdoptionSpeed 1", tone: "good" },
    { label: "Moderate appeal", short: "AdoptionSpeed 2", tone: "mid" },
    { label: "Needs a boost", short: "AdoptionSpeed 3", tone: "low" },
    { label: "Needs visibility", short: "AdoptionSpeed 4", tone: "worst" }
  ];

  function asString(v) {
    return v === null || v === undefined ? "" : String(v);
  }

  function asNumber(v, fallback) {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }

  function buildRaw(input) {
    const desc = asString(input.Description);
    const name = asString(input.Name);
    const nameNorm = name.trim().toLowerCase();
    const descLen = Array.from(desc).length;
    const descWords = desc.trim() === "" ? 0 : desc.trim().split(/\s+/).length;
    const c1 = asNumber(input.Color1, 0);
    const c2 = asNumber(input.Color2, 0);
    const c3 = asNumber(input.Color3, 0);
    const fee = asNumber(input.Fee, NaN);
    const video = asNumber(input.VideoAmt, NaN);
    const breed2 = asNumber(input.Breed2, NaN);
    return {
      Age: asNumber(input.Age, NaN),
      Quantity: asNumber(input.Quantity, NaN),
      Fee: fee,
      VideoAmt: video,
      PhotoAmt: asNumber(input.PhotoAmt, NaN),
      desc_len: descLen,
      desc_words: descWords,
      desc_excl: (desc.match(/!/g) || []).length,
      desc_quest: (desc.match(/\?/g) || []).length,
      desc_digits: (desc.match(/[0-9]/g) || []).length,
      name_len: Array.from(name).length,
      has_name: EMPTY_NAMES.has(nameNorm) ? 0 : 1,
      color_count: (c1 > 0 ? 1 : 0) + (c2 > 0 ? 1 : 0) + (c3 > 0 ? 1 : 0),
      has_video: Number.isFinite(video) && video > 0 ? 1 : 0,
      is_free: Number.isFinite(fee) && fee === 0 ? 1 : 0,
      breed_pure: Number.isFinite(breed2) && breed2 === 0 ? 1 : 0
    };
  }

  function featureVector(input, model) {
    const raw = buildRaw(input);
    const vec = new Float64Array(model.n_features);
    const medians = model.numeric_medians;
    for (let i = 0; i < model.numeric_cols.length; i++) {
      const col = model.numeric_cols[i];
      const v = Number.isFinite(raw[col]) ? raw[col] : medians[i];
      vec[i] = v;
    }
    for (let i = 0; i < model.cat_cols.length; i++) {
      const col = model.cat_cols[i];
      const spec = model.cat_maps[col];
      const value = asString(input[col]);
      const map = spec.map;
      if (Object.prototype.hasOwnProperty.call(map, value)) {
        vec[map[value]] = 1;
      }
    }
    return { vec: vec, raw: raw };
  }

  function rawScore(vec, model) {
    let score = 0;
    const trees = model.trees;
    for (let t = 0; t < trees.length; t++) {
      const tr = trees[t];
      let i = 0;
      while (tr.f[i] !== -1) {
        i = vec[tr.f[i]] <= tr.t[i] ? tr.l[i] : tr.r[i];
      }
      score += tr.v[i];
    }
    return Math.min(4, Math.max(0, score));
  }

  function scoreToAppeal(score, model) {
    const qs = model.appeal_percentiles;
    if (!qs || qs.length < 2) {
      return Math.round(100 * (1 - score / 4));
    }
    if (score <= qs[0]) return 100;
    if (score >= qs[qs.length - 1]) return 0;
    let lo = 0;
    let hi = qs.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (qs[mid] <= score) lo = mid;
      else hi = mid;
    }
    const span = qs[hi] - qs[lo] || 1;
    const pct = lo + (score - qs[lo]) / span;
    return Math.max(0, Math.min(100, Math.round(100 - pct)));
  }

  function bucketOf(score, model) {
    const ths = model.thresholds;
    let bucket = 0;
    while (bucket < ths.length && score >= ths[bucket]) bucket++;
    return bucket;
  }

  function predict(input, model) {
    const fv = featureVector(input, model);
    const score = rawScore(fv.vec, model);
    const bucket = bucketOf(score, model);
    const appeal = scoreToAppeal(score, model);
    const meta = BUCKETS[bucket] || BUCKETS[BUCKETS.length - 1];
    return {
      score: score,
      appeal: appeal,
      bucket: bucket,
      bucketLabel: meta.label,
      bucketShort: meta.short,
      tone: meta.tone,
      raw: fv.raw
    };
  }

  function makeCandidate(input, key, label, detail, patch, base, model) {
    const nextInput = Object.assign({}, input, patch);
    const next = predict(nextInput, model);
    const delta = next.appeal - base.appeal;
    if (delta <= 0) return null;
    return {
      key: key,
      label: label,
      detail: detail,
      delta: delta,
      deltaScore: Number((base.score - next.score).toFixed(3)),
      patch: patch,
      nextAppeal: next.appeal
    };
  }

  function suggest(input, model) {
    const base = predict(input, model);
    const out = [];
    const add = function (key, label, detail, patch) {
      const c = makeCandidate(input, key, label, detail, patch, base, model);
      if (c) out.push(c);
    };

    const photos = asNumber(input.PhotoAmt, 0);
    if (photos < 6) {
      const target = Math.min(12, Math.max(6, photos + 2));
      add("photos", "Add more photos (" + photos + " -> " + target + ")",
        "Photo count is one of this model's most-used split features; more honest photos help adopters see the pet.",
        { PhotoAmt: target });
    }
    if (asNumber(input.VideoAmt, 0) < 1) {
      add("video", "Add a short video",
        "A 20-30 second clip shows temperament and energy; video count is in the model.",
        { VideoAmt: 1 });
    }
    if (asNumber(input.Fee, 0) > 0) {
      add("fee", "Waive the adoption fee (RM " + asNumber(input.Fee, 0) + " -> RM 0)",
        "Free profiles are more common in faster-adoption cases in this dataset; a sponsor can cover the fee.",
        { Fee: 0 });
    }
    if (asNumber(input.Vaccinated, 0) !== 1) {
      add("vaccinated", "Mark as vaccinated",
        "Only apply if true: vaccination status is part of the model and should never be invented.",
        { Vaccinated: 1 });
    }
    if (asNumber(input.Dewormed, 0) !== 1) {
      add("dewormed", "Mark as dewormed",
        "Only apply if true: deworming status is part of the model.",
        { Dewormed: 1 });
    }
    if (asNumber(input.Sterilized, 0) !== 1) {
      add("sterilized", "Mark as sterilized",
        "Only apply if true: sterilisation status is part of the model.",
        { Sterilized: 1 });
    }
    if (asNumber(input.Health, 0) !== 1) {
      add("health", "Mark health as healthy",
        "Only apply if a vet check confirms it; health status is part of the model.",
        { Health: 1 });
    }
    const desc = asString(input.Description);
    const words = buildRaw(input).desc_words;
    if (words < 65) {
      const filler = "Looking for a loving home, this pet enjoys gentle play, daily meals and a safe place to rest. " +
        "A patient adopter who can offer time, routine and plenty of affection will help this pet settle in quickly. " +
        "This profile is shared by a rescue volunteer who knows the pet well and can answer questions about temperament, feeding, grooming and veterinary care. " +
        "Please share this profile with friends and family who may be able to help find the right match.";
      const newDesc = desc.trim() === "" ? filler : desc.replace(/\s+$/, "") + "\n\n" + filler;
      add("description", "Add a fuller story (" + words + " -> ~" + (words + 70) + " words)",
        "The model uses description length and shape signals (not deep semantics); add real temperament and care details.",
        { Description: newDesc });
    }
    if (buildRaw(input).has_name === 0) {
      const petName = asNumber(input.Gender, 1) === 2 ? "Luna" : "Milo";
      add("name", "Give this pet a name (" + petName + ")",
        "Named profiles carry a clearer identity signal than 'No Name Yet'.",
        { Name: petName });
    }

    out.sort(function (a, b) { return b.delta - a.delta; });
    return { base: base, suggestions: out.slice(0, 5) };
  }

  const api = {
    BUCKETS: BUCKETS,
    buildRaw: buildRaw,
    featureVector: featureVector,
    rawScore: rawScore,
    scoreToAppeal: scoreToAppeal,
    bucketOf: bucketOf,
    predict: predict,
    suggest: suggest
  };

  root.PetFinderInference = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
