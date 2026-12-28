const API = '/api';
// Discard persistent sessions created by older builds on shared computers.
localStorage.removeItem('civicai_token');
localStorage.removeItem('civicai_user');
const token = () => sessionStorage.getItem('civicai_token');

export async function fetchEvidence(url, signal) {
  if (!/^\/uploads\/[\w-]+\.(png|jpe?g|webp)$/i.test(url)) throw new Error('Invalid photo path');
  const response = await fetch(url, {
    headers: { Authorization: 'Bearer ' + token() },
    signal, redirect: 'error', cache: 'no-store',
  });
  if (!response.ok) throw new Error('Photo unavailable');
  return response.blob();
}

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
  if (response.status === 401 && token() && headers.Authorization === 'Bearer ' + token()) {
    window.dispatchEvent(new Event('civicai:expired'));
  }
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
  sessionStorage.setItem('civicai_token', value);
  sessionStorage.setItem('civicai_user', JSON.stringify(user));
};
export const clearSession = () => {
  sessionStorage.removeItem('civicai_token');
  sessionStorage.removeItem('civicai_user');
};
export const getUser = () => {
  try {
    return JSON.parse(sessionStorage.getItem('civicai_user'));
  } catch {
    return null;
  }
};
