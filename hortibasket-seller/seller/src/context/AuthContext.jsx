
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState
} from "react";

import { api } from "../lib/api.js";

const KEY = "hb_seller_token";
const Ctx = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(
    !!localStorage.getItem(KEY)
  );

  useEffect(() => {
    const token = localStorage.getItem(KEY);

    if (!token) {
      setLoading(false);
      return;
    }

    api("/auth/me", { token })
      .then((data) => {
        if (data.user.role === "seller") {
          setUser(data.user);
        } else {
          localStorage.removeItem(KEY);
        }
      })
      .catch(() => localStorage.removeItem(KEY))
      .finally(() => setLoading(false));
  }, []);

  const sendOtp = async (mobile) => {
    return await api("/auth/seller/send-otp", {
      method: "POST",
      body: { mobile }
    });
  };

  const verifyOtp = async (mobile, otp) => {
    const data = await api("/auth/seller/verify-otp", {
      method: "POST",
      body: { mobile, otp }
    });

    localStorage.setItem(KEY, data.token);
    setUser(data.user);

    return data;
  };

  const logout = () => {
    localStorage.removeItem(KEY);
    setUser(null);
  };

  const call = useCallback(async (path, opts = {}) => {
  try {
    return await api(path, {
      ...opts,
      token: localStorage.getItem(KEY)
    });
  } catch (error) {
    if (error.status === 401) {
      localStorage.removeItem(KEY);
      setUser(null);
    }
    throw error;
  }
}, []);

  return (
    <Ctx.Provider
      value={{ user, loading, sendOtp, verifyOtp, logout, call }}
    >
      {children}
    </Ctx.Provider>
  );
}

export const useAuth = () => useContext(Ctx);
