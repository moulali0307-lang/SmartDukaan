import { BRANDING, BRAND_COPYRIGHT } from "../../config/branding";

import LanguageSelector from "../../components/ui/LanguageSelector";
import { useText } from "../../i18n/language";

import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  Store,
  LockKeyhole,
  Mail,
  Building2,
  Eye,
  EyeOff,
  ArrowLeft,
  KeyRound,
} from "lucide-react";
import { apiRequest, saveAccessToken } from "../../services/api";
import "./Login.css";
import "./AuthLightFields.css";

interface LoginResponse {
  success: boolean;
  message: string;
  data: {
    accessToken: string;
    tokenType: string;
    expiresIn: number;
    user: {
      id: string;
      name: string;
      email: string;
      role: string;
    };
    store: {
      id: string;
      name: string;
      slug: string;
    };
  };
}

interface ApiResponse {
  success: boolean;
  message: string;
}

interface LoginProps {
  onLogin: () => void;
}

type AuthView = "login" | "forgot" | "reset";

export default function Login({ onLogin }: LoginProps) {
  const navigate = useNavigate();
  const tr = useText();

  const [view, setView] = useState<AuthView>("login");
  const [storeSlug, setStoreSlug] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [showPassword, setShowPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    setLoading(true);

    try {
      const response = await apiRequest<LoginResponse>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({
          storeSlug: storeSlug.trim(),
          email: email.trim(),
          password,
        }),
      });

      saveAccessToken(response.data.accessToken);
      onLogin();
      navigate("/", { replace: true });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to login. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleForgotPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    setLoading(true);

    try {
      const response = await apiRequest<ApiResponse>(
        "/api/auth/forgot-password",
        {
          method: "POST",
          body: JSON.stringify({
            storeSlug: storeSlug.trim(),
            email: email.trim(),
          }),
        }
      );

      setSuccess(response.message);
      setView("reset");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to send reset code. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleResetPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");

    if (newPassword !== confirmPassword) {
      setError("New password and confirm password do not match.");
      return;
    }

    if (newPassword.length < 8) {
      setError("Password must contain at least 8 characters.");
      return;
    }

    setLoading(true);

    try {
      const response = await apiRequest<ApiResponse>(
        "/api/auth/reset-password",
        {
          method: "POST",
          body: JSON.stringify({
            storeSlug: storeSlug.trim(),
            email: email.trim(),
            otp: otp.trim(),
            newPassword,
          }),
        }
      );

      setSuccess(response.message);
      setPassword("");
      setOtp("");
      setNewPassword("");
      setConfirmPassword("");
      setView("login");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to reset password. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }

  function goToView(nextView: AuthView) {
    setError("");
    setSuccess("");
    setView(nextView);
  }

  return (
    <main className="login-page sd-auth-light-marker">
      <section className="login-brand-panel">
        <div className="login-brand">
          <div className="login-brand-icon">
            <Store size={30} />
          </div>
          <span>{BRANDING.brandFirst} <strong>{BRANDING.brandSecond}</strong></span>
        </div>

        <div className="login-brand-content">
          <span className="login-eyebrow">SMART BUSINESS MANAGEMENT</span>
          <h1>Manage your store.<br />Grow your business.</h1>
          <p>
            One powerful platform for billing, inventory, customers and
            business insights.
          </p>
        </div>

        <div className="sd-auth-benefits">
  <div><span>01</span> Manage sales and billing</div>
  <div><span>02</span> Track inventory and customers</div>
  <div><span>03</span> Access your business insights</div>
</div>

<div className="login-brand-footer"><div>{BRAND_COPYRIGHT}</div></div>
      </section>

      <section className="login-form-panel">
        <div className="login-form-container">
          <LanguageSelector />
          <div className="login-mobile-brand">
            <Store size={27} />
            <span>{BRANDING.brandFirst} <strong>{BRANDING.brandSecond}</strong></span>
          </div>

          {view === "login" && (
            <>
              <span className="login-welcome">{tr("WELCOME BACK", "\u0C38\u0C4D\u0C35\u0C3E\u0C17\u0C24\u0C02", "\u0938\u094D\u0935\u093E\u0917\u0924 \u0939\u0948")}</span>
              <h2>{tr("Sign in to your account", "\u0C2E\u0C40 \u0C16\u0C3E\u0C24\u0C3E\u0C32\u0C4B \u0C32\u0C3E\u0C17\u0C3F\u0C28\u0C4D", "\u0905\u092A\u0928\u0947 \u0916\u093E\u0924\u0947 \u092E\u0947\u0902 \u0932\u0949\u0917\u093F\u0928 \u0915\u0930\u0947\u0902")}</h2>
              <p className="login-subtitle">
                Enter your store and account details to continue.
              </p>

              <form onSubmit={handleSubmit}>
                <label htmlFor="storeSlug">{tr("Store ID / Slug", "\u0C38\u0C4D\u0C1F\u0C4B\u0C30\u0C4D ID / Slug", "\u0938\u094D\u091F\u094B\u0930 ID / Slug")}</label>
                <div className="login-input-wrap">
                  <Building2 size={18} />
                  <input
                    id="storeSlug"
                    value={storeSlug}
                    onChange={(e) => setStoreSlug(e.target.value)}
                    placeholder="your-store-name"
                    required
                  />
                </div>

                <label htmlFor="email">{tr("Email address", "\u0C08\u0C2E\u0C46\u0C2F\u0C3F\u0C32\u0C4D", "\u0908\u092E\u0947\u0932")}</label>
                <div className="login-input-wrap">
                  <Mail size={18} />
                  <input
                    id="email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    autoComplete="username"
                    required
                  />
                </div>

                <label htmlFor="password">{tr("Password", "\u0C2A\u0C3E\u0C38\u0C4D\u0C35\u0C30\u0C4D\u0C21\u0C4D", "\u092A\u093E\u0938\u0935\u0930\u094D\u0921")}</label>
                <div className="login-input-wrap">
                  <LockKeyhole size={18} />
                  <input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    autoComplete="current-password"
                    required
                  />
                  <button
                    type="button"
                    className="login-password-toggle"
                    onClick={() => setShowPassword((value) => !value)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>

                <div className="login-forgot-row">
                  <button
                    type="button"
                    className="login-text-button"
                    onClick={() => goToView("forgot")}
                  >
                    Forgot password?
                  </button>
                </div>

                {error && <div className="login-error">{error}</div>}
                {success && <div className="login-success">{success}</div>}

                <button
                  type="submit"
                  className="login-submit"
                  disabled={loading}
                >
                  {loading ? "Signing in..." : tr("Sign in to Mana Business", "\u0C32\u0C3E\u0C17\u0C3F\u0C28\u0C4D", "\u0932\u0949\u0917\u093F\u0928")}
                </button>
              </form>

              <p className="login-help">
                New to Mana Business?{" "}
                <a href="/register">{tr("Create an account", "\u0C16\u0C3E\u0C24\u0C3E \u0C38\u0C43\u0C37\u0C4D\u0C1F\u0C3F\u0C02\u0C1A\u0C02\u0C21\u0C3F", "\u0916\u093E\u0924\u093E \u092C\u0928\u093E\u090F\u0902")}</a>
              </p>

              <p className="login-help">
                Need help accessing your store? Contact your store administrator.
              </p>
            </>
          )}

          {view === "forgot" && (
            <>
              <span className="login-welcome">ACCOUNT RECOVERY</span>
              <h2>{tr("Forgot your password?", "\u0C2A\u0C3E\u0C38\u0C4D\u0C35\u0C30\u0C4D\u0C21\u0C4D \u0C2E\u0C30\u0C4D\u0C1A\u0C3F\u0C2A\u0C4B\u0C2F\u0C3E\u0C30\u0C3E?", "\u092A\u093E\u0938\u0935\u0930\u094D\u0921 \u092D\u0942\u0932 \u0917\u090F?")}</h2>
              <p className="login-subtitle">
                Enter your store and registered email. We'll send a six-digit
                reset code if your account matches.
              </p>

              <form onSubmit={handleForgotPassword}>
                <label htmlFor="forgotStoreSlug">{tr("Store ID / Slug", "\u0C38\u0C4D\u0C1F\u0C4B\u0C30\u0C4D ID / Slug", "\u0938\u094D\u091F\u094B\u0930 ID / Slug")}</label>
                <div className="login-input-wrap">
                  <Building2 size={18} />
                  <input
                    id="forgotStoreSlug"
                    value={storeSlug}
                    onChange={(e) => setStoreSlug(e.target.value)}
                    placeholder="your-store-name"
                    required
                  />
                </div>

                <label htmlFor="forgotEmail">{tr("Registered email address", "\u0C28\u0C2E\u0C4B\u0C26\u0C41 \u0C1A\u0C47\u0C38\u0C3F\u0C28 \u0C08\u0C2E\u0C46\u0C2F\u0C3F\u0C32\u0C4D", "\u092A\u0902\u091C\u0940\u0915\u0943\u0924 \u0908\u092E\u0947\u0932")}</label>
                <div className="login-input-wrap">
                  <Mail size={18} />
                  <input
                    id="forgotEmail"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    required
                  />
                </div>

                {error && <div className="login-error">{error}</div>}

                <button
                  type="submit"
                  className="login-submit"
                  disabled={loading}
                >
                  {loading ? "Sending code..." : "Send reset code"}
                </button>
              </form>

              <button
                type="button"
                className="login-back-button"
                onClick={() => goToView("login")}
              >
                <ArrowLeft size={16} /> Back to sign in
              </button>
            </>
          )}

          {view === "reset" && (
            <>
              <span className="login-welcome">SECURE YOUR ACCOUNT</span>
              <h2>Reset your password</h2>
              <p className="login-subtitle">
                Enter the six-digit code sent to your registered email and
                choose a new password.
              </p>

              {success && <div className="login-success">{success}</div>}

              <form onSubmit={handleResetPassword}>
                <label htmlFor="resetOtp">{tr("Six-digit OTP", "6 \u0C05\u0C02\u0C15\u0C46\u0C32 OTP", "6 \u0905\u0902\u0915\u094B\u0902 \u0915\u093E OTP")}</label>
                <div className="login-input-wrap">
                  <KeyRound size={18} />
                  <input
                    id="resetOtp"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    pattern="[0-9]{6}"
                    value={otp}
                    onChange={(e) =>
                      setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))
                    }
                    placeholder="Enter 6-digit code"
                    required
                  />
                </div>

                <label htmlFor="newPassword">{tr("New password", "\u0C15\u0C4A\u0C24\u0C4D\u0C24 \u0C2A\u0C3E\u0C38\u0C4D\u0C35\u0C30\u0C4D\u0C21\u0C4D", "\u0928\u092F\u093E \u092A\u093E\u0938\u0935\u0930\u094D\u0921")}</label>
                <div className="login-input-wrap">
                  <LockKeyhole size={18} />
                  <input
                    id="newPassword"
                    type={showNewPassword ? "text" : "password"}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="At least 8 characters"
                    autoComplete="new-password"
                    minLength={8}
                    maxLength={72}
                    required
                  />
                  <button
                    type="button"
                    className="login-password-toggle"
                    onClick={() => setShowNewPassword((value) => !value)}
                    aria-label={showNewPassword ? "Hide password" : "Show password"}
                  >
                    {showNewPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>

                <label htmlFor="confirmPassword">Confirm new password</label>
                <div className="login-input-wrap">
                  <LockKeyhole size={18} />
                  <input
                    id="confirmPassword"
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter new password"
                    autoComplete="new-password"
                    minLength={8}
                    maxLength={72}
                    required
                  />
                </div>

                {error && <div className="login-error">{error}</div>}

                <button
                  type="submit"
                  className="login-submit"
                  disabled={loading}
                >
                  {loading ? "Resetting password..." : "Reset password"}
                </button>
              </form>

              <button
                type="button"
                className="login-back-button"
                onClick={() => goToView("forgot")}
              >
                <ArrowLeft size={16} /> Request a new code
              </button>
            </>
          )}
        </div>
      </section>
    </main>
  );
}
