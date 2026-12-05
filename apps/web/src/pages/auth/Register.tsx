import LanguageSelector from "../../components/ui/LanguageSelector";
import { useText } from "../../i18n/language";

import { useState, type FormEvent } from "react";
import { useNavigate, Link } from "react-router-dom";
import {
  Store,
  User,
  Mail,
  Phone,
  LockKeyhole,
  Building2,
  Eye,
  EyeOff,
} from "lucide-react";
import { apiRequest, saveAccessToken } from "../../services/api";
import "./Login.css";

interface RegisterResponse {
  success: boolean;
  message: string;
  data: {
    accessToken: string;
    store: {
      id: string;
      name: string;
      slug: string;
    };
  };
}

interface RegisterProps {
  onLogin: () => void;
}

export default function Register({ onLogin }: RegisterProps) {
  const navigate = useNavigate();
  const tr = useText();

  const [storeName, setStoreName] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    if (password.length < 8) {
      setError("Password must contain at least 8 characters.");
      return;
    }

    setLoading(true);

    try {
      const response = await apiRequest<RegisterResponse>(
        "/api/auth/register",
        {
          method: "POST",
          body: JSON.stringify({
            storeName: storeName.trim(),
            ownerName: ownerName.trim(),
            email: email.trim(),
            phone: phone.trim() || undefined,
            password,
          }),
        }
      );

      saveAccessToken(response.data.accessToken);
      onLogin();
      navigate("/", { replace: true });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to create your account."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="login-page">
      <section className="login-brand-panel">
        <div className="login-brand">
          <div className="login-brand-icon">
            <Store size={30} />
          </div>
          <span>SMART <strong>DUKAAN</strong></span>
        </div>

        <div className="login-brand-content">
          <span className="login-eyebrow">
            START YOUR BUSINESS JOURNEY
          </span>
          <h1>Your store.<br />One smart platform.</h1>
          <p>
            Create your store account and manage billing,
            inventory, customers and business operations
            from one place.
          </p>
        </div>

        <div className="login-brand-footer">
          © 2026 Smart Dukaan. Built for smarter businesses.
        </div>
      </section>

      <section className="login-form-panel">
        <div className="login-form-container">
          <LanguageSelector />
          <div className="login-mobile-brand">
            <Store size={27} />
            <span>SMART <strong>DUKAAN</strong></span>
          </div>

          <span className="login-welcome">{tr("CREATE YOUR ACCOUNT", "\u0C16\u0C3E\u0C24\u0C3E \u0C38\u0C43\u0C37\u0C4D\u0C1F\u0C3F\u0C02\u0C1A\u0C02\u0C21\u0C3F", "\u0916\u093E\u0924\u093E \u092C\u0928\u093E\u090F\u0902")}</span>
          <h2>{tr("Register your store", "\u0C2E\u0C40 \u0C26\u0C41\u0C15\u0C3E\u0C23\u0C02 \u0C28\u0C2E\u0C4B\u0C26\u0C41", "\u0905\u092A\u0928\u0940 \u0926\u0941\u0915\u093E\u0928 \u092A\u0902\u091C\u0940\u0915\u0943\u0924 \u0915\u0930\u0947\u0902")}</h2>
          <p className="login-subtitle">
            Enter your store and owner details to get started.
          </p>

          <form onSubmit={handleSubmit}>
            <label htmlFor="storeName">{tr("Store name", "\u0C26\u0C41\u0C15\u0C3E\u0C23\u0C02 \u0C2A\u0C47\u0C30\u0C41", "\u0926\u0941\u0915\u093E\u0928 \u0915\u093E \u0928\u093E\u092E")}</label>
            <div className="login-input-wrap">
              <Building2 size={18} />
              <input
                id="storeName"
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
                placeholder="Your shop name"
                required
                minLength={2}
                maxLength={100}
              />
            </div>

            <label htmlFor="ownerName">{tr("Owner full name", "\u0C2F\u0C1C\u0C2E\u0C3E\u0C28\u0C3F \u0C2A\u0C47\u0C30\u0C41", "\u092E\u093E\u0932\u093F\u0915 \u0915\u093E \u0928\u093E\u092E")}</label>
            <div className="login-input-wrap">
              <User size={18} />
              <input
                id="ownerName"
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                placeholder="Your full name"
                required
                minLength={2}
                maxLength={100}
              />
            </div>

            <label htmlFor="registerEmail">{tr("Email address", "\u0C08\u0C2E\u0C46\u0C2F\u0C3F\u0C32\u0C4D", "\u0908\u092E\u0947\u0932")}</label>
            <div className="login-input-wrap">
              <Mail size={18} />
              <input
                id="registerEmail"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
                required
              />
            </div>

            <label htmlFor="phone">Mobile number (optional)</label>
            <div className="login-input-wrap">
              <Phone size={18} />
              <input
                id="phone"
                type="tel"
                value={phone}
                onChange={(e) =>
                  setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))
                }
                placeholder="10-digit mobile number"
                maxLength={10}
              />
            </div>

            <label htmlFor="registerPassword">Create password</label>
            <div className="login-input-wrap">
              <LockKeyhole size={18} />
              <input
                id="registerPassword"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 8 characters"
                minLength={8}
                maxLength={72}
                autoComplete="new-password"
                required
              />
              <button
                type="button"
                className="login-password-toggle"
                onClick={() => setShowPassword((value) => !value)}
                aria-label="Toggle password visibility"
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>

            <label htmlFor="confirmPassword">Confirm password</label>
            <div className="login-input-wrap">
              <LockKeyhole size={18} />
              <input
                id="confirmPassword"
                type={showPassword ? "text" : "password"}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter your password"
                autoComplete="new-password"
                required
              />
            </div>

            {error && <div className="login-error">{error}</div>}

            <button
              type="submit"
              className="login-submit"
              disabled={loading}
            >
              {loading ? "Creating account..." : tr("Create Store Account", "\u0C16\u0C3E\u0C24\u0C3E \u0C38\u0C43\u0C37\u0C4D\u0C1F\u0C3F\u0C02\u0C1A\u0C02\u0C21\u0C3F", "\u0916\u093E\u0924\u093E \u092C\u0928\u093E\u090F\u0902")}
            </button>
          </form>

          <p className="login-help">
            Already have an account?{" "}
            <Link to="/login">{tr("Sign in", "\u0C32\u0C3E\u0C17\u0C3F\u0C28\u0C4D", "\u0932\u0949\u0917\u093F\u0928")}</Link>
          </p>
        </div>
      </section>
    </main>
  );
}


