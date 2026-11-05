export class ApiError extends Error {
  constructor(status, message, fields = {}) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

export async function api(path, { method = 'GET', body } = {}) {
  const options = {
    method,
    headers: {
      Accept: 'application/json',
      'ngrok-skip-browser-warning': '1',
    },
    credentials: 'same-origin',
  };
  if (body !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(path, options);
  } catch {
    throw new ApiError(0, 'Cannot reach CodeQuest. Check your internet connection and try again.');
  }

  let data = null;
  if (response.status !== 204) {
    try {
      data = await response.json();
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const message = data?.error?.message || `Request failed (error ${response.status}). Please try again.`;
    throw new ApiError(response.status, message, data?.error?.fields || {});
  }
  return data;
}
