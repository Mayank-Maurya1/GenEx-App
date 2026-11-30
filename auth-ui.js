import { getUser, sendOtp, verifyOtp } from "./auth.js";

const $ = (id) => document.getElementById(id);

// Resolves with {id, email} once the person is signed in.
export async function ensureLoggedIn() {
  const existing = await getUser();
  if (existing) return existing;

  const screen = $("auth-screen");
  const emailForm = $("auth-email-form");
  const codeForm = $("auth-code-form");
  const errorEl = $("auth-error");
  const resendBtn = $("auth-resend");
  let email = "";
  let cooldownTimer = null;

  const setError = (msg) => { errorEl.textContent = msg || ""; };

  function startCooldown(seconds = 60) {
    clearInterval(cooldownTimer);
    let left = seconds;
    resendBtn.disabled = true;
    const tick = () => {
      resendBtn.textContent = left > 0 ? `Resend code (${left}s)` : "Resend code";
      if (left <= 0) { resendBtn.disabled = false; clearInterval(cooldownTimer); }
      left -= 1;
    };
    tick();
    cooldownTimer = setInterval(tick, 1000);
  }

  function friendly(err) {
    const msg = (err && err.message) || "";
    if (/rate limit|only request|seconds/i.test(msg)) return "Please wait a minute before asking for another code.";
    if (/invalid|expired|token/i.test(msg)) return "That code is wrong or has expired. Check the latest email, or resend.";
    return msg || "Something went wrong. Please try again.";
  }

  screen.hidden = false;
  $("auth-email").focus();

  return new Promise((resolve) => {
    emailForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      setError("");
      if (!navigator.onLine) return setError("You're offline. Connect to the internet to sign in.");
      email = $("auth-email").value.trim().toLowerCase();
      const btn = $("auth-send");
      btn.disabled = true;
      const err = await sendOtp(email);
      btn.disabled = false;
      if (err) return setError(friendly(err));
      $("auth-sent-to").textContent = email;
      emailForm.hidden = true;
      codeForm.hidden = false;
      startCooldown();
      $("auth-code").focus();
    });

    codeForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      setError("");
      const token = $("auth-code").value.replace(/\D/g, "");
      if (token.length < 6) return setError("Enter the full code from your email.");
      const btn = $("auth-verify");
      btn.disabled = true;
      const res = await verifyOtp(email, token);
      btn.disabled = false;
      if (res.error) return setError(friendly(res.error));
      clearInterval(cooldownTimer);
      screen.hidden = true;
      resolve(res.user);
    });

    resendBtn.addEventListener("click", async () => {
      setError("");
      resendBtn.disabled = true;
      const err = await sendOtp(email);
      if (err) { setError(friendly(err)); resendBtn.disabled = false; return; }
      startCooldown();
    });

    $("auth-change-email").addEventListener("click", () => {
      clearInterval(cooldownTimer);
      setError("");
      $("auth-code").value = "";
      codeForm.hidden = true;
      emailForm.hidden = false;
      $("auth-email").focus();
    });
  });
}
