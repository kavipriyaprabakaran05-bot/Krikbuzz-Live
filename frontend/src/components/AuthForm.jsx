import { useState } from "react";
import { login, signup } from "../services/authService.js";

function AuthForm({ onLoginSuccess }) {
  const [mode, setMode] = useState("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState({ type: null, message: "" });

  const isSignup = mode === "signup";

  function switchMode(nextMode) {
    setMode(nextMode);
    setFeedback({ type: null, message: "" });
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setSubmitting(true);
    setFeedback({ type: null, message: "" });

    try {
      if (isSignup) {
        const data = await signup({ name, email, password });
        setFeedback({
          type: "success",
          message: `${data.message}. You can now sign in.`,
        });
        setMode("login");
        setPassword("");
      } else {
        const data = await login({ email, password });
        setFeedback({ type: "success", message: data.message });
        onLoginSuccess(data.user);
      }
    } catch (error) {
      const apiMessage =
        error.response?.data?.error || error.message || "Authentication failed";
      setFeedback({ type: "error", message: apiMessage });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mt-6 rounded-xl border border-slate-800 bg-slate-950/70 p-5">
      <div className="flex rounded-lg bg-slate-900 p-1">
        <button
          type="button"
          onClick={() => switchMode("login")}
          className={`flex-1 rounded-md py-2 text-xs font-semibold transition ${
            !isSignup
              ? "bg-emerald-600 text-white"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          Sign In
        </button>
        <button
          type="button"
          onClick={() => switchMode("signup")}
          className={`flex-1 rounded-md py-2 text-xs font-semibold transition ${
            isSignup
              ? "bg-emerald-600 text-white"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          Create Account
        </button>
      </div>

      <form onSubmit={handleSubmit} className="mt-4 space-y-3">
        {isSignup && (
          <div>
            <label
              htmlFor="auth-name"
              className="block text-xs font-medium text-slate-300"
            >
              Name
            </label>
            <input
              id="auth-name"
              type="text"
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Virat Kohli"
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
            />
          </div>
        )}

        <div>
          <label
            htmlFor="auth-email"
            className="block text-xs font-medium text-slate-300"
          >
            Email
          </label>
          <input
            id="auth-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="fan@krikbuzz.live"
            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="auth-password"
            className="block text-xs font-medium text-slate-300"
          >
            Password
          </label>
          <input
            id="auth-password"
            type="password"
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Minimum 6 characters"
            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
          />
        </div>

        {feedback.message && (
          <p
            className={`text-xs ${
              feedback.type === "error" ? "text-rose-400" : "text-emerald-400"
            }`}
          >
            {feedback.message}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-lg bg-emerald-600 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {submitting
            ? "Please wait..."
            : isSignup
              ? "Create Fan Account"
              : "Sign In"}
        </button>
      </form>
    </div>
  );
}

export default AuthForm;
