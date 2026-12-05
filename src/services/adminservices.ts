
const API_BASE = "/api";

async function apiRequest<T = any>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const token = localStorage.getItem("mpc_jwt_token");

  if (!token) {
    throw new Error(
      "Authentication required. Please sign in again."
    );
  }

  const response = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...options.headers,
    },
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      data.message ||
      data.error ||
      "Admin request failed."
    );
  }

  return data as T;
}

// Retrieve admin dashboard information
export function getAdminDashboard() {
  return apiRequest("/admin/dashboard");
}

// Create student, professor, or admin account
export function createAdminUser(payload: {
  username: string;
  name: string;
  password: string;
  role: "admin" | "student" | "professor";
  roll?: string | null;
}) {
  return apiRequest("/admin/users", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

// Delete an account
export function deleteAdminUser(id: number | string) {
  return apiRequest(
    `/admin/users/${encodeURIComponent(String(id))}`,
    {
      method: "DELETE",
    }
  );
}
