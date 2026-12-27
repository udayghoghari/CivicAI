const API = '/api';
const token = () => localStorage.getItem('civicai_token');

export async function request(path, options = {}) {
  const headers = {
    ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
    ...(token() ? { Authorization: `Bearer ${token()}` } : {}),
    ...options.headers,
  };
  let response;
  try {
    response = await fetch(`${API}${path}`, { ...options, headers });
  } catch {
    throw new Error('Cannot reach CivicAI. Check your connection and that the server is running.');
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.message || 'Could not complete your request.');
    if (response.status === 409 && data.code === 'REVIEW_CHOICE_REQUIRED') error.reviewChoice = data;
    if (response.status === 409 && data.code === 'REPAIR_CHECK_REQUIRED') error.repairCheck = data.result;
    if (response.status === 409 && data.code === 'POSSIBLE_DUPLICATE') error.duplicate = data.report;
    throw error;
  }
  return data;
}

export const setSession = ({ token: value, user }) => {
  localStorage.setItem('civicai_token', value);
  localStorage.setItem('civicai_user', JSON.stringify(user));
};
export const clearSession = () => {
  localStorage.removeItem('civicai_token');
  localStorage.removeItem('civicai_user');
};
export const getUser = () => {
  try {
    return JSON.parse(localStorage.getItem('civicai_user'));
  } catch {
    return null;
  }
};
