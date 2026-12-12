/**
 * Food Rescue — Firebase Authentication & Form Validation
 * Handles login.html and register.html using Firebase Modular SDK v12.6.0.
 */

import { auth, db } from "./firebase-config.js";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  sendPasswordResetEmail,
  setPersistence,
  browserLocalPersistence,
  browserSessionPersistence
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";
import {
  doc,
  setDoc,
  getDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_REGEX = /^[+]?[\d\s()-]{7,18}$/;

const ALLOWED_REGISTER_ROLES = new Set(["Donor", "Receiver", "Volunteer"]);

const ROLE_DASHBOARDS = {
  Donor: "donor-dashboard.html",
  Receiver: "receiver-dashboard.html",
  Volunteer: "volunteer-dashboard.html",
  Admin: "admin-dashboard.html"
};

const EYE_OPEN_SVG = `
  <svg class="icon-eye" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/>
    <circle cx="12" cy="12" r="3"/>
  </svg>
`;

const EYE_OFF_SVG = `
  <svg class="icon-eye" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
    <path d="M17.94 17.94A10.94 10.94 0 0 1 12 19c-6.5 0-10-7-10-7a18.4 18.4 0 0 1 5.06-5.94"/>
    <path d="M9.9 4.24A10.9 10.9 0 0 1 12 4c6.5 0 10 7 10 7a18.5 18.5 0 0 1-2.16 3.19"/>
    <path d="m14.12 14.12a3 3 0 1 1-4.24-4.24"/>
    <line x1="2" y1="2" x2="22" y2="22"/>
  </svg>
`;

function setFieldError(inputEl, errorEl, message) {
  if (inputEl) {
    inputEl.classList.add("is-invalid");
    inputEl.setAttribute("aria-invalid", "true");
  }
  if (errorEl) {
    errorEl.textContent = message;
    errorEl.classList.add("is-visible");
  }
}

function clearFieldError(inputEl, errorEl) {
  if (inputEl) {
    inputEl.classList.remove("is-invalid");
    inputEl.removeAttribute("aria-invalid");
  }
  if (errorEl) {
    errorEl.textContent = "";
    errorEl.classList.remove("is-visible");
  }
}

function showStatus(type, message) {
  const statusEl = document.getElementById("form-status");
  if (!statusEl) return;

  statusEl.className = "form-status is-visible";
  if (type === "error") statusEl.classList.add("is-error");
  else if (type === "success") statusEl.classList.add("is-success");
  else statusEl.classList.add("is-info");

  statusEl.textContent = message;
}

function clearStatus() {
  const statusEl = document.getElementById("form-status");
  if (!statusEl) return;
  statusEl.className = "form-status";
  statusEl.textContent = "";
}

function getFirebaseErrorMessage(error) {
  const code = error && error.code ? error.code : "";
  switch (code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "Invalid email or password. Please check your credentials and try again.";
    case "auth/email-already-in-use":
      return "An account with this email address already exists. Please sign in instead.";
    case "auth/weak-password":
      return "Password is too weak. Please use at least 6 characters.";
    case "auth/invalid-email":
      return "Please enter a valid email address.";
    case "auth/too-many-requests":
      return "Too many failed attempts. Please wait a moment and try again.";
    case "auth/network-request-failed":
      return "Network error. Please check your internet connection and try again.";
    default:
      return error && error.message
        ? error.message
        : "Authentication failed. Please try again.";
  }
}

function initPasswordToggles() {
  const toggleButtons = document.querySelectorAll("[data-toggle-password]");
  toggleButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const targetId = button.getAttribute("data-toggle-password");
      const input = document.getElementById(targetId);
      if (!input) return;

      const isHidden = input.type === "password";
      input.type = isHidden ? "text" : "password";
      button.setAttribute("aria-pressed", String(isHidden));
      button.setAttribute("aria-label", isHidden ? "Hide password" : "Show password");
      button.innerHTML = isHidden ? EYE_OFF_SVG : EYE_OPEN_SVG;
    });
  });
}

function validateEmailValue(value) {
  const trimmed = value.trim();
  if (!trimmed) {
    return "Email address is required.";
  }
  if (!EMAIL_REGEX.test(trimmed)) {
    return "Please enter a valid email address (e.g., name@example.com).";
  }
  return "";
}

function initLoginForm() {
  const form = document.getElementById("login-form");
  if (!form) return;

  const emailInput = document.getElementById("login-email");
  const emailError = document.getElementById("login-email-error");
  const passwordInput = document.getElementById("login-password");
  const passwordError = document.getElementById("login-password-error");
  const roleSelect = document.getElementById("login-role");
  const roleError = document.getElementById("login-role-error");
  const rememberMeInput = document.getElementById("remember-me");
  const forgotLink = document.getElementById("forgot-password-link");
  const submitBtn = form.querySelector('button[type="submit"]');

  if (forgotLink) {
    forgotLink.addEventListener("click", async (event) => {
      event.preventDefault();
      clearStatus();

      const emailMsg = validateEmailValue(emailInput.value);
      if (emailMsg) {
        setFieldError(emailInput, emailError, emailMsg);
        showStatus("error", "Enter your email address above first, then click Forgot password.");
        emailInput.focus();
        return;
      }

      clearFieldError(emailInput, emailError);

      try {
        await sendPasswordResetEmail(auth, emailInput.value.trim());
        showStatus(
          "success",
          `Password reset email sent to ${emailInput.value.trim()}. Please check your inbox.`
        );
      } catch (error) {
        showStatus("error", getFirebaseErrorMessage(error));
      }
    });
  }

  emailInput.addEventListener("input", () => {
    if (emailInput.classList.contains("is-invalid")) {
      if (!validateEmailValue(emailInput.value)) {
        clearFieldError(emailInput, emailError);
      }
    }
  });

  passwordInput.addEventListener("input", () => {
    if (passwordInput.classList.contains("is-invalid") && passwordInput.value.trim().length > 0) {
      clearFieldError(passwordInput, passwordError);
    }
  });

  if (roleSelect) {
    roleSelect.addEventListener("change", () => {
      if (roleSelect.value) {
        clearFieldError(roleSelect, roleError);
      }
    });
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearStatus();

    let isValid = true;
    let firstInvalid = null;

    const emailMsg = validateEmailValue(emailInput.value);
    if (emailMsg) {
      setFieldError(emailInput, emailError, emailMsg);
      isValid = false;
      firstInvalid = firstInvalid || emailInput;
    } else {
      clearFieldError(emailInput, emailError);
    }

    const passwordVal = passwordInput.value;
    if (!passwordVal.trim()) {
      setFieldError(passwordInput, passwordError, "Password is required.");
      isValid = false;
      firstInvalid = firstInvalid || passwordInput;
    } else if (passwordVal.length < 6) {
      setFieldError(passwordInput, passwordError, "Password must be at least 6 characters long.");
      isValid = false;
      firstInvalid = firstInvalid || passwordInput;
    } else {
      clearFieldError(passwordInput, passwordError);
    }

    const selectedRole = roleSelect ? roleSelect.value : "";
    if (roleSelect && !ALLOWED_REGISTER_ROLES.has(selectedRole)) {
      setFieldError(roleSelect, roleError, "Please select your role (Donor, Receiver, or Volunteer).");
      isValid = false;
      firstInvalid = firstInvalid || roleSelect;
    } else if (roleSelect) {
      clearFieldError(roleSelect, roleError);
    }

    if (!isValid) {
      showStatus("error", "Please fix the highlighted errors before signing in.");
      if (firstInvalid) firstInvalid.focus();
      return;
    }

    const originalText = submitBtn ? submitBtn.textContent : "Login";
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "Signing in...";
    }

    try {
      const persistence = rememberMeInput && rememberMeInput.checked
        ? browserLocalPersistence
        : browserSessionPersistence;
      await setPersistence(auth, persistence);

      const credential = await signInWithEmailAndPassword(
        auth,
        emailInput.value.trim(),
        passwordVal
      );

      const userSnap = await getDoc(doc(db, "users", credential.user.uid));
      if (!userSnap.exists()) {
        await signOut(auth);
        showStatus(
          "error",
          "Account authenticated, but no user profile was found in Firestore. Please contact support."
        );
        return;
      }

      const userData = userSnap.data();
      if (userData.status === "Inactive") {
        await signOut(auth);
        showStatus("error", "Your account is currently inactive. Please contact an administrator.");
        return;
      }

      if (roleSelect && userData.role !== selectedRole) {
        await signOut(auth);
        setFieldError(roleSelect, roleError, "Selected role does not match your account.");
        showStatus(
          "error",
          "The selected role does not match your registered account role. Please select the correct role."
        );
        return;
      }

      const dashboardUrl = ROLE_DASHBOARDS[userData.role];
      if (!dashboardUrl) {
        await signOut(auth);
        showStatus("error", "Your account role is not recognized. Please contact support.");
        return;
      }

      showStatus("success", "Login successful! Redirecting to your dashboard...");
      window.location.href = dashboardUrl;
    } catch (error) {
      showStatus("error", getFirebaseErrorMessage(error));
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = originalText;
      }
    }
  });
}

function initRegisterForm() {
  const form = document.getElementById("register-form");
  if (!form) return;

  const fullNameInput = document.getElementById("full-name");
  const fullNameError = document.getElementById("full-name-error");
  const emailInput = document.getElementById("register-email");
  const emailError = document.getElementById("register-email-error");
  const phoneInput = document.getElementById("phone-number");
  const phoneError = document.getElementById("phone-number-error");
  const passwordInput = document.getElementById("register-password");
  const passwordError = document.getElementById("register-password-error");
  const confirmInput = document.getElementById("confirm-password");
  const confirmError = document.getElementById("confirm-password-error");
  const roleError = document.getElementById("role-error");
  const termsInput = document.getElementById("terms-agree");
  const termsError = document.getElementById("terms-agree-error");
  const termsLink = document.getElementById("terms-link");
  const submitBtn = form.querySelector('button[type="submit"]');

  if (termsLink) {
    termsLink.addEventListener("click", (event) => {
      event.preventDefault();
      showStatus(
        "info",
        "Food Rescue requires all donors, receivers, and volunteers to follow safe food storage, handling, and timely pickup standards."
      );
    });
  }

  fullNameInput.addEventListener("input", () => {
    if (fullNameInput.value.trim().length >= 2) {
      clearFieldError(fullNameInput, fullNameError);
    }
  });

  emailInput.addEventListener("input", () => {
    if (!validateEmailValue(emailInput.value)) {
      clearFieldError(emailInput, emailError);
    }
  });

  phoneInput.addEventListener("input", () => {
    const digits = phoneInput.value.replace(/\D/g, "");
    if (PHONE_REGEX.test(phoneInput.value.trim()) && digits.length >= 7) {
      clearFieldError(phoneInput, phoneError);
    }
  });

  passwordInput.addEventListener("input", () => {
    if (passwordInput.value.length >= 6) {
      clearFieldError(passwordInput, passwordError);
    }
    if (confirmInput.value && confirmInput.value === passwordInput.value) {
      clearFieldError(confirmInput, confirmError);
    }
  });

  confirmInput.addEventListener("input", () => {
    if (confirmInput.value && confirmInput.value === passwordInput.value) {
      clearFieldError(confirmInput, confirmError);
    }
  });

  termsInput.addEventListener("change", () => {
    if (termsInput.checked) {
      clearFieldError(termsInput, termsError);
    }
  });

  const roleRadios = form.querySelectorAll('input[name="role"]');
  roleRadios.forEach((radio) => {
    radio.addEventListener("change", () => clearFieldError(null, roleError));
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearStatus();

    let isValid = true;
    let firstInvalid = null;

    const fullNameVal = fullNameInput.value.trim();
    if (!fullNameVal) {
      setFieldError(fullNameInput, fullNameError, "Full name is required.");
      isValid = false;
      firstInvalid = firstInvalid || fullNameInput;
    } else if (fullNameVal.length < 2) {
      setFieldError(fullNameInput, fullNameError, "Please enter at least 2 characters for your full name.");
      isValid = false;
      firstInvalid = firstInvalid || fullNameInput;
    } else {
      clearFieldError(fullNameInput, fullNameError);
    }

    const emailVal = emailInput.value.trim();
    const emailMsg = validateEmailValue(emailVal);
    if (emailMsg) {
      setFieldError(emailInput, emailError, emailMsg);
      isValid = false;
      firstInvalid = firstInvalid || emailInput;
    } else {
      clearFieldError(emailInput, emailError);
    }

    const phoneVal = phoneInput.value.trim();
    const phoneDigits = phoneVal.replace(/\D/g, "");
    if (!phoneVal) {
      setFieldError(phoneInput, phoneError, "Phone number is required.");
      isValid = false;
      firstInvalid = firstInvalid || phoneInput;
    } else if (!PHONE_REGEX.test(phoneVal) || phoneDigits.length < 7 || phoneDigits.length > 15) {
      setFieldError(phoneInput, phoneError, "Please enter a valid phone number (7–15 digits).");
      isValid = false;
      firstInvalid = firstInvalid || phoneInput;
    } else {
      clearFieldError(phoneInput, phoneError);
    }

    const selectedRole = form.querySelector('input[name="role"]:checked');
    const roleVal = selectedRole ? selectedRole.value : "";
    if (!selectedRole || !ALLOWED_REGISTER_ROLES.has(roleVal)) {
      setFieldError(null, roleError, "Please select Donor, Receiver, or Volunteer.");
      isValid = false;
    } else {
      clearFieldError(null, roleError);
    }

    const passwordVal = passwordInput.value;
    if (!passwordVal) {
      setFieldError(passwordInput, passwordError, "Password is required.");
      isValid = false;
      firstInvalid = firstInvalid || passwordInput;
    } else if (passwordVal.length < 6) {
      setFieldError(passwordInput, passwordError, "Password must be at least 6 characters long.");
      isValid = false;
      firstInvalid = firstInvalid || passwordInput;
    } else {
      clearFieldError(passwordInput, passwordError);
    }

    const confirmVal = confirmInput.value;
    if (!confirmVal) {
      setFieldError(confirmInput, confirmError, "Please confirm your password.");
      isValid = false;
      firstInvalid = firstInvalid || confirmInput;
    } else if (confirmVal !== passwordVal) {
      setFieldError(confirmInput, confirmError, "Passwords do not match.");
      isValid = false;
      firstInvalid = firstInvalid || confirmInput;
    } else {
      clearFieldError(confirmInput, confirmError);
    }

    if (!termsInput.checked) {
      setFieldError(termsInput, termsError, "You must agree to the terms and conditions to continue.");
      isValid = false;
      firstInvalid = firstInvalid || termsInput;
    } else {
      clearFieldError(termsInput, termsError);
    }

    if (!isValid) {
      showStatus("error", "Please complete all required fields correctly before creating your account.");
      if (firstInvalid) firstInvalid.focus();
      return;
    }

    const originalText = submitBtn ? submitBtn.textContent : "Create Account";
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "Creating Account...";
    }

    try {
      const credential = await createUserWithEmailAndPassword(auth, emailVal, passwordVal);

      await setDoc(doc(db, "users", credential.user.uid), {
        fullName: fullNameVal,
        email: emailVal,
        phone: phoneVal,
        role: roleVal,
        status: "Active",
        createdAt: serverTimestamp()
      });

      const dashboardUrl = ROLE_DASHBOARDS[roleVal];
      showStatus("success", "Account created successfully! Redirecting to your dashboard...");
      window.location.href = dashboardUrl;
    } catch (error) {
      showStatus("error", getFirebaseErrorMessage(error));
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = originalText;
      }
    }
  });
}

document.addEventListener("DOMContentLoaded", () => {
  initPasswordToggles();
  initLoginForm();
  initRegisterForm();
});
