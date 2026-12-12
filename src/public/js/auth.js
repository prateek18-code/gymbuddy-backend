// =================================
// COMMON MESSAGE HANDLER
// =================================

const showMessage = (message, type) => {
    const messageBox = document.getElementById("formMessage");

    if (!messageBox) return;

    messageBox.textContent = message;
    messageBox.className = `message ${type}`;
};


// =================================
// FORGOT PASSWORD
// =================================

const forgotForm = document.getElementById("forgotPasswordForm");

if (forgotForm) {

    forgotForm.addEventListener("submit", async (e) => {

        e.preventDefault();

        const button = forgotForm.querySelector("button[type='submit']");

        const email = document.getElementById("email").value.trim();

        button.disabled = true;
        button.textContent = "Sending...";

        try {

            const response = await fetch("/api/auth/forgot-password", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({ email }),
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.message || "Something went wrong");
            }

            showMessage(data.message, "success");

            forgotForm.reset();

        } catch (error) {

            showMessage(error.message, "error");

        } finally {

            button.disabled = false;
            button.innerHTML = "Send Reset Link <span>→</span>";

        }

    });

}


// =================================
// SHOW / HIDE PASSWORD
// =================================

document.querySelectorAll(".toggle-password").forEach((button) => {

    button.addEventListener("click", () => {

        const target = document.getElementById(button.dataset.target);

        if (!target) return;

        if (target.type === "password") {

            target.type = "text";
            button.textContent = "Hide";

        } else {

            target.type = "password";
            button.textContent = "Show";

        }

    });

});


// =================================
// PASSWORD STRENGTH
// =================================

const passwordInput = document.getElementById("password");

if (passwordInput) {

    const strengthBar = document.getElementById("strengthBar");
    const strengthText = document.getElementById("strengthText");

    const rules = {
        length: document.getElementById("lengthRule"),
        uppercase: document.getElementById("uppercaseRule"),
        number: document.getElementById("numberRule"),
        special: document.getElementById("specialRule"),
    };

    const updateRule = (element, valid, text) => {

        element.classList.toggle("valid", valid);

        element.textContent = `${valid ? "✓" : "○"} ${text}`;

    };

    passwordInput.addEventListener("input", () => {

        const password = passwordInput.value;

        const checks = [
            password.length >= 8,
            /[A-Z]/.test(password),
            /[0-9]/.test(password),
            /[^A-Za-z0-9]/.test(password),
        ];

        updateRule(rules.length, checks[0], "At least 8 characters");

        updateRule(rules.uppercase, checks[1], "One uppercase letter");

        updateRule(rules.number, checks[2], "One number");

        updateRule(rules.special, checks[3], "One special character");

        const score = checks.filter(Boolean).length;

        const widths = ["0%", "25%", "50%", "75%", "100%"];

        const labels = [
            "Password strength",
            "Weak",
            "Fair",
            "Good",
            "Strong",
        ];

        strengthBar.style.width = widths[score];

        strengthText.textContent = labels[score];

    });

}


// =================================
// PASSWORD MATCH CHECK
// =================================

const confirmPasswordInput = document.getElementById("confirmPassword");

if (confirmPasswordInput) {

    const matchMessage = document.getElementById("matchMessage");

    const checkMatch = () => {

        const password = passwordInput.value;

        const confirmPassword = confirmPasswordInput.value;

        if (!confirmPassword) {

            matchMessage.textContent = "";

            return;

        }

        if (password === confirmPassword) {

            matchMessage.textContent = "✓ Passwords match";

            matchMessage.style.color = "#a3e635";

        } else {

            matchMessage.textContent = "Passwords do not match";

            matchMessage.style.color = "#fb7185";

        }

    };

    passwordInput.addEventListener("input", checkMatch);

    confirmPasswordInput.addEventListener("input", checkMatch);

}


// =================================
// RESET PASSWORD
// =================================

const resetForm = document.getElementById("resetPasswordForm");

if (resetForm) {

    resetForm.addEventListener("submit", async (e) => {

        e.preventDefault();

        const button = resetForm.querySelector("button[type='submit']");

        const token = resetForm.dataset.token;

        const password = passwordInput.value;

        const confirmPassword = confirmPasswordInput.value;

        const checks = [
            password.length >= 8,
            /[A-Z]/.test(password),
            /[0-9]/.test(password),
            /[^A-Za-z0-9]/.test(password),
        ];

        if (!checks.every(Boolean)) {

            showMessage("Please meet all password requirements.", "error");

            return;

        }

        if (password !== confirmPassword) {

            showMessage("Passwords do not match.", "error");

            return;

        }

        button.disabled = true;
        button.textContent = "Updating...";

        try {

            const response = await fetch(
                `/api/auth/reset-password/${encodeURIComponent(token)}`,
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                    },
                    body: JSON.stringify({
                        password,
                        confirmPassword,
                    }),
                }
            );

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.message || "Password reset failed");
            }

            window.location.href = "/api/auth/password-updated";

        } catch (error) {

            showMessage(error.message, "error");

            button.disabled = false;
            button.innerHTML = "Update Password <span>→</span>";

        }

    });

}