(async function () {
  const $ = (s) => document.querySelector(s);
  if (!window.ZB || !ZB.requireAuthRedirect()) return;
  const u = ZB.getAuthUser();
  if (!u || u.role !== "student") {
    window.location.href = "profile-company.html";
    return;
  }

  async function postTitle(id) {
    try {
      const p = await ZB.apiRequest(`/posts/${id}/`);
      return p.title || `Post #${id}`;
    } catch {
      return `Post #${id}`;
    }
  }

  try {
    await ZB.ensureCsrf();
    const p = await ZB.apiRequest("/profile/");
    const name = p.full_name || p.username || "Student";
    $("#studentDisplayName").textContent = name;
    $("#studentEmail").textContent = p.email || "";
    $("#studentHandle").textContent = p.username ? "@" + p.username : "";
    $("#studentBio").textContent = p.bio || "";
    const img = $("#studentAvatarImg");
    const ph = $("#studentAvatar");
    if (p.profile_picture) {
      img.src = p.profile_picture;
      img.classList.remove("hidden");
      ph.classList.add("hidden");
    } else {
      ph.textContent = (name.charAt(0) || "?").toUpperCase();
    }
    const skills = p.skills || [];
    $("#skillTags").innerHTML = skills.length
      ? skills.map((s) => `<span class="badge">${s}</span>`).join("")
      : '<span class="small">No skills listed yet.</span>';
    const edu = [p.university, p.major].filter(Boolean);
    if (edu.length) {
      $("#studentBio").insertAdjacentHTML(
        "afterend",
        `<p class="small" style="margin-top:8px"><strong>Education:</strong> ${edu.join(" · ")}</p>`
      );
    }

    const savedIds = (p.saved_posts || []).map(String);
    const savedUl = $("#studentSavedPosts");
    if (savedUl) {
      if (!savedIds.length) {
        savedUl.innerHTML = "<li>No saved posts yet.</li>";
      } else {
        const rows = await Promise.all(
          savedIds.map(async (id) => {
            const t = await postTitle(id);
            return `<li><a href="program.html?id=${id}">${t}</a></li>`;
          })
        );
        savedUl.innerHTML = rows.join("");
      }
    }

    let applied = [];
    try {
      applied = JSON.parse(localStorage.getItem("appliedPrograms") || "[]");
    } catch {
      applied = [];
    }
    const appUl = $("#studentAppliedList");
    if (appUl) {
      if (!applied.length) {
        appUl.innerHTML = "<li>No applications yet.</li>";
      } else {
        const rows = await Promise.all(
          applied.map(async (id) => {
            const t = await postTitle(id);
            return `<li><a href="program.html?id=${id}">${t}</a></li>`;
          })
        );
        appUl.innerHTML = rows.join("");
      }
    }
  } catch (e) {
    $("#studentDisplayName").textContent = "Could not load profile";
    $("#studentBio").textContent = e.message;
  }

  if (typeof window.syncSessionStatus === "function") window.syncSessionStatus();
})();
