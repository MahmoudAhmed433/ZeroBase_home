(function () {
  const $ = (s) => document.querySelector(s);

  function redirectIfNotCompany() {
    const u = window.ZB && ZB.getAuthUser();
    const tok = window.ZB && ZB.getAccessToken();
    if (!tok || !u || u.role !== "company") {
      window.location.href = "index.html";
      return false;
    }
    return true;
  }

  async function init() {
    if (!window.ZB) return;
    if (!redirectIfNotCompany()) return;
    await ZB.ensureCsrf();
    if (typeof window.syncSessionStatus === "function") window.syncSessionStatus();
    if (typeof window.updateRoleChrome === "function") window.updateRoleChrome();

    $("#publishForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const msg = $("#publishMsg");
      msg.textContent = "";
      const title = $("#pfTitle").value.trim();
      const category = $("#pfCategory").value.trim();
      const location = $("#pfLocation").value.trim();
      const skills = ($("#pfSkills").value || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const description = $("#pfDesc").value.trim();
      if (!title || !category || !location || !description || !skills.length) {
        msg.textContent = "Please fill all required fields.";
        msg.style.color = "#db4437";
        return;
      }
      try {
        await ZB.ensureCsrf();
        await ZB.apiRequest("/company/post/publish/", {
          method: "POST",
          body: JSON.stringify({
            title,
            category,
            location,
            description,
            skills,
            type: ($("#pfType").value || "training").toLowerCase(),
            requirements: `Skills: ${skills.join(", ")}`
          })
        });
        msg.textContent = "Published successfully. Redirecting…";
        msg.style.color = "#0f9d58";
        setTimeout(() => {
          window.location.href = "index.html";
        }, 400);
      } catch (err) {
        msg.textContent = err.message || "Could not publish.";
        msg.style.color = "#db4437";
      }
    });
  }

  void init();
})();
