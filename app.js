const API_BASE = "http://localhost:5000/api";

const form = document.getElementById("appointmentForm");
const doctorSelect = document.getElementById("doctor_id");
const list = document.getElementById("appointmentsList");
const searchInput = document.getElementById("searchInput");
const formMessage = document.getElementById("formMessage");
const submitButton = form.querySelector('button[type="submit"]');

let appointments = [];
let searchTimer;

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
  })[char]);
}

function showFormMessage(message, type = "") {
  formMessage.textContent = message;
  formMessage.className = `message ${type}`.trim();
}

async function apiRequest(path, options = {}) {
  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers: { "Content-Type": "application/json", ...(options.headers || {}) }
    });
  } catch {
    throw new Error("Cannot connect to the backend. Start the Node.js server on port 5000.");
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || "Request failed.");
  return data;
}

async function loadDoctors() {
  try {
    const doctors = await apiRequest("/doctors");
    doctorSelect.innerHTML = '<option value="">Select a doctor</option>' +
      doctors.map((doctor) =>
        `<option value="${doctor.id}">${escapeHtml(doctor.name)} · ${escapeHtml(doctor.specialty)}</option>`
      ).join("");
  } catch (error) {
    doctorSelect.innerHTML = '<option value="">Doctors unavailable</option>';
    showFormMessage(error.message, "error");
  }
}

function updateStats() {
  document.getElementById("totalCount").textContent = appointments.length;
  document.getElementById("pendingCount").textContent =
    appointments.filter((a) => a.status === "Pending").length;
  document.getElementById("confirmedCount").textContent =
    appointments.filter((a) => a.status === "Confirmed").length;
  document.getElementById("completedCount").textContent =
    appointments.filter((a) => a.status === "Completed").length;
}

function formatDate(dateString) {
  if (!dateString) return "Not set";
  const date = new Date(`${String(dateString).slice(0, 10)}T00:00:00`);
  if (Number.isNaN(date.getTime())) return escapeHtml(dateString);
  return date.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function formatTime(timeString) {
  if (!timeString) return "";
  const [hours, minutes] = String(timeString).split(":").map(Number);
  const date = new Date();
  date.setHours(hours, minutes, 0, 0);
  return date.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
}

function renderAppointments() {
  updateStats();
  document.getElementById("resultCount").textContent =
    `${appointments.length} record${appointments.length === 1 ? "" : "s"}`;

  if (!appointments.length) {
    list.innerHTML = `<div class="empty-state"><div class="empty-icon">▤</div>
      <strong>No appointments found</strong><p>Book a new appointment or try a different search.</p></div>`;
    return;
  }

  list.innerHTML = appointments.map((a) => {
    const statusClass = a.status.toLowerCase();
    const initial = (a.patient_name || "?").trim().charAt(0).toUpperCase();
    return `<article class="appointment-card" data-id="${a.id}">
      <div class="card-top">
        <div class="patient-block">
          <div class="avatar">${escapeHtml(initial)}</div>
          <div>
            <div class="patient-name">${escapeHtml(a.patient_name)}</div>
            <div class="patient-contact">${escapeHtml(a.phone)}${a.email ? ` · ${escapeHtml(a.email)}` : ""}</div>
          </div>
        </div>
        <span class="status-pill ${escapeHtml(statusClass)}">${escapeHtml(a.status)}</span>
      </div>
      <div class="card-details">
        <div><span class="detail-label">DOCTOR</span><span class="detail-value">${escapeHtml(a.doctor_name)}</span></div>
        <div><span class="detail-label">SPECIALTY</span><span class="detail-value">${escapeHtml(a.specialty)}</span></div>
        <div><span class="detail-label">DATE</span><span class="detail-value">${formatDate(a.appointment_date)}</span></div>
        <div><span class="detail-label">TIME</span><span class="detail-value">${escapeHtml(formatTime(a.appointment_time))}</span></div>
      </div>
      <p class="reason"><strong>Reason:</strong> ${escapeHtml(a.reason)}</p>
      <div class="card-actions">
        <select class="status-select" aria-label="Update status for ${escapeHtml(a.patient_name)}" data-action="status">
          ${["Pending", "Confirmed", "Completed", "Cancelled"].map((status) =>
            `<option value="${status}" ${a.status === status ? "selected" : ""}>${status}</option>`
          ).join("")}
        </select>
        <button class="delete-button" type="button" data-action="delete">Delete</button>
      </div>
    </article>`;
  }).join("");
}

async function loadAppointments(search = "") {
  list.innerHTML = `<div class="empty-state"><div class="empty-icon">↻</div><strong>Loading appointments</strong><p>Fetching the latest schedule...</p></div>`;
  try {
    appointments = await apiRequest(`/appointments${search ? `?search=${encodeURIComponent(search)}` : ""}`);
    renderAppointments();
  } catch (error) {
    appointments = [];
    updateStats();
    document.getElementById("resultCount").textContent = "Unavailable";
    list.innerHTML = `<div class="empty-state"><div class="empty-icon">!</div><strong>Could not load appointments</strong><p>${escapeHtml(error.message)}</p></div>`;
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  showFormMessage("");
  submitButton.disabled = true;
  submitButton.textContent = "Booking appointment...";

  const formData = new FormData(form);
  const payload = Object.fromEntries(formData.entries());

  try {
    await apiRequest("/appointments", { method: "POST", body: JSON.stringify(payload) });
    form.reset();
    showFormMessage("Appointment booked successfully.", "success");
    await loadAppointments(searchInput.value.trim());
  } catch (error) {
    showFormMessage(error.message, "error");
  } finally {
    submitButton.disabled = false;
    submitButton.innerHTML = "<span>＋</span> Confirm booking";
  }
});

list.addEventListener("change", async (event) => {
  const select = event.target.closest('[data-action="status"]');
  if (!select) return;
  const card = select.closest("[data-id]");
  try {
    await apiRequest(`/appointments/${card.dataset.id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status: select.value })
    });
    await loadAppointments(searchInput.value.trim());
  } catch (error) {
    window.alert(error.message);
    await loadAppointments(searchInput.value.trim());
  }
});

list.addEventListener("click", async (event) => {
  const button = event.target.closest('[data-action="delete"]');
  if (!button) return;
  const card = button.closest("[data-id]");
  if (!window.confirm("Delete this appointment permanently?")) return;
  button.disabled = true;
  try {
    await apiRequest(`/appointments/${card.dataset.id}`, { method: "DELETE" });
    await loadAppointments(searchInput.value.trim());
  } catch (error) {
    window.alert(error.message);
    button.disabled = false;
  }
});

searchInput.addEventListener("input", () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => loadAppointments(searchInput.value.trim()), 250);
});

document.getElementById("refreshButton").addEventListener("click", () => {
  loadAppointments(searchInput.value.trim());
});

const today = new Date();
const localToday = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
document.getElementById("appointment_date").min = localToday;

loadDoctors();
loadAppointments();
