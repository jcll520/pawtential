(function () {
  "use strict";

  const model = window.PETFINDER_MODEL;
  const inf = window.PetFinderInference;
  if (!model || !inf) {
    document.body.innerHTML = "<p style='padding:24px'>Model files failed to load. Keep model.js, inference.js and app.js in the same folder.</p>";
    return;
  }

  const $ = function (id) { return document.getElementById(id); };
  const SPECIES = { 1: "Dog", 2: "Cat" };
  const GENDER = { 1: "Male", 2: "Female", 3: "Mixed" };
  const SIZE = { 1: "Small", 2: "Medium", 3: "Large", 4: "Extra large" };
  // Official PetFinder StateLabels.csv mapping (state code -> name).
  const STATE_NAMES = {
    41336: "Johor", 41325: "Kedah", 41367: "Kelantan", 41401: "Kuala Lumpur",
    41415: "Labuan", 41324: "Melaka", 41332: "Negeri Sembilan", 41335: "Pahang",
    41330: "Perak", 41380: "Perlis", 41327: "Pulau Pinang", 41345: "Sabah",
    41342: "Sarawak", 41326: "Selangor", 41361: "Terengganu"
  };

  const PRESETS = {
    milo: {
      Name: "Milo", Type: 1, Breed1: 307, Breed2: 0, Age: 5, Gender: 1,
      Color1: 2, Color2: 6, Color3: 0, MaturitySize: 1, FurLength: 1,
      Vaccinated: 3, Dewormed: 3, Sterilized: 2, Health: 1, State: 41326,
      Fee: 150, Quantity: 1, PhotoAmt: 3, VideoAmt: 0,
      Description: "Milo is a playful puppy who loves belly rubs, short walks and everyone he meets. He is already learning to sit and is looking for a patient family who can give him daily walks, playtime and a cosy place to sleep."
    },
    luna: {
      Name: "No Name Yet", Type: 2, Breed1: 266, Breed2: 0, Age: 84, Gender: 2,
      Color1: 5, Color2: 0, Color3: 0, MaturitySize: 2, FurLength: 1,
      Vaccinated: 3, Dewormed: 3, Sterilized: 2, Health: 2, State: 41326,
      Fee: 80, Quantity: 1, PhotoAmt: 1, VideoAmt: 0,
      Description: "Quiet cat rescued near a market. Needs a home."
    },
    bella: {
      Name: "Bella", Type: 2, Breed1: 292, Breed2: 0, Age: 2, Gender: 2,
      Color1: 5, Color2: 7, Color3: 0, MaturitySize: 1, FurLength: 1,
      Vaccinated: 1, Dewormed: 1, Sterilized: 2, Health: 1, State: 41326,
      Fee: 0, Quantity: 1, PhotoAmt: 6, VideoAmt: 0,
      Description: "Bella is a curious, affectionate Siamese kitten who loves sunny spots, gentle play and quiet evenings. She is vaccinated, dewormed and has a clean vet check, and is looking for a family who can give her daily playtime, good food and plenty of affection. Please share her profile with someone who may be able to offer a loving home. She is calm with children, uses her litter tray reliably, and enjoys being brushed. A patient adopter will be rewarded with a loyal companion for many years. She is ready for her forever home."
    }
  };

  const state = {
    suggestions: [],
    raised: 0,
    donors: [],
    pendingAmount: 0,
    toastTimer: null
  };

  function numField(id, fallback) {
    const el = $(id);
    if (!el) return fallback;
    const raw = String(el.value).trim();
    if (raw === "") return fallback;
    const n = Number(raw);
    return Number.isFinite(n) ? n : fallback;
  }

  function intField(id, fallback) {
    const n = numField(id, fallback);
    return Number.isFinite(n) ? Math.trunc(n) : fallback;
  }

  function readForm() {
    return {
      Name: $("name").value,
      Type: intField("species", 1),
      Breed1: intField("breed1", 0),
      Breed2: intField("breed2", 0),
      Age: numField("age", NaN),
      Gender: intField("gender", 1),
      Color1: intField("color1", 1),
      Color2: intField("color2", 0),
      Color3: intField("color3", 0),
      MaturitySize: intField("maturity", 2),
      FurLength: intField("fur", 2),
      Vaccinated: intField("vaccinated", 3),
      Dewormed: intField("dewormed", 3),
      Sterilized: intField("sterilized", 3),
      Health: intField("health", 1),
      State: intField("state", model.states[0]),
      Fee: numField("fee", 0),
      Quantity: intField("quantity", 1),
      PhotoAmt: numField("photos", 0),
      VideoAmt: numField("videos", 0),
      Description: $("description").value
    };
  }

  function populateStates() {
    const sel = $("state");
    sel.innerHTML = "";
    model.states.forEach(function (code) {
      const opt = document.createElement("option");
      opt.value = String(code);
      opt.textContent = (STATE_NAMES[code] || "State") + " (" + code + ")";
      if (code === 41326) opt.selected = true;
      sel.appendChild(opt);
    });
    if (!model.states.includes(41326) && model.states.length) {
      sel.value = String(model.states[0]);
    }
  }

  function breedListFor(species) {
    return species === 2 ? model.breeds.cat : model.breeds.dog;
  }

  function populateBreeds(species, preferred1, preferred2) {
    const list = breedListFor(species);
    const ids = new Set(list.map(function (b) { return b.id; }));
    const b1 = $("breed1");
    const b2 = $("breed2");
    b1.innerHTML = "";
    list.forEach(function (b) {
      const opt = document.createElement("option");
      opt.value = String(b.id);
      opt.textContent = b.name + " (#" + b.id + ")";
      b1.appendChild(opt);
    });
    b2.innerHTML = "";
    const noneOpt = document.createElement("option");
    noneOpt.value = "0";
    noneOpt.textContent = "None / purebred";
    b2.appendChild(noneOpt);
    list.forEach(function (b) {
      const opt = document.createElement("option");
      opt.value = String(b.id);
      opt.textContent = b.name + " (#" + b.id + ")";
      b2.appendChild(opt);
    });

    const defaultId = species === 2
      ? (ids.has(266) ? 266 : list[0].id)
      : (ids.has(307) ? 307 : list[0].id);
    b1.value = String(preferred1 !== undefined && ids.has(preferred1) ? preferred1 : defaultId);
    b2.value = String(preferred2 !== undefined && (preferred2 === 0 || ids.has(preferred2)) ? preferred2 : 0);
  }

  function writeForm(input) {
    const species = Number(input.Type) === 2 ? 2 : 1;
    $("species").value = String(species);
    populateBreeds(species, Number(input.Breed1), Number(input.Breed2));
    $("name").value = input.Name || "";
    $("age").value = Number.isFinite(Number(input.Age)) ? String(input.Age) : "";
    $("gender").value = String(input.Gender);
    $("quantity").value = String(input.Quantity);
    $("maturity").value = String(input.MaturitySize);
    $("fur").value = String(input.FurLength);
    $("color1").value = String(input.Color1);
    $("color2").value = String(input.Color2);
    $("color3").value = String(input.Color3);
    $("vaccinated").value = String(input.Vaccinated);
    $("dewormed").value = String(input.Dewormed);
    $("sterilized").value = String(input.Sterilized);
    $("health").value = String(input.Health);
    $("state").value = String(input.State);
    $("fee").value = String(input.Fee);
    $("photos").value = String(input.PhotoAmt);
    $("videos").value = String(input.VideoAmt);
    $("description").value = input.Description || "";
    updateWordCount();
  }

  function updateWordCount() {
    const text = $("description").value;
    const words = text.trim() === "" ? 0 : text.trim().split(/\s+/).length;
    $("word-count").textContent = words + (words === 1 ? " word" : " words");
  }

  function toneColor(tone) {
    if (tone === "best") return "#1d7a55";
    if (tone === "good") return "#2f8f74";
    if (tone === "mid") return "#c08a22";
    if (tone === "low") return "#c96836";
    return "#b8483c";
  }

  function renderScore(base) {
    $("appeal-score").textContent = String(base.appeal);
    $("appeal-ring").style.setProperty("--score", String(base.appeal));
    $("appeal-ring").style.setProperty("--ring-color", toneColor(base.tone));
    $("scale-marker").style.left = base.appeal + "%";
    const badge = $("bucket-badge");
    badge.textContent = base.bucketLabel;
    badge.className = "bucket-badge " + base.tone;
    $("bucket-short").textContent = base.bucketShort + " (of 4; lower is faster)";
    $("pred-y").textContent = base.score.toFixed(2);
    $("score-note").textContent = "Percentile rank vs " + model.cv_summary.n_rows.toLocaleString("en-US") +
      " training profiles: higher = predicted faster adoption (proxy).";
  }

  function renderSuggestions(result) {
    const list = $("suggestion-list");
    const empty = $("suggestion-empty");
    list.innerHTML = "";
    state.suggestions = result.suggestions;
    if (!result.suggestions.length) {
      empty.classList.remove("hidden");
      return;
    }
    empty.classList.add("hidden");
    result.suggestions.forEach(function (s, index) {
      const item = document.createElement("div");
      item.className = "suggestion-item";

      const delta = document.createElement("span");
      delta.className = "delta";
      delta.textContent = "+" + s.delta + " pts";

      const main = document.createElement("div");
      main.className = "suggestion-main";
      const strong = document.createElement("strong");
      strong.textContent = s.label;
      const detail = document.createElement("span");
      detail.textContent = s.detail;
      main.appendChild(strong);
      main.appendChild(detail);

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "apply-btn";
      btn.dataset.index = String(index);
      btn.textContent = "Apply";

      item.appendChild(delta);
      item.appendChild(main);
      item.appendChild(btn);
      list.appendChild(item);
    });
  }

  function rm(n) {
    return "RM " + Math.round(n).toLocaleString("en-US");
  }

  function ageLabel(months) {
    if (!Number.isFinite(months) || months < 1) return "Under 1 month";
    if (months < 12) return Math.round(months) + (Math.round(months) === 1 ? " month" : " months");
    const years = months / 12;
    const shown = years >= 10 ? Math.round(years) : Number(years.toFixed(1));
    return shown + (shown === 1 ? " year" : " years");
  }

  function findBreedName(species, id) {
    const list = breedListFor(species);
    const hit = list.find(function (b) { return b.id === Number(id); });
    return hit ? hit.name : "Mixed Breed";
  }

  function autoStory(input, base) {
    const name = (input.Name || "").trim() || "This rescue pet";
    const species = SPECIES[input.Type] || "pet";
    const breed = findBreedName(input.Type, input.Breed1);
    return name + " is a " + ageLabel(input.Age).toLowerCase() + " " + breed + " (" + species.toLowerCase() +
      ") looking for a loving home. Current appeal score: " + base.appeal + "/100. Your support helps cover food, shelter and veterinary care while " +
      (name === "This rescue pet" ? "this pet" : name) + " waits for the right family.";
  }

  function renderFundraiser(base, input) {
    const name = (input.Name || "").trim();
    const displayName = name || "Unnamed rescue pet";
    $("fr-name").textContent = displayName;
    $("fr-avatar").textContent = (displayName.match(/[A-Za-z0-9]/) || ["P"])[0].toUpperCase();
    $("fr-meta").textContent = (SPECIES[input.Type] || "Pet") + " · " +
      findBreedName(input.Type, input.Breed1) + " · " + ageLabel(input.Age) + " · " +
      (GENDER[input.Gender] || "") + " · " + (SIZE[input.MaturitySize] || "") +
      " · " + (STATE_NAMES[input.State] || ("state " + input.State));
    $("fr-score").textContent = String(base.appeal);

    const desc = (input.Description || "").trim();
    let story = desc || autoStory(input, base);
    if (story.length > 420) story = story.slice(0, 417).trimEnd() + "...";
    $("fr-story").textContent = story;

    const goal = Math.max(50, numField("fr-goal-input", 800));
    state.goal = goal;
    $("fr-goal").textContent = rm(goal);
    const pct = Math.max(0, Math.min(100, goal > 0 ? (state.raised / goal) * 100 : 0));
    $("fr-raised").textContent = rm(state.raised);
    $("fr-progress").style.width = pct.toFixed(1) + "%";
    $("fr-percent").textContent = Math.round(pct) + "%";

    const wall = $("fr-donors");
    wall.innerHTML = "";
    if (!state.donors.length) {
      const empty = document.createElement("span");
      empty.className = "donor-empty";
      empty.textContent = "No simulated donations yet.";
      wall.appendChild(empty);
    } else {
      state.donors.slice().reverse().forEach(function (d) {
        const chip = document.createElement("span");
        chip.className = "donor-chip";
        chip.textContent = d.name + " · " + rm(d.amount);
        wall.appendChild(chip);
      });
    }
  }

  function render() {
    const input = readForm();
    updateWordCount();
    const result = inf.suggest(input, model);
    renderScore(result.base);
    renderSuggestions(result);
    renderFundraiser(result.base, input);
    return result;
  }

  function showToast(message) {
    const toast = $("toast");
    toast.textContent = message;
    toast.classList.remove("hidden");
    if (state.toastTimer) clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () {
      toast.classList.add("hidden");
    }, 3200);
  }

  function updateModelCard() {
    const cv = model.cv_summary;
    $("metric-qwk").textContent = cv.qwk_nested_threshold.toFixed(3);
    $("metric-baseline").textContent = "0.252";
    $("metric-trees").textContent = String(model.trees.length);
    const folds = cv.fold_qwk_deploy || [];
    const minFold = Math.min.apply(null, folds);
    const maxFold = Math.max.apply(null, folds);
    $("metric-folds").textContent = "Fold QWK range with shipped thresholds: " + minFold.toFixed(3) + " - " +
      maxFold.toFixed(3) + ". OOF accuracy " + cv.accuracy_deploy.toFixed(3) +
      ", macro-F1 " + cv.macro_f1_deploy.toFixed(3) + ".";
  }

  function loadPreset(key, announce) {
    const p = PRESETS[key];
    if (!p) return;
    state.raised = 0;
    state.donors = [];
    state.goal = 800;
    $("fr-goal-input").value = "800";
    writeForm(p);
    render();
    if (announce !== false) {
      const label = key === "luna" ? "Luna (senior cat)" : key === "bella" ? "Bella (standout profile)" : "Milo (puppy)";
      showToast("Loaded sample: " + label);
    }
  }

  function applySuggestion(index) {
    const s = state.suggestions[index];
    if (!s) return;
    const current = readForm();
    Object.keys(s.patch).forEach(function (k) {
      current[k] = s.patch[k];
    });
    writeForm(current);
    render();
    showToast("Applied: " + s.label + " (+" + s.delta + " appeal pts)");
  }

  function openDonateModal(amount) {
    if (!Number.isFinite(amount) || amount <= 0) return;
    state.pendingAmount = Math.round(amount);
    const input = readForm();
    const name = (input.Name || "").trim() || "this rescue pet";
    $("modal-pet").textContent = name;
    $("modal-amount").textContent = rm(state.pendingAmount);
    $("donate-modal").classList.remove("hidden");
  }

  function closeDonateModal() {
    state.pendingAmount = 0;
    $("donate-modal").classList.add("hidden");
  }

  function confirmDonation() {
    if (state.pendingAmount > 0) {
      state.raised += state.pendingAmount;
      state.donors.push({ name: "You (demo)", amount: state.pendingAmount });
      const amt = state.pendingAmount;
      closeDonateModal();
      render();
      showToast("Simulated " + rm(amt) + " donation recorded. No real charge was made.");
    }
  }

  function copySummary() {
    const input = readForm();
    const result = inf.predict(input, model);
    const name = (input.Name || "").trim() || "Unnamed rescue pet";
    const goal = Math.max(50, numField("fr-goal-input", 800));
    const text = "Help " + name + " get seen and adopted.\n" +
      "Appeal score: " + result.appeal + "/100 (" + result.bucketLabel + ", predicted " + result.bucketShort + ").\n" +
      "Fundraiser goal: " + rm(goal) + " | simulated raised so far: " + rm(state.raised) + ".\n" +
      "Generated by Pawtential - client-side adoption-appeal proxy, not donation-conversion data. Demo payments only.";
    const done = function () { showToast("Fundraiser summary copied."); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(function () { fallbackCopy(text, done); });
    } else {
      fallbackCopy(text, done);
    }
  }

  function fallbackCopy(text, done) {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      done();
    } catch (err) {
      showToast("Copy failed; select the page text manually.");
    }
    document.body.removeChild(ta);
  }

  function bind() {
    populateStates();
    populateBreeds(1, 307, 0);

    $("pet-form").addEventListener("input", function (e) {
      if (e.target && e.target.id === "fr-goal-input") return;
      render();
    });
    $("pet-form").addEventListener("change", function (e) {
      if (e.target && e.target.id === "species") {
        populateBreeds(intField("species", 1), undefined, 0);
      }
      render();
    });

    $("preset-milo").addEventListener("click", function () { loadPreset("milo"); });
    $("preset-luna").addEventListener("click", function () { loadPreset("luna"); });
    $("preset-bella").addEventListener("click", function () { loadPreset("bella"); });

    $("suggestion-list").addEventListener("click", function (e) {
      const btn = e.target.closest(".apply-btn");
      if (btn) applySuggestion(Number(btn.dataset.index));
    });

    $("fr-goal-input").addEventListener("input", function () {
      const input = readForm();
      const base = inf.predict(input, model);
      renderFundraiser(base, input);
    });

    document.querySelectorAll(".btn.donate[data-amount]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        openDonateModal(Number(btn.dataset.amount));
      });
    });
    $("btn-donate-custom").addEventListener("click", function () {
      const raw = window.prompt("Enter a simulated donation amount (RM):", "40");
      if (raw === null) return;
      const amount = Number(raw);
      if (!Number.isFinite(amount) || amount <= 0) {
        showToast("Enter a positive number.");
        return;
      }
      openDonateModal(Math.min(amount, 20000));
    });
    $("modal-close").addEventListener("click", closeDonateModal);
    $("modal-cancel").addEventListener("click", closeDonateModal);
    $("modal-confirm").addEventListener("click", confirmDonation);
    $("donate-modal").addEventListener("click", function (e) {
      if (e.target === $("donate-modal")) closeDonateModal();
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") closeDonateModal();
    });
    $("btn-copy-share").addEventListener("click", copySummary);

    updateModelCard();
    loadPreset("milo", false);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bind);
  } else {
    bind();
  }
})();
