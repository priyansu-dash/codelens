import axios from "axios";

const api = axios.create({
    baseURL: import.meta.env.VITE_API_URL || "http://localhost:5000",
    headers: { "Content-Type": "application/json" },
});

// Attach JWT on every request if present
api.interceptors.request.use((config) => {
    const token = localStorage.getItem("token");
    if (token) config.headers.Authorization = `Bearer ${token}`;
    return config;
});

// On 401 from an authenticated request, the session is invalid: clear token and
// redirect to auth. Login/signup 401s are just bad credentials — let the caller
// show the error instead of reloading the page.
api.interceptors.response.use(
    (res) => res,
    (err) => {
        const url = err.config?.url || "";
        const isAuthRequest = url.includes("/api/auth/");
        const hadToken = Boolean(err.config?.headers?.Authorization);

        if (err.response?.status === 401 && !isAuthRequest && hadToken) {
            localStorage.removeItem("token");
            window.location.href = "/";
        }
        return Promise.reject(err);
    }
);

export default api;