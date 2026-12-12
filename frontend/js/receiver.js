/**
 * Food Rescue — Receiver Dashboard (Firebase Auth & Firestore Integration)
 * Uses Firebase Modular SDK v12.6.0.
 */

import { db } from "./firebase-config.js";
import {
  requireAuth,
  setupLogoutButton,
  createNotification,
  escapeHtml,
  formatTimestamp,
  getInitials
} from "./api.js";
import {
  collection,
  query,
  where,
  getDocs,
  addDoc,
  updateDoc,
  doc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";

const DEFAULT_FOOD_IMAGE = "https://images.unsplash.com/photo-1751776277264-987b058a4674?auto=format&fit=crop&w=900&q=80";

const state = {
  user: null,
  profile: null,
  searchQuery: "",
  selectedFoodCategory: "All",
  selectedRequestStatus: "All",
  availableFoods: [],
  myRequests: [],
  notifications: []
};

let toastTimer = null;

function showToast(message) {
  const toastEl = document.getElementById("toast-banner");
  if (!toastEl) return;

  toastEl.textContent = message;
  toastEl.classList.add("is-visible");

  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.classList.remove("is-visible");
  }, 3600);
}

function getStatusPillClass(status) {
  if (status === "Approved" || status === "Accepted" || status === "Completed") return "done";
  if (status === "Pending") return "pending";
  if (status === "Rejected") return "rejected";
  return "pending";
}

function getNotificationIcon(type) {
  if (type === "approved") {
    return `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>`;
  }
  if (type === "rejected") {
    return `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>`;
  }
  if (type === "pickup") {
    return `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/></svg>`;
  }
  return `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-7-4.5-9-9.5C1.5 7.5 4.5 4 8 4c2 0 3.4 1 4 2.3C12.6 5 14 4 16 4c3.5 0 6.5 3.5 5 7.5-2 5-9 9.5-9 9.5Z"/></svg>`;
}

function populateProfileUI(profile) {
  const name = profile.fullName || "Community Receiver";
  const initials = getInitials(name);

  const sidebarName = document.querySelector(".sidebar-user-name");
  const sidebarRole = document.querySelector(".sidebar-user-role");
  const sidebarAvatar = document.querySelector(".user-avatar-sm");
  const demoPill = document.querySelector(".demo-pill");

  if (sidebarName) sidebarName.textContent = name;
  if (sidebarRole) sidebarRole.textContent = "Verified Receiver";
  if (sidebarAvatar) sidebarAvatar.textContent = initials;
  if (demoPill) demoPill.textContent = "Connected to Firebase";

  const contactInput = document.getElementById("req-contact");
  if (contactInput && profile.phone) {
    contactInput.value = profile.phone;
  }

  const profileAvatar = document.querySelector(".profile-avatar");
  const profileName = document.querySelector(".profile-name");
  const profileDetails = document.querySelector(".profile-details-grid");
  const profileNote = document.querySelector(".profile-note");

  if (profileAvatar) profileAvatar.textContent = initials;
  if (profileName) profileName.textContent = name;
  if (profileNote) {
    profileNote.textContent = "Your profile, requests, and notifications are synced with Cloud Firestore.";
  }

  if (profileDetails) {
    profileDetails.innerHTML = `
      <div class="profile-field">
        <span class="profile-field-label">Full Name</span>
        <span class="profile-field-value">${escapeHtml(name)}</span>
      </div>
      <div class="profile-field">
        <span class="profile-field-label">Email Address</span>
        <span class="profile-field-value">${escapeHtml(profile.email || "")}</span>
      </div>
      <div class="profile-field">
        <span class="profile-field-label">Phone Number</span>
        <span class="profile-field-value">${escapeHtml(profile.phone || "Not provided")}</span>
      </div>
      <div class="profile-field">
        <span class="profile-field-label">Role</span>
        <span class="profile-field-value">${escapeHtml(profile.role || "Receiver")}</span>
      </div>
      <div class="profile-field">
        <span class="profile-field-label">Account Status</span>
        <span class="profile-field-value">${escapeHtml(profile.status || "Active")}</span>
      </div>
      <div class="profile-field">
        <span class="profile-field-label">Member Since</span>
        <span class="profile-field-value">${escapeHtml(formatTimestamp(profile.createdAt))}</span>
      </div>
    `;
  }
}

async function loadReceiverData() {
  const foodsQ = query(collection(db, "foodDonations"), where("status", "==", "Available"));
  const requestsQ = query(collection(db, "foodRequests"), where("receiverUid", "==", state.user.uid));
  const notifQ = query(collection(db, "notifications"), where("userId", "==", state.user.uid));

  const [foodSnap, reqSnap, notifSnap] = await Promise.all([
    getDocs(foodsQ),
    getDocs(requestsQ),
    getDocs(notifQ)
  ]);

  state.availableFoods = foodSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  state.myRequests = reqSnap.docs.map((r) => ({ id: r.id, ...r.data() }));
  state.notifications = notifSnap.docs.map((n) => ({ id: n.id, ...n.data() }));

  renderAll();
}

function updateStats() {
  const totalRequests = state.myRequests.length;
  const approvedCount = state.myRequests.filter((r) => r.status === "Approved" || r.status === "Accepted").length;
  const pendingCount = state.myRequests.filter((r) => r.status === "Pending").length;
  const completedRequests = state.myRequests.filter((r) => r.status === "Completed");
  const totalMealsReceived = completedRequests.reduce((sum, item) => sum + (Number(item.mealsCount) || 0), 0);
  const unreadNotifications = state.notifications.filter((n) => n.unread).length;

  document.getElementById("stat-total-requests").textContent = String(totalRequests);
  document.getElementById("stat-approved-requests").textContent = String(approvedCount);
  document.getElementById("stat-pending-requests").textContent = String(pendingCount);
  document.getElementById("stat-meals-received").textContent = totalMealsReceived.toLocaleString();

  document.getElementById("nav-available-food-count").textContent = String(state.availableFoods.length);
  document.getElementById("nav-requests-count").textContent = String(totalRequests);
  document.getElementById("nav-unread-count").textContent = String(unreadNotifications);
}

function populateFoodSuggestions() {
  const datalist = document.getElementById("food-suggestions");
  if (!datalist) return;
  datalist.innerHTML = state.availableFoods
    .map((item) => `<option value="${escapeHtml(item.foodName)}"></option>`)
    .join("");
}

function renderAvailableFoods() {
  const grid = document.getElementById("available-food-grid");
  if (!grid) return;

  const queryText = state.searchQuery.trim().toLowerCase();
  const filtered = state.availableFoods.filter((food) => {
    const matchesCategory = state.selectedFoodCategory === "All" || food.category === state.selectedFoodCategory;
    const matchesQuery = !queryText || (food.foodName || "").toLowerCase().includes(queryText);
    return matchesCategory && matchesQuery;
  });

  if (filtered.length === 0) {
    grid.innerHTML = `
      <div class="empty-state">
        <h3>No matching food donations found</h3>
        <p>Check back soon or clear your search/category filter.</p>
      </div>
    `;
    return;
  }

  grid.innerHTML = filtered
    .map((food) => `
      <article class="food-browse-card">
        <div class="food-thumb">
          <img src="${escapeHtml(food.imageUrl || DEFAULT_FOOD_IMAGE)}" alt="${escapeHtml(food.foodName)}">
          <span class="food-thumb-badge">${escapeHtml(food.category || "Food")}</span>
        </div>

        <div class="food-browse-body">
          <div>
            <h3 class="task-title">${escapeHtml(food.foodName)}</h3>
            <p class="task-donor">Donor: ${escapeHtml(food.donorName || "Community Donor")}</p>
          </div>

          <dl class="task-meta">
            <div class="task-meta-row">
              <dt>Available Quantity</dt>
              <dd>${escapeHtml(food.quantity)}</dd>
            </div>
            <div class="task-meta-row">
              <dt>Pickup Location</dt>
              <dd>${escapeHtml(food.pickupLocation)}</dd>
            </div>
            <div class="task-meta-row">
              <dt>Preparation Date</dt>
              <dd>${escapeHtml(food.preparationDate || formatTimestamp(food.createdAt))}</dd>
            </div>
            <div class="task-meta-row">
              <dt>Expiry Date/Time</dt>
              <dd>${escapeHtml(food.expiryTime || "N/A")}</dd>
            </div>
          </dl>

          <div class="action-row task-actions">
            <button type="button" class="btn btn-outline" data-view-food="${escapeHtml(food.id)}">
              View Details
            </button>
            <button type="button" class="btn btn-primary" data-request-food="${escapeHtml(food.id)}">
              Request Food
            </button>
          </div>
        </div>
      </article>
    `)
    .join("");
}

function renderMyRequests() {
  const grid = document.getElementById("my-requests-grid");
  if (!grid) return;

  const filtered = state.selectedRequestStatus === "All"
    ? state.myRequests
    : state.myRequests.filter((r) => {
        if (state.selectedRequestStatus === "Approved") {
          return r.status === "Approved" || r.status === "Accepted";
        }
        return r.status === state.selectedRequestStatus;
      });

  if (filtered.length === 0) {
    grid.innerHTML = `
      <div class="empty-state">
        <h3>No ${state.selectedRequestStatus === "All" ? "" : escapeHtml(state.selectedRequestStatus.toLowerCase()) + " "}requests found</h3>
        <p>Browse available food above and submit a request to see it tracked here.</p>
      </div>
    `;
    return;
  }

  grid.innerHTML = filtered
    .map((req) => `
      <article class="task-card">
        <div class="task-card-top">
          <span class="task-category">${escapeHtml(req.fulfillment || "Self Pickup")}</span>
          <span class="status-pill ${getStatusPillClass(req.status)}">${escapeHtml(req.status)}</span>
        </div>

        <div>
          <h3 class="task-title">${escapeHtml(req.foodName)}</h3>
          <p class="task-donor">${escapeHtml(req.donorInfo || "Community Donor")}</p>
        </div>

        <dl class="task-meta">
          <div class="task-meta-row">
            <dt>Requested Quantity</dt>
            <dd>${escapeHtml(req.requestedQuantity)}</dd>
          </div>
          <div class="task-meta-row">
            <dt>Request Date</dt>
            <dd>${escapeHtml(formatTimestamp(req.createdAt))}</dd>
          </div>
          <div class="task-meta-row">
            <dt>Beneficiaries</dt>
            <dd>${escapeHtml(req.beneficiaries)} people</dd>
          </div>
        </dl>

        <div class="task-actions">
          <button type="button" class="btn btn-outline btn-block" data-view-request="${escapeHtml(req.id)}">
            View Details
          </button>
        </div>
      </article>
    `)
    .join("");
}

function renderRequestHistory() {
  const tbody = document.getElementById("request-history-body");
  if (!tbody) return;

  const completed = state.myRequests.filter((r) => r.status === "Completed");
  if (completed.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="6">No completed requests in your history yet.</td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = completed
    .map((item) => `
      <tr>
        <td><strong>${escapeHtml(item.foodName)}</strong></td>
        <td>${escapeHtml((item.donorInfo || "Community Donor").split("•")[0].trim())}</td>
        <td>${escapeHtml(item.requestedQuantity)}</td>
        <td>${escapeHtml(formatTimestamp(item.createdAt))}</td>
        <td>${escapeHtml(formatTimestamp(item.updatedAt || item.createdAt))}</td>
        <td><span class="status-pill done">Completed</span></td>
      </tr>
    `)
    .join("");
}

function renderNotifications() {
  const listEl = document.getElementById("notifications-list");
  if (!listEl) return;

  if (state.notifications.length === 0) {
    listEl.innerHTML = `
      <div class="empty-state">
        <h3>No notifications right now</h3>
        <p>Updates about your food requests and pickups will appear here.</p>
      </div>
    `;
    return;
  }

  listEl.innerHTML = state.notifications
    .map((notif) => `
      <article class="notification-item ${notif.unread ? "is-unread" : ""}">
        <div class="notification-main">
          <div class="notification-icon ${escapeHtml(notif.type || "info")}" aria-hidden="true">
            ${getNotificationIcon(notif.type)}
          </div>
          <div>
            <h3 class="notification-title">${escapeHtml(notif.title)}</h3>
            <p class="notification-message">${escapeHtml(notif.message)}</p>
            <p class="notification-time">${escapeHtml(formatTimestamp(notif.createdAt))}</p>
          </div>
        </div>

        <div class="notification-actions">
          ${notif.unread ? `<span class="unread-dot" title="Unread notification"></span>` : ""}
          ${notif.unread ? `<button type="button" class="filter-chip" data-mark-read="${escapeHtml(notif.id)}">Mark Read</button>` : ""}
        </div>
      </article>
    `)
    .join("");
}

function renderAll() {
  updateStats();
  populateFoodSuggestions();
  renderAvailableFoods();
  renderMyRequests();
  renderRequestHistory();
  renderNotifications();
}

function prefillRequestForm(foodId) {
  const food = state.availableFoods.find((f) => f.id === foodId);
  if (!food) return;

  const foodNameInput = document.getElementById("req-food-name");
  const quantityInput = document.getElementById("req-quantity");
  const requestSection = document.getElementById("request-food");

  if (foodNameInput) {
    foodNameInput.value = food.foodName;
    foodNameInput.dataset.donationId = food.id;
  }
  if (quantityInput) {
    quantityInput.value = food.quantity;
    quantityInput.focus();
  }
  if (requestSection) {
    requestSection.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  showToast(`Selected "${food.foodName}" in the Request Food form.`);
}

function closeModal() {
  const modal = document.getElementById("details-modal");
  if (modal) modal.classList.remove("is-open");
}

function openFoodDetailsModal(foodId) {
  const food = state.availableFoods.find((f) => f.id === foodId);
  if (!food) return;

  const modal = document.getElementById("details-modal");
  document.getElementById("modal-title").textContent = food.foodName;
  document.getElementById("modal-body").innerHTML = `
    <div class="status-badges">
      <span class="task-category">${escapeHtml(food.category || "Food")}</span>
      <span class="status-pill done">Available Now</span>
    </div>
    <p class="modal-notes">${escapeHtml(food.description || "Fresh surplus food donation.")}</p>
    <dl class="task-meta">
      <div class="task-meta-row"><dt>Donor</dt><dd>${escapeHtml(food.donorName || "Community Donor")}</dd></div>
      <div class="task-meta-row"><dt>Donor Contact</dt><dd>${escapeHtml(food.donorContact || "N/A")}</dd></div>
      <div class="task-meta-row"><dt>Available Quantity</dt><dd>${escapeHtml(food.quantity)}</dd></div>
      <div class="task-meta-row"><dt>Pickup Location</dt><dd>${escapeHtml(food.pickupLocation)}</dd></div>
      <div class="task-meta-row"><dt>Preparation Date</dt><dd>${escapeHtml(food.preparationDate || formatTimestamp(food.createdAt))}</dd></div>
      <div class="task-meta-row"><dt>Expiry Date/Time</dt><dd>${escapeHtml(food.expiryTime || "N/A")}</dd></div>
    </dl>
  `;
  document.getElementById("modal-footer").innerHTML = `
    <button type="button" class="btn btn-outline" data-close-modal>Close</button>
    <button type="button" class="btn btn-primary" data-modal-request-food="${escapeHtml(food.id)}">Request This Food</button>
  `;
  modal.classList.add("is-open");
}

function openRequestDetailsModal(requestId) {
  const req = state.myRequests.find((r) => r.id === requestId);
  if (!req) return;

  const modal = document.getElementById("details-modal");
  document.getElementById("modal-title").textContent = req.foodName;
  document.getElementById("modal-body").innerHTML = `
    <div class="status-badges">
      <span class="task-category">${escapeHtml(req.fulfillment || "Self Pickup")}</span>
      <span class="status-pill ${getStatusPillClass(req.status)}">${escapeHtml(req.status)}</span>
    </div>
    <p class="modal-notes">${req.notes ? escapeHtml(req.notes) : "No additional notes provided."}</p>
    <dl class="task-meta">
      <div class="task-meta-row"><dt>Donor Information</dt><dd>${escapeHtml(req.donorInfo || "Community Donor")}</dd></div>
      <div class="task-meta-row"><dt>Requested Quantity</dt><dd>${escapeHtml(req.requestedQuantity)}</dd></div>
      <div class="task-meta-row"><dt>Beneficiaries</dt><dd>${escapeHtml(req.beneficiaries)} people</dd></div>
      <div class="task-meta-row"><dt>Contact Number</dt><dd>${escapeHtml(req.contactNumber)}</dd></div>
      <div class="task-meta-row"><dt>Request Date</dt><dd>${escapeHtml(formatTimestamp(req.createdAt))}</dd></div>
    </dl>
  `;
  document.getElementById("modal-footer").innerHTML = `
    <button type="button" class="btn btn-outline" data-close-modal>Close</button>
  `;
  modal.classList.add("is-open");
}

function setInputError(input, errorEl, message) {
  if (input) input.classList.add("is-invalid");
  if (errorEl) {
    errorEl.textContent = message;
    errorEl.classList.add("is-visible");
  }
}

function clearInputError(input, errorEl) {
  if (input) input.classList.remove("is-invalid");
  if (errorEl) {
    errorEl.textContent = "";
    errorEl.classList.remove("is-visible");
  }
}

function initRequestForm() {
  const form = document.getElementById("food-request-form");
  if (!form) return;

  const foodNameInput = document.getElementById("req-food-name");
  const foodNameError = document.getElementById("req-food-name-error");
  const quantityInput = document.getElementById("req-quantity");
  const quantityError = document.getElementById("req-quantity-error");
  const beneficiariesInput = document.getElementById("req-beneficiaries");
  const beneficiariesError = document.getElementById("req-beneficiaries-error");
  const contactInput = document.getElementById("req-contact");
  const contactError = document.getElementById("req-contact-error");
  const fulfillmentSelect = document.getElementById("req-fulfillment");
  const notesInput = document.getElementById("req-notes");
  const submitBtn = form.querySelector('button[type="submit"]');

  [
    [foodNameInput, foodNameError],
    [quantityInput, quantityError],
    [beneficiariesInput, beneficiariesError],
    [contactInput, contactError]
  ].forEach(([input, errEl]) => {
    if (input) input.addEventListener("input", () => clearInputError(input, errEl));
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    let isValid = true;
    const foodName = foodNameInput.value.trim();
    if (!foodName) {
      setInputError(foodNameInput, foodNameError, "Please enter or select a food name.");
      isValid = false;
    }

    const quantity = quantityInput.value.trim();
    if (!quantity) {
      setInputError(quantityInput, quantityError, "Please specify the requested quantity.");
      isValid = false;
    }

    const beneficiariesVal = Number(beneficiariesInput.value);
    if (!beneficiariesInput.value || Number.isNaN(beneficiariesVal) || beneficiariesVal < 1) {
      setInputError(beneficiariesInput, beneficiariesError, "Please enter at least 1 beneficiary.");
      isValid = false;
    }

    const contactVal = contactInput.value.trim();
    const digits = contactVal.replace(/\D/g, "");
    if (!contactVal || digits.length < 7) {
      setInputError(contactInput, contactError, "Please enter a valid contact phone number.");
      isValid = false;
    }

    if (!isValid) {
      showToast("Please complete the highlighted fields in the request form.");
      return;
    }

    const matchedFood = state.availableFoods.find(
      (f) => f.id === foodNameInput.dataset.donationId || (f.foodName || "").toLowerCase() === foodName.toLowerCase()
    );

    if (matchedFood) {
      const duplicate = state.myRequests.some(
        (r) => r.donationId === matchedFood.id && r.status !== "Rejected"
      );
      if (duplicate) {
        showToast(`You already have an active request for "${matchedFood.foodName}".`);
        return;
      }
    }

    submitBtn.disabled = true;
    submitBtn.textContent = "Submitting...";

    try {
      await addDoc(collection(db, "foodRequests"), {
        receiverUid: state.user.uid,
        receiverName: state.profile.fullName || "Community Receiver",
        donorUid: matchedFood ? matchedFood.donorUid : "",
        donorInfo: matchedFood ? `${matchedFood.donorName || "Donor"} • ${matchedFood.pickupLocation}` : "Community Donor",
        donationId: matchedFood ? matchedFood.id : "",
        foodName,
        requestedQuantity: quantity,
        beneficiaries: beneficiariesVal,
        contactNumber: contactVal,
        fulfillment: fulfillmentSelect.value,
        notes: notesInput.value.trim(),
        mealsCount: matchedFood ? (Number(matchedFood.mealsCount) || beneficiariesVal) : beneficiariesVal,
        status: "Pending",
        createdAt: serverTimestamp()
      });

      if (matchedFood && matchedFood.donorUid) {
        await createNotification({
          userId: matchedFood.donorUid,
          title: "New Food Request",
          message: `${state.profile.fullName || "A receiver"} requested ${quantity} of ${foodName}.`,
          type: "pickup"
        });
      }

      form.reset();
      delete foodNameInput.dataset.donationId;
      if (state.profile.phone) contactInput.value = state.profile.phone;

      await loadReceiverData();
      showToast(`Submitted request for "${foodName}"!`);
      const myRequestsSection = document.getElementById("my-requests");
      if (myRequestsSection) myRequestsSection.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (error) {
      showToast(`Failed to submit request: ${error.message}`);
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "Submit Request";
    }
  });
}

function initBrowseAndRequestsInteractions() {
  const searchInput = document.getElementById("food-search");
  if (searchInput) {
    searchInput.addEventListener("input", () => {
      state.searchQuery = searchInput.value;
      renderAvailableFoods();
    });
  }

  document.querySelectorAll("[data-food-category]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("[data-food-category]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.selectedFoodCategory = btn.getAttribute("data-food-category") || "All";
      renderAvailableFoods();
    });
  });

  document.querySelectorAll("[data-request-status]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("[data-request-status]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.selectedRequestStatus = btn.getAttribute("data-request-status") || "All";
      renderMyRequests();
    });
  });

  const foodGrid = document.getElementById("available-food-grid");
  if (foodGrid) {
    foodGrid.addEventListener("click", (event) => {
      const viewBtn = event.target.closest("[data-view-food]");
      if (viewBtn) return openFoodDetailsModal(viewBtn.getAttribute("data-view-food"));
      const reqBtn = event.target.closest("[data-request-food]");
      if (reqBtn) prefillRequestForm(reqBtn.getAttribute("data-request-food"));
    });
  }

  const requestsGrid = document.getElementById("my-requests-grid");
  if (requestsGrid) {
    requestsGrid.addEventListener("click", (event) => {
      const viewBtn = event.target.closest("[data-view-request]");
      if (viewBtn) openRequestDetailsModal(viewBtn.getAttribute("data-view-request"));
    });
  }

  const notificationsList = document.getElementById("notifications-list");
  if (notificationsList) {
    notificationsList.addEventListener("click", async (event) => {
      const readBtn = event.target.closest("[data-mark-read]");
      if (!readBtn) return;
      const notifId = readBtn.getAttribute("data-mark-read");
      try {
        await updateDoc(doc(db, "notifications", notifId), { unread: false });
        await loadReceiverData();
        showToast("Notification marked as read.");
      } catch (error) {
        showToast(`Error updating notification: ${error.message}`);
      }
    });
  }

  const markAllReadBtn = document.getElementById("mark-all-read-btn");
  if (markAllReadBtn) {
    markAllReadBtn.addEventListener("click", async () => {
      try {
        const unread = state.notifications.filter((n) => n.unread);
        await Promise.all(unread.map((n) => updateDoc(doc(db, "notifications", n.id), { unread: false })));
        await loadReceiverData();
        showToast("All notifications marked as read.");
      } catch (error) {
        showToast(`Error updating notifications: ${error.message}`);
      }
    });
  }

  const modal = document.getElementById("details-modal");
  const modalCloseBtn = document.getElementById("modal-close-btn");
  if (modalCloseBtn) modalCloseBtn.addEventListener("click", closeModal);
  if (modal) {
    modal.addEventListener("click", (event) => {
      if (event.target === modal || event.target.closest("[data-close-modal]")) {
        closeModal();
        return;
      }
      const modalRequestBtn = event.target.closest("[data-modal-request-food]");
      if (modalRequestBtn) {
        const foodId = modalRequestBtn.getAttribute("data-modal-request-food");
        closeModal();
        prefillRequestForm(foodId);
      }
    });
  }
}

function initSidebarNavigation() {
  const sidebar = document.getElementById("sidebar");
  const backdrop = document.getElementById("sidebar-backdrop");
  const openBtn = document.getElementById("menu-toggle-btn");
  const closeBtn = document.getElementById("sidebar-close-btn");
  const navLinks = document.querySelectorAll("[data-nav-link]");

  function openSidebar() {
    if (!sidebar || !backdrop) return;
    sidebar.classList.add("is-open");
    backdrop.classList.add("is-open");
    if (openBtn) openBtn.setAttribute("aria-expanded", "true");
  }

  function closeSidebar() {
    if (!sidebar || !backdrop) return;
    sidebar.classList.remove("is-open");
    backdrop.classList.remove("is-open");
    if (openBtn) openBtn.setAttribute("aria-expanded", "false");
  }

  if (openBtn) openBtn.addEventListener("click", openSidebar);
  if (closeBtn) closeBtn.addEventListener("click", closeSidebar);
  if (backdrop) backdrop.addEventListener("click", closeSidebar);

  navLinks.forEach((link) => {
    link.addEventListener("click", () => {
      navLinks.forEach((item) => item.classList.remove("active"));
      link.classList.add("active");
      closeSidebar();
    });
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeSidebar();
      closeModal();
    }
  });
}

document.addEventListener("DOMContentLoaded", async () => {
  setupLogoutButton();
  initSidebarNavigation();
  initRequestForm();
  initBrowseAndRequestsInteractions();

  try {
    const { user, profile } = await requireAuth("Receiver");
    state.user = user;
    state.profile = profile;
    populateProfileUI(profile);
    await loadReceiverData();
  } catch (error) {
    if (error && error.message !== "Unauthenticated" && error.message !== "Unauthorized role") {
      showToast(`Unable to load receiver dashboard: ${error.message}`);
    }
  }
});
