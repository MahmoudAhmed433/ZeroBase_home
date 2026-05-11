const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const storage = {
  get(key, fallback) {
    try {
      return JSON.parse(localStorage.getItem(key)) ?? fallback;
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }
};

const state = {
  saved: storage.get("savedPrograms", []),
  applied: storage.get("appliedPrograms", []),
  compare: storage.get("comparePrograms", []),
  location: storage.get("selectedLocation", ""),
  soundEnabled: storage.get("soundEnabled", false),
  darkMode: storage.get("darkMode", false),
  auth: storage.get("authUser", null),
  accessToken: storage.get("accessToken", null),
  csrfToken: null
};

let liveApiPrograms = [];

function getCompany(companyId) {
  return companies.find((c) => c.id === companyId);
}

function companyFromProgram(program) {
  if (program.company) {
    return {
      id: program.company.id,
      name: program.company.name || "Company",
      logo: program.company.logo || "CO",
      verified: program.company.verified !== false,
      trustScore: program.company.trustScore ?? 80
    };
  }
  return getCompany(program.companyId);
}

function mockSound(type) {
  if (!state.soundEnabled) return;
  const frequencies = { pin: 680, paper: 260, typing: 540 };
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "triangle";
  osc.frequency.value = frequencies[type] || 320;
  gain.gain.value = 0.03;
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start();
  osc.stop(ctx.currentTime + 0.08);
}

function getProgramsSource() {
  return [...programs, ...liveApiPrograms];
}

function apiDeadlineIso(item) {
  const base = new Date(item.published_at || item.created_at || Date.now());
  const end = new Date(base);
  end.setDate(end.getDate() + 28 + ((Number(item.id) || 0) % 18));
  return end.toISOString();
}

function apiItemToProgram(item) {
  const trustScore = 72 + ((Number(item.id) || 0) % 28);
  return {
    id: String(item.id),
    company: {
      id: String(item.company?.id ?? `api-${item.id}`),
      name: item.company?.name || "Company",
      logo: item.company?.logo || "CO",
      verified: true,
      trustScore
    },
    title: item.title,
    category: item.category || item.type || "Training",
    city: item.location || "",
    durationWeeks: 8,
    priceType: item.salary ? "Paid" : "Free",
    seats: null,
    featured: !!item.is_featured,
    deadline: apiDeadlineIso(item),
    description: item.description || "",
    requiredSkills: item.tags || [],
    tags: item.tags || [],
    postedAt: item.published_at || item.created_at
  };
}

async function mergeLiveApiPosts() {
  try {
    const data = await apiRequest("/home/?page=1&page_size=50");
    const items = data.items || [];
    const mockIds = new Set(programs.map((p) => String(p.id)));
    liveApiPrograms = items.filter((it) => !mockIds.has(String(it.id))).map(apiItemToProgram);
  } catch {
    liveApiPrograms = [];
  }
}

function deadlineLeft(iso) {
  if (!iso) return "—";
  const end = new Date(iso).getTime();
  if (Number.isNaN(end)) return "—";
  if (end <= Date.now()) return "Closed";
  const ms = end - Date.now();
  const d = Math.floor(ms / 86400000);
  const h = Math.floor((ms % 86400000) / 3600000);
  if (d > 0) return `${d}d ${h}h left`;
  const m = Math.floor((ms % 3600000) / 60000);
  return `${h}h ${m}m left`;
}

function cardMarkup(program) {
  const company = companyFromProgram(program);
  const pid = String(program.id);
  const isSaved = state.saved.some((x) => String(x) === pid);
  const inCompare = state.compare.some((x) => String(x) === pid);
  const verifiedBadge = company.verified
    ? '<span class="badge success">Verified Company</span>'
    : '<span class="badge">Pending Verification</span>';
  const pinHtml = program.featured ? '<span class="pin" aria-hidden="true"></span>' : "";
  return `
    <article class="program-card${program.featured ? " featured" : ""}">
      ${pinHtml}
      <div class="meta">
        <span>${company.name}</span>
        <span>${program.city || program.location || ""}</span>
      </div>
      <h3>${program.title}</h3>
      <div class="badges">
        <span class="badge">${program.category || program.type || "Program"}</span>
        <span class="badge">${program.durationWeeks ?? "?"} weeks</span>
        <span class="badge">${program.priceType || "—"}</span>
        ${verifiedBadge}
      </div>
      <p class="small">Deadline: ${deadlineLeft(program.deadline)}</p>
      <p class="small">Trust Score ${company.trustScore}/100</p>
      <div class="trust"><div class="trust-bar"><span style="width:${company.trustScore}%"></span></div></div>
      <div class="card-actions">
        <a class="btn" href="program.html?id=${encodeURIComponent(pid)}">View Program</a>
        <button type="button" class="btn-outline save-btn" data-id="${pid}">${isSaved ? "Saved" : "Save"}</button>
        <button type="button" class="btn-outline compare-btn" data-id="${pid}">${inCompare ? "Comparing" : "Compare"}</button>
      </div>
    </article>`;
}

function renderBoard(el, items) {
  if (!el) return;
  el.innerHTML = items.length ? items.map(cardMarkup).join("") : '<p class="small">No programs match your filters.</p>';
}

function getFilteredPrograms() {
  const q = ($("#searchInput")?.value || "").trim().toLowerCase();
  const city = $("#cityFilter")?.value || "";
  const category = $("#categoryFilter")?.value || "";
  const verifiedOnly = $("#verifiedFilter")?.checked;
  const dur = $("#durationFilter")?.value || "";
  const price = $("#priceFilter")?.value || "";
  const sort = $("#sortFilter")?.value || "newest";
  let list = [...getProgramsSource()];

  if (q) {
    list = list.filter((p) => {
      const c = companyFromProgram(p);
      const blob = [p.title, c.name, p.city, p.location, p.category, p.description, ...(p.requiredSkills || []), ...(p.tags || [])]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return blob.includes(q);
    });
  }
  if (city) list = list.filter((p) => (p.city || p.location || "") === city);
  if (category) list = list.filter((p) => (p.category || p.type || "") === category);
  if (verifiedOnly) list = list.filter((p) => companyFromProgram(p).verified);
  if (dur === "short") list = list.filter((p) => (p.durationWeeks || 0) <= 8);
  if (dur === "long") list = list.filter((p) => (p.durationWeeks || 0) > 8);
  if (price === "Free") list = list.filter((p) => (p.priceType || "") === "Free");
  if (price === "Paid") list = list.filter((p) => (p.priceType || "") === "Paid");

  if (sort === "deadline") {
    list.sort((a, b) => new Date(a.deadline || 0) - new Date(b.deadline || 0));
  } else if (sort === "trust") {
    list.sort((a, b) => companyFromProgram(b).trustScore - companyFromProgram(a).trustScore);
  } else {
    list.sort((a, b) => new Date(b.postedAt || 0) - new Date(a.postedAt || 0));
  }
  return list;
}

function syncProgramFilterBoards() {
  const home = $("#homeBoard");
  const near = $("#nearYouBoard");
  const weekly = $("#weeklyBoard");
  if (home) renderBoard(home, getFilteredPrograms());
  if (near) {
    const loc = state.location;
    const src = getProgramsSource();
    const nearList = loc ? src.filter((p) => (p.city || p.location || "") === loc) : src.slice(0, 6);
    renderBoard(near, nearList.slice(0, 8));
  }
  if (weekly) {
    const w = [...getProgramsSource()].sort((a, b) => new Date(b.postedAt || 0) - new Date(a.postedAt || 0)).slice(0, 6);
    renderBoard(weekly, w);
  }
}

function bindProgramFilters() {
  ["searchInput", "cityFilter", "categoryFilter", "verifiedFilter", "durationFilter", "priceFilter", "sortFilter"].forEach((id) => {
    const el = $("#" + id);
    if (!el || el.dataset.pfBound) return;
    el.dataset.pfBound = "1";
    const evt = el.tagName === "SELECT" || el.type === "checkbox" ? "change" : "input";
    el.addEventListener(evt, () => syncProgramFilterBoards());
  });
}

function renderCompareTable() {
  const tbody = $("#compareTableBody");
  if (!tbody) return;
  const src = getProgramsSource();
  const rows = state.compare
    .map((id) => {
      const p = src.find((x) => String(x.id) === String(id));
      if (!p) return "";
      const c = companyFromProgram(p);
      return `<tr>
        <td><a href="program.html?id=${encodeURIComponent(p.id)}">${p.title}</a></td>
        <td>${p.durationWeeks ?? "—"}</td>
        <td>${p.priceType || "—"}</td>
        <td>${p.city || p.location || "—"}</td>
        <td>${c.trustScore}</td>
        <td>${p.seats ?? "—"}</td>
        <td>${deadlineLeft(p.deadline)}</td>
      </tr>`;
    })
    .join("");
  tbody.innerHTML =
    rows ||
    '<tr><td colspan="7" class="small">Select programs with Compare to build a side-by-side table.</td></tr>';
}

function updateCompareCount() {
  const el = $("#compareCount");
  if (el) el.textContent = String(state.compare.length);
}

function renderHome() {
  syncProgramFilterBoards();
  renderCompareTable();
  updateCompareCount();
}

function bindCardActions() {
  if (window._zbCardActions) return;
  window._zbCardActions = true;
  document.addEventListener("click", async (e) => {
    const saveBtn = e.target.closest(".save-btn");
    if (saveBtn) {
      const id = saveBtn.dataset.id;
      if (/^\d+$/.test(String(id)) && state.auth?.role === "student" && state.accessToken) {
        e.preventDefault();
        try {
          await ensureCsrf();
          const data = await apiRequest(`/student/posts/${id}/save/`, { method: "POST", body: JSON.stringify({}) });
          saveBtn.textContent = data.saved ? "Saved" : "Save";
          if (data.saved) {
            if (!state.saved.some((x) => String(x) === String(id))) state.saved.push(id);
          } else {
            state.saved = state.saved.filter((x) => String(x) !== String(id));
          }
          storage.set("savedPrograms", state.saved);
        } catch (err) {
          alert(err.message || "Could not save");
        }
        return;
      }
      e.preventDefault();
      if (state.saved.some((x) => String(x) === String(id))) {
        state.saved = state.saved.filter((x) => String(x) !== String(id));
        saveBtn.textContent = "Save";
      } else {
        state.saved.push(id);
        saveBtn.textContent = "Saved";
      }
      storage.set("savedPrograms", state.saved);
      mockSound("pin");
      return;
    }
    const compareBtn = e.target.closest(".compare-btn");
    if (compareBtn) {
      e.preventDefault();
      const id = compareBtn.dataset.id;
      if (state.compare.some((x) => String(x) === String(id))) {
        state.compare = state.compare.filter((x) => String(x) !== String(id));
        compareBtn.textContent = "Compare";
      } else {
        state.compare.push(id);
        compareBtn.textContent = "Comparing";
      }
      storage.set("comparePrograms", state.compare);
      renderCompareTable();
      updateCompareCount();
      mockSound("typing");
    }
  });
}

function initHomeBoardSkeleton() {
  const board = $("#homeBoard");
  if (!board) return;
  board.innerHTML = Array.from({ length: 3 })
    .map(
      () =>
        `<div class="program-card"><div class="skeleton" style="width:55%"></div><div class="skeleton" style="margin-top:8px"></div><div class="skeleton" style="margin-top:8px;width:70%"></div></div>`
    )
    .join("");
}

async function apiRequest(path, options = {}) {
  if (!window.ZB) throw new Error("ZB API not loaded");
  return window.ZB.apiRequest(path, options);
}

async function ensureCsrf() {
  if (!window.ZB) throw new Error("ZB API not loaded");
  const t = await window.ZB.ensureCsrf();
  state.csrfToken = t;
  return t;
}

function saveAuth(data) {
  state.auth = data.user;
  state.accessToken = data.access_token;
  storage.set("authUser", state.auth);
  storage.set("accessToken", state.accessToken);
}

function clearAuth() {
  state.auth = null;
  state.accessToken = null;
  storage.set("authUser", null);
  storage.set("accessToken", null);
}

function timeAgo(iso) {
  if (!iso) return "";
  const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "Just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h} hr ago`;
  const d = Math.floor(h / 24);
  return `${d} days ago`;
}

async function mergeSavedFromServer() {
  if (state.auth?.role !== "student" || !state.accessToken) return;
  try {
    await ensureCsrf();
    const p = await apiRequest("/profile/");
    const ids = (p.saved_posts || []).map(String);
    state.saved = ids;
    storage.set("savedPrograms", state.saved);
  } catch {
    /* ignore */
  }
}

function bindCommon() {
  if (state.darkMode) document.body.classList.add("dark");
  const darkToggle = $("#darkToggle");
  const soundToggle = $("#soundToggle");
  const locationSelect = $("#locationSelect");

  if (darkToggle) darkToggle.checked = state.darkMode;
  if (soundToggle) soundToggle.checked = state.soundEnabled;
  if (locationSelect && state.location) locationSelect.value = state.location;

  darkToggle?.addEventListener("change", (e) => {
    state.darkMode = e.target.checked;
    storage.set("darkMode", state.darkMode);
    document.body.classList.toggle("dark", state.darkMode);
  });

  soundToggle?.addEventListener("change", (e) => {
    state.soundEnabled = e.target.checked;
    storage.set("soundEnabled", state.soundEnabled);
  });

  locationSelect?.addEventListener("change", (e) => {
    state.location = e.target.value;
    storage.set("selectedLocation", state.location);
    location.reload();
  });

  document.addEventListener("mouseover", (e) => {
    if (e.target.closest(".program-card")) mockSound("paper");
  });
}

function updateRoleChrome() {
  const showCreate = state.auth?.role === "company" && state.accessToken;
  document.querySelectorAll(".nav-create-post").forEach((a) => {
    a.classList.toggle("hidden", !showCreate);
  });
}

async function renderProgram() {
  const root = $("#programDetails");
  if (!root) return;
  const id = new URLSearchParams(location.search).get("id");
  if (!id) {
    root.innerHTML = "<p>Missing program id.</p>";
    return;
  }
  if (/^\d+$/.test(String(id))) {
    try {
      const post = await apiRequest(`/posts/${id}/`);
      const tags = (post.tags || []).map((s) => `<span class="badge">${s}</span>`).join(" ");
      root.innerHTML = `
        <h1>${post.title}</h1>
        <p>${post.description || ""}</p>
        <div class="badges">
          <span class="badge">${post.category || post.type}</span>
          <span class="badge">${post.location || ""}</span>
        </div>
        <p><strong>Company:</strong> ${post.company?.name || ""}</p>
        <p><strong>Posted:</strong> ${timeAgo(post.published_at || post.created_at)}</p>
        <h3>Skills / tags</h3>
        <div class="badges">${tags || '<span class="small">—</span>'}</div>
        <div class="card-actions">
          <button id="applyBtn" class="btn">${state.applied.some((x) => String(x) === String(id)) ? "Applied" : "Apply"}</button>
          <button id="saveProgramBtn" class="btn-outline" style="${state.auth?.role === "student" ? "" : "display:none"}">${
            state.saved.some((x) => String(x) === String(id)) ? "Saved" : "Save"
          }</button>
          <button id="reportBtn" class="btn-outline">Report</button>
        </div>`;
      const mapFrame = $("#mapFrame");
      if (mapFrame) {
        mapFrame.src = `https://maps.google.com/maps?q=${encodeURIComponent(post.location || "Cairo")}&t=&z=12&ie=UTF8&iwloc=&output=embed`;
      }
      const qa = questionsMock[id] || questionsMock[`p${id}`] || [];
      $("#qaList").innerHTML = qa.length
        ? qa.map((q) => `<li><strong>${q.by}:</strong> ${q.text}<br><span class="small">Company reply: ${q.reply}</span></li>`).join("")
        : "<li class=\"small\">No questions yet.</li>";

      $("#applyBtn")?.addEventListener("click", () => {
        if (!state.applied.some((x) => String(x) === String(id))) state.applied.push(id);
        storage.set("appliedPrograms", state.applied);
        $("#applyBtn").textContent = "Applied";
        mockSound("pin");
      });
      $("#saveProgramBtn")?.addEventListener("click", async () => {
        if (state.auth?.role !== "student" || !state.accessToken) {
          location.href = "auth.html";
          return;
        }
        try {
          await ensureCsrf();
          const data = await apiRequest(`/student/posts/${id}/save/`, { method: "POST", body: JSON.stringify({}) });
          $("#saveProgramBtn").textContent = data.saved ? "Saved" : "Save";
          if (data.saved) {
            if (!state.saved.some((x) => String(x) === String(id))) state.saved.push(id);
          } else {
            state.saved = state.saved.filter((x) => String(x) !== String(id));
          }
          storage.set("savedPrograms", state.saved);
        } catch (err) {
          alert(err.message);
        }
      });
      $("#reportBtn")?.addEventListener("click", () => $("#reportModal")?.classList.add("open"));
      return;
    } catch {
      /* fall through to mock */
    }
  }
  const source = getProgramsSource();
  const program = source.find((p) => String(p.id) === String(id)) || source[0];
  const company = companyFromProgram(program);
  root.innerHTML = `
    <h1>${program.title}</h1>
    <p>${program.description || ""}</p>
    <div class="badges">
      <span class="badge">${program.category || program.type || "Program"}</span>
      <span class="badge">${program.city || program.location || ""}</span>
    </div>
    <p><strong>Company:</strong> <a href="company.html?id=${company.id}">${company.name}</a></p>
    <div class="card-actions">
      <button id="applyBtn" class="btn">${state.applied.some((x) => String(x) === String(program.id)) ? "Applied" : "Apply"}</button>
      <button id="saveProgramBtn" class="btn-outline">${state.saved.some((x) => String(x) === String(program.id)) ? "Saved" : "Save"}</button>
      <button id="reportBtn" class="btn-outline">Report</button>
    </div>`;
  const mapFrame = $("#mapFrame");
  if (mapFrame) {
    mapFrame.src = program.mapEmbed || "https://maps.google.com/maps?q=cairo&t=&z=12&ie=UTF8&iwloc=&output=embed";
  }
  $("#qaList").innerHTML = "<li class=\"small\">Demo program — use a numeric id to load a live post from the API.</li>";
  $("#applyBtn")?.addEventListener("click", () => {
    if (!state.applied.some((x) => String(x) === String(program.id))) state.applied.push(program.id);
    storage.set("appliedPrograms", state.applied);
    $("#applyBtn").textContent = "Applied";
  });
  $("#saveProgramBtn")?.addEventListener("click", () => {
    const pid = String(program.id);
    if (!state.saved.some((x) => String(x) === pid)) state.saved.push(program.id);
    else state.saved = state.saved.filter((x) => String(x) !== pid);
    storage.set("savedPrograms", state.saved);
    $("#saveProgramBtn").textContent = state.saved.some((x) => String(x) === pid) ? "Saved" : "Save";
  });
  $("#reportBtn")?.addEventListener("click", () => $("#reportModal")?.classList.add("open"));
}

function bindReportModal() {
  $("#closeReport")?.addEventListener("click", () => $("#reportModal")?.classList.remove("open"));
  $("#submitReport")?.addEventListener("click", () => {
    alert("Report submitted. Thank you.");
    $("#reportModal")?.classList.remove("open");
  });
}

function renderCompany() {
  if (!$("#companyProfile")) return;
  const cid = new URLSearchParams(location.search).get("id");
  const company = companies.find((c) => c.id === cid) || companies[0];
  const relatedPrograms = programs.filter((p) => p.companyId === company.id);
  $("#companyProfile").innerHTML = `
    <h1>${company.logo} - ${company.name}</h1>
    <p>${company.about}</p>
    <div class="badges">
      ${company.verified ? '<span class="badge success">Verified Company</span>' : '<span class="badge">Pending Verification</span>'}
      <span class="badge">Trust Score ${company.trustScore}/100</span>
    </div>
    <div class="trust"><div class="trust-bar"><span style="width:${company.trustScore}%"></span></div></div>
    <h3>Programs (demo data)</h3>
    <ul>${relatedPrograms.map((p) => `<li><a href="program.html?id=${p.id}">${p.title}</a> (${p.city})</li>`).join("")}</ul>
    <h3>Gallery</h3>
    <div class="badges">${company.gallery.map((g) => `<span class="badge">${g}</span>`).join("")}</div>
  `;
}

function renderVerify() {
  if (!$("#verifyForm")) return;
  $("#verifyForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const vid = $("#verificationId").value.trim();
    const record = verificationRecords.find((r) => r.id.toLowerCase() === vid.toLowerCase());
    $("#verifyResult").innerHTML = record
      ? `<p><strong>Status:</strong> ${record.status}</p><p>Student: ${record.studentName}</p><p>Company: ${record.companyName}</p><p>Training Program: ${record.programTitle}</p><p>Start: ${record.startDate}</p><p>End: ${record.endDate}</p>`
      : "<p><strong>Status:</strong> Not Found</p>";
  });
}

function ensureNavAuthLink() {
  if ($("#navAuthGuestLink")) return;
  if (/auth\.html$/i.test(location.pathname)) return;
  const guestSlot = $("#navGuestSlot");
  const nav = $(".nav-links");
  const target = guestSlot || nav;
  if (!target) return;
  target.insertAdjacentHTML(
    "beforeend",
    '<a href="auth.html" id="navAuthGuestLink" class="nav-auth-guest nav-auth-guest--pill">Log in</a>'
  );
}

function mountProfileNavSlot() {
  if ($("#profileNavSlot")) return;
  const host = $(".nav-home__actions") || $(".toolbar") || $(".nav-wrap");
  if (!host) return;
  host.insertAdjacentHTML("beforeend", '<div id="profileNavSlot" class="profile-nav-slot"></div>');
}

if (!window._zbUserMenuOutsideBound) {
  window._zbUserMenuOutsideBound = true;
  document.addEventListener("click", () => {
    $("#userMenuDropdown")?.classList.add("hidden");
    $("#userMenuTrigger")?.setAttribute("aria-expanded", "false");
  });
}

function bindUserMenu() {
  const trigger = $("#userMenuTrigger");
  const menu = $("#userMenuDropdown");
  if (!trigger || !menu) return;
  trigger.addEventListener("click", (e) => {
    e.stopPropagation();
    menu.classList.toggle("hidden");
    trigger.setAttribute("aria-expanded", String(!menu.classList.contains("hidden")));
  });
  menu.addEventListener("click", (e) => e.stopPropagation());
  $("#menuLogout")?.addEventListener("click", async (e) => {
    e.preventDefault();
    try {
      await ensureCsrf();
      await apiRequest("/auth/logout/", { method: "POST" });
    } catch {}
    clearAuth();
    syncSessionStatus();
    updateRoleChrome();
    location.href = "index.html";
  });
}

function syncSessionStatus() {
  const guest = $("#navAuthGuestLink");
  const slot = $("#profileNavSlot");
  if (slot) {
    if (state.auth && state.accessToken) {
      const role = state.auth.role;
      const initial = (state.auth.email || "?").charAt(0).toUpperCase();
      const profileHref = role === "company" ? "profile-company.html" : "profile-student.html";
      const isHomeNav = document.querySelector(".topbar--home");
      slot.innerHTML = `
        <div class="user-menu" id="userMenu">
          <button type="button" class="user-menu-trigger${isHomeNav ? " nav-home__avatar-btn" : ""}" id="userMenuTrigger" aria-haspopup="true" aria-expanded="false" aria-label="Open account menu">
            <span class="user-avatar">${initial}</span>
          </button>
          <div class="user-menu-dropdown hidden" id="userMenuDropdown" role="menu">
            <a href="${profileHref}" role="menuitem">Profile</a>
            <a href="settings.html" role="menuitem">Settings</a>
            <button type="button" class="user-menu-item" id="menuLogout" role="menuitem">Log out</button>
          </div>
        </div>`;
      bindUserMenu();
      if (guest) guest.classList.add("hidden");
    } else {
      slot.innerHTML = "";
      if (guest) guest.classList.remove("hidden");
    }
  }
  updateRoleChrome();
}

window.updateRoleChrome = updateRoleChrome;
window.syncSessionStatus = syncSessionStatus;

document.addEventListener("DOMContentLoaded", () => {
  bindCommon();
  ensureNavAuthLink();
  mountProfileNavSlot();
  syncSessionStatus();
  bindCardActions();
  bindProgramFilters();
  bindReportModal();
  initHomeBoardSkeleton();
  setTimeout(async () => {
    await mergeSavedFromServer();
    await mergeLiveApiPosts();
    renderHome();
  }, 200);
  void renderProgram();
  renderCompany();
  renderVerify();
});
