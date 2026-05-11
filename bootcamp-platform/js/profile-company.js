(async function () {
  const $ = (s) => document.querySelector(s);
  if (!window.ZB || !ZB.requireAuthRedirect()) return;
  const u = ZB.getAuthUser();
  if (!u || u.role !== "company") {
    window.location.href = "profile-student.html";
    return;
  }

  async function load() {
    await ZB.ensureCsrf();
    const p = await ZB.apiRequest("/profile/");
    $("#companyName").textContent = p.company_name || "Company";
    $("#companyEmail").textContent = p.email || "";
    $("#companyIndustry").textContent = p.industry || "—";
    $("#companySize").textContent = p.size || "—";
    $("#companyVerified").textContent = p.is_verified ? "Verified" : "Pending verification";
    $("#companyVerified").classList.toggle("success", !!p.is_verified);
    $("#companyDesc").textContent = p.description || "";
    const web = p.website;
    $("#companyWebsite").innerHTML = web ? `<a href="${web}" target="_blank" rel="noopener">${web}</a>` : "";
    const logo = $("#companyLogoImg");
    const ph = $("#companyLogoPh");
    if (p.logo) {
      logo.src = p.logo;
      logo.classList.remove("hidden");
      ph.classList.add("hidden");
    } else {
      ph.textContent = (p.company_name && p.company_name.slice(0, 2).toUpperCase()) || "CO";
    }

    const posts = p.posts || [];
    const published = posts.filter((x) => x.is_published);
    const st = $("#statTotalPosts");
    if (st) st.textContent = String(published.length);

    const ul = $("#companyPostsDetail");
    if (ul) {
      if (!posts.length) {
        ul.innerHTML = "<li>No posts yet.</li>";
      } else {
        ul.innerHTML = posts
          .map(
            (x) =>
              `<li data-post-id="${x.id}">
              <strong>${x.title}</strong> — ${x.type} — ${x.payment_status} — ${x.is_published ? "Live" : "Draft"}
              <button type="button" class="btn-outline company-del-post" data-id="${x.id}" style="margin-left:8px;font-size:0.85rem;padding:4px 10px">Delete</button>
              <a class="btn-outline" href="program.html?id=${x.id}" style="margin-left:6px;font-size:0.85rem;padding:4px 10px">View</a>
            </li>`
          )
          .join("");
      }
    }
  }

  try {
    await load();
  } catch (e) {
    $("#companyName").textContent = "Could not load profile";
    $("#companyDesc").textContent = e.message;
  }

  $("#companyPostsDetail")?.addEventListener("click", async (e) => {
    const btn = e.target.closest(".company-del-post");
    if (!btn) return;
    const id = btn.dataset.id;
    if (!confirm("Delete this post from the platform?")) return;
    try {
      await ZB.ensureCsrf();
      await ZB.apiRequest(`/company/posts/${id}/`, { method: "DELETE", body: JSON.stringify({}) });
      await load();
    } catch (err) {
      alert(err.message || "Could not delete");
    }
  });

  if (typeof window.syncSessionStatus === "function") window.syncSessionStatus();
})();
