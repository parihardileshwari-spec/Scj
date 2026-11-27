const sb = window.supabase.createClient(
  APP_CONFIG.SUPABASE_URL,
  APP_CONFIG.SUPABASE_ANON_KEY
);

let currentUser = null;
let currentProfile = null;
let cachedSchoolContext = "";

// DOM Elements
const loginBtn = document.getElementById("loginBtn");
const logoutBtn = document.getElementById("logoutBtn");
const adminLink = document.getElementById("adminLink");
const userBanner = document.getElementById("userBanner");
const userInfoText = document.getElementById("userInfoText");
const editProfileBtn = document.getElementById("editProfileBtn");

const profileModal = document.getElementById("profileModal");
const profileForm = document.getElementById("profileForm");
const fullNameInput = document.getElementById("fullNameInput");
const classInput = document.getElementById("classInput");
const rollInput = document.getElementById("rollInput");

const schoolDataList = document.getElementById("schoolDataList");
const chatBox = document.getElementById("chatBox");
const chatForm = document.getElementById("chatForm");
const questionInput = document.getElementById("questionInput");
const askBtn = document.getElementById("askBtn");

const uploadLockMsg = document.getElementById("uploadLockMsg");
const uploadForm = document.getElementById("uploadForm");
const approvedUploadsList = document.getElementById("approvedUploadsList");

const commentLockMsg = document.getElementById("commentLockMsg");
const commentForm = document.getElementById("commentForm");
const commentsList = document.getElementById("commentsList");

// Escape HTML to prevent XSS
function escapeHtml(text) {
  const div = document.createElement("div");
  div.textContent = text || "";
  return div.innerHTML;
}

// 1. Auth & Profile Management
async function initAuth() {
  const { data: { session } } = await sb.auth.getSession();
  await handleSession(session);

  sb.auth.onAuthStateChange(async (_event, newSession) => {
    await handleSession(newSession);
  });
}

async function handleSession(session) {
  currentUser = session?.user || null;

  if (!currentUser) {
    currentProfile = null;
    loginBtn.classList.remove("hidden");
    logoutBtn.classList.add("hidden");
    adminLink.classList.add("hidden");
    userBanner.classList.add("hidden");
    profileModal.classList.add("hidden");
    uploadForm.classList.add("hidden");
    uploadLockMsg.classList.remove("hidden");
    commentForm.classList.add("hidden");
    commentLockMsg.classList.remove("hidden");
    return;
  }

  loginBtn.classList.add("hidden");
  logoutBtn.classList.remove("hidden");
  await loadOrCreateProfile();
}

async function loadOrCreateProfile() {
  const { data, error } = await sb
    .from("profiles")
    .select("*")
    .eq("id", currentUser.id)
    .maybeSingle();

  if (error) {
    console.error("Profile fetch error:", error.message);
    return;
  }

  let profile = data;
  if (!profile) {
    const defaultName = currentUser.user_metadata?.full_name || currentUser.email.split("@")[0];
    const { data: inserted, error: insertErr } = await sb
      .from("profiles")
      .insert({
        id: currentUser.id,
        email: currentUser.email,
        full_name: defaultName,
        role: "student"
      })
      .select()
      .single();

    if (insertErr) {
      alert("Profile banane mein dikkat aayi: " + insertErr.message);
      return;
    }
    profile = inserted;
  }

  currentProfile = profile;
  updateProfileUI();
}

function updateProfileUI() {
  if (!currentProfile) return;

  const isAdmin =
    currentProfile.role === "admin" ||
    currentProfile.email?.toLowerCase() === (APP_CONFIG.ADMIN_EMAIL || "").toLowerCase();

  if (isAdmin) {
    adminLink.classList.remove("hidden");
  } else {
    adminLink.classList.add("hidden");
  }

  const hasClassAndRoll =
    Boolean(currentProfile.class_name?.trim()) && Boolean(currentProfile.roll_no?.trim());

  userBanner.classList.remove("hidden");
  if (hasClassAndRoll) {
    userInfoText.textContent = `${currentProfile.full_name || currentProfile.email} | Class: ${currentProfile.class_name} | Roll No: ${currentProfile.roll_no}`;
    profileModal.classList.add("hidden");
    uploadLockMsg.classList.add("hidden");
    uploadForm.classList.remove("hidden");
    commentLockMsg.classList.add("hidden");
    commentForm.classList.remove("hidden");
  } else {
    userInfoText.textContent = `Welcome ${currentProfile.email} — Kripya Class aur Roll No save karein`;
    fullNameInput.value = currentProfile.full_name || "";
    profileModal.classList.remove("hidden");
    uploadForm.classList.add("hidden");
    uploadLockMsg.classList.remove("hidden");
    commentForm.classList.add("hidden");
    commentLockMsg.classList.remove("hidden");
  }
}

loginBtn.addEventListener("click", async () => {
  const { error } = await sb.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: window.location.origin + window.location.pathname
    }
  });
  if (error) alert("Google Login error: " + error.message);
});

logoutBtn.addEventListener("click", async () => {
  await sb.auth.signOut();
});

editProfileBtn.addEventListener("click", () => {
  if (!currentProfile) return;
  fullNameInput.value = currentProfile.full_name || "";
  classInput.value = currentProfile.class_name || "";
  rollInput.value = currentProfile.roll_no || "";
  profileModal.classList.remove("hidden");
});

profileForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentUser) return;

  const fullName = fullNameInput.value.trim();
  const className = classInput.value.trim();
  const rollNo = rollInput.value.trim();

  const { data, error } = await sb
    .from("profiles")
    .update({
      full_name: fullName,
      class_name: className,
      roll_no: rollNo,
      updated_at: new Date().toISOString()
    })
    .eq("id", currentUser.id)
    .select()
    .single();

  if (error) {
    alert("Profile save nahi ho saki: " + error.message);
    return;
  }

  currentProfile = data;
  updateProfileUI();
});

// 2. Load School Data (Admin se updated data)
async function loadSchoolData() {
  const { data, error } = await sb
    .from("school_data")
    .select("*")
    .order("updated_at", { ascending: false });

  if (error) {
    schoolDataList.innerHTML = `<p class="muted">Error loading school data.</p>`;
    return;
  }

  if (!data || data.length === 0) {
    schoolDataList.innerHTML = `<p class="muted">Abhi koi school notice ya note add nahi hua hai.</p>`;
    cachedSchoolContext = "";
    return;
  }

  cachedSchoolContext = data
    .map((item) => `[${item.category.toUpperCase()}] ${item.title}: ${item.content}`)
    .join("\n");

  schoolDataList.innerHTML = data
    .map(
      (item) => `
      <div class="item-card">
        <div class="item-title">[${escapeHtml(item.category)}] ${escapeHtml(item.title)}</div>
        <div>${escapeHtml(item.content)}</div>
      </div>
    `
    )
    .join("");
}

// 3. AI Chat Integration (/ask)
function appendMessage(text, sender) {
  const div = document.createElement("div");
  div.className = `msg ${sender}`;
  div.textContent = text;
  chatBox.appendChild(div);
  chatBox.scrollTop = chatBox.scrollHeight;
  return div;
}

chatForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const question = questionInput.value.trim();
  if (!question) return;

  appendMessage(question, "user");
  questionInput.value = "";
  askBtn.disabled = true;
  const loadingBubble = appendMessage("Soch raha hoon...", "bot");

  try {
    const res = await fetch(`${APP_CONFIG.BACKEND_URL}/ask`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        question,
        school_context: cachedSchoolContext || null
      })
    });

    const result = await res.json();
    if (!res.ok) {
      loadingBubble.textContent = result.detail || "Server se jawab nahi mil saka.";
    } else {
      loadingBubble.textContent = result.answer;
    }
  } catch (_err) {
    loadingBubble.textContent = "Backend server se connection nahi ho paya. Thodi der baad try karein.";
  } finally {
    askBtn.disabled = false;
  }
});

// 4. Student Uploads
async function loadApprovedUploads() {
  const { data, error } = await sb
    .from("student_uploads")
    .select("*")
    .eq("status", "approved")
    .order("created_at", { ascending: false });

  if (error) {
    approvedUploadsList.innerHTML = `<p class="muted">Uploads load karne mein error.</p>`;
    return;
  }

  if (!data || data.length === 0) {
    approvedUploadsList.innerHTML = `<p class="muted">Abhi koi approved student upload nahi hai.</p>`;
    return;
  }

  approvedUploadsList.innerHTML = data
    .map(
      (u) => `
      <div class="item-card">
        <div class="item-title">${escapeHtml(u.title)}</div>
        ${u.description ? `<div>${escapeHtml(u.description)}</div>` : ""}
        <div class="item-meta">
          By ${escapeHtml(u.student_name)} (Class ${escapeHtml(u.class_name)}, Roll ${escapeHtml(u.roll_no)}) —
          <a href="${escapeHtml(u.file_url)}" target="_blank" rel="noopener noreferrer">Open Resource</a>
        </div>
      </div>
    `
    )
    .join("");
}

uploadForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentUser || !currentProfile) return;

  const title = document.getElementById("uploadTitle").value.trim();
  const fileUrl = document.getElementById("uploadUrl").value.trim();
  const description = document.getElementById("uploadDesc").value.trim();

  const { error } = await sb.from("student_uploads").insert({
    user_id: currentUser.id,
    student_name: currentProfile.full_name || currentProfile.email,
    class_name: currentProfile.class_name,
    roll_no: currentProfile.roll_no,
    title,
    description,
    file_url: fileUrl,
    status: "pending"
  });

  if (error) {
    alert("Upload submit nahi ho saka: " + error.message);
    return;
  }

  uploadForm.reset();
  alert("Aapka note submit ho gaya hai! Admin approve karte hi yeh sabko dikhne lagega.");
});

// 5. Comments Section
async function loadComments() {
  const { data, error } = await sb
    .from("comments")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) {
    commentsList.innerHTML = `<p class="muted">Comments load karne mein error.</p>`;
    return;
  }

  if (!data || data.length === 0) {
    commentsList.innerHTML = `<p class="muted">Pehla comment aap likhein!</p>`;
    return;
  }

  commentsList.innerHTML = data
    .map(
      (c) => `
      <div class="item-card">
        <div>${escapeHtml(c.comment_text)}</div>
        <div class="item-meta">
          ${escapeHtml(c.student_name)} • Class ${escapeHtml(c.class_name)} • Roll ${escapeHtml(c.roll_no)}
        </div>
      </div>
    `
    )
    .join("");
}

commentForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentUser || !currentProfile) return;

  const commentInput = document.getElementById("commentInput");
  const text = commentInput.value.trim();
  if (!text) return;

  const { error } = await sb.from("comments").insert({
    user_id: currentUser.id,
    student_name: currentProfile.full_name || currentProfile.email,
    class_name: currentProfile.class_name,
    roll_no: currentProfile.roll_no,
    comment_text: text
  });

  if (error) {
    alert("Comment post nahi ho saka: " + error.message);
    return;
  }

  commentInput.value = "";
  await loadComments();
});

// Initialize everything
(async function startApp() {
  await initAuth();
  await Promise.all([loadSchoolData(), loadApprovedUploads(), loadComments()]);
})();
