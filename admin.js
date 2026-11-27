const sb = window.supabase.createClient(
  APP_CONFIG.SUPABASE_URL,
  APP_CONFIG.SUPABASE_ANON_KEY
);

const adminGate = document.getElementById("adminGate");
const adminStatusMsg = document.getElementById("adminStatusMsg");
const adminDashboard = document.getElementById("adminDashboard");
const adminLogoutBtn = document.getElementById("adminLogoutBtn");

const schoolDataForm = document.getElementById("schoolDataForm");
const adminSchoolList = document.getElementById("adminSchoolList");
const pendingUploadsList = document.getElementById("pendingUploadsList");
const adminCommentsList = document.getElementById("adminCommentsList");

let activeAdminUser = null;

function escapeHtml(text) {
  const div = document.createElement("div");
  div.textContent = text || "";
  return div.innerHTML;
}

async function checkAdminSession() {
  const { data: { session } } = await sb.auth.getSession();
  const user = session?.user;

  if (!user) {
    adminStatusMsg.innerHTML =
      'Aap logged in nahi hain. Pehle <a href="./index.html">Main Site</a> par apni Admin Gmail se login karein.';
    return;
  }

  const { data: profile, error } = await sb
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  const matchesConfigAdmin =
    user.email?.toLowerCase() === (APP_CONFIG.ADMIN_EMAIL || "").toLowerCase();

  if (error || !profile || (profile.role !== "admin" && !matchesConfigAdmin)) {
    adminStatusMsg.textContent =
      "Access denied: Yeh account admin nahi hai. Supabase profiles table mein is email ka role 'admin' set hona chahiye.";
    return;
  }

  activeAdminUser = user;
  adminLogoutBtn.classList.remove("hidden");
  adminGate.classList.add("hidden");
  adminDashboard.classList.remove("hidden");

  await Promise.all([
    loadAdminSchoolData(),
    loadPendingUploads(),
    loadAdminComments()
  ]);
}

adminLogoutBtn.addEventListener("click", async () => {
  await sb.auth.signOut();
  window.location.href = "./index.html";
});

// 1. School Data Add & Delete
async function loadAdminSchoolData() {
  const { data, error } = await sb
    .from("school_data")
    .select("*")
    .order("updated_at", { ascending: false });

  if (error) {
    adminSchoolList.innerHTML = `<p class="muted">Error loading school data.</p>`;
    return;
  }

  if (!data || data.length === 0) {
    adminSchoolList.innerHTML = `<p class="muted">Koi school record nahi hai.</p>`;
    return;
  }

  adminSchoolList.innerHTML = data
    .map(
      (item) => `
      <div class="item-card">
        <div class="item-title">[${escapeHtml(item.category)}] ${escapeHtml(item.title)}</div>
        <div>${escapeHtml(item.content)}</div>
        <div class="item-meta">
          <button class="btn btn-small btn-secondary" onclick="deleteSchoolItem('${item.id}')">Delete</button>
        </div>
      </div>
    `
    )
    .join("");
}

schoolDataForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!activeAdminUser) return;

  const category = document.getElementById("dataCategory").value.trim().toLowerCase();
  const title = document.getElementById("dataTitle").value.trim();
  const content = document.getElementById("dataContent").value.trim();

  const { error } = await sb.from("school_data").insert({
    category,
    title,
    content,
    updated_by: activeAdminUser.id,
    updated_at: new Date().toISOString()
  });

  if (error) {
    alert("Save karne mein dikkat aayi: " + error.message);
    return;
  }

  schoolDataForm.reset();
  await loadAdminSchoolData();
  alert("Update save ho gaya—main platform aur AI ko ab yeh naya data milega.");
});

window.deleteSchoolItem = async function (id) {
  const { error } = await sb.from("school_data").delete().eq("id", id);
  if (error) {
    alert("Delete nahi ho saka: " + error.message);
    return;
  }
  await loadAdminSchoolData();
};

// 2. Pending Student Uploads Approve / Reject
async function loadPendingUploads() {
  const { data, error } = await sb
    .from("student_uploads")
    .select("*")
    .eq("status", "pending")
    .order("created_at", { ascending: false });

  if (error) {
    pendingUploadsList.innerHTML = `<p class="muted">Pending uploads load karne mein error.</p>`;
    return;
  }

  if (!data || data.length === 0) {
    pendingUploadsList.innerHTML = `<p class="muted">Koi pending upload nahi hai.</p>`;
    return;
  }

  pendingUploadsList.innerHTML = data
    .map(
      (u) => `
      <div class="item-card">
        <div class="item-title">${escapeHtml(u.title)}</div>
        ${u.description ? `<div>${escapeHtml(u.description)}</div>` : ""}
        <div class="item-meta">
          ${escapeHtml(u.student_name)} (Class ${escapeHtml(u.class_name)}, Roll ${escapeHtml(u.roll_no)}) •
          <a href="${escapeHtml(u.file_url)}" target="_blank" rel="noopener noreferrer">Check Link</a>
        </div>
        <div class="auth-actions" style="margin-top:8px;">
          <button class="btn btn-small btn-primary" onclick="updateUploadStatus('${u.id}', 'approved')">Approve</button>
          <button class="btn btn-small btn-secondary" onclick="updateUploadStatus('${u.id}', 'rejected')">Reject</button>
        </div>
      </div>
    `
    )
    .join("");
}

window.updateUploadStatus = async function (id, newStatus) {
  const { error } = await sb
    .from("student_uploads")
    .update({ status: newStatus })
    .eq("id", id);

  if (error) {
    alert("Status update nahi ho saka: " + error.message);
    return;
  }
  await loadPendingUploads();
};

// 3. Moderate Comments
async function loadAdminComments() {
  const { data, error } = await sb
    .from("comments")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(40);

  if (error) {
    adminCommentsList.innerHTML = `<p class="muted">Comments load karne mein error.</p>`;
    return;
  }

  if (!data || data.length === 0) {
    adminCommentsList.innerHTML = `<p class="muted">Koi comment nahi hai.</p>`;
    return;
  }

  adminCommentsList.innerHTML = data
    .map(
      (c) => `
      <div class="item-card">
        <div>${escapeHtml(c.comment_text)}</div>
        <div class="item-meta">
          ${escapeHtml(c.student_name)} (Class ${escapeHtml(c.class_name)}, Roll ${escapeHtml(c.roll_no)})
        </div>
        <div style="margin-top:8px;">
          <button class="btn btn-small btn-secondary" onclick="deleteCommentItem('${c.id}')">Delete Comment</button>
        </div>
      </div>
    `
    )
    .join("");
}

window.deleteCommentItem = async function (id) {
  const { error } = await sb.from("comments").delete().eq("id", id);
  if (error) {
    alert("Comment delete nahi ho saka: " + error.message);
    return;
  }
  await loadAdminComments();
};

checkAdminSession();
