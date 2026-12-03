
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Store, LockKeyhole, Mail, Building2, Eye, EyeOff } from "lucide-react";
import { apiRequest, saveAccessToken } from "../../services/api";
import "./Login.css";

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

interface LoginProps {
  onLogin: () => void;
}

export default function Login({ onLogin }: LoginProps) {
  const navigate = useNavigate();

  const [storeSlug, setStoreSlug] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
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
          <span className="login-eyebrow">SMART BUSINESS MANAGEMENT</span>
          <h1>Manage your store.<br />Grow your business.</h1>
          <p>
            One powerful platform for billing, inventory, customers and
            business insights.
          </p>
        </div>

        <div className="login-brand-footer">
          © 2026 Smart Dukaan. Built for smarter businesses.
        </div>
      </section>

      <section className="login-form-panel">
        <div className="login-form-container">
          <div className="login-mobile-brand">
            <Store size={27} />
            <span>SMART <strong>DUKAAN</strong></span>
          </div>

          <span className="login-welcome">WELCOME BACK</span>
          <h2>Sign in to your account</h2>
          <p className="login-subtitle">
            Enter your store and account details to continue.
          </p>

          <form onSubmit={handleSubmit}>
            <label htmlFor="storeSlug">Store ID / Slug</label>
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

            <label htmlFor="email">Email address</label>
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

            <label htmlFor="password">Password</label>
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

            {error && <div className="login-error">{error}</div>}

            <button
              type="submit"
              className="login-submit"
              disabled={loading}
            >
              {loading ? "Signing in..." : "Sign in to Smart Dukaan"}
            </button>
          </form>

         <p className="login-help">
           New to Smart Dukaan?{" "}
           <a href="/register">Create an account</a>
         </p>

            <p className="login-help">
            Need help accessing your store? Contact your store administrator.
            </p>
        </div>
      </section>
    </main>
  );
}
