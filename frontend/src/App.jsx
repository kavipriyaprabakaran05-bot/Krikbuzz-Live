import { useEffect, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import MatchTickerStrip from "./components/MatchTickerStrip.jsx";
import Navbar from "./components/Navbar.jsx";
import AdminDashboardPage from "./pages/AdminDashboardPage.jsx";
import AdminLoginPage from "./pages/AdminLoginPage.jsx";
import CreateMatchPage from "./pages/CreateMatchPage.jsx";
import HomePage from "./pages/HomePage.jsx";
import LoginPage from "./pages/LoginPage.jsx";
import ManageMatchesPage from "./pages/ManageMatchesPage.jsx";
import MatchDetailPage from "./pages/MatchDetailPage.jsx";
import MatchesPage from "./pages/MatchesPage.jsx";
import SignupPage from "./pages/SignupPage.jsx";
import {
  clearToken,
  getCurrentUser,
  getStoredToken,
} from "./services/authService.js";

function App() {
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [wsStatus, setWsStatus] = useState("disconnected");
  const [liveMatchState, setLiveMatchState] = useState(null);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      setAuthReady(true);
      return;
    }

    getCurrentUser()
      .then((data) => setUser(data.user))
      .catch(() => {
        clearToken();
        setUser(null);
      })
      .finally(() => setAuthReady(true));
  }, []);

  function handleLogout() {
    clearToken();
    setUser(null);
  }

  return (
    <BrowserRouter>
      <div className="min-h-screen bg-[#060b16] text-slate-100">
        <Navbar user={user} onLogout={handleLogout} wsStatus={wsStatus} />
        <MatchTickerStrip liveMatchState={liveMatchState} />
        {!authReady ? (
          <div className="py-16 text-center text-xs text-slate-400">
            Restoring session...
          </div>
        ) : (
          <Routes>
            <Route path="/" element={<HomePage user={user} />} />
            <Route
              path="/login"
              element={<LoginPage onAuthSuccess={setUser} />}
            />
            <Route path="/signup" element={<SignupPage />} />
            <Route path="/matches" element={<MatchesPage />} />
            <Route
              path="/matches/:id"
              element={
                <MatchDetailPage
                  user={user}
                  onWsStatusChange={setWsStatus}
                  onLiveMatchChange={setLiveMatchState}
                />
              }
            />
            <Route
              path="/admin"
              element={<AdminDashboardPage user={user} />}
            />
            <Route
              path="/admin/login"
              element={<AdminLoginPage onAuthSuccess={setUser} />}
            />
            <Route
              path="/admin/matches"
              element={<ManageMatchesPage user={user} />}
            />
            <Route
              path="/admin/matches/new"
              element={<CreateMatchPage user={user} />}
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        )}
      </div>
    </BrowserRouter>
  );
}

export default App;
