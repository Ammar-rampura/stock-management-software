const handle = async (r) => {
  let data = null;
  try {
    data = await r.json();
  } catch (e) {
    /* non-json */
  }
  if (!r.ok) throw new Error((data && data.error) || "Request failed (" + r.status + ")");
  return data;
};

export const getState = () => fetch("/api/state").then(handle);

export const post = (path, body) =>
  fetch("/api/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body || {}),
  }).then(handle);

export const del = (path) => fetch("/api/" + path, { method: "DELETE" }).then(handle);
